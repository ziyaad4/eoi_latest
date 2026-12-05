import { prisma } from "@/src/lib/prisma";

export const DESK_LOCK_TTL_MS = 90_000;

export type DeskLockResult =
  | { acquired: true }
  | { acquired: false; heldByName: string; expiresAt: string | null };

export async function acquireOrRenewDeskLock(
  offerId: string,
  staffId: string,
): Promise<DeskLockResult> {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + DESK_LOCK_TTL_MS);

  const updated = await prisma.offer.updateMany({
    where: {
      id: offerId,
      OR: [
        { activeDeskStaffId: null },
        { activeDeskStaffId: staffId },
        { activeDeskExpiresAt: null },
        { activeDeskExpiresAt: { lte: now } },
      ],
    },
    data: {
      activeDeskStaffId: staffId,
      activeDeskExpiresAt: expiresAt,
    },
  });

  if (updated.count === 1) {
    return { acquired: true };
  }

  const current = await prisma.offer.findUnique({
    where: { id: offerId },
    select: { activeDeskStaffId: true, activeDeskExpiresAt: true },
  });

  if (
    !current ||
    !current.activeDeskStaffId ||
    current.activeDeskStaffId === staffId ||
    !current.activeDeskExpiresAt ||
    current.activeDeskExpiresAt <= now
  ) {
    return { acquired: true };
  }

  const holder = await prisma.staffUser.findUnique({
    where: { id: current.activeDeskStaffId },
    select: { fullName: true },
  });

  return {
    acquired: false,
    heldByName: holder?.fullName ?? "another staff member",
    expiresAt: current.activeDeskExpiresAt.toISOString(),
  };
}

export async function releaseDeskLock(offerId: string, staffId: string) {
  await prisma.offer.updateMany({
    where: {
      id: offerId,
      activeDeskStaffId: staffId,
    },
    data: {
      activeDeskStaffId: null,
      activeDeskExpiresAt: null,
    },
  });
}

export async function assertDeskLock(offerId: string, staffId: string) {
  const now = new Date();
  const offer = await prisma.offer.findUnique({
    where: { id: offerId },
    select: { activeDeskStaffId: true, activeDeskExpiresAt: true },
  });

  if (
    offer?.activeDeskStaffId &&
    offer.activeDeskStaffId !== staffId &&
    offer.activeDeskExpiresAt &&
    offer.activeDeskExpiresAt > now
  ) {
    throw new Error("DESK_LOCKED_BY_OTHER");
  }
}
