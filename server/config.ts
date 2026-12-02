import path from "path";

export const IS_PRODUCTION = process.env.NODE_ENV === "production";
export const IFRAME_MODE = process.env.IFRAME_MODE === "true";
export const IFRAME_ANCESTORS = (process.env.IFRAME_ANCESTORS || "")
  .split(",")
  .map((origin) => origin.trim())
  .filter((origin) => /^https?:\/\/[^\s/]+$/.test(origin));
export const PORT = parseInt(process.env.PORT || "3000", 10);
export const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-3.6-flash";
export const DB_PATH = process.env.DB_PATH || path.join(process.cwd(), "pacebuddy.db");
export const SESSION_SECRET = process.env.SESSION_SECRET;

export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
export const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
export const STRAVA_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
export const MAX_SAVED_PLANS_PER_ATHLETE = 100;

// Standalone deployments use SameSite=Lax for CSRF protection (and work on HTTP localhost in dev).
// Set IFRAME_MODE=true when embedding inside a third-party iframe (e.g. AI Studio).
export const COOKIE_OPTIONS = {
  secure: IFRAME_MODE ? true : IS_PRODUCTION,
  sameSite: IFRAME_MODE ? ("none" as const) : ("lax" as const),
  httpOnly: true,
};

export const SESSION_COOKIE = "session_id";
export const STATE_COOKIE = "oauth_state";
