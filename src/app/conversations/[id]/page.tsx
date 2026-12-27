"use client";

import React, { use, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { FuriganaText } from "@/components/japanese/furigana-text";
import { formatDetectedLanguageLabel } from "@/lib/japanese/language-detect";
import {
  cacheMessages,
  getCachedConversations,
  getCachedMessagesForConversation,
} from "@/lib/offline/offline-db";
import type { ConversationMessageRecord, ConversationRecord } from "@/types/domain";

export default function ConversationDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const router = useRouter();
  const [conv, setConv] = useState<ConversationRecord | null>(null);
  const [messages, setMessages] = useState<ConversationMessageRecord[]>([]);

  useEffect(() => {
    const loadOffline = async () => {
      const [all, msgs] = await Promise.all([
        getCachedConversations(),
        getCachedMessagesForConversation(id),
      ]);
      const found = all.find((c) => c.id === id) || null;
      if (found) setConv(found);
      setMessages(msgs);
    };

    if (!navigator.onLine) {
      loadOffline();
      return;
    }

    fetch(`/api/conversations/${id}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then(async (data) => {
        if (data?.conversation) {
          setConv(data.conversation);
          setMessages(data.messages || []);
          await cacheMessages(data.messages || []);
        } else {
          await loadOffline();
        }
      })
      .catch(loadOffline);
  }, [id]);

  const handleDelete = async () => {
    await fetch(`/api/conversations/${id}`, { method: "DELETE" });
    router.push("/dashboard");
  };

  return (
    <AppShell
      title={conv?.title || "Conversation History"}
      subtitle={conv ? `${conv.conversationMode} mode · ${new Date(conv.startedAt).toLocaleString()}` : ""}
    >
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <Link
            href={`/speak?conversation=${id}`}
            className="inline-flex items-center gap-1.5 text-sm text-accent hover:underline"
          >
            <ArrowLeft className="w-4 h-4" />
            Resume in Speaking Studio
          </Link>
          <button
            type="button"
            onClick={handleDelete}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-bad-bg text-bad text-xs font-medium cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Delete session
          </button>
        </div>

        <div className="surface-card p-5 space-y-4">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`p-4 rounded-2xl border space-y-1.5 ${
                m.speaker === "user" ? "bg-warm border-line" : "bg-lavender/50 border-line-lavender"
              }`}
            >
              <div className="flex items-center justify-between text-[11px] text-ink-muted">
                <span className="font-medium text-ink-secondary">
                  {m.speaker === "user" ? "You" : "Benkyo Nakama"}
                </span>
                <span>{formatDetectedLanguageLabel(m.detectedLanguage)}</span>
              </div>
              <div className="text-sm sm:text-base">
                <FuriganaText text={m.originalText} segments={m.furiganaSegments} autoAnalyze />
              </div>
              {m.translation && <p className="text-xs text-ink-secondary">{m.translation}</p>}
              {m.correctedText && (
                <div className="mt-2 p-2.5 rounded-xl bg-pink/60 border border-line-pink text-xs space-y-1">
                  <div className="font-medium text-accent-pink">Correction</div>
                  <FuriganaText text={m.correctedText} autoAnalyze />
                  {m.correctionExplanation && <p className="text-ink-secondary">{m.correctionExplanation}</p>}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </AppShell>
  );
}
