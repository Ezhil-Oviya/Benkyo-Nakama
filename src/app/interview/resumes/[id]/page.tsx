"use client";

import React, { use, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Loader2, Save } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import type { ExtractedResumeProfile, ResumeRecord } from "@/types/domain";

export default function ResumeReviewPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const [resume, setResume] = useState<ResumeRecord | null>(null);
  const [profile, setProfile] = useState<ExtractedResumeProfile | null>(null);
  const [targetRole, setTargetRole] = useState("");
  const [companyInfo, setCompanyInfo] = useState("");
  const [skillsText, setSkillsText] = useState("");
  const [achievementsText, setAchievementsText] = useState("");
  const [certsText, setCertsText] = useState("");
  const [strengthsText, setStrengthsText] = useState("");
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    fetch(`/api/resumes/${id}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { resume?: ResumeRecord } | null) => {
        if (data?.resume) {
          setResume(data.resume);
          setProfile(data.resume.extractedProfile);
          setTargetRole(data.resume.targetRole || "");
          setCompanyInfo(data.resume.companyInfo || "");
          setSkillsText((data.resume.extractedProfile.technicalSkills || []).join(", "));
          setAchievementsText((data.resume.extractedProfile.achievements || []).join("\n"));
          setCertsText((data.resume.extractedProfile.certifications || []).join("\n"));
          setStrengthsText((data.resume.extractedProfile.strengths || []).join("\n"));
        }
      });
  }, [id]);

  const handleSave = async () => {
    if (!profile) return;
    setSaving(true);
    setSavedNotice(false);
    const updatedProfile: ExtractedResumeProfile = {
      ...profile,
      technicalSkills: skillsText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
      achievements: achievementsText
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean),
      certifications: certsText
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean),
      strengths: strengthsText
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean),
    };
    const res = await fetch(`/api/resumes/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        targetRole: targetRole.trim() || null,
        companyInfo: companyInfo.trim() || null,
        extractionStatus: "reviewed",
        extractedProfile: updatedProfile,
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as { resume: ResumeRecord };
      setResume(data.resume);
      setProfile(data.resume.extractedProfile);
      setSavedNotice(true);
    }
    setSaving(false);
  };

  return (
    <AppShell
      title={resume?.fileName || "Review Resume Profile"}
      subtitle="Verify and edit extracted resume details before generating mock interviews"
    >
      <div className="space-y-5">
        <Link href="/interview" className="inline-flex items-center gap-1.5 text-sm text-accent hover:underline">
          <ArrowLeft className="w-4 h-4" />
          Back to Interview Training
        </Link>

        {!resume || !profile ? (
          <div className="py-12 text-center text-sm text-ink-muted">Loading resume...</div>
        ) : (
          <div className="grid lg:grid-cols-12 gap-4 sm:gap-5">
            <div className="lg:col-span-7 surface-card p-4 sm:p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold">Structured Candidate Profile</h2>
                <span className="px-2.5 py-0.5 rounded-full bg-lavender text-[11px] text-ink-secondary">
                  {resume.extractionStatus.replace("_", " ")}
                </span>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs text-ink-secondary">Full name</label>
                  <input
                    value={profile.fullName || ""}
                    onChange={(e) => setProfile({ ...profile, fullName: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-app border border-line text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-ink-secondary">Target role</label>
                  <input
                    value={targetRole}
                    onChange={(e) => setTargetRole(e.target.value)}
                    placeholder="Software Engineer"
                    className="w-full px-3 py-2 rounded-xl bg-app border border-line text-sm"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs text-ink-secondary">Summary / Career objective</label>
                <textarea
                  rows={2}
                  value={profile.summary || ""}
                  onChange={(e) => setProfile({ ...profile, summary: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-app border border-line text-sm resize-none"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs text-ink-secondary">Technical skills (comma-separated)</label>
                <input
                  value={skillsText}
                  onChange={(e) => setSkillsText(e.target.value)}
                  placeholder="TypeScript, Python, React, PostgreSQL"
                  className="w-full px-3 py-2 rounded-xl bg-app border border-line text-sm"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs text-ink-secondary">Achievements (one per line)</label>
                <textarea
                  rows={3}
                  value={achievementsText}
                  onChange={(e) => setAchievementsText(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-app border border-line text-sm"
                />
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs text-ink-secondary">Certifications (one per line)</label>
                  <textarea
                    rows={2}
                    value={certsText}
                    onChange={(e) => setCertsText(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-app border border-line text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-ink-secondary">Personal strengths (one per line)</label>
                  <textarea
                    rows={2}
                    value={strengthsText}
                    onChange={(e) => setStrengthsText(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-app border border-line text-sm"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs text-ink-secondary">Target company notes</label>
                <textarea
                  rows={2}
                  value={companyInfo}
                  onChange={(e) => setCompanyInfo(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-app border border-line text-sm resize-none"
                />
              </div>

              <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5 pt-2 border-t border-line">
                {savedNotice ? (
                  <span className="text-xs text-ok font-medium text-center sm:text-left">Profile saved and marked reviewed.</span>
                ) : (
                  <span className="text-xs text-ink-muted text-center sm:text-left">Only verified facts should be listed.</span>
                )}
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSave}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 min-h-11 px-5 py-2 rounded-xl bg-accent text-accent-contrast text-xs font-medium cursor-pointer"
                >
                  {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  Save profile
                </button>
              </div>
            </div>

            {/* Extracted Raw Text Preview */}
            <div className="lg:col-span-5 surface-card p-4 sm:p-5 space-y-3 min-w-0">
              <h2 className="text-sm font-semibold">Extracted Resume Text</h2>
              <pre className="p-3.5 rounded-xl bg-app border border-line text-xs text-ink-secondary whitespace-pre-wrap break-words max-h-[420px] sm:max-h-[540px] overflow-y-auto leading-relaxed font-sans">
                {resume.rawText}
              </pre>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
