import { describe, expect, it } from "vitest";
import { parsePlanSections } from "./planParser.ts";

describe("parsePlanSections", () => {
  it("returns empty sections for an empty plan", () => {
    expect(parsePlanSections("")).toEqual({
      overview: "",
      weekly: "",
      tips: "",
      tipsArray: [],
    });
  });

  it("extracts Overview, Plan, and bulleted Tips sections", () => {
    const markdown = `# Overview
You have a solid aerobic base. Focus on consistency.

# Plan
### Week 1
- **Session 1 (Easy):** 30m @ 6:30/km
- **Session 2 (Long):** 8km @ 6:45/km

# Tips
- Hydrate before every run.
* Sleep at least 7 hours.
Not a bullet line
- Warm up with dynamic stretches.`;

    const parsed = parsePlanSections(markdown);
    expect(parsed.overview).toBe("You have a solid aerobic base. Focus on consistency.");
    expect(parsed.weekly).toContain("### Week 1");
    expect(parsed.weekly).toContain("Session 2 (Long)");
    expect(parsed.tipsArray).toEqual([
      "Hydrate before every run.",
      "Sleep at least 7 hours.",
      "Warm up with dynamic stretches.",
    ]);
  });

  it("handles CRLF line endings and different heading levels", () => {
    const markdown = "## overview\r\nShort summary.\r\n\r\n## PLAN\r\nWeek 1 details\r\n\r\n### tips\r\n- Stretch daily.";
    const parsed = parsePlanSections(markdown);
    expect(parsed.overview).toBe("Short summary.");
    expect(parsed.weekly).toBe("Week 1 details");
    expect(parsed.tipsArray).toEqual(["Stretch daily."]);
  });

  it("falls back to returning the full text in weekly when headings are missing", () => {
    const raw = "Just a plain text plan without expected headings.";
    expect(parsePlanSections(raw)).toEqual({
      overview: "",
      weekly: raw,
      tips: "",
      tipsArray: [],
    });
  });
});
