import fs from "fs";
import os from "os";
import path from "path";
import { describe, expect, it } from "vitest";
import { createDatabase, type Session } from "./db.ts";

const sampleSession: Session = {
  athlete_id: "athlete-42",
  access_token: "access-1",
  refresh_token: "refresh-1",
  expires_at: 1_900_000_000,
};

describe("SQLite database (sessions & plans)", () => {
  it("stores, retrieves, updates, and deletes sessions", () => {
    const store = createDatabase(":memory:");
    try {
      const now = 1_700_000_000_000;
      store.sessions.set("sid-1", sampleSession, 60_000, now);

      expect(store.sessions.get("sid-1", now + 1000)).toEqual(sampleSession);

      store.sessions.updateTokens("sid-1", {
        access_token: "access-2",
        refresh_token: "refresh-2",
        expires_at: 2_000_000_000,
      });
      expect(store.sessions.get("sid-1", now + 1000)?.access_token).toBe("access-2");

      store.sessions.updateStravaData("sid-1", {
        runs: [
          {
            id: 7,
            name: "Tempo",
            distance: 8000,
            moving_time: 2400,
            start_date: "2026-11-01T07:00:00Z",
            average_speed: 3.33,
            total_elevation_gain: 50,
          },
        ],
        zones: { heart_rate: { zones: [] } },
      });

      const updated = store.sessions.get("sid-1", now + 1000);
      expect(updated?.runs).toHaveLength(1);
      expect(updated?.runs?.[0].name).toBe("Tempo");
      expect(updated?.zones).toEqual({ heart_rate: { zones: [] } });

      store.sessions.delete("sid-1");
      expect(store.sessions.get("sid-1", now + 1000)).toBeUndefined();
    } finally {
      store.close();
    }
  });

  it("expires sessions automatically and prunes expired rows", () => {
    const store = createDatabase(":memory:");
    try {
      const now = 1_700_000_000_000;
      store.sessions.set("short", sampleSession, 1000, now);
      store.sessions.set("long", sampleSession, 60_000, now);

      expect(store.sessions.get("short", now + 1000)).toBeUndefined();
      expect(store.sessions.get("long", now + 1000)?.athlete_id).toBe("athlete-42");

      store.sessions.set("expired-a", sampleSession, 500, now);
      store.sessions.set("expired-b", sampleSession, 500, now);
      const removed = store.sessions.pruneExpired(now + 1000);
      expect(removed).toBe(2);
      expect(store.sessions.get("long", now + 1000)).toBeDefined();
    } finally {
      store.close();
    }
  });

  it("persists sessions across database restarts", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pacebuddy-db-"));
    const dbFile = path.join(tmpDir, "test.db");
    try {
      const now = Date.now();
      const first = createDatabase(dbFile);
      first.sessions.set("persistent-sid", sampleSession, 60_000, now);
      first.close();

      // Reopen the same SQLite file as if the server restarted
      const second = createDatabase(dbFile);
      expect(second.sessions.get("persistent-sid", now + 1000)).toEqual(sampleSession);
      second.close();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("scopes saved plans to each athlete", () => {
    const store = createDatabase(":memory:");
    try {
      const id1 = store.plans.create("athlete-1", "5k Plan", "# Plan A");
      store.plans.create("athlete-2", "Marathon Plan", "# Plan B");

      const athlete1Plans = store.plans.listByAthlete("athlete-1");
      expect(athlete1Plans).toHaveLength(1);
      expect(athlete1Plans[0].id).toBe(Number(id1));
      expect(athlete1Plans[0].title).toBe("5k Plan");
      expect(athlete1Plans[0].plan_text).toBe("# Plan A");
      expect("athlete_id" in athlete1Plans[0]).toBe(false);
    } finally {
      store.close();
    }
  });
});
