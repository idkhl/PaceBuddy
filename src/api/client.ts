import type { GoalInput, PlanInput, RunSummary, StoredPlan } from "../../shared/types.ts";

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export function getErrorMessage(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const contentType = res.headers.get("content-type") ?? "";
  const isJson = contentType.includes("application/json");
  const data = isJson ? await res.json().catch(() => null) : null;

  if (!res.ok) {
    const message =
      data && typeof data === "object" && "error" in data && typeof data.error === "string"
        ? data.error
        : `Request failed (${res.status})`;
    throw new ApiError(message, res.status);
  }

  if (!isJson) {
    throw new ApiError(
      `Expected JSON response but got ${contentType || "unknown"}. The server might not be running correctly.`,
      res.status,
    );
  }

  return data as T;
}

function postJson<T>(url: string, body?: unknown): Promise<T> {
  return requestJson<T>(url, {
    method: "POST",
    headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

export const api = {
  getAuthStatus: () => requestJson<{ authenticated: boolean }>("/api/auth/status"),
  getAuthUrl: () => requestJson<{ url: string }>("/api/auth/url"),
  logout: () => postJson<{ success: boolean }>("/api/auth/logout"),
  getActivities: () => requestJson<{ activities: RunSummary[]; zones: unknown }>("/api/strava/activities"),
  getSavedPlans: () => requestJson<StoredPlan[]>("/api/plans"),
  savePlan: (title: string, planText: string) =>
    postJson<{ id: number; success: boolean }>("/api/plans", { title, plan_text: planText }),
  generatePlan: (input: PlanInput) => postJson<{ plan: string }>("/api/plan/generate", input),
  suggestTimeGoal: (input: GoalInput) => postJson<{ time: string }>("/api/plan/suggest-time", input),
};
