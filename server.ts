import "dotenv/config";
import express, { type Request, type Response, type NextFunction } from "express";
import cookieParser from "cookie-parser";
import axios from "axios";
import crypto from "crypto";
import path from "path";
import { GoogleGenAI } from "@google/genai";
import { createDatabase, type Session } from "./server/db.ts";
import {
  buildPlanPrompt,
  buildSuggestTimePrompt,
  parseGoalInput,
  parsePlanInput,
  TIME_RE,
  type RunSummary,
} from "./server/plan.ts";

const IS_PRODUCTION = process.env.NODE_ENV === "production";
const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-3.6-flash";
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

// Initialize SQLite database (plans + persistent sessions)
const dbPath = process.env.DB_PATH || path.join(process.cwd(), "pacebuddy.db");
const store = createDatabase(dbPath);
store.sessions.pruneExpired();

// Periodically purge expired sessions so the table doesn't grow unbounded
setInterval(() => store.sessions.pruneExpired(), 60 * 60 * 1000).unref();

// Gemini client lives on the server only: the API key must never reach the browser.
const ai = process.env.GEMINI_API_KEY ? new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY }) : null;

interface StravaBestEffort {
  name: string;
  moving_time: number;
  distance: number;
}

interface StravaActivityPayload {
  id: number;
  name: string;
  type: string;
  distance: number;
  moving_time: number;
  start_date: string;
  average_speed: number;
  total_elevation_gain: number;
  average_heartrate?: number;
  max_heartrate?: number;
  average_grade_adjusted_pace?: number;
  best_efforts?: StravaBestEffort[];
}

// Cookies: SameSite=None is required when the app runs inside an iframe (AI Studio).
const COOKIE_OPTIONS = { secure: true, sameSite: "none", httpOnly: true } as const;
const SESSION_COOKIE = "session_id";
const STATE_COOKIE = "oauth_state";

/** Log only safe parts of an error. Axios errors embed the request config (tokens, client_secret). */
function describeError(err: unknown) {
  if (axios.isAxiosError(err)) {
    return { message: err.message, status: err.response?.status, data: err.response?.data };
  }
  return err instanceof Error ? err.message : String(err);
}

/** Small HTML page used as the OAuth popup result. Never interpolate user input in here. */
function oauthResultPage(type: "OAUTH_AUTH_SUCCESS" | "OAUTH_AUTH_ERROR", message: string) {
  return `<!doctype html>
<html><body>
  <script>
    if (window.opener) {
      window.opener.postMessage({ type: ${JSON.stringify(type)} }, window.location.origin);
      window.close();
    } else {
      window.location.href = '/';
    }
  </script>
  <p>${message}</p>
</body></html>`;
}

/** Very small fixed-window rate limiter (per session or IP), used to protect the Gemini endpoints. */
function rateLimit({ windowMs, max }: { windowMs: number; max: number }) {
  const hits = new Map<string, { count: number; resetAt: number }>();
  setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of hits) if (entry.resetAt <= now) hits.delete(key);
  }, windowMs).unref();

  return (req: Request, res: Response, next: NextFunction) => {
    const key = req.cookies?.[SESSION_COOKIE] || req.ip || "unknown";
    const now = Date.now();
    let entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(key, entry);
    }
    entry.count++;
    if (entry.count > max) {
      res.setHeader("Retry-After", Math.ceil((entry.resetAt - now) / 1000));
      return res.status(429).json({ error: "Too many requests, please try again later." });
    }
    next();
  };
}

