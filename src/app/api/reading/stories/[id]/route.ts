import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/session";
import { deleteReadingStory } from "@/lib/db/repository";

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const { id } = await context.params;
  await deleteReadingStory(auth.user.id, id);
  return NextResponse.json({ ok: true });
}
