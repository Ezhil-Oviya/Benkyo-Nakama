"use client";

import React, { use, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  Loader2,
  Mic,
  MicOff,
  RotateCcw,
  Send,
  Volume2,
} from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { FuriganaText } from "@/components/japanese/furigana-text";
import { IntegrationNotice } from "@/components/layout/integration-notice";
import { useApp } from "@/components/providers/app-provider";
import { useTTS } from "@/hooks/use-tts";
import { useVoiceRecorder } from "@/hooks/use-voice-recorder";
import { INTERVIEW_TYPE_LABELS, type MockInterviewRecord } from "@/types/domain";

export default function MockInterviewSessionPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const { furiganaEnabled, voiceOutputEnabled, updatePreferences } = useApp();
  const tts = useTTS();
  const recorder = useVoiceRecorder();

  const [interview, setInterview] = useState<MockInterviewRecord | null>(null);
  const [answer, setAnswer] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [evaluating, setEvaluating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    fetch(`/api/interviews/${id}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { interview?: MockInterviewRecord } | null) => {
        if (data?.interview) setInterview(data.interview);
      })
      .finally(() => setLoading(false));
  }, [id]);

  useEffect(() => {
    if (recorder.transcript) setAnswer(recorder.transcript);
  }, [recorder.transcript]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [interview?.transcript.length]);

  const handleSubmitAnswer = async () => {
    if (!answer.trim() || submitting) return;
    setSubmitting(true);
    setError(null);
    setNote(null);
    try {
      const res = await fetch(`/api/interviews/${id}/turn`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: answer.trim() }),
      });
      const data = (await res.json()) as {
        interview?: MockInterviewRecord;
        note?: string | null;
        error?: string;
      };
      if (!res.ok || !data.interview) {
        setError(data.error || "Could not submit your answer.");
        return;
      }
      setInterview(data.interview);
      setNote(data.note || null);
      setAnswer("");
      recorder.discard();

      const last = data.interview.transcript[data.interview.transcript.length - 1];
      if (voiceOutputEnabled && last?.speaker === "interviewer") {
        tts.speak(last.text, last.id);
      }
    } catch {
      setError("Network error. Your answer was preserved.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleEvaluate = async () => {
    setEvaluating(true);
    setError(null);
    try {
      const res = await fetch(`/api/interviews/${id}/evaluate`, { method: "POST" });
      const data = (await res.json()) as { interview?: MockInterviewRecord; error?: string };
      if (!res.ok || !data.interview) {
        setError(data.error || "Evaluation failed.");
        return;
      }
      setInterview(data.interview);
    } catch {
      setError("Network error while evaluating interview.");
    } finally {
      setEvaluating(false);
    }
  };

  if (loading) {
    return (
      <AppShell title="Mock Interview">
        <div className="py-12 text-center text-sm text-ink-muted">Loading interview session...</div>
      </AppShell>
    );
  }

  if (!interview) {
    return (
      <AppShell title="Interview Not Found">
        <Link href="/interview" className="text-sm text-accent hover:underline">
          ← Back to Interview Training
        </Link>
      </AppShell>
    );
  }

  const info = INTERVIEW_TYPE_LABELS[interview.interviewType];
  const candidateTurns = interview.transcript.filter((t) => t.speaker === "candidate").length;

  return (
    <AppShell
      title={info?.label || "Mock Interview"}
      subtitle={`${info?.jp || ""} · ${interview.targetRole || "General role"}`}
    >
      <div className="space-y-5">
        <IntegrationNotice requireAI requireOnline />

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <Link href="/interview" className="inline-flex items-center gap-1.5 text-sm text-accent hover:underline">
            <ArrowLeft className="w-4 h-4" />
            Back to Interview Portal
          </Link>
          {interview.status !== "completed" && (
            <button
              type="button"
              disabled={evaluating || candidateTurns === 0}
              onClick={handleEvaluate}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-10 px-4 py-2 rounded-xl bg-pink border border-line-pink text-xs font-medium text-ink disabled:opacity-50 cursor-pointer"
            >
              {evaluating ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5 text-accent-pink" />
              )}
              End &amp; Evaluate Interview
            </button>
          )}
        </div>

        {(error || recorder.error) && (
          <div className="p-3 rounded-xl bg-bad-bg text-bad text-xs">
            {error || recorder.error}
          </div>
        )}

        {/* Evaluation Report (when completed) */}
        {interview.feedback && (
          <section className="surface-card p-4 sm:p-6 space-y-5 border-accent/40">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line pb-4">
              <div>
                <div className="text-xs font-medium text-accent uppercase tracking-wider">
                  Interview Evaluation Report
                </div>
                <h2 className="text-xl font-semibold mt-1">
                  Overall Score: {interview.feedback.overallScore}/100
                </h2>
                <p className="text-xs text-ink-muted">
                  Estimated level: {interview.feedback.estimatedLevel} (reference only)
                </p>
              </div>
              <div className="text-sm text-ink-secondary max-w-md leading-relaxed">
                {interview.feedback.summary}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3">
              {[
                { label: "Grammar", val: interview.feedback.scores.grammar },
                { label: "Vocabulary", val: interview.feedback.scores.vocabulary },
                { label: "Fluency", val: interview.feedback.scores.fluency },
                { label: "Keigo Usage", val: interview.feedback.scores.keigoUsage },
                { label: "Professionalism", val: interview.feedback.scores.professionalCommunication },
                { label: "Relevance", val: interview.feedback.scores.relevance },
                { label: "Clarity", val: interview.feedback.scores.clarity },
                {
                  label: "Pronunciation",
                  val: interview.feedback.scores.pronunciation,
                },
              ].map((s) => (
                <div key={s.label} className="p-3 rounded-xl bg-app border border-line text-center">
                  <div className="text-[11px] text-ink-muted">{s.label}</div>
                  <div className="text-lg font-semibold mt-0.5">
                    {s.val === null ? "N/A" : `${s.val}`}
                  </div>
                </div>
              ))}
            </div>

            <div className="grid md:grid-cols-2 gap-4 text-xs">
              <div className="p-4 rounded-xl bg-ok-bg/50 border border-ok/20 space-y-2">
                <div className="font-semibold text-ok">Strengths</div>
                <ul className="space-y-1 list-disc list-inside text-ink-secondary">
                  {interview.feedback.strengths.map((s, idx) => (
                    <li key={idx}>{s}</li>
                  ))}
                </ul>
              </div>
              <div className="p-4 rounded-xl bg-warn-bg/50 border border-warn/20 space-y-2">
                <div className="font-semibold text-warn">Areas to Improve</div>
                <ul className="space-y-1 list-disc list-inside text-ink-secondary">
                  {interview.feedback.improvements.map((s, idx) => (
                    <li key={idx}>{s}</li>
                  ))}
                </ul>
              </div>
            </div>

            {interview.feedback.mistakes.length > 0 && (
              <div className="space-y-3 pt-2">
                <h3 className="text-sm font-semibold">Detailed Answer Corrections &amp; Model Answers</h3>
                {interview.feedback.mistakes.map((m, idx) => (
                  <div key={idx} className="p-4 rounded-xl bg-app border border-line space-y-2.5 text-xs">
                    <span className="px-2 py-0.5 rounded-full bg-pink text-ink font-medium">
                      {m.category}
                    </span>
                    <div className="grid md:grid-cols-2 gap-3">
                      <div className="p-3 rounded-xl bg-warm/70">
                        <div className="text-[10px] text-ink-muted mb-1">Original answer</div>
                        <FuriganaText text={m.originalAnswer} autoAnalyze />
                      </div>
                      <div className="p-3 rounded-xl bg-lavender/60">
                        <div className="text-[10px] font-medium text-accent mb-1">Corrected answer</div>
                        <FuriganaText text={m.correctedAnswer} autoAnalyze />
                      </div>
                    </div>
                    <p className="text-ink-secondary leading-relaxed">{m.explanation}</p>
                    <p className="text-ink-muted italic">Meaning: {m.translation}</p>
                    <div className="p-3 rounded-xl bg-surface border border-line">
                      <div className="text-[10px] font-medium text-ink-secondary mb-1">
                        Suggested model answer
                      </div>
                      <FuriganaText text={m.modelAnswer} autoAnalyze />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* Interview Transcript */}
        <section className="surface-card p-3.5 sm:p-5 space-y-3.5 sm:space-y-4 max-h-[50dvh] sm:max-h-[55vh] overflow-y-auto">
          {interview.transcript.map((turn) => {
            const isInterviewer = turn.speaker === "interviewer";
            return (
              <div
                key={turn.id}
                className={`flex flex-col ${isInterviewer ? "items-start" : "items-end"}`}
              >
                <div
                  className={`max-w-[94%] sm:max-w-[78%] p-3.5 sm:p-4 rounded-2xl border space-y-1.5 ${
                    isInterviewer
                      ? "bg-lavender/60 border-line-lavender"
                      : "bg-warm border-line"
                  }`}
                >
                  <div className="flex items-center justify-between gap-4 text-[11px] text-ink-muted">
                    <span className="font-medium text-ink-secondary">
                      {isInterviewer ? "Interviewer (面接官)" : "Your Answer"}
                    </span>
                    {isInterviewer && (
                      <button
                        type="button"
                        onClick={() => tts.speak(turn.text, turn.id)}
                        className="p-1 rounded hover:bg-surface text-ink-secondary hover:text-accent cursor-pointer"
                        aria-label="Play interviewer question"
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <div className="text-sm sm:text-base">
                    <FuriganaText text={turn.text} segments={turn.furiganaSegments} autoAnalyze />
                  </div>
                  {turn.translation && (
                    <p className="text-xs text-ink-secondary border-t border-line/60 pt-1.5">
                      {turn.translation}
                    </p>
                  )}
                </div>
              </div>
            );
          })}
          {note && (
            <div className="text-xs text-ink-secondary bg-pink/40 border border-line-pink rounded-xl p-3">
              Tip: {note}
            </div>
          )}
          <div ref={endRef} />
        </section>

        {/* Answer Input Deck (only when active) */}
        {interview.status !== "completed" && (
          <section className="surface-card p-3.5 sm:p-4 space-y-3">
            {/* In-chat-box Furigana option */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-app/80 border border-line text-xs">
              <span className="text-ink-secondary font-medium">
                Need furigana (<span className="jp-text-plain">ふりがな</span>)?
              </span>
              <div className="inline-flex p-0.5 rounded-lg bg-surface border border-line" role="group" aria-label="Show furigana in interview">
                <button
                  type="button"
                  onClick={() => updatePreferences({ furiganaEnabled: true })}
                  className={`px-3 py-1 rounded-md text-[11px] font-medium cursor-pointer ${
                    furiganaEnabled ? "bg-lavender text-ink border border-line-lavender" : "text-ink-muted"
                  }`}
                >
                  Yes
                </button>
                <button
                  type="button"
                  onClick={() => updatePreferences({ furiganaEnabled: false })}
                  className={`px-3 py-1 rounded-md text-[11px] font-medium cursor-pointer ${
                    !furiganaEnabled ? "bg-pink text-ink border border-line-pink" : "text-ink-muted"
                  }`}
                >
                  No
                </button>
              </div>
            </div>

            {recorder.isTranscribing && (
              <div className="flex items-center gap-2 text-xs text-accent px-1">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Transcribing your spoken answer...
              </div>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <textarea
                rows={3}
                value={answer}
                onChange={(e) => setAnswer(e.target.value)}
                placeholder="Speak your answer in polite Japanese (or type/edit your response here)..."
                className="w-full sm:flex-1 px-3.5 py-2.5 rounded-2xl bg-app border border-line text-sm resize-none jp-text-plain"
              />
              <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={recorder.isTranscribing || submitting}
                    onClick={recorder.isRecording ? recorder.stopRecording : recorder.startRecording}
                    aria-label={recorder.isRecording ? "Stop recording" : "Record interview answer"}
                    className={`min-h-11 px-4 sm:w-12 sm:h-12 sm:px-0 rounded-2xl inline-flex items-center justify-center gap-1.5 text-xs font-medium shrink-0 cursor-pointer disabled:opacity-50 ${
                      recorder.isRecording
                        ? "bg-accent-pink text-white recording-pulse"
                        : "bg-lavender border border-line-lavender text-ink sm:bg-accent sm:text-accent-contrast sm:border-transparent"
                    }`}
                  >
                    {recorder.isRecording ? <MicOff className="w-4 h-4 sm:w-5 sm:h-5" /> : <Mic className="w-4 h-4 sm:w-5 sm:h-5" />}
                    <span className="sm:hidden">
                      {recorder.isRecording ? `Stop (${recorder.durationSeconds}s)` : "Speak"}
                    </span>
                  </button>
                  {answer && !recorder.isRecording && (
                    <button
                      type="button"
                      onClick={() => {
                        setAnswer("");
                        recorder.discard();
                      }}
                      title="Clear / repeat answer"
                      aria-label="Clear answer"
                      className="min-h-11 px-3 rounded-xl bg-app border border-line text-ink-secondary hover:bg-warm inline-flex items-center gap-1 text-xs cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span className="sm:hidden">Clear</span>
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  disabled={!answer.trim() || submitting || recorder.isRecording || recorder.isTranscribing}
                  onClick={handleSubmitAnswer}
                  className="inline-flex items-center justify-center gap-1.5 min-h-11 px-5 py-2.5 sm:py-3 rounded-xl bg-accent text-accent-contrast text-xs font-medium disabled:opacity-50 cursor-pointer shrink-0"
                >
                  {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  Submit
                </button>
              </div>
            </div>
          </section>
        )}
      </div>
    </AppShell>
  );
}
