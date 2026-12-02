import { useCallback, useEffect, useState } from "react";

const THEME_STORAGE_KEY = "pacebuddy-theme";

function readSavedTheme(): string | null {
  try {
    return localStorage.getItem(THEME_STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeSavedTheme(theme: "dark" | "light"): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore storage errors in restricted/iframe contexts
  }
}

function getInitialDarkMode(): boolean {
  if (typeof window === "undefined") return false;
  const savedTheme = readSavedTheme();
  if (savedTheme) return savedTheme === "dark";
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

export function useTheme() {
  const [isDarkMode, setIsDarkMode] = useState<boolean>(getInitialDarkMode);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", isDarkMode ? "dark" : "light");
  }, [isDarkMode]);

  const toggleTheme = useCallback(() => {
    setIsDarkMode((prev) => {
      const next = !prev;
      writeSavedTheme(next ? "dark" : "light");
      return next;
    });
  }, []);

  return { isDarkMode, toggleTheme };
}
