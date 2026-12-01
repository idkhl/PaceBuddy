import { describe, expect, it } from "vitest";
import {
  distanceKmToRaceLength,
  formatPace,
  formatTime,
  formatTimeGoal,
  formatTimeGoalInput,
  predictRiegelTime,
} from "./running.ts";

describe("predictRiegelTime", () => {
  it("predicts 10k from a 25:00 5k using Riegel's formula", () => {
    const { estimatedTimeSecs, estimatedPaceSecs } = predictRiegelTime(25 * 60, 5, 10);
    // 1500 * 2^1.06 = 3127.44...
    expect(estimatedTimeSecs).toBeCloseTo(3127.44, 1);
    expect(estimatedPaceSecs).toBeCloseTo(312.74, 1);
  });

  it("returns the exact same time when recent and target distances are equal", () => {
    const { estimatedTimeSecs, estimatedPaceSecs } = predictRiegelTime(1800, 10, 10);
    expect(estimatedTimeSecs).toBe(1800);
    expect(estimatedPaceSecs).toBe(180);
  });

  it("returns zeroes for invalid or non-positive inputs", () => {
    expect(predictRiegelTime(0, 5, 10)).toEqual({ estimatedTimeSecs: 0, estimatedPaceSecs: 0 });
    expect(predictRiegelTime(-100, 5, 10)).toEqual({ estimatedTimeSecs: 0, estimatedPaceSecs: 0 });
    expect(predictRiegelTime(1500, 0, 10)).toEqual({ estimatedTimeSecs: 0, estimatedPaceSecs: 0 });
    expect(predictRiegelTime(1500, 5, Number.NaN)).toEqual({
      estimatedTimeSecs: 0,
      estimatedPaceSecs: 0,
    });
  });
});

describe("formatTime", () => {
  it("formats durations under an hour as M:SS", () => {
    expect(formatTime(25 * 60 + 5)).toBe("25:05");
    expect(formatTime(59)).toBe("0:59");
  });

  it("formats durations of an hour or more as H:MM:SS", () => {
    expect(formatTime(3600)).toBe("1:00:00");
    expect(formatTime(3 * 3600 + 4 * 60 + 9)).toBe("3:04:09");
  });

  it("returns --:-- for invalid or non-positive durations", () => {
    expect(formatTime(0)).toBe("--:--");
    expect(formatTime(-10)).toBe("--:--");
    expect(formatTime(Number.NaN)).toBe("--:--");
    expect(formatTime(Number.POSITIVE_INFINITY)).toBe("--:--");
  });
});

describe("formatTimeGoal", () => {
  it("always formats as zero-padded HH:MM:SS", () => {
    expect(formatTimeGoal(25 * 60)).toBe("00:25:00");
    expect(formatTimeGoal(3661.4)).toBe("01:01:01");
    expect(formatTimeGoal(3661.6)).toBe("01:01:02");
  });

  it("returns empty string for non-positive or invalid values", () => {
    expect(formatTimeGoal(0)).toBe("");
    expect(formatTimeGoal(Number.NaN)).toBe("");
  });
});

describe("formatPace", () => {
  it("converts m/s into min/km", () => {
    // 1000m / 300s = 3.3333 m/s -> 5:00/km
    expect(formatPace(1000 / 300)).toBe("5:00");
    // 1000m / 335s -> 5:35/km
    expect(formatPace(1000 / 335)).toBe("5:35");
  });

  it("returns --:-- instead of Infinity:NaN when speed is 0 or invalid", () => {
    expect(formatPace(0)).toBe("--:--");
    expect(formatPace(-3)).toBe("--:--");
    expect(formatPace(Number.NaN)).toBe("--:--");
    expect(formatPace(Number.POSITIVE_INFINITY)).toBe("--:--");
  });
});

describe("formatTimeGoalInput", () => {
  it("strips non-digits and inserts colons for HH:MM:SS", () => {
    expect(formatTimeGoalInput("004530")).toBe("00:45:30");
    expect(formatTimeGoalInput("01:23:45")).toBe("01:23:45");
    expect(formatTimeGoalInput("12a34b56c78")).toBe("12:34:56");
    expect(formatTimeGoalInput("25")).toBe("25");
    expect(formatTimeGoalInput("250")).toBe("25:0");
    expect(formatTimeGoalInput("")).toBe("");
  });
});

describe("distanceKmToRaceLength", () => {
  it("maps standard distances to their labels", () => {
    expect(distanceKmToRaceLength(5)).toBe("5k");
    expect(distanceKmToRaceLength(10)).toBe("10k");
    expect(distanceKmToRaceLength(21.0975)).toBe("Half Marathon (Semi)");
    expect(distanceKmToRaceLength(42.195)).toBe("Marathon");
  });
});
