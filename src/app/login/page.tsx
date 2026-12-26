"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { useApp } from "@/components/providers/app-provider";
import type { PublicUser } from "@/types/domain";

export default function LoginPage() {
  const router = useRouter();
  const { setUserDirect, setTheme } = useApp();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = (await res.json()) as { user?: PublicUser; error?: string };
      if (!res.ok || !data.user) {
        setError(data.error || "Sign in failed.");
        return;
      }
      setUserDirect(data.user);
      if (data.user.preferences?.theme) {
        setTheme(data.user.preferences.theme);
      }
      router.push(data.user.preferences.onboardingCompleted ? "/dashboard" : "/onboarding");
    } catch {
      setError("Network error. Please check your connection and try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-app text-ink flex items-center justify-center p-5">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center space-y-2">
          <Link href="/" className="inline-flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-lavender border border-line-lavender flex items-center justify-center text-accent font-semibold text-xl jp-text-plain">
              話
            </div>
            <span className="font-semibold text-lg tracking-tight">Benkyo Nakama</span>
          </Link>
          <h1 className="text-2xl font-semibold pt-2">Welcome back</h1>
          <p className="text-sm text-ink-secondary">
            Continue your Japanese speaking practice where you left off.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="surface-card p-6 space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-bad-bg text-bad text-xs font-medium">{error}</div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="email" className="block text-xs font-medium text-ink-secondary">
              Email address
            </label>
            <input
              id="email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full px-3.5 py-2.5 rounded-xl bg-app border border-line text-sm text-ink focus:border-accent"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="password" className="block text-xs font-medium text-ink-secondary">
              Password
            </label>
            <input
              id="password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full px-3.5 py-2.5 rounded-xl bg-app border border-line text-sm text-ink focus:border-accent"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-xl bg-accent text-accent-contrast font-medium text-sm hover:bg-accent-hover transition-colors disabled:opacity-60 flex items-center justify-center gap-2 cursor-pointer"
          >
            {loading && <Loader2 className="w-4 h-4 animate-spin" />}
            Sign in
          </button>

          <p className="text-xs text-center text-ink-secondary pt-1">
            New here?{" "}
            <Link href="/register" className="text-accent font-medium hover:underline">
              Create an account
            </Link>
          </p>
        </form>
      </div>
    </div>
  );
}
