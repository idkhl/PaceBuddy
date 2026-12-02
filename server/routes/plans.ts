import { Router, type Response } from "express";
import { MAX_SAVED_PLANS_PER_ATHLETE } from "../config.ts";
import {
  describeError,
  rateLimit,
  readSession,
  requireAuth,
  type AuthenticatedRequest,
  type Store,
} from "../middleware.ts";
import {
  buildPlanPrompt,
  buildSuggestTimePrompt,
  normalizeTimeGoal,
  parseGoalInput,
  parsePlanInput,
  parseStructuredPlan,
} from "../plan.ts";
import { generateStructuredPlan, generateText } from "../services/gemini.ts";

function parsePlanId(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const id = Number(raw);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function writeSseEvent(res: Response, event: string, data: unknown) {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

export function createPlansRouter(store: Store) {
  const router = Router();
  const auth = requireAuth(store);
  const aiRateLimit = rateLimit({ store, windowMs: 15 * 60 * 1000, max: 20 });
  const plansWriteRateLimit = rateLimit({ store, windowMs: 15 * 60 * 1000, max: 60 });

  router.get("/api/plans", auth, (req, res) => {
    const { session } = req as AuthenticatedRequest;
    try {
      res.json(store.plans.listByAthlete(session.athlete_id));
    } catch (err) {
      console.error("Failed to fetch plans:", describeError(err));
      res.status(500).json({ error: "Failed to fetch plans" });
    }
  });

  router.post("/api/plans", auth, plansWriteRateLimit, (req, res) => {
    const { session } = req as AuthenticatedRequest;
    const { title, plan_text } = req.body ?? {};
    if (
      typeof title !== "string" ||
      typeof plan_text !== "string" ||
      !title.trim() ||
      !plan_text.trim()
    ) {
      return res.status(400).json({ error: "Missing title or plan_text" });
    }
    if (title.length > 200 || plan_text.length > 100_000) {
      return res.status(400).json({ error: "Plan is too large" });
    }

    const parsedPlan = parseStructuredPlan(plan_text);
    if (!parsedPlan) {
      return res.status(400).json({ error: "Invalid plan format" });
    }

    try {
      if (store.plans.countByAthlete(session.athlete_id) >= MAX_SAVED_PLANS_PER_ATHLETE) {
        return res.status(400).json({
          error: `You can save up to ${MAX_SAVED_PLANS_PER_ATHLETE} plans. Delete an older plan first.`,
        });
      }
      const id = store.plans.create(session.athlete_id, title.trim(), JSON.stringify(parsedPlan));
      res.json({ id, success: true });
    } catch (err) {
      console.error("Failed to save plan:", describeError(err));
      res.status(500).json({ error: "Failed to save plan" });
    }
  });

  router.patch("/api/plans/:id", auth, plansWriteRateLimit, (req, res) => {
    const { session } = req as AuthenticatedRequest;
    const id = parsePlanId(req.params.id);
    if (!id) return res.status(400).json({ error: "Invalid plan id" });

    const rawTitle = req.body?.title;
    const title = typeof rawTitle === "string" ? rawTitle.trim() : "";
    if (!title || title.length > 200) {
      return res.status(400).json({ error: "Title must be between 1 and 200 characters" });
    }

    try {
      const updated = store.plans.rename(id, session.athlete_id, title);
      if (!updated) return res.status(404).json({ error: "Plan not found" });
      res.json({ id, title, success: true });
    } catch (err) {
      console.error("Failed to rename plan:", describeError(err));
      res.status(500).json({ error: "Failed to rename plan" });
    }
  });

  router.delete("/api/plans/:id", auth, plansWriteRateLimit, (req, res) => {
    const { session } = req as AuthenticatedRequest;
    const id = parsePlanId(req.params.id);
    if (!id) return res.status(400).json({ error: "Invalid plan id" });

    try {
      const deleted = store.plans.delete(id, session.athlete_id);
      if (!deleted) return res.status(404).json({ error: "Plan not found" });
      res.json({ success: true });
    } catch (err) {
      console.error("Failed to delete plan:", describeError(err));
      res.status(500).json({ error: "Failed to delete plan" });
    }
  });

  // Works for both guests and Strava users; supports SSE streaming when Accept: text/event-stream
  router.post("/api/plan/generate", aiRateLimit, async (req, res) => {
    const { value: input, error } = parsePlanInput(req.body);
    if (!input) return res.status(400).json({ error });

    const { session } = readSession(store, req);
    const prompt = buildPlanPrompt(input, session?.runs ?? [], session?.zones);
    const wantsStream = Boolean(req.headers.accept?.includes("text/event-stream"));

    if (wantsStream) {
      res.setHeader("Content-Type", "text/event-stream");
      res.setHeader("Cache-Control", "no-cache");
      res.setHeader("Connection", "keep-alive");
      res.setHeader("X-Accel-Buffering", "no");
      res.flushHeaders?.();

      const abortController = new AbortController();
      const onClose = () => abortController.abort();
      req.on("close", onClose);

      try {
        const plan = await generateStructuredPlan(
          prompt,
          (progress) => {
            if (!res.writableEnded) {
              writeSseEvent(res, "progress", progress);
            }
          },
          abortController.signal,
        );
        if (!res.writableEnded) {
          writeSseEvent(res, "done", { plan });
          res.end();
        }
      } catch (err) {
        if (!abortController.signal.aborted) {
          console.error("Error streaming plan:", describeError(err));
          if (!res.writableEnded) {
            writeSseEvent(res, "error", { error: "Failed to generate plan" });
            res.end();
          }
        }
      } finally {
        req.off("close", onClose);
      }
      return;
    }

    try {
      const plan = await generateStructuredPlan(prompt);
      res.json({ plan });
    } catch (err) {
      console.error("Error generating plan:", describeError(err));
      res.status(502).json({ error: "Failed to generate plan" });
    }
  });

  router.post("/api/plan/suggest-time", aiRateLimit, async (req, res) => {
    const { value: input, error } = parseGoalInput(req.body);
    if (!input) return res.status(400).json({ error });

    const { session } = readSession(store, req);
    try {
      const raw = await generateText(buildSuggestTimePrompt(input, session?.runs ?? []));
      const time = normalizeTimeGoal(raw.replace(/["'`\s]/g, ""));
      if (!time) {
        console.error("Unexpected time suggestion format:", raw.slice(0, 100));
        return res.status(502).json({ error: "The AI returned an invalid time" });
      }
      res.json({ time });
    } catch (err) {
      console.error("Error suggesting time:", describeError(err));
      res.status(502).json({ error: "Failed to suggest a time" });
    }
  });

  return router;
}
