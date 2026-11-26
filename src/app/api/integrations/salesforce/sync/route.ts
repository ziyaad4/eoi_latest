import { NextResponse } from "next/server";
import { getCurrentStaff } from "@/src/lib/current-staff";
import { hasStaffRole } from "@/src/lib/permissions";
import { prisma } from "@/src/lib/prisma";
import { processSalesforceSyncBatch } from "@/src/lib/integrations/salesforce/sync-processor";
import type { SalesforceSyncEntityType } from "@/src/lib/integrations/salesforce/sync-queue";

type SyncCandidate = { id: string; updatedAtMs: number };

async function fetchCandidatesSql(sql: string): Promise<SyncCandidate[]> {
  const rows = await prisma.$queryRawUnsafe<Array<{ id: string; ts: bigint | number | null }>>(sql);
  return rows.map((r) => ({ id: r.id, updatedAtMs: Number(r.ts ?? 0) * 1000 }));
}

async function enqueueNewOrUpdated(entityType: SalesforceSyncEntityType, rows: SyncCandidate[], force: boolean) {
  const validRows = rows.filter((r) => Boolean(r.id?.trim()));
  if (!validRows.length) return 0;

  const ids = validRows.map((r) => r.id);
  const activeJobs = await prisma.salesforceSyncJob.findMany({
    where: { entityType, entityId: { in: ids }, status: { in: ["PENDING", "PROCESSING", "RETRY"] } },
    select: { entityId: true },
    distinct: ["entityId"],
  });
  const activeSet = new Set(activeJobs.map((j) => j.entityId));

  const lastSyncedMap = new Map<string, number>();
  if (!force) {
    const succeededJobs = await prisma.salesforceSyncJob.groupBy({
      by: ["entityId"],
      where: { entityType, entityId: { in: ids }, status: "SUCCEEDED" },
      _max: { updatedAt: true },
    });
    for (const row of succeededJobs) {
      if (row._max.updatedAt) lastSyncedMap.set(row.entityId, row._max.updatedAt.getTime());
    }
  }

  const delta = validRows.filter((row) => {
    if (activeSet.has(row.id)) return false;
    if (force) return true;
    const lastSyncedMs = lastSyncedMap.get(row.id);
    if (lastSyncedMs == null) return true;
    return row.updatedAtMs > lastSyncedMs;
  });

  if (delta.length) {
    await prisma.salesforceSyncJob.createMany({
      data: delta.map((r) => ({ entityType, entityId: r.id, status: "PENDING", availableAt: new Date() })),
    });
  }
  return delta.length;
}

