"use client";

import React from "react";
import { AppShell } from "@/components/layout/app-shell";
import { SpeakingStudio } from "@/components/speaking/speaking-studio";

export default function RapidConversationPage() {
  return (
    <AppShell
      title="Rapid Conversation"
      subtitle="Uninterrupted natural Japanese conversation — no grammar popups or constant corrections"
      fullHeight
    >
      <SpeakingStudio initialMode="rapid" />
    </AppShell>
  );
}
