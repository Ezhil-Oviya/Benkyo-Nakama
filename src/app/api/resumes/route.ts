import { NextResponse } from "next/server";
import { IntegrationNotConfiguredError } from "@/lib/ai/provider";
import { extractResumeProfileWithAI } from "@/lib/ai/services";
import { requireUser } from "@/lib/auth/session";
import { getActiveAIProvider, getMaxResumeBytes } from "@/lib/config/env";
import { createResume, listResumes, saveResumeFile } from "@/lib/db/repository";
import { extractTextFromResume, validateResumeFile } from "@/lib/resume/parser";
import { EMPTY_RESUME_PROFILE, type ExtractedResumeProfile } from "@/types/domain";

export async function GET() {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const resumes = await listResumes(auth.user.id);
  return NextResponse.json({ resumes });
}

export async function POST(req: Request) {
  const auth = await requireUser();
  if (auth.error) return auth.error;

  try {
    const formData = await req.formData();
    const file = formData.get("file");
    const targetRole = String(formData.get("targetRole") || "").trim() || null;
    const companyInfo = String(formData.get("companyInfo") || "").trim() || null;

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Please select a resume file to upload." }, { status: 400 });
    }

    const { mimeType } = validateResumeFile(file.name, file.type, file.size, getMaxResumeBytes());
    const buffer = Buffer.from(await file.arrayBuffer());
    const rawText = await extractTextFromResume(buffer, file.name);

    if (!rawText || rawText.length < 10) {
      return NextResponse.json(
        {
          error:
            "Could not extract readable text from this file. If it is a scanned image PDF, please upload a text-based PDF, DOCX, or TXT file.",
        },
        { status: 422 }
      );
    }

    const filePath = await saveResumeFile(auth.user.id, file.name, buffer, mimeType);

    let extractedProfile: ExtractedResumeProfile = structuredClone(EMPTY_RESUME_PROFILE);
    let extractionStatus: "raw_only" | "ai_extracted" = "raw_only";
    let aiWarning: string | null = null;

    if (getActiveAIProvider() !== "none") {
      try {
        extractedProfile = await extractResumeProfileWithAI(rawText);
        extractionStatus = "ai_extracted";
      } catch (err) {
        if (!(err instanceof IntegrationNotConfiguredError)) {
          aiWarning =
            "Resume text was extracted and saved, but automated AI structuring failed. You can fill or edit the profile fields manually below.";
        }
      }
    } else {
      aiWarning =
        "Resume text was extracted and saved. Configure an AI provider in .env.local to auto-populate structured sections, or edit the fields manually below.";
    }

    const resume = await createResume({
      userId: auth.user.id,
      fileName: file.name,
      filePath,
      mimeType,
      rawText,
      extractedProfile,
      extractionStatus,
      targetRole,
      companyInfo,
    });

    return NextResponse.json({ resume, warning: aiWarning }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to process resume upload." },
      { status: 400 }
    );
  }
}
