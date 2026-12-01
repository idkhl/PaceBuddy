import { useCallback, useEffect, useState } from "react";
import type { RunSummary } from "../../shared/types.ts";
import { api, ApiError, getErrorMessage } from "../api/client.ts";

export function useAuth() {
  const [isAuthenticated, setIsAuthenticated] = useState<boolean | null>(null);
  const [isGuest, setIsGuest] = useState(false);
  const [activities, setActivities] = useState<RunSummary[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchActivities = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.getActivities();
      setActivities(data.activities);
    } catch (err: unknown) {
      if (err instanceof ApiError && err.status === 401) {
        setIsAuthenticated(false);
      } else {
        console.error("Failed to fetch activities", err);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  const checkAuth = useCallback(async () => {
    try {
      const data = await api.getAuthStatus();
      setIsAuthenticated(data.authenticated);
      if (data.authenticated) {
        await fetchActivities();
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

    // Listen for OAuth success message from popup
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (event.data?.type === "OAUTH_AUTH_SUCCESS") {
        checkAuth();
      }
    };
    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [checkAuth]);

  const connectStrava = useCallback(async () => {
    try {
      const { url } = await api.getAuthUrl();
      const authWindow = window.open(url, "oauth_popup", "width=600,height=700");
      if (!authWindow) {
        alert("Please allow popups for this site to connect your Strava account.");
      }
    } catch (err: unknown) {
      console.error("OAuth error:", err);
      alert(`Failed to initiate connection with Strava. ${getErrorMessage(err, "")}`);
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.logout();
      setIsAuthenticated(false);
      setActivities([]);
    } catch (err) {
      console.error("Failed to logout", err);
    }
  }, []);

  const enterGuestMode = useCallback(() => setIsGuest(true), []);
  const exitGuestMode = useCallback(() => setIsGuest(false), []);

  return {
    isAuthenticated,
    isGuest,
    activities,
    loading,
    connectStrava,
    logout,
    enterGuestMode,
    exitGuestMode,
  };
}
