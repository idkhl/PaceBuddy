import axios from "axios";
import type { BestEffort, RunSummary } from "../../shared/types.ts";
import type { Session } from "../db.ts";
import { describeError, type Store } from "../middleware.ts";

const STRAVA_TOKEN_URL = "https://www.strava.com/oauth/token";
const STRAVA_API_BASE = "https://www.strava.com/api/v3";
const RUN_SPORT_TYPES = new Set(["Run", "TrailRun", "VirtualRun"]);

export interface StravaActivityPayload {
  id: number;
  name: string;
  type: string;
  sport_type?: string;
  distance: number;
  moving_time: number;
  start_date: string;
  average_speed: number;
  total_elevation_gain: number;
  average_heartrate?: number;
  max_heartrate?: number;
  average_grade_adjusted_pace?: number;
  best_efforts?: BestEffort[];
}

export interface StravaTokenExchangeResult {
  access_token: string;
  refresh_token: string;
  expires_at: number;
  athlete_id: string;
}

export function isRunningActivity(activity: Pick<StravaActivityPayload, "type" | "sport_type">): boolean {
  if (activity.sport_type) return RUN_SPORT_TYPES.has(activity.sport_type);
  return activity.type === "Run";
}

export function toRunSummary(run: StravaActivityPayload): RunSummary {
  return {
    id: run.id,
    name: run.name,
    distance: run.distance,
    moving_time: run.moving_time,
    start_date: run.start_date,
    average_speed: run.average_speed,
    total_elevation_gain: run.total_elevation_gain,
    average_heartrate: run.average_heartrate,
    max_heartrate: run.max_heartrate,
    average_grade_adjusted_pace: run.average_grade_adjusted_pace,
    best_efforts: run.best_efforts
      ? run.best_efforts.map((be) => ({
          name: be.name,
          moving_time: be.moving_time,
          distance: be.distance,
        }))
      : undefined,
  };
}

export async function exchangeAuthorizationCode(code: string): Promise<StravaTokenExchangeResult> {
  const clientId = process.env.STRAVA_CLIENT_ID;
  const clientSecret = process.env.STRAVA_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw new Error("Strava credentials not configured");
  }

  const tokenResponse = await axios.post(STRAVA_TOKEN_URL, {
    client_id: clientId,
    client_secret: clientSecret,
    code,
    grant_type: "authorization_code",
  });

  const { access_token, refresh_token, expires_at, athlete } = tokenResponse.data;
  if (!athlete?.id) {
    throw new Error("Strava response did not include an athlete id");
  }

  return {
    access_token: String(access_token),
    refresh_token: String(refresh_token),
    expires_at: Number(expires_at),
    athlete_id: String(athlete.id),
  };
}

// Deduplicate concurrent token refreshes per session
const inflightRefreshes = new Map<string, Promise<Session>>();

/** Returns a valid access token, refreshing it with Strava if it is about to expire. */
export async function ensureFreshToken(
  store: Store,
  sessionId: string,
  session: Session,
): Promise<Session> {
  if (Date.now() / 1000 <= session.expires_at - 60) return session;

  const existing = inflightRefreshes.get(sessionId);
  if (existing) return existing;

  const refreshPromise = (async () => {
    const refreshResponse = await axios.post(STRAVA_TOKEN_URL, {
      client_id: process.env.STRAVA_CLIENT_ID,
      client_secret: process.env.STRAVA_CLIENT_SECRET,
      grant_type: "refresh_token",
      refresh_token: session.refresh_token,
    });

    const tokens = {
      access_token: String(refreshResponse.data.access_token),
      refresh_token: String(refreshResponse.data.refresh_token),
      expires_at: Number(refreshResponse.data.expires_at),
    };
    store.sessions.updateTokens(sessionId, tokens);
    return { ...session, ...tokens };
  })();

  inflightRefreshes.set(sessionId, refreshPromise);
  try {
    return await refreshPromise;
  } finally {
    inflightRefreshes.delete(sessionId);
  }
}

export async function fetchAthleteActivitiesAndZones(accessToken: string): Promise<{
  activities: RunSummary[];
  zones: unknown;
}> {
  const client = axios.create({
    baseURL: STRAVA_API_BASE,
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  let zones: unknown = null;
  try {
    const zonesResponse = await client.get("/athlete/zones");
    zones = zonesResponse.data;
  } catch (err) {
    console.error("Failed to fetch zones:", describeError(err));
  }

  const activitiesResponse = await client.get<StravaActivityPayload[]>("/athlete/activities", {
    params: { per_page: 30 },
  });

  const runs = activitiesResponse.data.filter(isRunningActivity);

  // Fetch detailed data for the 5 most recent runs to get best efforts and GAP
  const detailedRuns = await Promise.all(
    runs.slice(0, 5).map(async (run) => {
      try {
        const detailResponse = await client.get<StravaActivityPayload>(`/activities/${run.id}`);
        return detailResponse.data;
      } catch (err) {
        console.error(`Failed to fetch details for activity ${run.id}:`, describeError(err));
        return run;
      }
    }),
  );

  const activities = [...detailedRuns, ...runs.slice(5)].map(toRunSummary);
  return { activities, zones };
}
