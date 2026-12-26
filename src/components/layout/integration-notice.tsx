"use client";

import React from "react";
import Link from "next/link";
import { AlertCircle, KeyRound, WifiOff } from "lucide-react";
import { useApp } from "@/components/providers/app-provider";

export function IntegrationNotice({
  requireAI = false,
  requireOnline = false,
}: {
  requireAI?: boolean;
  requireOnline?: boolean;
}) {
  const { integrations, isOnline } = useApp();

  if (requireOnline && !isOnline) {
    return (
      <div className="surface-warm p-4 flex items-start gap-3 border-warn/30">
        <WifiOff className="w-5 h-5 text-warn shrink-0 mt-0.5" />
        <div className="text-sm">
          <div className="font-medium text-ink">Internet connection required</div>
          <p className="text-ink-secondary mt-0.5">
            Live voice conversations and AI analysis require an active connection. Your saved
            vocabulary and kanji remain available offline.
          </p>
        </div>
      </div>
    );
  }

  if (requireAI && integrations && !integrations.ai.configured) {
    return (
      <div className="surface-pink p-4 flex items-start gap-3">
        <KeyRound className="w-5 h-5 text-accent-pink shrink-0 mt-0.5" />
        <div className="text-sm min-w-0">
          <div className="font-medium text-ink">AI provider not configured yet</div>
          <p className="text-ink-secondary mt-0.5">
            Set <code className="px-1.5 py-0.5 rounded bg-surface text-xs">GEMINI_API_KEY</code>,{" "}
            <code className="px-1.5 py-0.5 rounded bg-surface text-xs">OPENAI_API_KEY</code>,{" "}
            <code className="px-1.5 py-0.5 rounded bg-surface text-xs">ANTHROPIC_API_KEY</code>, or{" "}
            <code className="px-1.5 py-0.5 rounded bg-surface text-xs">AI_BASE_URL</code> in{" "}
            <code className="px-1.5 py-0.5 rounded bg-surface text-xs">.env.local</code> and restart
            the server to enable live AI conversation, grammar feedback, and interview evaluation.
          </p>
          <Link
            href="/settings"
            className="inline-flex items-center gap-1 mt-2 text-xs font-medium text-accent hover:underline"
          >
            <AlertCircle className="w-3.5 h-3.5" />
            View integration status in Settings
          </Link>
        </div>
      </div>
    );
  }

  return null;
}
