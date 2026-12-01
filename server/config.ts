import path from "path";

export const IS_PRODUCTION = process.env.NODE_ENV === "production";
export const PORT = parseInt(process.env.PORT || "3000", 10);
export const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-3.6-flash";
export const DB_PATH = process.env.DB_PATH || path.join(process.cwd(), "pacebuddy.db");

export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
export const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
export const STRAVA_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes

// SameSite=None is required when the app runs inside an iframe (AI Studio).
export const COOKIE_OPTIONS = { secure: true, sameSite: "none", httpOnly: true } as const;
export const SESSION_COOKIE = "session_id";
export const STATE_COOKIE = "oauth_state";
