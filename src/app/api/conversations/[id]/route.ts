import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth/session";
import {
  deleteConversation,
  getConversationWithMessages,
  updateConversation,
} from "@/lib/db/repository";

const patchSchema = z.object({
  title: z.string().min(1).max(120).optional(),
  conversationMode: z.enum(["learning", "rapid"]).optional(),
  durationSeconds: z.number().min(0).max(86400).optional(),
  endedAt: z.string().nullable().optional(),
});

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const { id } = await context.params;
  const data = await getConversationWithMessages(auth.user.id, id);
  if (!data) {
    return NextResponse.json({ error: "Conversation not found." }, { status: 404 });
  }
  return NextResponse.json(data);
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
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid update." }, { status: 400 });
    }
    const updated = await updateConversation(auth.user.id, id, parsed.data);
    if (!updated) {
      return NextResponse.json({ error: "Conversation not found." }, { status: 404 });
    }
    return NextResponse.json({ conversation: updated });
  } catch {
    return NextResponse.json({ error: "Failed to update conversation." }, { status: 500 });
  }
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const { id } = await context.params;
  await deleteConversation(auth.user.id, id);
  return NextResponse.json({ ok: true });
}
