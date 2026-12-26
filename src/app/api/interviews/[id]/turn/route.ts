import crypto from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { AIProviderError, IntegrationNotConfiguredError } from "@/lib/ai/provider";
import { generateNextInterviewQuestion } from "@/lib/ai/services";
import { requireUser } from "@/lib/auth/session";
import {
  getMockInterviewById,
  getResumeById,
  updateMockInterview,
} from "@/lib/db/repository";
import { containsJapanese, detectLanguage } from "@/lib/japanese/language-detect";
import { buildFuriganaSegments } from "@/lib/japanese/morphology";
import type { InterviewTurn } from "@/types/domain";

const turnSchema = z.object({
  text: z.string().min(1).max(3000),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const { id } = await context.params;

  try {
    const body = await req.json();
    const parsed = turnSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Answer text is required." }, { status: 400 });
    }

    const interview = await getMockInterviewById(auth.user.id, id);
    if (!interview) {
      return NextResponse.json({ error: "Interview not found." }, { status: 404 });
    }

    const resume = interview.resumeId
      ? await getResumeById(auth.user.id, interview.resumeId)
      : null;

    const answerText = parsed.data.text.trim();
    const detectedLanguage = detectLanguage(answerText);
    const candidateFurigana = containsJapanese(answerText)
      ? await buildFuriganaSegments(answerText)
      : null;

    const candidateTurn: InterviewTurn = {
      id: crypto.randomUUID(),
      speaker: "candidate",
      text: answerText,
      furiganaSegments: candidateFurigana,
      detectedLanguage,
      timestamp: new Date().toISOString(),
    };

    const updatedTranscript = [...interview.transcript, candidateTurn];

    const next = await generateNextInterviewQuestion({
      interviewType: interview.interviewType,
      userLevel: auth.user.estimatedLevel,
      explanationLanguage: auth.user.preferences.explanationLanguage,
      targetRole: interview.targetRole,
      companyInfo: interview.companyInfo,
      resumeProfile: resume?.extractedProfile ?? null,
      transcript: updatedTranscript,
    });

    const interviewerFurigana = await buildFuriganaSegments(next.questionJapanese);
    const interviewerTurn: InterviewTurn = {
      id: crypto.randomUUID(),
      speaker: "interviewer",
      text: next.questionJapanese,
      furiganaSegments: interviewerFurigana,
      translation: next.questionTranslation,
      detectedLanguage: "ja",
      timestamp: new Date().toISOString(),
    };

    const saved = await updateMockInterview(auth.user.id, id, {
      transcript: [...updatedTranscript, interviewerTurn],
    });

    return NextResponse.json({ interview: saved, note: next.briefNote || null });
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
    return NextResponse.json({ error: "Failed to process interview answer." }, { status: 500 });
  }
}
