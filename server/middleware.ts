import axios from "axios";
import type { NextFunction, Request, Response } from "express";
import { SESSION_COOKIE } from "./config.ts";
import type { createDatabase, Session } from "./db.ts";

export type Store = ReturnType<typeof createDatabase>;

export interface AuthenticatedRequest extends Request {
  sessionId: string;
  session: Session;
}

/** Log only safe parts of an error. Axios errors embed the request config (tokens, client_secret). */
export function describeError(err: unknown) {
  if (axios.isAxiosError(err)) {
    return { message: err.message, status: err.response?.status, data: err.response?.data };
  }
  return err instanceof Error ? err.message : String(err);
}

/** Reads the current session (if any) from the session cookie. */
export function readSession(store: Store, req: Request): { sessionId?: string; session?: Session } {
  const sessionId = req.cookies?.[SESSION_COOKIE];
  if (typeof sessionId !== "string") return {};
  const session = store.sessions.get(sessionId);
  return session ? { sessionId, session } : {};
}

/** Express middleware that requires a valid authenticated session and attaches it to req. */
export function requireAuth(store: Store) {
  return (req: Request, res: Response, next: NextFunction) => {
    const { sessionId, session } = readSession(store, req);
    if (!sessionId || !session?.athlete_id) {
      return res.status(401).json({ error: "Unauthorized" });
    }
    (req as AuthenticatedRequest).sessionId = sessionId;
    (req as AuthenticatedRequest).session = session;
    next();
  };
}

/** Very small fixed-window rate limiter (per session or IP), used to protect the Gemini endpoints. */
export function rateLimit({ windowMs, max }: { windowMs: number; max: number }) {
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

/** Global Express error handler so unexpected errors never leak stack traces. */
export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  console.error("Unhandled server error:", describeError(err));
  if (res.headersSent) return;
  res.status(500).json({ error: "Internal server error" });
}
