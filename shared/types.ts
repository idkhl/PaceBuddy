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

export interface StoredPlan {
  id: number;
  title: string;
  plan_text: string;
  created_at: string;
}
