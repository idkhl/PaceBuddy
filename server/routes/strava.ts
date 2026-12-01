import { Router } from "express";
import {
  describeError,
  requireAuth,
  type AuthenticatedRequest,
  type Store,
} from "../middleware.ts";
import { ensureFreshToken, fetchAthleteActivitiesAndZones } from "../services/strava.ts";

export function createStravaRouter(store: Store) {
  const router = Router();
  const auth = requireAuth(store);

  router.get("/api/strava/activities", auth, async (req, res) => {
    const { sessionId, session: existing } = req as AuthenticatedRequest;

    let session;
    try {
      session = await ensureFreshToken(store, sessionId, existing);
    } catch (err) {
      console.error("Error refreshing token:", describeError(err));
      return res.status(401).json({ error: "Failed to refresh token" });
    }

    try {
      const { activities, zones } = await fetchAthleteActivitiesAndZones(session.access_token);
      // Keep them server-side so the Gemini prompts use trusted data
      store.sessions.updateStravaData(sessionId, { runs: activities, zones });
      res.json({ activities, zones });
    } catch (err) {
      console.error("Error fetching activities:", describeError(err));
      res.status(500).json({ error: "Failed to fetch activities" });
    }
  });

  return router;
}
