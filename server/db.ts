import Database from "better-sqlite3";
import type { RunSummary } from "./plan.ts";

export interface Session {
  access_token: string;
  refresh_token: string;
  expires_at: number;
  athlete_id: string;
  // Last activities fetched from Strava, reused to build the Gemini prompts.
  runs?: RunSummary[];
  zones?: unknown;
}

export interface StoredPlan {
  id: number;
  title: string;
  plan_text: string;
  created_at: string;
}

interface SessionRow {
  id: string;
  athlete_id: string;
  access_token: string;
  refresh_token: string;
  expires_at: number;
  runs_json: string | null;
  zones_json: string | null;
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

export function createDatabase(dbPath: string) {
  const db = new Database(dbPath);
  if (dbPath !== ":memory:") {
    db.pragma("journal_mode = WAL");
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
      created_at INTEGER NOT NULL,
      session_expires_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(session_expires_at);
  `);

  const selectSession = db.prepare<[string], SessionRow>(
    `SELECT id, athlete_id, access_token, refresh_token, expires_at, runs_json, zones_json, session_expires_at
     FROM sessions WHERE id = ?`,
  );
  const upsertSession = db.prepare(`
    INSERT INTO sessions (id, athlete_id, access_token, refresh_token, expires_at, runs_json, zones_json, created_at, session_expires_at)
    VALUES (@id, @athlete_id, @access_token, @refresh_token, @expires_at, @runs_json, @zones_json, @created_at, @session_expires_at)
    ON CONFLICT(id) DO UPDATE SET
      athlete_id = excluded.athlete_id,
      access_token = excluded.access_token,
      refresh_token = excluded.refresh_token,
      expires_at = excluded.expires_at,
      runs_json = excluded.runs_json,
      zones_json = excluded.zones_json,
      session_expires_at = excluded.session_expires_at
  `);
  const updateSessionTokens = db.prepare(`
    UPDATE sessions
    SET access_token = @access_token, refresh_token = @refresh_token, expires_at = @expires_at
    WHERE id = @id
  `);
  const updateSessionStrava = db.prepare(`
    UPDATE sessions
    SET runs_json = @runs_json, zones_json = @zones_json
    WHERE id = @id
  `);
  const deleteSession = db.prepare(`DELETE FROM sessions WHERE id = ?`);
  const deleteExpiredSessions = db.prepare(`DELETE FROM sessions WHERE session_expires_at <= ?`);

  const selectPlans = db.prepare<[string], StoredPlan>(
    `SELECT id, title, plan_text, created_at FROM plans WHERE athlete_id = ? ORDER BY created_at DESC`,
  );
  const insertPlan = db.prepare(
    `INSERT INTO plans (athlete_id, title, plan_text) VALUES (?, ?, ?)`,
  );

  const sessions = {
    get(sessionId: string, now = Date.now()): Session | undefined {
      const row = selectSession.get(sessionId);
      if (!row) return undefined;
      if (row.session_expires_at <= now) {
        deleteSession.run(sessionId);
        return undefined;
      }
      return {
        athlete_id: row.athlete_id,
        access_token: row.access_token,
        refresh_token: row.refresh_token,
        expires_at: row.expires_at,
        runs: safeJsonParse<RunSummary[]>(row.runs_json),
        zones: safeJsonParse<unknown>(row.zones_json),
      };
    },

    set(sessionId: string, session: Session, ttlMs: number, now = Date.now()): void {
      upsertSession.run({
        id: sessionId,
        athlete_id: session.athlete_id,
        access_token: session.access_token,
        refresh_token: session.refresh_token,
        expires_at: session.expires_at,
        runs_json: session.runs ? JSON.stringify(session.runs) : null,
        zones_json: session.zones !== undefined ? JSON.stringify(session.zones) : null,
        created_at: now,
        session_expires_at: now + ttlMs,
      });
    },

    updateTokens(
      sessionId: string,
      tokens: { access_token: string; refresh_token: string; expires_at: number },
    ): void {
      updateSessionTokens.run({ id: sessionId, ...tokens });
    },

    updateStravaData(sessionId: string, data: { runs: RunSummary[]; zones: unknown }): void {
      updateSessionStrava.run({
        id: sessionId,
        runs_json: JSON.stringify(data.runs),
        zones_json: data.zones !== undefined ? JSON.stringify(data.zones) : null,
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

    create(athleteId: string, title: string, planText: string): number | bigint {
      return insertPlan.run(athleteId, title, planText).lastInsertRowid;
    },
  };

  return {
    db,
    sessions,
    plans,
    close: () => db.close(),
  };
}
