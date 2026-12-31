"use client";

import React, { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { SpeakingStudio } from "@/components/speaking/speaking-studio";

function SpeakContent() {
  const params = useSearchParams();
  const convId = params.get("conversation") || undefined;
  return <SpeakingStudio initialMode="learning" initialConversationId={convId} />;
}

export default function SpeakPage() {
  return (
    <AppShell
      title="Speak with AI"
      subtitle="Learning Mode — voice-first Japanese practice with contextual corrections & vocabulary tracking"
      fullHeight
    >
      <Suspense fallback={<div className="text-sm text-ink-muted py-10">Loading studio...</div>}>
        <SpeakContent />
      </Suspense>
    </AppShell>
  );
}
