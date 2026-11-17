import { NextResponse } from "next/server";
import { processEsignWebhook, verifyEsignWebhook } from "@/src/lib/allotment/esign";

export async function POST(request: Request) {
  const rawBody = await request.text();
  const signature = request.headers.get("x-esign-signature") ?? "";
  if (!verifyEsignWebhook(rawBody, signature)) {
    return NextResponse.json({ error: "Invalid webhook signature." }, { status: 401 });
  }
  try {
    const body = JSON.parse(rawBody) as {
      reference?: string;
      status?: string;
      signedAt?: string;
      documentHash?: string;
    };
    if (!body.reference || !body.status) {
      return NextResponse.json({ error: "Missing e-sign event fields." }, { status: 400 });
    }
    const result = await processEsignWebhook({
      reference: body.reference,
      status: body.status,
      signedAt: body.signedAt,
      documentHash: body.documentHash,
    });
    return NextResponse.json({ received: true, success: result.success });
  } catch (error) {
    console.error("E-sign webhook processing failed:", error);
    return NextResponse.json({ error: "Could not process e-sign webhook." }, { status: 500 });
  }
}
