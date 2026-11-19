import { NextResponse } from "next/server";
import { isAuthorizedCronRequest } from "@/src/lib/allotment/cron-auth";
import { prisma } from "@/src/lib/prisma";
import { sendAllotmentInvitationEmail } from "@/src/lib/allotment-invitation-email";
function authorized(request: Request) {
  return isAuthorizedCronRequest(request.headers.get("authorization"), process.env.CRON_SECRET);
}
export async function POST(request: Request) {
  if (!authorized(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const now = new Date();
  await prisma.allotmentInvitation.updateMany({ where: { status: "SENDING", updatedAt: { lt: new Date(now.getTime() - 15 * 60_000) } }, data: { status: "FAILED", lastError: "Delivery worker lease expired; safe to retry." } });
  const retryAfter = new Date(now.getTime() - 5 * 60_000);
  // Optional single-record targeting supports safe, authenticated delivery tests.
  const invitationId = new URL(request.url).searchParams.get("invitationId");
  const due = await prisma.allotmentInvitation.findMany({
    where: {
      ...(invitationId ? { id: invitationId } : {}),
      OR: [
        { status: { in: ["PENDING", "READY"] } },
        { status: "FAILED", updatedAt: { lt: retryAfter } },
      ],
      scheduledAt: { lte: now },
      participant: { schedule: { status: "SCHEDULED", allotmentDate: { gt: now } } },
    },
    select: { id: true }, orderBy: { scheduledAt: "asc" }, take: 50,
  });
  let sent = 0; let failed = 0;
  for (const item of due) {
    const claim = await prisma.allotmentInvitation.updateMany({ where: { id: item.id, status: { in: ["PENDING", "READY", "FAILED"] } }, data: { status: "SENDING", lastError: null } });
    if (claim.count !== 1) continue;
    try {
      const invitation = await prisma.allotmentInvitation.findUnique({ where: { id: item.id }, select: { participant: { select: {
        customer: { select: { fullName: true, email: true } },
        offer: { select: { offerNumber: true, eoi: { select: { eoiNumber: true } }, project: { select: { name: true } }, createdBy: { select: { fullName: true, phoneNumber: true, authEmail: true } } } },
        eoi: { select: { eoiNumber: true, project: { select: { name: true } }, createdBy: { select: { fullName: true, phoneNumber: true, authEmail: true } } } },
        schedule: { select: { allotmentDate: true, venue: true, timeSlot: true, format: true, status: true } },
      } } } });
      const participant = invitation?.participant; const offer = participant?.offer; const eoi = participant?.eoi; const schedule = participant?.schedule; const customer = participant?.customer;
      const projectName = offer?.project.name ?? eoi?.project.name;
      const eoiNumber = offer?.eoi?.eoiNumber ?? offer?.offerNumber ?? eoi?.eoiNumber;
      const manager = offer?.createdBy ?? eoi?.createdBy;
      if (!invitation || (!offer && !eoi) || !schedule || schedule.status !== "SCHEDULED" || !customer?.email || !projectName || !eoiNumber || !manager) throw new Error("CUSTOMER_EMAIL_OR_SCHEDULE_UNAVAILABLE");
      await sendAllotmentInvitationEmail({ to: customer.email, customerName: customer.fullName, projectName, allotmentDate: schedule.allotmentDate, venue: schedule.venue, timeSlot: schedule.timeSlot, format: schedule.format, eoiNumber, managerName: manager.fullName, managerContact: manager.phoneNumber ?? manager.authEmail });
      await prisma.allotmentInvitation.update({ where: { id: item.id }, data: { status: "SENT", sentAt: new Date(), lastError: null } }); sent++;
    } catch (error) {
      const safeMessage = error instanceof Error ? error.message.slice(0, 450) : "EMAIL_DELIVERY_FAILED";
      await prisma.allotmentInvitation.update({ where: { id: item.id }, data: { status: "FAILED", lastError: safeMessage } }); failed++;
    }
  }
  return NextResponse.json({ processed: sent + failed, sent, failed });
}
