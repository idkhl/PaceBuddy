import Database from "better-sqlite3";
import type { RunSummary, StoredPlan } from "../shared/types.ts";
import { createSecretCipher } from "./crypto.ts";

export interface Session {
  access_token: string;
  refresh_token: string;
  expires_at: number;
  athlete_id: string;
  // Last activities fetched from Strava, reused to build the Gemini prompts & cache responses.
  runs?: RunSummary[];
  zones?: unknown;
  strava_fetched_at?: number;
}

interface SessionRow {
  id: string;
  athlete_id: string;
  access_token: string;
  refresh_token: string;
  expires_at: number;
  runs_json: string | null;
  zones_json: string | null;
  strava_fetched_at: number | null;
  session_expires_at: number;
}

function safeJsonParse<T>(raw: string | null): T | undefined {
  if (!raw) return undefined;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return undefined;
  }
}

export function createDatabase(dbPath: string, options?: { secret?: string }) {
  const cipher = createSecretCipher(options?.secret);
  const db = new Database(dbPath);
  if (dbPath !== ":memory:") {
    db.pragma("journal_mode = WAL");
    db.pragma("busy_timeout = 5000");
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS plans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      athlete_id TEXT NOT NULL,
      title TEXT NOT NULL,
      plan_text TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_plans_athlete ON plans(athlete_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      athlete_id TEXT NOT NULL,
      access_token TEXT NOT NULL,
      refresh_token TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      runs_json TEXT,
      zones_json TEXT,
      strava_fetched_at INTEGER,
      created_at INTEGER NOT NULL,
      session_expires_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(session_expires_at);
  `);

  // Safe migration for databases created before strava_fetched_at was added
  const sessionCols = db.prepare(`PRAGMA table_info(sessions)`).all() as { name: string }[];
  if (!sessionCols.some((c) => c.name === "strava_fetched_at")) {
    db.exec(`ALTER TABLE sessions ADD COLUMN strava_fetched_at INTEGER`);
  }

  const selectSession = db.prepare<[string], SessionRow>(
    `SELECT id, athlete_id, access_token, refresh_token, expires_at, runs_json, zones_json, strava_fetched_at, session_expires_at
     FROM sessions WHERE id = ?`,
  );
  const upsertSession = db.prepare(`
    INSERT INTO sessions (id, athlete_id, access_token, refresh_token, expires_at, runs_json, zones_json, strava_fetched_at, created_at, session_expires_at)
    VALUES (@id, @athlete_id, @access_token, @refresh_token, @expires_at, @runs_json, @zones_json, @strava_fetched_at, @created_at, @session_expires_at)
    ON CONFLICT(id) DO UPDATE SET
      athlete_id = excluded.athlete_id,
      access_token = excluded.access_token,
      refresh_token = excluded.refresh_token,
      expires_at = excluded.expires_at,
      runs_json = excluded.runs_json,
      zones_json = excluded.zones_json,
      strava_fetched_at = excluded.strava_fetched_at,
      session_expires_at = excluded.session_expires_at
  `);
  const updateSessionTokens = db.prepare(`
    UPDATE sessions
    SET access_token = @access_token, refresh_token = @refresh_token, expires_at = @expires_at
    WHERE id = @id
  `);
  const updateSessionStrava = db.prepare(`
    UPDATE sessions
    SET runs_json = @runs_json, zones_json = @zones_json, strava_fetched_at = @strava_fetched_at
    WHERE id = @id
  `);
  const deleteSession = db.prepare(`DELETE FROM sessions WHERE id = ?`);
  const deleteExpiredSessions = db.prepare(`DELETE FROM sessions WHERE session_expires_at <= ?`);

  const selectPlans = db.prepare<[string], StoredPlan>(
    `SELECT id, title, plan_text, created_at FROM plans WHERE athlete_id = ? ORDER BY created_at DESC, id DESC`,
  );
  const countPlans = db.prepare<[string], { count: number }>(
    `SELECT COUNT(*) AS count FROM plans WHERE athlete_id = ?`,
  );
  const insertPlan = db.prepare(
    `INSERT INTO plans (athlete_id, title, plan_text) VALUES (?, ?, ?)`,
  );
  const deletePlanStmt = db.prepare(`DELETE FROM plans WHERE id = ? AND athlete_id = ?`);
  const renamePlanStmt = db.prepare(
    `UPDATE plans SET title = ? WHERE id = ? AND athlete_id = ?`,
  );

  const sessions = {
    get(sessionId: string, now = Date.now()): Session | undefined {
      const row = selectSession.get(sessionId);
      if (!row) return undefined;
      if (row.session_expires_at <= now) {
        deleteSession.run(sessionId);
        return undefined;
      }
      const accessToken = cipher.decrypt(row.access_token);
      const refreshToken = cipher.decrypt(row.refresh_token);
      if (!accessToken || !refreshToken) {
        deleteSession.run(sessionId);
        return undefined;
      }
      return {
        athlete_id: row.athlete_id,
        access_token: accessToken,
        refresh_token: refreshToken,
        expires_at: row.expires_at,
        runs: safeJsonParse<RunSummary[]>(row.runs_json),
        zones: safeJsonParse<unknown>(row.zones_json),
        strava_fetched_at: row.strava_fetched_at ?? undefined,
      };
    },

    set(sessionId: string, session: Session, ttlMs: number, now = Date.now()): void {
      upsertSession.run({
        id: sessionId,
        athlete_id: session.athlete_id,
        access_token: cipher.encrypt(session.access_token),
        refresh_token: cipher.encrypt(session.refresh_token),
        expires_at: session.expires_at,
        runs_json: session.runs ? JSON.stringify(session.runs) : null,
        zones_json: session.zones !== undefined ? JSON.stringify(session.zones) : null,
        strava_fetched_at: session.strava_fetched_at ?? null,
        created_at: now,
        session_expires_at: now + ttlMs,
      });
    },

    updateTokens(
      sessionId: string,
      tokens: { access_token: string; refresh_token: string; expires_at: number },
    ): void {
      updateSessionTokens.run({
        id: sessionId,
        access_token: cipher.encrypt(tokens.access_token),
        refresh_token: cipher.encrypt(tokens.refresh_token),
        expires_at: tokens.expires_at,
      });
    },

    updateStravaData(
      sessionId: string,
      data: { runs: RunSummary[]; zones: unknown; fetchedAt?: number },
    ): void {
      updateSessionStrava.run({
        id: sessionId,
        runs_json: JSON.stringify(data.runs),
        zones_json: data.zones !== undefined ? JSON.stringify(data.zones) : null,
        strava_fetched_at: data.fetchedAt ?? Date.now(),
      });
    },

    delete(sessionId: string): void {
      deleteSession.run(sessionId);
    },

    pruneExpired(now = Date.now()): number {
      return deleteExpiredSessions.run(now).changes;
    },
  };

  const plans = {
    listByAthlete(athleteId: string): StoredPlan[] {
      return selectPlans.all(athleteId);
    },

    countByAthlete(athleteId: string): number {
      return countPlans.get(athleteId)?.count ?? 0;
    },

    create(athleteId: string, title: string, planText: string): number {
      return Number(insertPlan.run(athleteId, title, planText).lastInsertRowid);
    },

    delete(id: number, athleteId: string): boolean {
      return deletePlanStmt.run(id, athleteId).changes > 0;
    },

    rename(id: number, athleteId: string, title: string): boolean {
      return renamePlanStmt.run(title, id, athleteId).changes > 0;
    },
  };

  return {
    db,
    sessions,
    plans,
    close: () => db.close(),
  };
}
