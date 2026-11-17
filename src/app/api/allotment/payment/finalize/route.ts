import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/src/lib/prisma";
import { finalizeOfferAfterPayment } from "@/src/lib/allotment/offer-payments";

export async function POST(request: Request) {
  try {
    const body: unknown = await request.json();
    if (typeof body !== "object" || body === null || Array.isArray(body)) {
      return NextResponse.json({ error: "Invalid request." }, { status: 400 });
    }
    const token = (body as Record<string, unknown>).token;
    if (typeof token !== "string" || !/^[A-Za-z0-9_-]{32,100}$/.test(token)) {
      return NextResponse.json({ error: "Invalid booking link." }, { status: 400 });
    }
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const now = new Date();
    const link = await prisma.customerLink.findUnique({
      where: { tokenHash },
      select: {
        id: true, offerId: true, purpose: true, expiresAt: true, revokedAt: true, useCount: true, maxUses: true, costSheetId: true,
        costSheet: { select: { status: true, dueNowPaise: true } },
        offer: { select: { bookingApplicants: { select: { id: true } } } },
      },
    });
    if (!link || link.purpose !== "BOOKING" || link.revokedAt || link.expiresAt <= now ||
        link.useCount >= link.maxUses || link.costSheet?.status !== "APPROVED" ||
        !link.costSheet || link.costSheet.dueNowPaise > 0n || link.offer.bookingApplicants.length === 0) {
      return NextResponse.json({ error: "This booking is not ready to finalize." }, { status: 409 });
    }
    const consentCount = await prisma.consentRecord.count({
      where: { offerId: link.offerId, customerLinkId: link.id, costSheetId: link.costSheetId },
    });
    if (consentCount < 2) return NextResponse.json({ error: "Customer consent is required." }, { status: 409 });

    const completion = await finalizeOfferAfterPayment(link.offerId);
    await prisma.customerLink.update({
      where: { id: link.id },
      data: { expiresAt: new Date(now.getTime() + 30 * 24 * 60 * 60_000) },
    });
    return NextResponse.json({
      success: true,
      closedWon: completion.closedWon,
      holdActive: completion.holdActive,
      allotmentDate: completion.allotmentDate?.toISOString() ?? null,
    });
  } catch (error) {
    console.error("Allotment no-payment finalization error:", error);
    return NextResponse.json({ error: "Could not finalize this booking." }, { status: 500 });
  }
}
