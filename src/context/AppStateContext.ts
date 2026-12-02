import { createContext, useContext } from "react";
import type { ManualFitness, RunSummary, StructuredPlan } from "../../shared/types.ts";

export interface AppStateContextValue {
  // Auth & Strava
  isAuthenticated: boolean | null;
  isGuest: boolean;
  activities: RunSummary[];
  loading: boolean;
  refreshingActivities: boolean;
  connectStrava: () => Promise<void>;
  logout: () => Promise<void>;
  refreshActivities: () => Promise<void>;
  enterGuestMode: () => void;
  exitGuestMode: () => void;

  // Goal & Manual Fitness (persisted across route navigation)
  raceDate: string;
  setRaceDate: (value: string) => void;
  raceLength: string;
  setRaceLength: (value: string) => void;
  timeGoal: string;
  setTimeGoal: (value: string) => void;
  sessionsPerWeek: number;
  setSessionsPerWeek: (value: number) => void;
  manualFitness: ManualFitness;
  setManualFitness: (value: ManualFitness) => void;

  // Generated Plan & UI state
  plan: StructuredPlan | null;
  setPlan: (plan: StructuredPlan | null) => void;
  planSaved: boolean;
  setPlanSaved: (saved: boolean) => void;
  isGoalExpanded: boolean;
  setIsGoalExpanded: (expanded: boolean) => void;
  isOverviewExpanded: boolean;
  setIsOverviewExpanded: (expanded: boolean) => void;
  currentTipIndex: number;
  setCurrentTipIndex: (index: number) => void;
}

export const AppStateContext = createContext<AppStateContextValue | null>(null);

export function useAppState(): AppStateContextValue {
  const ctx = useContext(AppStateContext);
  if (!ctx) throw new Error("useAppState must be used within AppStateProvider");
  return ctx;
}
