import { NextResponse } from "next/server";
import { isAuthorizedCronRequest } from "@/src/lib/allotment/cron-auth";
import { processSalesforceSyncBatch } from "@/src/lib/integrations/salesforce/sync-processor";

export async function POST(request: Request) {
  if (!isAuthorizedCronRequest(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const result = await processSalesforceSyncBatch(50);
  return NextResponse.json({ success: true, ...result });
}
