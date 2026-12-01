import { RACE_DISTANCES } from "../../shared/types.ts";

export interface RiegelPrediction {
  estimatedTimeSecs: number;
  estimatedPaceSecs: number;
}

const RIEGEL_EXPONENT = 1.06;

/** Predicts finish time and pace/km using Riegel's formula: T2 = T1 * (D2 / D1)^1.06. */
export function predictRiegelTime(
  recentTimeSecs: number,
  recentDistKm: number,
  targetDistKm: number,
): RiegelPrediction {
  if (
    !Number.isFinite(recentTimeSecs) ||
    !Number.isFinite(recentDistKm) ||
    !Number.isFinite(targetDistKm) ||
    recentTimeSecs <= 0 ||
    recentDistKm <= 0 ||
    targetDistKm <= 0
  ) {
    return { estimatedTimeSecs: 0, estimatedPaceSecs: 0 };
  }

  const estimatedTimeSecs = recentTimeSecs * Math.pow(targetDistKm / recentDistKm, RIEGEL_EXPONENT);
  return {
    estimatedTimeSecs,
    estimatedPaceSecs: estimatedTimeSecs / targetDistKm,
  };
}

/** Formats seconds for display as `M:SS` or `H:MM:SS` (returns `--:--` for invalid/non-positive values). */
export function formatTime(totalSecs: number): string {
  if (!Number.isFinite(totalSecs) || totalSecs <= 0) return "--:--";
  const rounded = Math.floor(totalSecs);
  const h = Math.floor(rounded / 3600);
  const m = Math.floor((rounded % 3600) / 60);
  const s = rounded % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return `${m}:${String(s).padStart(2, "0")}`;
}

/** Formats seconds as `HH:MM:SS` so it matches the Time Goal input mask. */
export function formatTimeGoal(totalSecs: number): string {
  if (!Number.isFinite(totalSecs) || totalSecs <= 0) return "";
  const total = Math.round(totalSecs);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(Math.floor(total / 3600))}:${pad(Math.floor((total % 3600) / 60))}:${pad(total % 60)}`;
}

/** Formats a speed in m/s as `M:SS` per km (returns `--:--` when speed is 0 or invalid). */
export function formatPace(metersPerSecond: number): string {
  if (!Number.isFinite(metersPerSecond) || metersPerSecond <= 0) return "--:--";
  const secsPerKm = 1000 / metersPerSecond;
  const min = Math.floor(secsPerKm / 60);
  const sec = Math.floor(secsPerKm % 60);
  return `${min}:${String(sec).padStart(2, "0")}`;
}

/** Masks arbitrary text input into `HH:MM:SS` (up to 6 digits). */
export function formatTimeGoalInput(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  let formatted = "";
  if (digits.length > 0) formatted += digits.substring(0, 2);
  if (digits.length > 2) formatted += ":" + digits.substring(2, 4);
  if (digits.length > 4) formatted += ":" + digits.substring(4, 6);
  return formatted;
}

export function distanceKmToRaceLength(km: number): string {
  return RACE_DISTANCES.find((d) => d.km === km)?.label ?? RACE_DISTANCES[0].label;
}
