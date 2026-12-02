import {
  MANUAL_FREQUENCIES,
  parseStructuredPlan,
  RACE_LENGTHS,
  type GoalInput,
  type ManualFitness,
  type PlanInput,
  type RunSummary,
  type StructuredPlan,
} from "../shared/types.ts";

export { parseStructuredPlan };

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_PARTS_RE = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/;
const DISTANCE_RE = /^\d{1,4}(?:\.\d{1,2})?$/;

const LONG_DATE_FORMATTER = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
});

function formatTodayIso(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function isValidIsoDate(value: string): boolean {
  const match = DATE_RE.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

/** Validates MM:SS or HH:MM:SS (with minutes/seconds < 60 and non-zero total) and normalizes to HH:MM:SS. */
export function normalizeTimeGoal(raw: string): string | null {
  const match = TIME_PARTS_RE.exec(raw.trim());
  if (!match) return null;

  const hasHours = match[3] !== undefined;
  const hours = hasHours ? Number(match[1]) : 0;
  const minutes = hasHours ? Number(match[2]) : Number(match[1]);
  const seconds = hasHours ? Number(match[3]) : Number(match[2]);

  if (minutes >= 60 || seconds >= 60) return null;
  if (hours === 0 && minutes === 0 && seconds === 0) return null;

  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
}

// --- Input validation (never trust the client: values end up in the LLM prompt) ---

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const cleanString = (value: unknown, maxLength: number): string =>
  typeof value === "string" ? value.replace(/[\r\n]+/g, " ").trim().slice(0, maxLength) : "";

export function parseGoalInput(
  body: unknown,
  todayIso = formatTodayIso(),
): { value?: GoalInput; error?: string } {
  const data = isRecord(body) ? body : {};
  const raceDate = cleanString(data.raceDate, 10);
  if (!isValidIsoDate(raceDate)) {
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
  const rawFrequency = cleanString(manual.frequency, 60);
  const rawDistance = cleanString(manual.distance, 10);
  const rawTime = cleanString(manual.time, 10);

  return {
    value: {
      raceDate,
      raceLength,
      sessionsPerWeek,
      manualFitness: {
        frequency: (MANUAL_FREQUENCIES as readonly string[]).includes(rawFrequency)
          ? rawFrequency
          : "",
        distance: DISTANCE_RE.test(rawDistance) && Number(rawDistance) > 0 ? rawDistance : "",
        time: normalizeTimeGoal(rawTime) ? rawTime : "",
      },
    },
  };
}

export function parsePlanInput(
  body: unknown,
  todayIso = formatTodayIso(),
): { value?: PlanInput; error?: string } {
  const goal = parseGoalInput(body, todayIso);
  if (!goal.value) return { error: goal.error };

  const data = isRecord(body) ? body : {};
  const rawTimeGoal = cleanString(data.timeGoal, 8);
  const normalized = normalizeTimeGoal(rawTimeGoal);
  if (!normalized) {
    return { error: "Invalid time goal (expected MM:SS or HH:MM:SS)" };
  }
  return { value: { ...goal.value, timeGoal: normalized } };
}

// --- Prompt helpers ---

const formatPace = (metersPerSecond: number) => {
  if (!metersPerSecond || !Number.isFinite(metersPerSecond) || metersPerSecond <= 0) return null;
  const secsPerKm = 1000 / metersPerSecond;
  const min = Math.floor(secsPerKm / 60);
  const sec = Math.floor(secsPerKm % 60);
  return `${min}:${String(sec).padStart(2, "0")}/km`;
};

function formatDateSafe(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "Unknown date" : LONG_DATE_FORMATTER.format(date);
}

// Activity names are user-controlled: strip line breaks and cap length to limit prompt injection.
const safeName = (name: string) => cleanString(name, 80);

function summarizeRuns(runs: RunSummary[], detailed: boolean): string {
  return runs
    .map((a) => {
      let summary = `- ${formatDateSafe(a.start_date)}: "${safeName(a.name)}" - ${(a.distance / 1000).toFixed(2)}km in ${Math.round(a.moving_time / 60)} mins`;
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

const today = () => LONG_DATE_FORMATTER.format(new Date());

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

export type { GoalInput, ManualFitness, PlanInput, RunSummary, StructuredPlan };
