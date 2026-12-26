import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/session";
import { deleteMockInterview, getMockInterviewById } from "@/lib/db/repository";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const { id } = await context.params;
  const interview = await getMockInterviewById(auth.user.id, id);
  if (!interview) {
    return NextResponse.json({ error: "Interview not found." }, { status: 404 });
  }
  return NextResponse.json({ interview });
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const { id } = await context.params;
  await deleteMockInterview(auth.user.id, id);
  return NextResponse.json({ ok: true });
}
