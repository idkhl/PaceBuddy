import { format } from "date-fns";

// --- Shared types (mirror of what /api/strava/activities returns) ---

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
  best_efforts?: { name: string; moving_time: number; distance: number }[];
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

export const RACE_LENGTHS = ["5k", "10k", "Half Marathon (Semi)", "Marathon"] as const;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export const TIME_RE = /^\d{1,2}:\d{2}(:\d{2})?$/;

// --- Input validation (never trust the client: values end up in the LLM prompt) ---

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const cleanString = (value: unknown, maxLength: number): string =>
  typeof value === "string" ? value.replace(/[\r\n]+/g, " ").trim().slice(0, maxLength) : "";

export function parseGoalInput(body: unknown): { value?: GoalInput; error?: string } {
  const data = isRecord(body) ? body : {};
  const raceDate = cleanString(data.raceDate, 10);
  if (!DATE_RE.test(raceDate) || Number.isNaN(Date.parse(raceDate))) {
    return { error: "Invalid race date" };
  }

  const raceLength = cleanString(data.raceLength, 40);
  if (!(RACE_LENGTHS as readonly string[]).includes(raceLength)) {
    return { error: "Invalid race length" };
  }

  const sessionsPerWeek = Number(data.sessionsPerWeek);
  if (!Number.isInteger(sessionsPerWeek) || sessionsPerWeek < 1 || sessionsPerWeek > 7) {
    return { error: "Sessions per week must be between 1 and 7" };
  }

  const manual = isRecord(data.manualFitness) ? data.manualFitness : {};
  return {
    value: {
      raceDate,
      raceLength,
      sessionsPerWeek,
      manualFitness: {
        frequency: cleanString(manual.frequency, 60),
        distance: cleanString(manual.distance, 10),
        time: cleanString(manual.time, 10),
      },
    },
  };
}

export function parsePlanInput(body: unknown): { value?: PlanInput; error?: string } {
  const goal = parseGoalInput(body);
  if (!goal.value) return { error: goal.error };

  const data = isRecord(body) ? body : {};
  const timeGoal = cleanString(data.timeGoal, 8);
  if (!TIME_RE.test(timeGoal)) {
    return { error: "Invalid time goal (expected MM:SS or HH:MM:SS)" };
  }
  return { value: { ...goal.value, timeGoal } };
}

// --- Prompt helpers ---

const formatPace = (metersPerSecond: number) => {
  if (!metersPerSecond || !Number.isFinite(metersPerSecond)) return null;
  const secsPerKm = 1000 / metersPerSecond;
  const min = Math.floor(secsPerKm / 60);
  const sec = Math.floor(secsPerKm % 60);
  return `${min}:${String(sec).padStart(2, "0")}/km`;
};

// Activity names are user-controlled: strip line breaks and cap length to limit prompt injection.
const safeName = (name: string) => cleanString(name, 80);

function summarizeRuns(runs: RunSummary[], detailed: boolean): string {
  return runs
    .map((a) => {
      let summary = `- ${format(new Date(a.start_date), "MMM d, yyyy")}: "${safeName(a.name)}" - ${(a.distance / 1000).toFixed(2)}km in ${Math.round(a.moving_time / 60)} mins`;
      if (a.average_heartrate) summary += ` (Avg HR: ${a.average_heartrate} bpm)`;
      if (!detailed) return summary;

      const gap = a.average_grade_adjusted_pace ? formatPace(a.average_grade_adjusted_pace) : null;
      if (gap) summary += ` (GAP: ${gap})`;
      if (a.best_efforts && a.best_efforts.length > 0) {
        const bests = a.best_efforts
          .map((be) => `${be.name}: ${Math.floor(be.moving_time / 60)}m ${be.moving_time % 60}s`)
          .join(", ");
        summary += `\n  Best Efforts: ${bests}`;
      }
      return summary;
    })
    .join("\n");
}

