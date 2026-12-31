import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/auth/crypto";
import { isSupabaseConfigured } from "@/lib/config/env";
import { ensureSupabaseUserProfile, findUserById } from "@/lib/db/repository";
import { getSupabaseAdmin } from "@/lib/db/supabase";
import type { PublicUser } from "@/types/domain";

const PERSISTENT_COOKIE_MAX_AGE = 60 * 60 * 24 * 365; // 1 year persistent session

export const SB_ACCESS_COOKIE = "bn_sb_access";
export const SB_REFRESH_COOKIE = "bn_sb_refresh";

function isCookieSecure(): boolean {
  return (
    process.env.NEXT_PUBLIC_APP_URL?.startsWith("https://") ??
    process.env.NODE_ENV === "production"
  );
}

export function setSupabaseSessionCookies(
  response: NextResponse,
  session: { access_token: string; refresh_token?: string | null }
): void {
  const secure = isCookieSecure();
  response.cookies.set(SB_ACCESS_COOKIE, session.access_token, {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    maxAge: PERSISTENT_COOKIE_MAX_AGE,
  });
  if (session.refresh_token) {
    response.cookies.set(SB_REFRESH_COOKIE, session.refresh_token, {
      httpOnly: true,
      sameSite: "lax",
      secure,
      path: "/",
      maxAge: PERSISTENT_COOKIE_MAX_AGE,
    });
  }
}

async function persistRefreshedCookiesInRoute(session: {
  access_token: string;
  refresh_token: string;
}): Promise<void> {
  try {
    const cookieStore = await cookies();
    const secure = isCookieSecure();
    cookieStore.set(SB_ACCESS_COOKIE, session.access_token, {
      httpOnly: true,
      sameSite: "lax",
      secure,
      path: "/",
      maxAge: PERSISTENT_COOKIE_MAX_AGE,
    });
    cookieStore.set(SB_REFRESH_COOKIE, session.refresh_token, {
      httpOnly: true,
      sameSite: "lax",
      secure,
      path: "/",
      maxAge: PERSISTENT_COOKIE_MAX_AGE,
    });
  } catch {
    // Calling cookies().set() is disallowed inside Server Components; safe to ignore there.
  }
}

export async function refreshSupabaseSession(): Promise<{
  user: PublicUser;
  access_token: string;
  refresh_token: string;
} | null> {
  if (!isSupabaseConfigured()) return null;
  const cookieStore = await cookies();
  const refreshToken = cookieStore.get(SB_REFRESH_COOKIE)?.value;
  if (!refreshToken) return null;

  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase.auth.refreshSession({
      refresh_token: refreshToken,
    });
    if (error || !data.session || !data.user) {
      return null;
    }

    await persistRefreshedCookiesInRoute({
      access_token: data.session.access_token,
      refresh_token: data.session.refresh_token,
    });

    let user = await findUserById(data.user.id);
    if (!user) {
      user = await ensureSupabaseUserProfile({
        id: data.user.id,
        name: String(data.user.user_metadata?.name || data.user.email?.split("@")[0] || "Learner"),
        email: data.user.email || "",
      });
    }

    return {
      user,
      access_token: data.session.access_token,
      refresh_token: data.session.refresh_token,
    };
  } catch {
    return null;
  }
}

export async function getCurrentUser(): Promise<PublicUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE.name)?.value;

  if (isSupabaseConfigured()) {
    const accessToken = cookieStore.get(SB_ACCESS_COOKIE)?.value;
    if (accessToken) {
      try {
        const supabase = getSupabaseAdmin();
        const { data, error } = await supabase.auth.getUser(accessToken);
        if (!error && data.user) {
          const user = await findUserById(data.user.id);
          if (user) return user;
          return ensureSupabaseUserProfile({
            id: data.user.id,
            name: String(
              data.user.user_metadata?.name || data.user.email?.split("@")[0] || "Learner"
            ),
            email: data.user.email || "",
          });
        }
      } catch {
        // Fall through to silent refresh below
      }
    }

    // Access token missing or expired (Supabase JWTs expire in 1 hour):
    // silently refresh using the long-lived refresh token cookie!
    const refreshed = await refreshSupabaseSession();
    return refreshed ? refreshed.user : null;
  }

  const session = verifySessionToken(token);
  if (!session) return null;
  return findUserById(session.userId);
}

export function setLocalSessionCookie(response: NextResponse, token: string): void {
  response.cookies.set(SESSION_COOKIE.name, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: isCookieSecure(),
    path: "/",
    maxAge: PERSISTENT_COOKIE_MAX_AGE,
  });
}

export function clearAuthCookies(response: NextResponse): void {
  response.cookies.set(SESSION_COOKIE.name, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  response.cookies.set(SB_ACCESS_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  response.cookies.set(SB_REFRESH_COOKIE, "", {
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
