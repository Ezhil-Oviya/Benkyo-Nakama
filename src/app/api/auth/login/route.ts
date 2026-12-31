import { NextResponse } from "next/server";
import { z } from "zod";
import { signSessionToken, verifyPassword } from "@/lib/auth/crypto";
import { setLocalSessionCookie, setSupabaseSessionCookies } from "@/lib/auth/session";
import { isSupabaseConfigured } from "@/lib/config/env";
import { ensureSupabaseUserProfile, findUserByEmail } from "@/lib/db/repository";
import { getSupabaseAdmin } from "@/lib/db/supabase";

const loginSchema = z.object({
  email: z.string().email("Please enter a valid email address"),
  password: z.string().min(1, "Password is required"),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.errors[0]?.message || "Invalid credentials" },
        { status: 400 }
      );
    }

    const { email, password } = parsed.data;

    if (isSupabaseConfigured()) {
      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });
      if (error || !data.user || !data.session) {
        return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
      }
      const user = await ensureSupabaseUserProfile({
        id: data.user.id,
        name: String(data.user.user_metadata?.name || email.split("@")[0]),
        email: email.trim().toLowerCase(),
      });
      const response = NextResponse.json({ user });
      setSupabaseSessionCookies(response, {
        access_token: data.session.access_token,
        refresh_token: data.session.refresh_token,
      });
      return response;
    }

    const record = await findUserByEmail(email);
    if (!record || !record.passwordHash || !verifyPassword(password, record.passwordHash)) {
      return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
    }

    const token = signSessionToken({ userId: record.id, email: record.email });
    const { passwordHash: _omit, ...publicUser } = record;
    const response = NextResponse.json({ user: publicUser });
    setLocalSessionCookie(response, token);
    return response;
  } catch (err) {
    console.error("[auth/login] error:", err);
    const detail = err instanceof Error ? err.message : "";
    return NextResponse.json(
      { error: detail ? `Sign in failed: ${detail}` : "Sign in failed. Please try again." },
      { status: 500 }
    );
  }
}
