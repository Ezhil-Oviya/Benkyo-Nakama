import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/auth/crypto";
import { isSupabaseConfigured } from "@/lib/config/env";
import { ensureSupabaseUserProfile, findUserById } from "@/lib/db/repository";
import { getSupabaseAdmin } from "@/lib/db/supabase";
import type { PublicUser } from "@/types/domain";

export async function getCurrentUser(): Promise<PublicUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE.name)?.value;

  if (isSupabaseConfigured()) {
    const accessToken = cookieStore.get("bn_sb_access")?.value;
    if (!accessToken) return null;
    try {
      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase.auth.getUser(accessToken);
      if (error || !data.user) return null;
      const user = await findUserById(data.user.id);
      if (user) return user;
      return ensureSupabaseUserProfile({
        id: data.user.id,
        name: String(data.user.user_metadata?.name || data.user.email?.split("@")[0] || "Learner"),
        email: data.user.email || "",
      });
    } catch {
      return null;
    }
  }

  const session = verifySessionToken(token);
  if (!session) return null;
  return findUserById(session.userId);
}

export function setLocalSessionCookie(response: NextResponse, token: string): void {
  const isHttps = process.env.NEXT_PUBLIC_APP_URL?.startsWith("https://") ?? false;
  response.cookies.set(SESSION_COOKIE.name, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttps,
    path: "/",
    maxAge: SESSION_COOKIE.maxAge,
  });
}

export function clearAuthCookies(response: NextResponse): void {
  response.cookies.set(SESSION_COOKIE.name, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  response.cookies.set("bn_sb_access", "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

export async function requireUser(): Promise<
  { user: PublicUser; error?: never } | { user?: never; error: NextResponse }
> {
  const user = await getCurrentUser();
  if (!user) {
    return {
      error: NextResponse.json({ error: "Authentication required" }, { status: 401 }),
    };
  }
  return { user };
}
