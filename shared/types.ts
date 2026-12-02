export interface RaceDistance {
  readonly label: string;
  readonly shortLabel: string;
  readonly km: number;
}

export const RACE_DISTANCES = [
  { label: "5k", shortLabel: "5k", km: 5 },
  { label: "10k", shortLabel: "10k", km: 10 },
  { label: "Half Marathon (Semi)", shortLabel: "Half Marathon", km: 21.0975 },
  { label: "Marathon", shortLabel: "Marathon", km: 42.195 },
] as const satisfies readonly RaceDistance[];

export type RaceLength = (typeof RACE_DISTANCES)[number]["label"];

export const RACE_LENGTHS: readonly RaceLength[] = RACE_DISTANCES.map((d) => d.label);

export const MANUAL_FREQUENCIES = [
  "0 times a week (Starting from scratch)",
  "1-2 times a week",
  "3-4 times a week",
  "5+ times a week",
] as const;

export interface BestEffort {
  name: string;
  moving_time: number;
  distance: number;
}

export interface RunSummary {
  id: number;
  name: string;
  distance: number; // meters
  moving_time: number; // seconds
  start_date: string;
  average_speed: number; // m/s
  total_elevation_gain: number;
  average_heartrate?: number;
  max_heartrate?: number;
  average_grade_adjusted_pace?: number; // m/s
  best_efforts?: BestEffort[];
}

export interface ManualFitness {
  frequency: string;
  distance: string;
  time: string;
}

export interface GoalInput {
  raceDate: string;
  raceLength: string;
  sessionsPerWeek: number;
  manualFitness: ManualFitness;
}

export interface PlanInput extends GoalInput {
  timeGoal: string;
}

export interface PlanSession {
  day: string;
  type: string;
  summary: string;
  notes?: string;
}

export interface PlanWeek {
  weekNumber: number;
  label: string;
  focus?: string;
  sessions: PlanSession[];
}

export interface StructuredPlan {
  overview: string;
  weeks: PlanWeek[];
  tips: string[];
}

export interface StoredPlan {
  id: number;
  title: string;
  plan_text: string;
  created_at: string;
}

export function isStructuredPlan(value: unknown): value is StructuredPlan {
  if (typeof value !== "object" || value === null) return false;
  const obj = value as Record<string, unknown>;
  if (typeof obj.overview !== "string") return false;
  if (!Array.isArray(obj.weeks) || obj.weeks.length === 0) return false;
  if (!Array.isArray(obj.tips)) return false;

  const validWeeks = obj.weeks.every((w) => {
    if (typeof w !== "object" || w === null) return false;
    const week = w as Record<string, unknown>;
    if (typeof week.weekNumber !== "number" || typeof week.label !== "string") return false;
    if (week.focus !== undefined && typeof week.focus !== "string") return false;
    if (!Array.isArray(week.sessions)) return false;
    return week.sessions.every((s) => {
      if (typeof s !== "object" || s === null) return false;
      const sess = s as Record<string, unknown>;
      return (
        typeof sess.day === "string" &&
        typeof sess.type === "string" &&
        typeof sess.summary === "string" &&
        (sess.notes === undefined || typeof sess.notes === "string")
      );
    });
  });

  const validTips = obj.tips.every((t) => typeof t === "string");
  return validWeeks && validTips;
}

/** Parses and validates a JSON string (optionally wrapped in markdown fences) into a StructuredPlan. */
export function parseStructuredPlan(raw: string): StructuredPlan | null {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "");
  try {
    const parsed: unknown = JSON.parse(cleaned);
    return isStructuredPlan(parsed) ? parsed : null;
  } catch {
    return null;
  }
}
