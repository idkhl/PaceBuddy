import type { BestEffort, RunSummary } from "../../shared/types.ts";
import type { Session } from "../db.ts";
import { describeError, type Store } from "../middleware.ts";

const STRAVA_TOKEN_URL = "https://www.strava.com/oauth/token";
const STRAVA_API_BASE = "https://www.strava.com/api/v3";
const STRAVA_TIMEOUT_MS = 10_000;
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

interface StravaTokenPayload {
  access_token?: unknown;
  refresh_token?: unknown;
  expires_at?: unknown;
  athlete?: { id?: unknown };
}

function getStravaCredentials(): { clientId: string; clientSecret: string } {
  const clientId = process.env.STRAVA_CLIENT_ID;
  const clientSecret = process.env.STRAVA_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw new Error("Strava credentials not configured");
  }
  return { clientId, clientSecret };
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    signal: AbortSignal.timeout(STRAVA_TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new Error(`Strava API error (${res.status})`);
  }
  return (await res.json()) as T;
}

function parseTokenFields(payload: StravaTokenPayload): {
  access_token: string;
  refresh_token: string;
  expires_at: number;
} {
  const { access_token, refresh_token, expires_at } = payload;
  if (
    typeof access_token !== "string" ||
    !access_token ||
    typeof refresh_token !== "string" ||
    !refresh_token ||
    typeof expires_at !== "number" ||
    !Number.isFinite(expires_at)
  ) {
    throw new Error("Strava returned an invalid token payload");
  }
  return { access_token, refresh_token, expires_at };
}

export function isRunningActivity(
  activity: Pick<StravaActivityPayload, "type" | "sport_type">,
): boolean {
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
  const { clientId, clientSecret } = getStravaCredentials();

  const data = await fetchJson<StravaTokenPayload>(STRAVA_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: clientId,
      client_secret: clientSecret,
      code,
      grant_type: "authorization_code",
    }),
  });

  const tokens = parseTokenFields(data);
  if (data.athlete?.id === undefined || data.athlete?.id === null) {
    throw new Error("Strava response did not include an athlete id");
  }

  return {
    ...tokens,
    athlete_id: String(data.athlete.id),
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
    const { clientId, clientSecret } = getStravaCredentials();
    const data = await fetchJson<StravaTokenPayload>(STRAVA_TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        client_id: clientId,
        client_secret: clientSecret,
        grant_type: "refresh_token",
        refresh_token: session.refresh_token,
      }),
    });

    const tokens = parseTokenFields(data);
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
  const authHeaders = { Authorization: `Bearer ${accessToken}` };

  const [zones, rawActivities] = await Promise.all([
    fetchJson<unknown>(`${STRAVA_API_BASE}/athlete/zones`, { headers: authHeaders }).catch(
      (err) => {
        console.error("Failed to fetch zones:", describeError(err));
        return null;
      },
    ),
    fetchJson<StravaActivityPayload[]>(`${STRAVA_API_BASE}/athlete/activities?per_page=30`, {
      headers: authHeaders,
    }),
  ]);

  const runs = rawActivities.filter(isRunningActivity);

  // Fetch detailed data for the 5 most recent runs to get best efforts and GAP
  const detailedRuns = await Promise.all(
    runs.slice(0, 5).map(async (run) => {
      try {
        return await fetchJson<StravaActivityPayload>(`${STRAVA_API_BASE}/activities/${run.id}`, {
          headers: authHeaders,
        });
      } catch (err) {
        console.error(`Failed to fetch details for activity ${run.id}:`, describeError(err));
        return run;
      }
    }),
  );

  const activities = [...detailedRuns, ...runs.slice(5)].map(toRunSummary);
  return { activities, zones };
}
