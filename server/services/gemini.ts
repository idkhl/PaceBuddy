import { GoogleGenAI, Type, type Schema } from "@google/genai";
import type { StructuredPlan } from "../../shared/types.ts";
import { GEMINI_MODEL } from "../config.ts";
import { parseStructuredPlan } from "../plan.ts";

// Gemini client lives on the server only: the API key must never reach the browser.
let cachedAi: GoogleGenAI | null = null;
function getAiClient(): GoogleGenAI {
  if (cachedAi) return cachedAi;
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY not configured");
  cachedAi = new GoogleGenAI({ apiKey });
  return cachedAi;
}

const PLAN_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    overview: { type: Type.STRING },
    weeks: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          weekNumber: { type: Type.INTEGER },
          label: { type: Type.STRING },
          focus: { type: Type.STRING },
          sessions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                day: { type: Type.STRING },
                type: { type: Type.STRING },
                summary: { type: Type.STRING },
                notes: { type: Type.STRING },
              },
              required: ["day", "type", "summary"],
            },
          },
        },
        required: ["weekNumber", "label", "sessions"],
      },
    },
    tips: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
  },
  required: ["overview", "weeks", "tips"],
};

export interface PlanStreamProgress {
  receivedChars: number;
  weeksDetected: number;
}

export async function generateText(prompt: string): Promise<string> {
  const ai = getAiClient();
  const response = await ai.models.generateContent({ model: GEMINI_MODEL, contents: prompt });
  return response.text?.trim() ?? "";
}

/** Streams a structured JSON plan from Gemini, emitting live progress as weeks are generated. */
export async function generateStructuredPlan(
  prompt: string,
  onProgress?: (progress: PlanStreamProgress) => void,
  signal?: AbortSignal,
): Promise<StructuredPlan> {
  const ai = getAiClient();

  const stream = await ai.models.generateContentStream({
    model: GEMINI_MODEL,
    contents: prompt,
    config: {
      responseMimeType: "application/json",
      responseSchema: PLAN_RESPONSE_SCHEMA,
      abortSignal: signal,
    },
  });

  let fullText = "";
  for await (const chunk of stream) {
    if (signal?.aborted) {
      throw new Error("Plan generation aborted");
    }
    if (!chunk.text) continue;
    fullText += chunk.text;
    if (onProgress) {
      const weeksDetected = (fullText.match(/"weekNumber"\s*:/g) ?? []).length;
      onProgress({ receivedChars: fullText.length, weeksDetected });
    }
  }

  const parsed = parseStructuredPlan(fullText);
  if (!parsed) {
    throw new Error("The AI returned a malformed plan");
  }
  return parsed;
}
