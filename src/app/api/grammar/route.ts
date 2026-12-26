import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/session";
import { listGrammarAnalysis } from "@/lib/db/repository";

export async function GET() {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const items = await listGrammarAnalysis(auth.user.id);

  const categoryCounts: Record<string, number> = {};
  for (const item of items) {
    categoryCounts[item.mistakeCategory] = (categoryCounts[item.mistakeCategory] || 0) + 1;
  }

  return NextResponse.json({
    analyses: items,
    summary: {
      totalIssues: items.length,
      categoryCounts,
    },
  });
}
