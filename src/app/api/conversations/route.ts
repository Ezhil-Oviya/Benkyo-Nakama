import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth/session";
import {
  createConversation,
  deleteAllConversations,
  listConversations,
} from "@/lib/db/repository";

const createSchema = z.object({
  title: z.string().max(120).optional(),
  conversationMode: z.enum(["learning", "rapid"]).default("learning"),
  topic: z.string().max(80).nullable().optional(),
});

export async function GET() {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const conversations = await listConversations(auth.user.id);
  return NextResponse.json({ conversations });
}

export async function POST(req: Request) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  try {
    const body = await req.json();
    const parsed = createSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid conversation parameters." }, { status: 400 });
    }
    const conversation = await createConversation({
      userId: auth.user.id,
      title: parsed.data.title,
      conversationMode: parsed.data.conversationMode,
      topic: parsed.data.topic ?? null,
    });
    return NextResponse.json({ conversation }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Failed to create conversation." }, { status: 500 });
  }
}

export async function DELETE() {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  await deleteAllConversations(auth.user.id);
  return NextResponse.json({ ok: true });
}
