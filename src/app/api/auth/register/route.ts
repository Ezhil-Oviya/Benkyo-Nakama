import { NextResponse } from "next/server";
import { z } from "zod";
import { hashPassword, signSessionToken } from "@/lib/auth/crypto";
import { setLocalSessionCookie } from "@/lib/auth/session";
import { isSupabaseConfigured } from "@/lib/config/env";
import { createLocalUser, ensureSupabaseUserProfile } from "@/lib/db/repository";
import { getSupabaseAdmin } from "@/lib/db/supabase";

const registerSchema = z.object({
  name: z.string().min(1, "Name is required").max(80),
  email: z.string().email("Please enter a valid email address"),
  password: z.string().min(8, "Password must be at least 8 characters").max(128),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.errors[0]?.message || "Invalid registration details" },
        { status: 400 }
      );
    }

    const { name, email, password } = parsed.data;

    if (isSupabaseConfigured()) {
      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase.auth.signUp({
        email: email.trim().toLowerCase(),
        password,
        options: { data: { name: name.trim() } },
      });
      if (error || !data.user) {
        return NextResponse.json(
          { error: error?.message || "Could not create account" },
          { status: 400 }
        );
      }
      const user = await ensureSupabaseUserProfile({
        id: data.user.id,
        name: name.trim(),
        email: email.trim().toLowerCase(),
      });
      const response = NextResponse.json({ user }, { status: 201 });
      if (data.session?.access_token) {
        const isHttps =
          process.env.NEXT_PUBLIC_APP_URL?.startsWith("https://") ??
          process.env.NODE_ENV === "production";
        response.cookies.set("bn_sb_access", data.session.access_token, {
          httpOnly: true,
          sameSite: "lax",
          secure: isHttps,
          path: "/",
          maxAge: 60 * 60 * 24 * 7,
        });
      }
      return response;
    }

    const passwordHash = hashPassword(password);
    const user = await createLocalUser({ name, email, passwordHash });
    const token = signSessionToken({ userId: user.id, email: user.email });
    const response = NextResponse.json({ user }, { status: 201 });
    setLocalSessionCookie(response, token);
    return response;
  } catch (err) {
    console.error("[auth/register] error:", err);
    if (err instanceof Error && err.message === "EMAIL_EXISTS") {
      return NextResponse.json(
        { error: "An account with this email already exists." },
        { status: 409 }
      );
    }
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === "EROFS" || code === "EACCES") {
      return NextResponse.json(
        {
          error:
            "Database is not configured on this server. Add NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY in Vercel Environment Variables and redeploy.",
        },
        { status: 503 }
      );
    }
    const detail = err instanceof Error ? err.message : "";
    return NextResponse.json(
      {
        error: detail
          ? `Registration failed: ${detail}`
          : "Registration failed. Please try again.",
      },
      { status: 500 }
    );
  }
}
