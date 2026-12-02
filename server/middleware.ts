import type { NextFunction, Request, Response } from "express";
import { SESSION_COOKIE } from "./config.ts";
import type { createDatabase, Session } from "./db.ts";

export type Store = ReturnType<typeof createDatabase>;

export interface AuthenticatedRequest extends Request {
  sessionId: string;
  session: Session;
}

/** Log only safe parts of an error without leaking internals or secrets. */
export function describeError(err: unknown) {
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

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
export const CSRF_HEADER = "x-requested-with";
export const CSRF_HEADER_VALUE = "PaceBuddy";

/**
 * Protects state-changing API routes against CSRF (critical when IFRAME_MODE=true uses SameSite=None):
 * - Requires the custom `X-Requested-With: PaceBuddy` header (cannot be set cross-origin without CORS).
 * - If an `Origin` header is present, verifies it matches the request's host or configured APP_URL.
 */
export function csrfProtection(allowedOrigins: readonly string[] = []) {
  const allowed = new Set(allowedOrigins.map((o) => o.replace(/\/+$/, "")));

  return (req: Request, res: Response, next: NextFunction) => {
    if (SAFE_METHODS.has(req.method)) return next();

    if (req.get(CSRF_HEADER) !== CSRF_HEADER_VALUE) {
      return res.status(403).json({ error: "Forbidden" });
    }

    const origin = req.get("origin");
    if (origin) {
      const host = req.get("host");
      const expectedOrigin = host ? `${req.protocol}://${host}` : null;
      if (origin !== expectedOrigin && !allowed.has(origin)) {
        return res.status(403).json({ error: "Forbidden" });
      }
    }

    next();
  };
}

export interface RateLimitOptions {
  windowMs: number;
  max: number;
  store?: Store;
  maxKeys?: number;
  skip?: (req: Request) => boolean;
}

function getRateLimitKey(req: Request, store?: Store): string {
  const authReq = req as Partial<AuthenticatedRequest>;
  if (authReq.session?.athlete_id) {
    return `athlete:${authReq.session.athlete_id}`;
  }
  if (store) {
    const { session } = readSession(store, req);
    if (session?.athlete_id) {
      return `athlete:${session.athlete_id}`;
    }
  }
  return `ip:${req.ip || "unknown"}`;
}

/**
 * Fixed-window rate limiter keyed by validated athlete_id (never raw cookies) or client IP,
 * with a bounded Map to prevent memory exhaustion.
 */
export function rateLimit({
  windowMs,
  max,
  store,
  maxKeys = 10_000,
  skip,
}: RateLimitOptions) {
  const hits = new Map<string, { count: number; resetAt: number }>();
  const prune = (now: number) => {
    for (const [key, entry] of hits) {
      if (entry.resetAt <= now) hits.delete(key);
    }
  };
  setInterval(() => prune(Date.now()), windowMs).unref();

  return (req: Request, res: Response, next: NextFunction) => {
    if (skip?.(req)) return next();

    const key = getRateLimitKey(req, store);
    const now = Date.now();
    let entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      if (hits.size >= maxKeys) {
        prune(now);
        if (hits.size >= maxKeys) {
          const oldestKey = hits.keys().next().value;
          if (oldestKey !== undefined) hits.delete(oldestKey);
        }
      }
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
  if (res.headersSent) return;

  // Preserve client errors from Express middleware (e.g. 400 invalid JSON, 413 payload too large)
  const status =
    typeof err === "object" &&
    err !== null &&
    "status" in err &&
    typeof (err as { status: unknown }).status === "number"
      ? (err as { status: number }).status
      : 500;

  if (status >= 400 && status < 500) {
    return res
      .status(status)
      .json({ error: status === 413 ? "Payload too large" : "Invalid request payload" });
  }

  console.error("Unhandled server error:", describeError(err));
  res.status(500).json({ error: "Internal server error" });
}
