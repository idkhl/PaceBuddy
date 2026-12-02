import "dotenv/config";
import express from "express";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import path from "path";
import {
  DB_PATH,
  IFRAME_ANCESTORS,
  IFRAME_MODE,
  IS_PRODUCTION,
  PORT,
  SESSION_SECRET,
} from "./server/config.ts";
import { createDatabase } from "./server/db.ts";
import { csrfProtection, errorHandler } from "./server/middleware.ts";
import { createAuthRouter } from "./server/routes/auth.ts";
import { createPlansRouter } from "./server/routes/plans.ts";
import { createStravaRouter } from "./server/routes/strava.ts";

if (IS_PRODUCTION && !SESSION_SECRET?.trim()) {
  console.error(
    "FATAL: SESSION_SECRET must be set in production so Strava OAuth tokens are encrypted at rest.",
  );
  process.exit(1);
}

if (IFRAME_MODE && IFRAME_ANCESTORS.length === 0) {
  console.warn(
    "WARNING: IFRAME_MODE=true without IFRAME_ANCESTORS; restricting frame-ancestors to 'self'.",
  );
}

const store = createDatabase(DB_PATH, { secret: SESSION_SECRET });
store.sessions.pruneExpired();
// Periodically purge expired sessions so the table doesn't grow unbounded
setInterval(() => store.sessions.pruneExpired(), 60 * 60 * 1000).unref();

async function startServer() {
  const app = express();

  // Behind the hosting proxy (Cloud Run...), use X-Forwarded-For to get the real client IP.
  if (IS_PRODUCTION) app.set("trust proxy", 1);

  const allowIframeEmbedding = IFRAME_MODE && IFRAME_ANCESTORS.length > 0;
  const allowedOrigins: string[] = [];
  if (process.env.APP_URL) {
    try {
      allowedOrigins.push(new URL(process.env.APP_URL).origin);
    } catch {
      console.warn("WARNING: APP_URL is not a valid URL:", process.env.APP_URL);
    }
  }

  // Security headers; keep same-origin-allow-popups so Strava's OAuth popup can postMessage back.
  app.use(
    helmet({
      crossOriginOpenerPolicy: { policy: "same-origin-allow-popups" },
      frameguard: allowIframeEmbedding ? false : { action: "sameorigin" },
      contentSecurityPolicy: IS_PRODUCTION
        ? {
            directives: {
              defaultSrc: ["'self'"],
              scriptSrc: ["'self'"],
              styleSrc: ["'self'", "'unsafe-inline'"],
              imgSrc: ["'self'", "data:"],
              fontSrc: ["'self'", "data:"],
              connectSrc: ["'self'"],
              frameAncestors: allowIframeEmbedding ? ["'self'", ...IFRAME_ANCESTORS] : ["'self'"],
            },
          }
        : false,
    }),
  );

  app.use(express.json({ limit: "100kb" }));
  app.use(cookieParser());
  app.use("/api", csrfProtection(allowedOrigins));

  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  app.use(createAuthRouter(store));
  app.use(createPlansRouter(store));
  app.use(createStravaRouter(store));
  app.all("/api/*", (_req, res) => {
    res.status(404).json({ error: "Not found" });
  });

  // Serve static files / SPA fallback in production, Vite middleware in dev
  if (!IS_PRODUCTION) {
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

  app.use(errorHandler);

  const server = app.listen(PORT, "0.0.0.0", () => {
    console.log(
      `Server running on http://localhost:${PORT} (${IS_PRODUCTION ? "production" : "development"})`,
    );
  });

  let shuttingDown = false;
  const shutdown = () => {
    if (shuttingDown) return;
    shuttingDown = true;
    const forceExit = setTimeout(() => {
      server.closeAllConnections?.();
      store.close();
      process.exit(0);
    }, 5_000).unref();

    server.close(() => {
      clearTimeout(forceExit);
      store.close();
      process.exit(0);
    });
    server.closeIdleConnections?.();
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

startServer();
