import crypto from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { AIProviderError, IntegrationNotConfiguredError } from "@/lib/ai/provider";
import { generateNextInterviewQuestion } from "@/lib/ai/services";
import { requireUser } from "@/lib/auth/session";
import {
  createMockInterview,
  getResumeById,
  listMockInterviews,
} from "@/lib/db/repository";
import { buildFuriganaSegments } from "@/lib/japanese/morphology";

const createInterviewSchema = z.object({
  resumeId: z.string().nullable().optional(),
  interviewType: z.enum([
    "general",
    "hr",
    "technical",
    "self_introduction",
    "project_explanation",
    "behavioral",
    "workplace_etiquette",
    "advanced_n2_n1",
  ]),
  targetRole: z.string().max(120).nullable().optional(),
  companyInfo: z.string().max(500).nullable().optional(),
});

export async function GET() {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const interviews = await listMockInterviews(auth.user.id);
  return NextResponse.json({ interviews });
}

export async function POST(req: Request) {
  const auth = await requireUser();
  if (auth.error) return auth.error;

  try {
    const body = await req.json();
    const parsed = createInterviewSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid interview configuration." }, { status: 400 });
    }

    const resume = parsed.data.resumeId
      ? await getResumeById(auth.user.id, parsed.data.resumeId)
      : null;

    const targetRole = parsed.data.targetRole || resume?.targetRole || null;
    const companyInfo = parsed.data.companyInfo || resume?.companyInfo || null;

    const opening = await generateNextInterviewQuestion({
      interviewType: parsed.data.interviewType,
      userLevel: auth.user.estimatedLevel,
      explanationLanguage: auth.user.preferences.explanationLanguage,
      targetRole,
      companyInfo,
      resumeProfile: resume?.extractedProfile ?? null,
      transcript: [],
    });

    const furigana = await buildFuriganaSegments(opening.questionJapanese);

    const interview = await createMockInterview({
      userId: auth.user.id,
      resumeId: resume?.id || null,
      interviewType: parsed.data.interviewType,
      targetRole,
      companyInfo,
      transcript: [
        {
          id: crypto.randomUUID(),
          speaker: "interviewer",
          text: opening.questionJapanese,
          furiganaSegments: furigana,
          translation: opening.questionTranslation,
          detectedLanguage: "ja",
          timestamp: new Date().toISOString(),
        },
      ],
    });

    return NextResponse.json({ interview }, { status: 201 });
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
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to start mock interview." },
      { status: 500 }
    );
  }
}
