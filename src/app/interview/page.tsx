"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Briefcase,
  FileText,
  Loader2,
  Play,
  Trash2,
  Upload,
} from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { IntegrationNotice } from "@/components/layout/integration-notice";
import {
  INTERVIEW_TYPE_LABELS,
  type InterviewType,
  type MockInterviewRecord,
  type ResumeRecord,
} from "@/types/domain";

export default function InterviewPortalPage() {
  const router = useRouter();
  const [resumes, setResumes] = useState<ResumeRecord[]>([]);
  const [interviews, setInterviews] = useState<MockInterviewRecord[]>([]);
  const [selectedResumeId, setSelectedResumeId] = useState<string>("");
  const [selectedType, setSelectedType] = useState<InterviewType>("general");
  const [targetRole, setTargetRole] = useState("");
  const [companyInfo, setCompanyInfo] = useState("");
  const [uploading, setUploading] = useState(false);
  const [starting, setStarting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [rRes, iRes] = await Promise.all([
      fetch("/api/resumes", { cache: "no-store" }),
      fetch("/api/interviews", { cache: "no-store" }),
    ]);
    if (rRes.ok) {
      const rData = (await rRes.json()) as { resumes: ResumeRecord[] };
      setResumes(rData.resumes);
      if (!selectedResumeId && rData.resumes.length > 0) {
        setSelectedResumeId(rData.resumes[0].id);
      }
    }
    if (iRes.ok) {
      const iData = (await iRes.json()) as { interviews: MockInterviewRecord[] };
      setInterviews(iData.interviews);
    }
  }, [selectedResumeId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError(null);
    setMessage(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      if (targetRole.trim()) fd.append("targetRole", targetRole.trim());
      if (companyInfo.trim()) fd.append("companyInfo", companyInfo.trim());

      const res = await fetch("/api/resumes", { method: "POST", body: fd });
      const data = (await res.json()) as { resume?: ResumeRecord; warning?: string; error?: string };
      if (!res.ok || !data.resume) {
        setError(data.error || "Resume upload failed.");
        return;
      }
      setMessage(data.warning || "Resume uploaded and structured profile extracted. Review it before starting.");
      setSelectedResumeId(data.resume.id);
      load();
    } catch {
      setError("Failed to upload resume. Please try again.");
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  };

  const handleDeleteResume = async (id: string) => {
    await fetch(`/api/resumes/${id}`, { method: "DELETE" });
    if (selectedResumeId === id) setSelectedResumeId("");
    load();
  };

  const handleStartInterview = async () => {
    setStarting(true);
    setError(null);
    try {
      const res = await fetch("/api/interviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          resumeId: selectedResumeId || null,
          interviewType: selectedType,
          targetRole: targetRole.trim() || null,
          companyInfo: companyInfo.trim() || null,
        }),
      });
      const data = (await res.json()) as { interview?: MockInterviewRecord; error?: string };
      if (!res.ok || !data.interview) {
        setError(data.error || "Could not start mock interview.");
        return;
      }
      router.push(`/interview/${data.interview.id}`);
    } catch {
      setError("Network error while starting interview.");
    } finally {
      setStarting(false);
    }
  };

  return (
    <AppShell
      title="Japanese Interview Training"
      subtitle="Upload your resume, choose an interview mode, and practice realistic keigo interviews with detailed evaluation"
    >
      <div className="space-y-6">
        <IntegrationNotice requireAI requireOnline />

        {error && (
          <div className="p-3.5 rounded-xl bg-bad-bg text-bad text-xs font-medium">{error}</div>
        )}
        {message && (
          <div className="p-3.5 rounded-xl bg-lavender border border-line-lavender text-xs text-ink">
            {message}
          </div>
        )}

        <div className="grid lg:grid-cols-12 gap-4 sm:gap-5">
          {/* Step 1: Resume Management */}
          <section className="lg:col-span-5 surface-card p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div>
                <h2 className="text-sm font-semibold">1. Your Resumes</h2>
                <p className="text-xs text-ink-muted">PDF, DOCX, or TXT (max 5 MB)</p>
              </div>
              <label className="inline-flex items-center justify-center gap-1.5 min-h-10 px-3.5 py-2 rounded-xl bg-lavender border border-line-lavender text-xs font-medium cursor-pointer hover:opacity-90 shrink-0">
                {uploading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-accent" />
                ) : (
                  <Upload className="w-3.5 h-3.5 text-accent" />
                )}
                {uploading ? "Extracting..." : "Upload"}
                <input
                  type="file"
                  accept=".pdf,.docx,.txt,.md"
                  className="sr-only"
                  disabled={uploading}
                  onChange={handleUpload}
                />
              </label>
            </div>

            {resumes.length === 0 ? (
              <div className="p-6 rounded-xl bg-app border border-dashed border-line text-center space-y-2">
                <FileText className="w-6 h-6 mx-auto text-accent/60" />
                <p className="text-xs text-ink-secondary">
                  Upload a resume so the interviewer asks questions grounded in your actual projects
                  and experience.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {resumes.map((r) => {
                  const selected = selectedResumeId === r.id;
                  return (
                    <div
                      key={r.id}
                      className={`p-3 rounded-xl border transition-colors ${
                        selected
                          ? "bg-lavender/70 border-accent"
                          : "bg-app border-line hover:bg-warm"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedResumeId(r.id)}
                          className="text-left min-w-0 flex-1 cursor-pointer"
                        >
                          <div className="text-xs font-semibold truncate">{r.fileName}</div>
                          <div className="text-[11px] text-ink-muted">
                            {r.extractionStatus.replace("_", " ")} ·{" "}
                            {r.extractedProfile.technicalSkills.length} skills ·{" "}
                            {r.extractedProfile.projects.length} projects
                          </div>
                        </button>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <Link
                            href={`/interview/resumes/${r.id}`}
                            className="inline-flex items-center min-h-9 px-2.5 py-1 rounded-lg bg-surface border border-line text-[11px] font-medium text-accent hover:underline"
                          >
                            Review
                          </Link>
                          <button
                            type="button"
                            onClick={() => handleDeleteResume(r.id)}
                            aria-label="Delete resume"
                            className="p-2 rounded-lg text-ink-muted hover:text-bad hover:bg-bad-bg cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="space-y-2.5 pt-2 border-t border-line">
              <div className="space-y-1">
                <label className="text-xs font-medium text-ink-secondary">
                  Target position (optional)
                </label>
                <input
                  value={targetRole}
                  onChange={(e) => setTargetRole(e.target.value)}
                  placeholder="e.g., Software Engineer / AI Engineer"
                  className="w-full px-3 py-2 rounded-xl bg-app border border-line text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-ink-secondary">
                  Company context (optional)
                </label>
                <textarea
                  rows={2}
                  value={companyInfo}
                  onChange={(e) => setCompanyInfo(e.target.value)}
                  placeholder="e.g., Tokyo-based SaaS company building collaborative tools"
                  className="w-full px-3 py-2 rounded-xl bg-app border border-line text-xs resize-none"
                />
              </div>
            </div>
          </section>

          {/* Step 2: Mock Interview Mode Selection */}
          <section className="lg:col-span-7 surface-card p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold">2. Choose Mock Interview Mode</h2>
                <p className="text-xs text-ink-muted">One question at a time, realistic keigo simulation</p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {(Object.entries(INTERVIEW_TYPE_LABELS) as Array<[InterviewType, { label: string; jp: string; description: string }]>).map(
                ([key, info]) => {
                  const active = selectedType === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setSelectedType(key)}
                      className={`p-3.5 rounded-xl text-left border transition-colors cursor-pointer space-y-1 min-h-[76px] ${
                        active
                          ? "bg-pink/70 border-accent-pink text-ink"
                          : "bg-app border-line hover:bg-warm"
                      }`}
                    >
                      <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                        <span className="text-xs font-semibold">{info.label}</span>
                        <span className="text-[10px] text-ink-muted jp-text-plain shrink-0">
                          {info.jp}
                        </span>
                      </div>
                      <p className="text-[11px] text-ink-secondary leading-relaxed">
                        {info.description}
                      </p>
                    </button>
                  );
                }
              )}
            </div>

            <div className="pt-3 flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3 border-t border-line">
              <span className="text-xs text-ink-muted text-center sm:text-left">
                {selectedResumeId
                  ? "Using selected resume for personalized questions."
                  : "Starting without a resume (general context)."}
              </span>
              <button
                type="button"
                disabled={starting}
                onClick={handleStartInterview}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-11 px-5 py-2.5 rounded-xl bg-accent text-accent-contrast text-sm font-medium hover:bg-accent-hover disabled:opacity-60 cursor-pointer"
              >
                {starting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Play className="w-4 h-4" />
                )}
                Start Mock Interview
              </button>
            </div>
          </section>
        </div>

        {/* Interview History */}
        <section className="surface-card p-5 space-y-3">
          <h2 className="text-sm font-semibold">Interview History</h2>
          {interviews.length === 0 ? (
            <div className="py-8 text-center text-xs text-ink-muted space-y-2">
              <Briefcase className="w-6 h-6 mx-auto text-accent/60" />
              <p>No mock interviews completed yet.</p>
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {interviews.map((i) => (
                <Link
                  key={i.id}
                  href={`/interview/${i.id}`}
                  className="p-4 rounded-xl bg-app border border-line hover:bg-warm transition-colors space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold truncate">
                      {INTERVIEW_TYPE_LABELS[i.interviewType]?.label || i.interviewType}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${
                        i.status === "completed"
                          ? "bg-ok-bg text-ok"
                          : "bg-lavender text-ink-secondary"
                      }`}
                    >
                      {i.status === "completed" ? `${i.performanceScore ?? 0}/100` : "In progress"}
                    </span>
                  </div>
                  <div className="text-[11px] text-ink-muted flex items-center justify-between">
                    <span>{i.targetRole || "General role"}</span>
                    <span>{new Date(i.createdAt).toLocaleDateString()}</span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
