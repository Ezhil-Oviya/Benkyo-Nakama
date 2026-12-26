import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth/session";
import { deleteResume, getResumeById, updateResume } from "@/lib/db/repository";

const profilePatchSchema = z.object({
  targetRole: z.string().max(120).nullable().optional(),
  companyInfo: z.string().max(500).nullable().optional(),
  extractionStatus: z.enum(["raw_only", "ai_extracted", "reviewed"]).optional(),
  extractedProfile: z
    .object({
      fullName: z.string().optional(),
      summary: z.string().optional(),
      education: z.array(
        z.object({
          degree: z.string(),
          institution: z.string(),
          year: z.string().optional(),
          details: z.string().optional(),
        })
      ),
      technicalSkills: z.array(z.string()),
      projects: z.array(
        z.object({
          name: z.string(),
          description: z.string(),
          technologies: z.array(z.string()).optional(),
          outcomes: z.string().optional(),
        })
      ),
      internships: z.array(
        z.object({
          role: z.string(),
          company: z.string(),
          duration: z.string().optional(),
          highlights: z.string().optional(),
        })
      ),
      experience: z.array(
        z.object({
          role: z.string(),
          company: z.string(),
          duration: z.string().optional(),
          highlights: z.string().optional(),
        })
      ),
      achievements: z.array(z.string()),
      certifications: z.array(z.string()),
      strengths: z.array(z.string()),
    })
    .optional(),
});

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const { id } = await context.params;
  const resume = await getResumeById(auth.user.id, id);
  if (!resume) {
    return NextResponse.json({ error: "Resume not found." }, { status: 404 });
  }
  return NextResponse.json({ resume });
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const { id } = await context.params;
  try {
    const body = await req.json();
    const parsed = profilePatchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid resume profile update." }, { status: 400 });
    }
    const updated = await updateResume(auth.user.id, id, parsed.data);
    if (!updated) {
      return NextResponse.json({ error: "Resume not found." }, { status: 404 });
    }
    return NextResponse.json({ resume: updated });
  } catch {
    return NextResponse.json({ error: "Failed to update resume." }, { status: 500 });
  }
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const { id } = await context.params;
  await deleteResume(auth.user.id, id);
  return NextResponse.json({ ok: true });
}
