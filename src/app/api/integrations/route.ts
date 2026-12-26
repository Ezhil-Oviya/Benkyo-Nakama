import { NextResponse } from "next/server";
import { getIntegrationStatus } from "@/lib/config/env";

export async function GET() {
  return NextResponse.json(getIntegrationStatus());
}
