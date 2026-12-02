import { useCallback, useEffect, useState, type ReactNode } from "react";
import type { ManualFitness, RunSummary, StructuredPlan } from "../../shared/types.ts";
import { api, ApiError, getErrorMessage } from "../api/client.ts";
import { useToast } from "../hooks/useToast.ts";
import { AppStateContext } from "./AppStateContext.ts";

export function AppStateProvider({ children }: { children: ReactNode }) {
  const toast = useToast();

  // Auth & Strava state
  const [isAuthenticated, setIsAuthenticated] = useState<boolean | null>(null);
  const [isGuest, setIsGuest] = useState(false);
  const [activities, setActivities] = useState<RunSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshingActivities, setRefreshingActivities] = useState(false);

  // Goal & manual fitness state (survives / <-> /saved-plans navigation)
  const [raceDate, setRaceDate] = useState("");
  const [raceLength, setRaceLength] = useState("5k");
  const [timeGoal, setTimeGoal] = useState("");
  const [sessionsPerWeek, setSessionsPerWeek] = useState(3);
  const [manualFitness, setManualFitness] = useState<ManualFitness>({
    frequency: "0 times a week (Starting from scratch)",
    distance: "",
    time: "",
  });

  // Generated plan & UI state
  const [plan, setPlan] = useState<StructuredPlan | null>(null);
  const [planSaved, setPlanSaved] = useState(false);
  const [isGoalExpanded, setIsGoalExpanded] = useState(true);
  const [isOverviewExpanded, setIsOverviewExpanded] = useState(false);
  const [currentTipIndex, setCurrentTipIndex] = useState(0);

  const fetchActivities = useCallback(
    async (refresh = false) => {
      if (refresh) setRefreshingActivities(true);
      else setLoading(true);
      try {
        const data = await api.getActivities(refresh);
        setActivities(data.activities);
        if (refresh) toast.success("Strava runs refreshed.");
      } catch (err: unknown) {
        if (err instanceof ApiError && err.status === 401) {
          setIsAuthenticated(false);
        } else {
          console.error("Failed to fetch activities", err);
          toast.error(refresh ? "Could not refresh Strava runs." : "Could not load Strava runs.");
        }
      } finally {
        setLoading(false);
        setRefreshingActivities(false);
      }
    },
    [toast],
  );

  const checkAuth = useCallback(async () => {
    try {
      const data = await api.getAuthStatus();
      setIsAuthenticated(data.authenticated);
      if (data.authenticated) {
        setIsGuest(false);
        await fetchActivities(false);
      } else {
        setLoading(false);
      }
    } catch (err) {
      console.error("Failed to check auth status", err);
      setIsAuthenticated(false);
      setLoading(false);
    }
  }, [fetchActivities]);

  useEffect(() => {
    checkAuth();

    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (event.data?.type === "OAUTH_AUTH_SUCCESS") {
        toast.success("Connected to Strava!");
        checkAuth();
      } else if (event.data?.type === "OAUTH_AUTH_ERROR") {
        toast.error("Strava authentication was cancelled or failed.");
      }
    };
    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [checkAuth, toast]);

  const connectStrava = useCallback(async () => {
    try {
      const { url } = await api.getAuthUrl();
      const authWindow = window.open(url, "oauth_popup", "width=600,height=700");
      if (!authWindow) {
        toast.error("Please allow popups for this site to connect your Strava account.");
      }
    } catch (err: unknown) {
      console.error("OAuth error:", err);
      toast.error(`Failed to connect with Strava. ${getErrorMessage(err, "")}`);
    }
  }, [toast]);

  const logout = useCallback(async () => {
    try {
      await api.logout();
      setIsAuthenticated(false);
      setActivities([]);
      setPlan(null);
      setPlanSaved(false);
      toast.info("Disconnected from Strava.");
    } catch (err) {
      console.error("Failed to logout", err);
      toast.error("Failed to disconnect.");
    }
  }, [toast]);

  const refreshActivities = useCallback(() => fetchActivities(true), [fetchActivities]);
  const enterGuestMode = useCallback(() => setIsGuest(true), []);
  const exitGuestMode = useCallback(() => {
    setIsGuest(false);
    setPlan(null);
    setPlanSaved(false);
  }, []);

  return (
    <AppStateContext.Provider
      value={{
        isAuthenticated,
        isGuest,
        activities,
        loading,
        refreshingActivities,
        connectStrava,
        logout,
        refreshActivities,
        enterGuestMode,
        exitGuestMode,
        raceDate,
        setRaceDate,
        raceLength,
        setRaceLength,
        timeGoal,
        setTimeGoal,
        sessionsPerWeek,
        setSessionsPerWeek,
        manualFitness,
        setManualFitness,
        plan,
        setPlan,
        planSaved,
        setPlanSaved,
        isGoalExpanded,
        setIsGoalExpanded,
        isOverviewExpanded,
        setIsOverviewExpanded,
        currentTipIndex,
        setCurrentTipIndex,
      }}
    >
      {children}
    </AppStateContext.Provider>
  );
}
