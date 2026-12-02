import {
  isStructuredPlan,
  type GoalInput,
  type PlanInput,
  type RunSummary,
  type StoredPlan,
  type StructuredPlan,
} from "../../shared/types.ts";

export interface PlanStreamProgress {
  receivedChars: number;
  weeksDetected: number;
}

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

const CSRF_HEADERS = { "X-Requested-With": "PaceBuddy" } as const;

function sendJson<T>(method: "POST" | "PATCH" | "DELETE", url: string, body?: unknown): Promise<T> {
  return requestJson<T>(url, {
    method,
    headers:
      body !== undefined
        ? { ...CSRF_HEADERS, "Content-Type": "application/json" }
        : { ...CSRF_HEADERS },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

async function generatePlanStream(
  input: PlanInput,
  onProgress?: (progress: PlanStreamProgress) => void,
): Promise<StructuredPlan> {
  const res = await fetch("/api/plan/generate", {
    method: "POST",
    headers: {
      ...CSRF_HEADERS,
      "Content-Type": "application/json",
      Accept: "text/event-stream",
    },
    body: JSON.stringify(input),
  });

  const contentType = res.headers.get("content-type") ?? "";
  if (!res.ok) {
    const data = contentType.includes("application/json") ? await res.json().catch(() => null) : null;
    const message =
      data && typeof data === "object" && "error" in data && typeof data.error === "string"
        ? data.error
        : `Request failed (${res.status})`;
    throw new ApiError(message, res.status);
  }

  // Fallback if a proxy or server returned plain JSON
  if (contentType.includes("application/json")) {
    const data = (await res.json()) as { plan: StructuredPlan };
    return data.plan;
  }

  if (!res.body) {
    throw new ApiError("Empty response stream", res.status);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finalPlan: StructuredPlan | null = null;

  const processBlock = (block: string) => {
    let eventName = "message";
    const dataLines: string[] = [];
    for (const line of block.split(/\r?\n/)) {
      if (line.startsWith("event:")) eventName = line.slice(6).trim();
      else if (line.startsWith("data:")) dataLines.push(line.slice(5).trim());
    }
    if (dataLines.length === 0) return;

    let payload: Record<string, unknown>;
    try {
      payload = JSON.parse(dataLines.join("\n")) as Record<string, unknown>;
    } catch {
      throw new ApiError("Received malformed data from server stream", 502);
    }

    if (eventName === "progress" && onProgress) {
      onProgress({
        receivedChars: Number(payload.receivedChars ?? 0),
        weeksDetected: Number(payload.weeksDetected ?? 0),
      });
    } else if (eventName === "done") {
      if (!isStructuredPlan(payload.plan)) {
        throw new ApiError("Server returned an invalid plan format", 502);
      }
      finalPlan = payload.plan;
    } else if (eventName === "error") {
      throw new ApiError(String(payload.error || "Failed to generate plan"), 502);
    }
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const blocks = buffer.split(/\r?\n\r?\n/);
      buffer = blocks.pop() ?? "";
      for (const block of blocks) {
        if (block.trim()) processBlock(block);
      }
    }
    if (buffer.trim()) processBlock(buffer);
  } finally {
    reader.releaseLock();
  }

  if (!finalPlan) {
    throw new ApiError("Stream ended before the plan completed", 502);
  }
  return finalPlan;
}

export const api = {
  getAuthStatus: () => requestJson<{ authenticated: boolean }>("/api/auth/status"),
  getAuthUrl: () => requestJson<{ url: string }>("/api/auth/url"),
  logout: () => sendJson<{ success: boolean }>("POST", "/api/auth/logout"),
  getActivities: (refresh = false) =>
    requestJson<{ activities: RunSummary[] }>(
      refresh ? "/api/strava/activities?refresh=true" : "/api/strava/activities",
    ),
  getSavedPlans: () => requestJson<StoredPlan[]>("/api/plans"),
  savePlan: (title: string, planText: string) =>
    sendJson<{ id: number; success: boolean }>("POST", "/api/plans", { title, plan_text: planText }),
  renamePlan: (id: number, title: string) =>
    sendJson<{ id: number; title: string; success: boolean }>("PATCH", `/api/plans/${id}`, { title }),
  deletePlan: (id: number) => sendJson<{ success: boolean }>("DELETE", `/api/plans/${id}`),
  generatePlan: generatePlanStream,
  suggestTimeGoal: (input: GoalInput) =>
    sendJson<{ time: string }>("POST", "/api/plan/suggest-time", input),
};
