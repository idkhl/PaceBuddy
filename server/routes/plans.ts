import { Router } from "express";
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
  parseGoalInput,
  parsePlanInput,
  TIME_RE,
} from "../plan.ts";
import { generateText } from "../services/gemini.ts";

export function createPlansRouter(store: Store) {
  const router = Router();
  const auth = requireAuth(store);
  const aiRateLimit = rateLimit({ windowMs: 15 * 60 * 1000, max: 30 });

  router.get("/api/plans", auth, (req, res) => {
    const { session } = req as AuthenticatedRequest;
    try {
      res.json(store.plans.listByAthlete(session.athlete_id));
    } catch (err) {
      console.error("Failed to fetch plans:", describeError(err));
      res.status(500).json({ error: "Failed to fetch plans" });
    }
  });

  router.post("/api/plans", auth, (req, res) => {
    const { session } = req as AuthenticatedRequest;
    const { title, plan_text } = req.body ?? {};
    if (typeof title !== "string" || typeof plan_text !== "string" || !title.trim() || !plan_text.trim()) {
      return res.status(400).json({ error: "Missing title or plan_text" });
    }
    if (title.length > 200 || plan_text.length > 50_000) {
      return res.status(400).json({ error: "Plan is too large" });
    }

    try {
      const id = store.plans.create(session.athlete_id, title, plan_text);
      res.json({ id, success: true });
    } catch (err) {
      console.error("Failed to save plan:", describeError(err));
      res.status(500).json({ error: "Failed to save plan" });
    }
  });

  // Works for both guests and Strava users
  router.post("/api/plan/generate", aiRateLimit, async (req, res) => {
    const { value: input, error } = parsePlanInput(req.body);
    if (!input) return res.status(400).json({ error });

    const { session } = readSession(store, req);
    try {
      const plan = await generateText(buildPlanPrompt(input, session?.runs ?? [], session?.zones));
      if (!plan) return res.status(502).json({ error: "The AI returned an empty plan" });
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
      const time = raw.replace(/["'`\s]/g, "");
      if (!TIME_RE.test(time)) {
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
