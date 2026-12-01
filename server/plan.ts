import { format } from "date-fns";
import {
  isStructuredPlan,
  RACE_LENGTHS,
  type GoalInput,
  type ManualFitness,
  type PlanInput,
  type RunSummary,
  type StructuredPlan,
} from "../shared/types.ts";

export {
  RACE_LENGTHS,
  type GoalInput,
  type ManualFitness,
  type PlanInput,
  type RunSummary,
  type StructuredPlan,
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export const TIME_RE = /^\d{1,2}:\d{2}(:\d{2})?$/;

// --- Input validation (never trust the client: values end up in the LLM prompt) ---

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const cleanString = (value: unknown, maxLength: number): string =>
  typeof value === "string" ? value.replace(/[\r\n]+/g, " ").trim().slice(0, maxLength) : "";

export function parseGoalInput(
  body: unknown,
  todayIso = format(new Date(), "yyyy-MM-dd"),
): { value?: GoalInput; error?: string } {
  const data = isRecord(body) ? body : {};
  const raceDate = cleanString(data.raceDate, 10);
  if (!DATE_RE.test(raceDate) || Number.isNaN(Date.parse(raceDate))) {
    return { error: "Invalid race date" };
  }
  if (raceDate < todayIso) {
    return { error: "Race date cannot be in the past" };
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

export function parsePlanInput(
  body: unknown,
  todayIso = format(new Date(), "yyyy-MM-dd"),
): { value?: PlanInput; error?: string } {
  const goal = parseGoalInput(body, todayIso);
  if (!goal.value) return { error: goal.error };

  const data = isRecord(body) ? body : {};
  const timeGoal = cleanString(data.timeGoal, 8);
  if (!TIME_RE.test(timeGoal)) {
    return { error: "Invalid time goal (expected MM:SS or HH:MM:SS)" };
  }
  return { value: { ...goal.value, timeGoal } };
}

/** Parses and validates a JSON string produced by Gemini into a StructuredPlan. */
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

  return `You are an expert running coach for beginners. Your name is PaceBuddy.
Today's date is: ${today()}.

The user wants a personalized running plan based on the following specific goal parameters:

- Race Date: ${raceDate}
- Race Length: ${raceLength}
- Time Goal: ${timeGoal}
- Sessions per week: ${sessionsPerWeek}

${fitnessContext}

Based on their recent activity level (or self-reported fitness), their goal, and their training zones (if available), create a realistic, safe, and motivating training plan returned as JSON.

CRITICAL REQUIREMENTS:
1. "overview": A very concise, punchy analysis (max 3 sentences) of their current fitness and the primary strategy to achieve their goal. No fluff.
2. "weeks": Week-by-week calendar from today until the Race Date (${raceDate}).
   - Each week MUST contain EXACTLY ${sessionsPerWeek} running sessions. Do not schedule more or fewer runs.
   - Each session "type" MUST be one of: "Easy", "Long", "Interval", "Tempo".
   - Each session "day" should be a short label like "Session 1", "Session 2", or a weekday.
   - Each session "summary" MUST be concise and include target pace for Interval and Tempo runs (e.g. "30m @ 6:30/km", "6x400m @ 4:50/km (90s rest)", "8km @ 6:45/km"). Use their Strava pace zones or GAP if available, otherwise estimate from their time goal and fitness.
   - Optional "notes": short coaching cue if helpful.
   - Optional "focus": short theme for the week (e.g. "Aerobic Base", "Speed Build", "Race Week Taper").
3. "tips": Between 5 and 8 concise, actionable injury-prevention and recovery tips tailored to their goal. Each tip MUST be exactly one concise sentence.`;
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
