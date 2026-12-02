import { Router } from "express";
import { STRAVA_CACHE_TTL_MS } from "../config.ts";
import {
  describeError,
  rateLimit,
  requireAuth,
  type AuthenticatedRequest,
  type Store,
} from "../middleware.ts";
import { ensureFreshToken, fetchAthleteActivitiesAndZones } from "../services/strava.ts";

export function createStravaRouter(store: Store) {
  const router = Router();
  const auth = requireAuth(store);
  // Each forced refresh makes up to 7 Strava API calls; cap to protect the global 100 req / 15 min quota.
  const refreshRateLimit = rateLimit({
    store,
    windowMs: 15 * 60 * 1000,
    max: 5,
    skip: (req) => req.query.refresh !== "true",
  });

  router.get("/api/strava/activities", auth, refreshRateLimit, async (req, res) => {
    const { sessionId, session: existing } = req as AuthenticatedRequest;
    const forceRefresh = req.query.refresh === "true";

    // Serve cached runs within TTL to protect Strava's rate limit (100 req / 15 min)
    if (
      !forceRefresh &&
      existing.runs &&
      existing.strava_fetched_at &&
      Date.now() - existing.strava_fetched_at < STRAVA_CACHE_TTL_MS
    ) {
      return res.json({
        activities: existing.runs,
        zones: existing.zones ?? null,
        cached: true,
        fetchedAt: existing.strava_fetched_at,
      });
    }

    let session;
    try {
      session = await ensureFreshToken(store, sessionId, existing);
    } catch (err) {
      console.error("Error refreshing token:", describeError(err));
      return res.status(401).json({ error: "Failed to refresh token" });
    }

    try {
      const { activities, zones } = await fetchAthleteActivitiesAndZones(session.access_token);
      const fetchedAt = Date.now();
      // Keep them server-side so the Gemini prompts use trusted data and future loads hit cache
      store.sessions.updateStravaData(sessionId, { runs: activities, zones, fetchedAt });
      res.json({ activities, zones, cached: false, fetchedAt });
    } catch (err) {
      console.error("Error fetching activities:", describeError(err));
      res.status(500).json({ error: "Failed to fetch activities" });
    }
  });

  return router;
}
