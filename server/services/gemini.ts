import { GoogleGenAI } from "@google/genai";
import { GEMINI_MODEL } from "../config.ts";

// Gemini client lives on the server only: the API key must never reach the browser.
const ai = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY })
  : null;

export async function generateText(prompt: string): Promise<string> {
  if (!ai) throw new Error("GEMINI_API_KEY not configured");
  const response = await ai.models.generateContent({ model: GEMINI_MODEL, contents: prompt });
  return response.text?.trim() ?? "";
}