const describeManualFitness = (m: ManualFitness) => ({
  frequency: m.frequency || "Not specified",
  distance: m.distance ? `${m.distance} km` : "Not specified",
  time: m.time || "Not specified",
});

const today = () => format(new Date(), "MMM d, yyyy");

export function buildPlanPrompt(input: PlanInput, runs: RunSummary[], zones: unknown): string {
  const { raceDate, raceLength, timeGoal, sessionsPerWeek } = input;

  let fitnessContext: string;
  if (runs.length > 0) {
    const zonesSummary = zones ? JSON.stringify(zones, null, 2) : "";
    fitnessContext = `Here is a summary of their recent running activities from Strava:
${summarizeRuns(runs, true)}

${zonesSummary ? `Here are their training zones from Strava (in JSON format, pace zones may be in seconds per meter or meters per second):\n${zonesSummary}` : ""}`;
  } else {
    const m = describeManualFitness(input.manualFitness);
    fitnessContext = `The user has no recent running data on Strava. Here is their self-reported current fitness:
- Current running frequency: ${m.frequency}
- Longest recent distance: ${m.distance}
- Time for that distance: ${m.time}

Please use this self-reported data to estimate their current fitness and baseline pace.`;
  }

  return `
You are an expert running coach for beginners. Your name is PaceBuddy.
Today's date is: ${today()}.

The user wants a personalized running plan based on the following specific goal parameters:

- Race Date: ${raceDate}
- Race Length: ${raceLength}
- Time Goal: ${timeGoal}
- Sessions per week: ${sessionsPerWeek}

${fitnessContext}

Based on their recent activity level (or self-reported fitness), their goal, and their training zones (if available), create a realistic, safe, and motivating training plan.

CRITICAL REQUIREMENTS FOR THE PLAN:
Format the plan clearly using Markdown, strictly divided into the following three sections:

# Overview
A very concise, punchy analysis (max 3 sentences) of their current fitness and the primary strategy to achieve their goal. No fluff, straight to the point.

# Plan
A week-by-week calendar planning from today until the Race Date (${raceDate}). 
- EXACTLY ${sessionsPerWeek} running sessions per week. Do not schedule more or fewer runs than this.
- Use these specific training session types: Easy runs, Long runs, Interval runs, and Tempo runs.
- You MUST specify the target pace for Interval runs and Tempo runs (use their Strava pace zones or GAP if available, otherwise estimate based on their time goal and current fitness).
- DO NOT USE MARKDOWN TABLES. Use a clear, nested bulleted list format. Example:
   ### Week 1 (Date)
   - **Session 1 (Easy):** 30m @ 8:00/km
   - **Session 2 (Interval):** 6x400m @ 4:50/km (90s rest)
   - **Session 3 (Long):** 6km @ 8:15/km

# Tips
Concise, actionable tips for injury prevention and recovery tailored to their specific goal. 
- You MUST provide these as a simple bulleted list.
- Each tip MUST be exactly one concise sentence.
- Provide between 5 and 8 tips.
`;
}

export function buildSuggestTimePrompt(input: GoalInput, runs: RunSummary[]): string {
  const { raceDate, raceLength, sessionsPerWeek } = input;

  let fitnessContext: string;
  if (runs.length > 0) {
    fitnessContext = `Recent Strava runs:\n${summarizeRuns(runs, false)}`;
  } else {
    const m = describeManualFitness(input.manualFitness);
    fitnessContext = `Self-reported fitness:\n- Frequency: ${m.frequency}\n- Longest dist: ${m.distance}\n- Time: ${m.time}`;
  }

  return `You are an expert running coach.
A runner wants to run a ${raceLength} on ${raceDate}. Today is ${today()}.
They will train ${sessionsPerWeek} times per week.

Runner's Profile:
${fitnessContext}

Calculate a realistic but challenging target finish time for this ${raceLength} race.
Reply ONLY with the suggested time in HH:MM:SS format (e.g., "00:45:30" or "01:45:00"). Do not add any extra text, explanation, or markdown formatting.`;
}
