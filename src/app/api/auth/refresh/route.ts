import { NextResponse } from "next/server";
import {
  getCurrentUser,
  refreshSupabaseSession,
  setSupabaseSessionCookies,
} from "@/lib/auth/session";
import { isSupabaseConfigured } from "@/lib/config/env";

export async function POST() {
  if (isSupabaseConfigured()) {
    const refreshed = await refreshSupabaseSession();
    if (!refreshed) {
      return NextResponse.json({ error: "Session expired" }, { status: 401 });
    }
    const response = NextResponse.json({ user: refreshed.user });
    setSupabaseSessionCookies(response, {
      access_token: refreshed.access_token,
      refresh_token: refreshed.refresh_token,
    });
    return response;
  }

  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Session expired" }, { status: 401 });
  }
  return NextResponse.json({ user });
}
