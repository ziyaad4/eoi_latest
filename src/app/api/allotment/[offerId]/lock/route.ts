import { NextResponse } from "next/server";
import { getCurrentStaff } from "@/src/lib/current-staff";
import { hasEffectivePermission } from "@/src/lib/authorization/effective-permissions";
import { hasProjectAccess } from "@/src/lib/allotment/policy";
import { acquireOrRenewDeskLock, releaseDeskLock } from "@/src/lib/allotment/desk-lock";
import { prisma } from "@/src/lib/prisma";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ offerId: string }> },
) {
  const { offerId } = await params;
  const [staff, offer] = await Promise.all([
    getCurrentStaff(),
    prisma.offer.findUnique({
      where: { id: offerId },
      select: { id: true, projectId: true },
    }),
  ]);
  if (!staff) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!offer) {
    return NextResponse.json({ error: "Offer not found" }, { status: 404 });
  }

  const [canManage, hasAccess] = await Promise.all([
    hasEffectivePermission({
      staffId: staff.id,
      permission: "allotment:manage",
      projectId: offer.projectId,
    }),
    hasProjectAccess(staff, offer.projectId),
  ]);
  if (!canManage || !hasAccess) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  if (searchParams.get("action") === "release") {
    await releaseDeskLock(offer.id, staff.id);
    return NextResponse.json({ released: true });
  }

  const lock = await acquireOrRenewDeskLock(offer.id, staff.id);
  if (!lock.acquired) {
    return NextResponse.json(lock, { status: 409 });
  }
  return NextResponse.json(lock);
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ offerId: string }> },
) {
  const staff = await getCurrentStaff();
  if (!staff) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { offerId } = await params;
  await releaseDeskLock(offerId, staff.id);
  return NextResponse.json({ released: true });
}
