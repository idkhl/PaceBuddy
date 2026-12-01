import { isStructuredPlan, type StructuredPlan } from "../../shared/types.ts";

export interface ParsedPlan {
  overview: string;
  weekly: string;
  tips: string;
  tipsArray: string[];
}

export type ResolvedPlan =
  | { kind: "structured"; data: StructuredPlan }
  | { kind: "markdown"; data: ParsedPlan; raw: string };

function extractSection(plan: string, regex: RegExp): string {
  const match = plan.match(regex);
  return match ? match[1].trim() : "";
}

/** Splits a legacy Markdown plan into Overview, Plan, and Tips sections. */
export function parsePlanSections(plan: string): ParsedPlan {
  if (!plan) {
    return { overview: "", weekly: "", tips: "", tipsArray: [] };
  }

  const overview = extractSection(plan, /(?:#+\s*Overview\s*[\r\n]+)([\s\S]*?)(?=\n#+\s*(?:Plan|Tips)|$)/i);
  const weekly = extractSection(plan, /(?:#+\s*Plan\s*[\r\n]+)([\s\S]*?)(?=\n#+\s*(?:Overview|Tips)|$)/i);
  const tips = extractSection(plan, /(?:#+\s*Tips\s*[\r\n]+)([\s\S]*?)(?=\n#+\s*(?:Overview|Plan)|$)/i);

  const tipsArray = tips
    ? tips
        .split("\n")
        .map((t) => t.trim())
        .filter((t) => t.startsWith("-") || t.startsWith("*"))
        .map((t) => t.replace(/^[-*]\s*/, ""))
    : [];

  if (!overview && !weekly && !tips) {
    // Fallback if the LLM didn't follow the requested heading structure
    return { overview: "", weekly: plan, tips: "", tipsArray: [] };
  }

  return { overview, weekly, tips, tipsArray };
}

/** Resolves a stored `plan_text` (either new StructuredPlan JSON or legacy Markdown). */
export function parseStoredPlan(raw: string): ResolvedPlan {
  const trimmed = raw.trim();
  if (trimmed.startsWith("{")) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (isStructuredPlan(parsed)) {
        return { kind: "structured", data: parsed };
      }
    } catch {
      // Fall through to legacy Markdown parsing
    }
  }
  return { kind: "markdown", data: parsePlanSections(raw), raw };
}
