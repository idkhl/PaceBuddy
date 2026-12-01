export interface ParsedPlan {
  overview: string;
  weekly: string;
  tips: string;
  tipsArray: string[];
}

function extractSection(plan: string, regex: RegExp): string {
  const match = plan.match(regex);
  return match ? match[1].trim() : "";
}

/** Splits the Markdown plan returned by Gemini into Overview, Plan, and Tips sections. */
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
