import { NextResponse } from "next/server";
import { AIProviderError, IntegrationNotConfiguredError } from "@/lib/ai/provider";
import { evaluateMockInterview } from "@/lib/ai/services";
import { requireUser } from "@/lib/auth/session";
import {
  getMockInterviewById,
  getResumeById,
  recordProgressMetric,
  updateMockInterview,
} from "@/lib/db/repository";

export async function POST(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const { id } = await context.params;

  try {
    const interview = await getMockInterviewById(auth.user.id, id);
    if (!interview) {
      return NextResponse.json({ error: "Interview not found." }, { status: 404 });
    }

    const candidateAnswers = interview.transcript.filter((t) => t.speaker === "candidate");
    if (candidateAnswers.length === 0) {
      return NextResponse.json(
        { error: "Answer at least one question before requesting an evaluation." },
        { status: 400 }
      );
    }

    const resume = interview.resumeId
      ? await getResumeById(auth.user.id, interview.resumeId)
      : null;

    const feedback = await evaluateMockInterview({
      interviewType: interview.interviewType,
      explanationLanguage: auth.user.preferences.explanationLanguage,
      targetRole: interview.targetRole,
      resumeProfile: resume?.extractedProfile ?? null,
      transcript: interview.transcript,
    });

    const saved = await updateMockInterview(auth.user.id, id, {
      status: "completed",
      performanceScore: feedback.overallScore,
      estimatedLevel: feedback.estimatedLevel,
      feedback,
      completedAt: new Date().toISOString(),
    });

    await recordProgressMetric(auth.user.id, "interview_score", feedback.overallScore, {
      interviewId: id,
      interviewType: interview.interviewType,
    });

    return NextResponse.json({ interview: saved });
  } catch (err) {
    if (err instanceof IntegrationNotConfiguredError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: 503 }
      );
    }
    if (err instanceof AIProviderError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: "Failed to evaluate interview." }, { status: 500 });
  }
}