export async function POST(request: Request) {
  const staff = await getCurrentStaff();
  if (!staff) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasStaffRole(staff, "ADMIN")) return NextResponse.json({ error: "Admin access required" }, { status: 403 });

  await prisma.salesforceSyncJob.deleteMany({ where: { entityId: "" } });
  const body = (await request.json().catch(() => ({}))) as { backfill?: boolean; force?: boolean };
  let queued = 0;

  if (body.backfill || body.force) {
    const force = Boolean(body.force);
    const [projects, units, customers, enquiries, offers, eois, eoiPayments, offerPayments, costSheets, applicants, staffUsers] = await Promise.all([
      fetchCandidatesSql("SELECT id, COALESCE(UNIX_TIMESTAMP(updatedAt), 0) AS ts FROM `Project`"),
      fetchCandidatesSql("SELECT id, COALESCE(UNIX_TIMESTAMP(updatedAt), 0) AS ts FROM `InventoryUnit`"),
      fetchCandidatesSql(`
        SELECT c.id, GREATEST(
          COALESCE(UNIX_TIMESTAMP(c.updatedAt), 0),
          COALESCE((SELECT MAX(UNIX_TIMESTAMP(w.updatedAt)) FROM \`Enquiry\` e JOIN \`WalkInForm\` w ON w.enquiryId = e.id WHERE e.customerId = c.id), 0),
          COALESCE((SELECT MAX(UNIX_TIMESTAMP(ba.updatedAt)) FROM \`BookingApplicant\` ba WHERE ba.customerId = c.id), 0)
        ) AS ts FROM \`Customer\` c
      `),
      fetchCandidatesSql(`
        SELECT e.id, GREATEST(
          COALESCE(UNIX_TIMESTAMP(e.updatedAt), 0),
          COALESCE((SELECT UNIX_TIMESTAMP(w.updatedAt) FROM \`WalkInForm\` w WHERE w.enquiryId = e.id), 0)
        ) AS ts FROM \`Enquiry\` e
      `),
      fetchCandidatesSql(`
        SELECT o.id, GREATEST(
          COALESCE(UNIX_TIMESTAMP(o.updatedAt), 0),
          COALESCE((SELECT MAX(UNIX_TIMESTAMP(op.updatedAt)) FROM \`OfferPayment\` op WHERE op.offerId = o.id), 0),
          COALESCE((SELECT MAX(UNIX_TIMESTAMP(ap.updatedAt)) FROM \`AllotmentParticipant\` ap WHERE ap.offerId = o.id), 0)
        ) AS ts FROM \`Offer\` o
      `),
      fetchCandidatesSql(`
        SELECT e.id, GREATEST(
          COALESCE(UNIX_TIMESTAMP(e.updatedAt), 0),
          COALESCE((SELECT UNIX_TIMESTAMP(k.updatedAt) FROM \`KycCase\` k WHERE k.eoiId = e.id), 0),
          COALESCE((SELECT UNIX_TIMESTAMP(p.updatedAt) FROM \`Payment\` p WHERE p.eoiId = e.id), 0)
        ) AS ts FROM \`EOI\` e
      `),
      fetchCandidatesSql("SELECT id, COALESCE(UNIX_TIMESTAMP(updatedAt), 0) AS ts FROM `Payment`"),
      fetchCandidatesSql("SELECT id, COALESCE(UNIX_TIMESTAMP(updatedAt), 0) AS ts FROM `OfferPayment`"),
      fetchCandidatesSql("SELECT id, COALESCE(UNIX_TIMESTAMP(updatedAt), 0) AS ts FROM `CostSheet`"),
      fetchCandidatesSql("SELECT id, COALESCE(UNIX_TIMESTAMP(updatedAt), 0) AS ts FROM `BookingApplicant`"),
      fetchCandidatesSql("SELECT id, COALESCE(UNIX_TIMESTAMP(updatedAt), 0) AS ts FROM `StaffUser`"),
    ]);

    queued += await enqueueNewOrUpdated("PROJECT", projects, force);
    queued += await enqueueNewOrUpdated("UNIT", units, force);
    queued += await enqueueNewOrUpdated("CONTACT", customers, force);
    queued += await enqueueNewOrUpdated("ENQUIRY", enquiries, force);
    queued += await enqueueNewOrUpdated("OFFER", offers, force);
    queued += await enqueueNewOrUpdated("EOI", eois, force);
    queued += await enqueueNewOrUpdated("PRE_PAYMENT", [...eoiPayments, ...offerPayments], force);
    queued += await enqueueNewOrUpdated("COST_SHEET", costSheets, force);
    queued += await enqueueNewOrUpdated("APPLICANT", applicants, force);
    queued += await enqueueNewOrUpdated("STAFF_USER", staffUsers, force);
  } else {
    await prisma.salesforceSyncJob.updateMany({
      where: { status: { in: ["RETRY", "FAILED"] } },
      data: { status: "PENDING", availableAt: new Date(), attempts: 0 },
    });
  }

  const batch = await processSalesforceSyncBatch(100);
  const [pending, failed, sampleError] = await Promise.all([
    prisma.salesforceSyncJob.count({ where: { status: { in: ["PENDING", "RETRY", "PROCESSING"] } } }),
    prisma.salesforceSyncJob.count({ where: { status: "FAILED" } }),
    prisma.salesforceSyncJob.findFirst({
      where: { status: { in: ["RETRY", "FAILED"] }, lastError: { not: null } },
      orderBy: { updatedAt: "desc" },
      select: { entityType: true, lastError: true },
    }),
  ]);

  return NextResponse.json({
    success: true,
    queued,
    ...batch,
    pending,
    failed,
    message: `Synced ${batch.succeeded} record(s)${queued ? ` (${queued} queued)` : " (all up to date)"}. Pending: ${pending}, Failed: ${failed}.${sampleError ? ` Last error (${sampleError.entityType}): ${sampleError.lastError}` : ""}`,
  });
}
