"use client";

import React from "react";
import { Moon, Sun } from "lucide-react";
import { useApp } from "@/components/providers/app-provider";

export function ThemeToggleButton({ className = "" }: { className?: string }) {
  const { resolvedTheme, setTheme, user, updatePreferences } = useApp();
  const next = resolvedTheme === "dark" ? "light" : "dark";

  return (
    <button
      type="button"
      onClick={() => {
        if (user) {
          updatePreferences({ theme: next });
        } else {
          setTheme(next);
        }
      }}
      title={`Switch to ${next} mode`}
      aria-label={`Switch to ${next} mode`}
      className={`p-2 rounded-xl bg-surface border border-line text-ink-secondary hover:text-ink transition-colors cursor-pointer ${className}`}
    >
      {resolvedTheme === "dark" ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
    </button>
  );
}
