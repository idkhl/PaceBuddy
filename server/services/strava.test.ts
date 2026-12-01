import { describe, expect, it } from "vitest";
import { isRunningActivity, toRunSummary, type StravaActivityPayload } from "./strava.ts";

describe("isRunningActivity", () => {
  it("accepts Run, TrailRun, and VirtualRun sport_types", () => {
    expect(isRunningActivity({ type: "Run", sport_type: "Run" })).toBe(true);
    expect(isRunningActivity({ type: "Run", sport_type: "TrailRun" })).toBe(true);
    expect(isRunningActivity({ type: "VirtualRun", sport_type: "VirtualRun" })).toBe(true);
  });

  it("rejects non-running sport_types", () => {
    expect(isRunningActivity({ type: "Ride", sport_type: "Ride" })).toBe(false);
    expect(isRunningActivity({ type: "Swim", sport_type: "Swim" })).toBe(false);
    expect(isRunningActivity({ type: "Walk", sport_type: "Walk" })).toBe(false);
  });

  it("falls back to legacy type when sport_type is absent", () => {
    expect(isRunningActivity({ type: "Run" })).toBe(true);
    expect(isRunningActivity({ type: "Ride" })).toBe(false);
  });
});

describe("toRunSummary", () => {
  it("strips extra Strava fields and keeps normalized run summary", () => {
    const payload: StravaActivityPayload & { extra_field: string } = {
      id: 123,
      name: "Lunch Trail",
      type: "Run",
      sport_type: "TrailRun",
      distance: 10500,
      moving_time: 3300,
      start_date: "2026-11-15T12:00:00Z",
      average_speed: 3.18,
      total_elevation_gain: 210,
      average_heartrate: 162,
      best_efforts: [{ name: "5k", moving_time: 1500, distance: 5000 }],
      extra_field: "should not be copied",
    };

    const summary = toRunSummary(payload);
    expect(summary).toEqual({
      id: 123,
      name: "Lunch Trail",
      distance: 10500,
      moving_time: 3300,
      start_date: "2026-11-15T12:00:00Z",
      average_speed: 3.18,
      total_elevation_gain: 210,
      average_heartrate: 162,
      max_heartrate: undefined,
      average_grade_adjusted_pace: undefined,
      best_efforts: [{ name: "5k", moving_time: 1500, distance: 5000 }],
    });
    expect("extra_field" in summary).toBe(false);
  });
});
