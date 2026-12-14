import { useEffect, useState } from "react";

export type ThemeMode = "light" | "dark" | "system";

export function applyTheme(mode: ThemeMode): void {
  const isDark =
    mode === "dark" ||
    (mode === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = isDark ? "dark" : "light";
  localStorage.setItem("theme", mode);
}

export function useTheme() {
  const [mode, setMode] = useState<ThemeMode>(() => {
    const saved = localStorage.getItem("theme");
    return saved === "light" || saved === "dark" || saved === "system" ? saved : "system";
  });

  useEffect(() => {
    applyTheme(mode);
    if (mode !== "system") return;

    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const listener = () => applyTheme("system");
    media.addEventListener("change", listener);
    return () => media.removeEventListener("change", listener);
  }, [mode]);

  const updateTheme = async (next: ThemeMode) => {
    setMode(next);
    applyTheme(next);
    try {
      await fetch("/api/preferences", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          preferences: [{ preference_type: "theme", preference_value: next, preference_weight: 1.0 }],
        }),
      });
    } catch {
      // Offline-safe: localStorage already persisted the choice
    }
  };

  return { mode, updateTheme };
}