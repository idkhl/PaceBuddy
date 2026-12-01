import "dotenv/config";
import express from "express";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import path from "path";
import {
  DB_PATH,
  IFRAME_MODE,
  IS_PRODUCTION,
  PORT,
  SESSION_SECRET,
} from "./server/config.ts";
import { createDatabase } from "./server/db.ts";
import { errorHandler } from "./server/middleware.ts";
import { createAuthRouter } from "./server/routes/auth.ts";
import { createPlansRouter } from "./server/routes/plans.ts";
import { createStravaRouter } from "./server/routes/strava.ts";

if (IS_PRODUCTION && !SESSION_SECRET) {
  console.warn(
    "WARNING: SESSION_SECRET is not set. Strava OAuth tokens are stored unencrypted in SQLite.",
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

  // Security headers; keep same-origin-allow-popups so Strava's OAuth popup can postMessage back.
  app.use(
    helmet({
      crossOriginOpenerPolicy: { policy: "same-origin-allow-popups" },
      frameguard: IFRAME_MODE ? false : { action: "sameorigin" },
      contentSecurityPolicy: IS_PRODUCTION
        ? {
            directives: {
              defaultSrc: ["'self'"],
              scriptSrc: ["'self'"],
              styleSrc: ["'self'", "'unsafe-inline'"],
              imgSrc: ["'self'", "data:"],
              fontSrc: ["'self'", "data:"],
              connectSrc: ["'self'"],
              frameAncestors: IFRAME_MODE ? ["*"] : ["'self'"],
            },
          }
        : false,
    }),
  );

  app.use(express.json({ limit: "100kb" }));
  app.use(cookieParser());

  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  app.use(createAuthRouter(store));
  app.use(createPlansRouter(store));
  app.use(createStravaRouter(store));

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
