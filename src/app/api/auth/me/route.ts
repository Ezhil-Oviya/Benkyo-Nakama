import { NextResponse } from "next/server";
import { z } from "zod";
import { clearAuthCookies, requireUser } from "@/lib/auth/session";
import { deleteUserAccount, updateUserProfile } from "@/lib/db/repository";

const preferencesSchema = z.object({
  theme: z.enum(["light", "dark", "system"]).optional(),
  explanationLanguage: z.enum(["en", "ta"]).optional(),
  autoDetectLanguage: z.boolean().optional(),
  furiganaEnabled: z.boolean().optional(),
  voiceOutputEnabled: z.boolean().optional(),
  speakingSpeed: z.number().min(0.6).max(1.5).optional(),
  voiceName: z.string().max(160).optional(),
  correctionIntensity: z.enum(["gentle", "balanced", "detailed"]).optional(),
  vocabularyDifficulty: z.enum(["adaptive", "easier", "challenging"]).optional(),
  preferredTopics: z.array(z.string().max(60)).max(20).optional(),
  learningObjectives: z.array(z.string().max(80)).max(12).optional(),
  onboardingCompleted: z.boolean().optional(),
});

const patchSchema = z.object({
  name: z.string().min(1).max(80).optional(),
  estimatedLevel: z.enum(["N5", "N4", "N3", "N2", "N1"]).optional(),
  preferences: preferencesSchema.optional(),
});

export async function GET() {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  return NextResponse.json({ user: auth.user });
}

export async function PATCH(req: Request) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  try {
    const body = await req.json();
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.errors[0]?.message || "Invalid profile update" },
        { status: 400 }
      );
    }
    const updated = await updateUserProfile(auth.user.id, parsed.data);
    return NextResponse.json({ user: updated });
  } catch {
    return NextResponse.json({ error: "Failed to update settings." }, { status: 500 });
  }
}

export async function DELETE() {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  try {
    await deleteUserAccount(auth.user.id);
    const response = NextResponse.json({ ok: true });
    clearAuthCookies(response);
    return response;
  } catch {
    return NextResponse.json({ error: "Failed to delete account." }, { status: 500 });
  }
}
