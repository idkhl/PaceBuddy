import type { Request, Response } from "express";
import { describe, expect, it, vi } from "vitest";
import { SESSION_COOKIE } from "./config.ts";
import { createDatabase } from "./db.ts";
import { CSRF_HEADER_VALUE, csrfProtection, errorHandler, rateLimit } from "./middleware.ts";

function makeReq(overrides: {
  method?: string;
  ip?: string;
  protocol?: string;
  headers?: Record<string, string>;
  cookies?: Record<string, string>;
  query?: Record<string, string>;
}): Request {
  const headers = Object.fromEntries(
    Object.entries(overrides.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v]),
  );
  return {
    method: overrides.method ?? "POST",
    ip: overrides.ip ?? "127.0.0.1",
    protocol: overrides.protocol ?? "http",
    cookies: overrides.cookies ?? {},
    query: overrides.query ?? {},
    get: (name: string) => headers[name.toLowerCase()],
  } as unknown as Request;
}

function makeRes() {
  const res = {
    statusCode: 200,
    body: undefined as unknown,
    headers: new Map<string, unknown>(),
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: unknown) {
      this.body = payload;
      return this;
    },
    setHeader(name: string, value: unknown) {
      this.headers.set(name.toLowerCase(), value);
      return this;
    },
  };
  return res as unknown as Response & {
    statusCode: number;
    body: unknown;
    headers: Map<string, unknown>;
  };
}

describe("csrfProtection", () => {
  it("allows safe HTTP methods without CSRF header", () => {
    const mw = csrfProtection();
    for (const method of ["GET", "HEAD", "OPTIONS"]) {
      const next = vi.fn();
      mw(makeReq({ method }), makeRes(), next);
      expect(next).toHaveBeenCalledOnce();
    }
  });

  it("blocks state-changing requests missing the X-Requested-With header", () => {
    const mw = csrfProtection();
    const res = makeRes();
    const next = vi.fn();

    mw(makeReq({ method: "POST", headers: { host: "localhost:3000" } }), res, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(403);
  });

  it("blocks state-changing requests with a mismatched Origin header", () => {
    const mw = csrfProtection(["https://pacebuddy.example.com"]);
    const res = makeRes();
    const next = vi.fn();

    mw(
      makeReq({
        method: "DELETE",
        headers: {
          host: "localhost:3000",
          origin: "https://evil.example.com",
          "x-requested-with": CSRF_HEADER_VALUE,
        },
      }),
      res,
      next,
    );
    expect(next).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(403);
  });

  it("allows state-changing requests with valid header and matching host or allowed Origin", () => {
    const mw = csrfProtection(["https://pacebuddy.example.com"]);

    const nextSameHost = vi.fn();
    mw(
      makeReq({
        method: "POST",
        protocol: "http",
        headers: {
          host: "localhost:3000",
          origin: "http://localhost:3000",
          "x-requested-with": CSRF_HEADER_VALUE,
        },
      }),
      makeRes(),
      nextSameHost,
    );
    expect(nextSameHost).toHaveBeenCalledOnce();

    const nextAllowed = vi.fn();
    mw(
      makeReq({
        method: "PATCH",
        protocol: "http",
        headers: {
          host: "internal:3000",
          origin: "https://pacebuddy.example.com",
          "x-requested-with": CSRF_HEADER_VALUE,
        },
      }),
      makeRes(),
      nextAllowed,
    );
    expect(nextAllowed).toHaveBeenCalledOnce();
  });
});

describe("rateLimit", () => {
  it("cannot be bypassed by spoofing random session_id cookies", () => {
    const store = createDatabase(":memory:");
    try {
      const mw = rateLimit({ store, windowMs: 60_000, max: 2 });

      for (let i = 0; i < 2; i++) {
        const next = vi.fn();
        mw(
          makeReq({ ip: "10.0.0.1", cookies: { [SESSION_COOKIE]: `fake-cookie-${i}` } }),
          makeRes(),
          next,
        );
        expect(next).toHaveBeenCalledOnce();
      }

      const blockedRes = makeRes();
      const blockedNext = vi.fn();
      mw(
        makeReq({ ip: "10.0.0.1", cookies: { [SESSION_COOKIE]: "fake-cookie-999" } }),
        blockedRes,
        blockedNext,
      );
      expect(blockedNext).not.toHaveBeenCalled();
      expect(blockedRes.statusCode).toBe(429);
    } finally {
      store.close();
    }
  });

  it("keys valid sessions by athlete_id instead of IP", () => {
    const store = createDatabase(":memory:");
    try {
      store.sessions.set(
        "valid-sid",
        {
          athlete_id: "athlete-7",
          access_token: "a",
          refresh_token: "r",
          expires_at: 9_999_999_999,
        },
        60_000,
      );
      const mw = rateLimit({ store, windowMs: 60_000, max: 1 });

      const firstNext = vi.fn();
      mw(makeReq({ ip: "10.0.0.1", cookies: { [SESSION_COOKIE]: "valid-sid" } }), makeRes(), firstNext);
      expect(firstNext).toHaveBeenCalledOnce();

      // Same athlete from a different IP still hits the athlete's rate limit
      const secondRes = makeRes();
      const secondNext = vi.fn();
      mw(makeReq({ ip: "10.0.0.2", cookies: { [SESSION_COOKIE]: "valid-sid" } }), secondRes, secondNext);
      expect(secondNext).not.toHaveBeenCalled();
      expect(secondRes.statusCode).toBe(429);
    } finally {
      store.close();
    }
  });

  it("respects the skip predicate and enforces maxKeys bound", () => {
    const mw = rateLimit({
      windowMs: 60_000,
      max: 1,
      maxKeys: 2,
      skip: (req) => req.query.refresh !== "true",
    });

    // Skipped requests never trigger 429
    for (let i = 0; i < 5; i++) {
      const next = vi.fn();
      mw(makeReq({ ip: "10.0.0.1", query: {} }), makeRes(), next);
      expect(next).toHaveBeenCalledOnce();
    }

    // Non-skipped requests are rate-limited
    const okNext = vi.fn();
    mw(makeReq({ ip: "10.0.0.1", query: { refresh: "true" } }), makeRes(), okNext);
    expect(okNext).toHaveBeenCalledOnce();

    const blockedRes = makeRes();
    mw(makeReq({ ip: "10.0.0.1", query: { refresh: "true" } }), blockedRes, vi.fn());
    expect(blockedRes.statusCode).toBe(429);

    // Filling past maxKeys evicts the oldest key without throwing
    mw(makeReq({ ip: "10.0.0.2", query: { refresh: "true" } }), makeRes(), vi.fn());
    mw(makeReq({ ip: "10.0.0.3", query: { refresh: "true" } }), makeRes(), vi.fn());
  });
});

describe("errorHandler", () => {
  it("returns 400/413 for client body-parser errors instead of 500", () => {
    const res400 = makeRes();
    errorHandler(Object.assign(new SyntaxError("Unexpected token"), { status: 400 }), makeReq({}), res400, vi.fn());
    expect(res400.statusCode).toBe(400);

    const res413 = makeRes();
    errorHandler(Object.assign(new Error("entity too large"), { status: 413 }), makeReq({}), res413, vi.fn());
    expect(res413.statusCode).toBe(413);
  });
});