async function startServer() {
  const app = express();
  const PORT = parseInt(process.env.PORT || "3000", 10);

  // Behind the hosting proxy (Cloud Run...), use X-Forwarded-For to get the real client IP.
  if (IS_PRODUCTION) app.set("trust proxy", 1);

  app.use(express.json({ limit: "100kb" }));
  app.use(cookieParser());

  const getSession = (req: Request): Session | undefined => {
    const sessionId = req.cookies?.[SESSION_COOKIE];
    return typeof sessionId === "string" ? store.sessions.get(sessionId) : undefined;
  };

  /** Returns a valid access token, refreshing it with Strava if it is about to expire. */
  async function ensureFreshToken(sessionId: string, session: Session): Promise<Session> {
    if (Date.now() / 1000 <= session.expires_at - 60) return session;

    const refreshResponse = await axios.post("https://www.strava.com/oauth/token", {
      client_id: process.env.STRAVA_CLIENT_ID,
      client_secret: process.env.STRAVA_CLIENT_SECRET,
      grant_type: "refresh_token",
      refresh_token: session.refresh_token,
    });

    const tokens = {
      access_token: refreshResponse.data.access_token as string,
      refresh_token: refreshResponse.data.refresh_token as string,
      expires_at: refreshResponse.data.expires_at as number,
    };
    store.sessions.updateTokens(sessionId, tokens);
    return { ...session, ...tokens };
  }

  async function generateText(prompt: string): Promise<string> {
    if (!ai) throw new Error("GEMINI_API_KEY not configured");
    const response = await ai.models.generateContent({ model: GEMINI_MODEL, contents: prompt });
    return response.text?.trim() ?? "";
  }

  const aiRateLimit = rateLimit({ windowMs: 15 * 60 * 1000, max: 30 });

  // API routes
  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  // Get user plans
  app.get("/api/plans", (req, res) => {
    const session = getSession(req);
    if (!session || !session.athlete_id) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    try {
      res.json(store.plans.listByAthlete(session.athlete_id));
    } catch (err) {
      console.error("Failed to fetch plans:", describeError(err));
      res.status(500).json({ error: "Failed to fetch plans" });
    }
  });

  // Save a plan
  app.post("/api/plans", (req, res) => {
    const session = getSession(req);
    if (!session || !session.athlete_id) {
      return res.status(401).json({ error: "Unauthorized" });
    }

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

  // Generate a training plan with Gemini (works for guests and Strava users)
  app.post("/api/plan/generate", aiRateLimit, async (req, res) => {
    const { value: input, error } = parsePlanInput(req.body);
    if (!input) return res.status(400).json({ error });

    const session = getSession(req);
    try {
      const plan = await generateText(buildPlanPrompt(input, session?.runs ?? [], session?.zones));
      if (!plan) return res.status(502).json({ error: "The AI returned an empty plan" });
      res.json({ plan });
    } catch (err) {
      console.error("Error generating plan:", describeError(err));
      res.status(502).json({ error: "Failed to generate plan" });
    }
  });

  // Suggest a realistic time goal with Gemini
  app.post("/api/plan/suggest-time", aiRateLimit, async (req, res) => {
    const { value: input, error } = parseGoalInput(req.body);
    if (!input) return res.status(400).json({ error });

    const session = getSession(req);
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

  // 1. Get Strava Auth URL
  app.get("/api/auth/url", (_req, res) => {
    const clientId = process.env.STRAVA_CLIENT_ID;
    if (!clientId) {
      return res.status(500).json({ error: "STRAVA_CLIENT_ID not configured" });
    }

    // Use APP_URL if available, otherwise fallback to localhost for local dev
    const appUrl = process.env.APP_URL || `http://localhost:${PORT}`;
    const redirectUri = `${appUrl}/auth/callback`;

    // Anti-CSRF: random state bound to this browser, checked in the callback.
    const state = crypto.randomBytes(16).toString("base64url");
    res.cookie(STATE_COOKIE, state, { ...COOKIE_OPTIONS, maxAge: 10 * 60 * 1000 });

    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: "code",
      scope: "read,activity:read_all,profile:read_all",
      state,
    });

    const authUrl = `https://www.strava.com/oauth/authorize?${params.toString()}`;
    res.json({ url: authUrl });
  });

  // 2. Handle Strava Callback
  app.get(["/auth/callback", "/auth/callback/"], async (req, res) => {
    const { code, error, state } = req.query;
    const expectedState = req.cookies?.[STATE_COOKIE];
    res.clearCookie(STATE_COOKIE, COOKIE_OPTIONS);

    if (error) {
      // Do not echo `error` back: it is attacker-controlled (reflected XSS).
      return res.send(oauthResultPage("OAUTH_AUTH_ERROR", "Authentication failed or was cancelled."));
    }

    if (!expectedState || typeof state !== "string" || state !== expectedState) {
      return res.status(400).send(oauthResultPage("OAUTH_AUTH_ERROR", "Invalid authentication state. Please try again."));
    }

    if (!code || typeof code !== "string") {
      return res.status(400).send("Missing authorization code");
    }

    try {
      const clientId = process.env.STRAVA_CLIENT_ID;
      const clientSecret = process.env.STRAVA_CLIENT_SECRET;

      if (!clientId || !clientSecret) {
        throw new Error("Strava credentials not configured");
      }

      const tokenResponse = await axios.post("https://www.strava.com/oauth/token", {
        client_id: clientId,
        client_secret: clientSecret,
        code,
        grant_type: "authorization_code",
      });

      const { access_token, refresh_token, expires_at, athlete } = tokenResponse.data;
      if (!athlete?.id) {
        throw new Error("Strava response did not include an athlete id");
      }

      // Cryptographically secure, unguessable session ID persisted in SQLite
      const sessionId = crypto.randomBytes(32).toString("base64url");
      store.sessions.set(
        sessionId,
        { access_token, refresh_token, expires_at, athlete_id: String(athlete.id) },
        SESSION_TTL_MS,
      );

      res.cookie(SESSION_COOKIE, sessionId, {
        ...COOKIE_OPTIONS,
        maxAge: SESSION_TTL_MS,
      });

      res.send(oauthResultPage("OAUTH_AUTH_SUCCESS", "Authentication successful. This window should close automatically."));
    } catch (err) {
      console.error("Error exchanging token:", describeError(err));
      res.status(500).send("Failed to exchange authorization code");
    }
  });

  // 3. Check Auth Status
  app.get("/api/auth/status", (req, res) => {
    const session = getSession(req);
    res.json({ authenticated: Boolean(session?.athlete_id) });
  });

  // 4. Logout
  app.post("/api/auth/logout", (req, res) => {
    const sessionId = req.cookies?.[SESSION_COOKIE];
    if (typeof sessionId === "string") {
      store.sessions.delete(sessionId);
    }
    res.clearCookie(SESSION_COOKIE, COOKIE_OPTIONS);
    res.json({ success: true });
  });

  // 5. Fetch Strava Activities
  app.get("/api/strava/activities", async (req, res) => {
    const sessionId = req.cookies?.[SESSION_COOKIE];
    const existing = typeof sessionId === "string" ? store.sessions.get(sessionId) : undefined;
    if (!sessionId || !existing) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    let session: Session;
    try {
      session = await ensureFreshToken(sessionId, existing);
    } catch (err) {
      console.error("Error refreshing token:", describeError(err));
      return res.status(401).json({ error: "Failed to refresh token" });
    }

    const headers = { Authorization: `Bearer ${session.access_token}` };

    try {
      // Fetch athlete zones
      let zones: unknown = null;
      try {
        const zonesResponse = await axios.get("https://www.strava.com/api/v3/athlete/zones", { headers });
        zones = zonesResponse.data;
      } catch (e) {
        console.error("Failed to fetch zones:", describeError(e));
      }

      // Fetch last 30 activities
      const activitiesResponse = await axios.get<StravaActivityPayload[]>(
        "https://www.strava.com/api/v3/athlete/activities?per_page=30",
        { headers },
      );

      // Filter for running activities
      const runs = activitiesResponse.data.filter((activity) => activity.type === "Run");

      // Fetch detailed data for the 5 most recent runs to get best efforts and GAP
      const detailedRuns = await Promise.all(
        runs.slice(0, 5).map(async (run) => {
          try {
            const detailResponse = await axios.get<StravaActivityPayload>(
              `https://www.strava.com/api/v3/activities/${run.id}`,
              { headers },
            );
            return detailResponse.data;
          } catch (e) {
            console.error(`Failed to fetch details for activity ${run.id}:`, describeError(e));
            return run; // fallback to summary
          }
        }),
      );

      // Combine detailed runs with the rest of the summary runs
      const allRuns: RunSummary[] = [...detailedRuns, ...runs.slice(5)].map((run) => ({
        id: run.id,
        name: run.name,
        distance: run.distance, // in meters
        moving_time: run.moving_time, // in seconds
        start_date: run.start_date,
        average_speed: run.average_speed, // meters per second
        total_elevation_gain: run.total_elevation_gain,
        average_heartrate: run.average_heartrate,
        max_heartrate: run.max_heartrate,
        average_grade_adjusted_pace: run.average_grade_adjusted_pace, // meters per second
        best_efforts: run.best_efforts
          ? run.best_efforts.map((be) => ({
              name: be.name,
              moving_time: be.moving_time,
              distance: be.distance,
            }))
          : undefined,
      }));

      // Keep them server-side so the Gemini prompts use trusted data
      store.sessions.updateStravaData(sessionId, { runs: allRuns, zones });

      res.json({ activities: allRuns, zones });
    } catch (err) {
      console.error("Error fetching activities:", describeError(err));
      res.status(500).json({ error: "Failed to fetch activities" });
    }
  });

  // Serve static files / SPA fallback in production, Vite middleware in dev
  if (!IS_PRODUCTION) {
    // Dynamic import: Vite is only needed in development
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  const server = app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT} (${IS_PRODUCTION ? "production" : "development"})`);
  });

  const shutdown = () => {
    server.close(() => {
      store.close();
      process.exit(0);
    });
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

startServer();
