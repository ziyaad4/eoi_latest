import { prisma } from "@/src/lib/prisma";
import { SalesforceApiError } from "./api-client";
import type { SalesforceSyncEntityType } from "./sync-queue";
import { syncProjectRecord } from "./entities/project-sync";
import { syncUnitRecord } from "./entities/unit-sync";
import { syncContactRecord } from "./entities/contact-sync";
import { syncEnquiryRecord } from "./entities/enquiry-sync";
import { syncOfferRecord } from "./entities/offer-sync";
import { syncEoiRecord } from "./entities/eoi-sync";
import { syncPrePaymentRecord } from "./entities/prepayment-sync";
import { syncCostSheetRecord } from "./entities/cost-sheet-sync";
import { syncApplicantRecord } from "./entities/applicant-sync";
import { syncStaffUserRecord } from "./entities/staff-user-sync";

const MAX_ATTEMPTS = 8;
const STALE_LOCK_MS = 2 * 60 * 1000;
const ENTITY_PRIORITY: SalesforceSyncEntityType[] = ["PROJECT", "UNIT", "CONTACT", "ENQUIRY", "OFFER", "EOI", "PRE_PAYMENT", "COST_SHEET", "APPLICANT", "STAFF_USER"];

export type SyncBatchResult = { processed: number; succeeded: number; retried: number; failed: number };

async function dispatchEntity(entityType: string, entityId: string): Promise<void> {
  switch (entityType as SalesforceSyncEntityType) {
    case "PROJECT": return syncProjectRecord(entityId);
    case "UNIT": return syncUnitRecord(entityId);
    case "CONTACT": return syncContactRecord(entityId);
    case "ENQUIRY": return syncEnquiryRecord(entityId);
    case "OFFER": return syncOfferRecord(entityId);
    case "EOI": return syncEoiRecord(entityId);
    case "PRE_PAYMENT": return syncPrePaymentRecord(entityId);
    case "COST_SHEET": return syncCostSheetRecord(entityId);
    case "APPLICANT": return syncApplicantRecord(entityId);
    case "STAFF_USER": return syncStaffUserRecord(entityId);
    default: throw new Error(`Unsupported Salesforce sync entity type: ${entityType}`);
  }
}

export async function processSalesforceSyncBatch(batchSize = 25, onlyEntityType?: SalesforceSyncEntityType): Promise<SyncBatchResult> {
  const limit = Math.min(Math.max(Math.trunc(batchSize), 1), 100);
  const now = new Date();
  await prisma.salesforceSyncJob.updateMany({
    where: { ...(onlyEntityType ? { entityType: onlyEntityType } : {}), status: "PROCESSING", lockedAt: { lt: new Date(now.getTime() - STALE_LOCK_MS) } },
    data: { status: "RETRY", lockedAt: null, availableAt: now },
  });

  const result: SyncBatchResult = { processed: 0, succeeded: 0, retried: 0, failed: 0 };
  for (const entityType of onlyEntityType ? [onlyEntityType] : ENTITY_PRIORITY) {
    while (result.processed < limit) {
      const candidate = await prisma.salesforceSyncJob.findFirst({
        where: { entityType, status: { in: ["PENDING", "RETRY"] }, availableAt: { lte: new Date() } },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        select: { id: true, entityType: true, entityId: true, attempts: true, status: true },
      });
      if (!candidate) break;
      const claimed = await prisma.salesforceSyncJob.updateMany({
        where: { id: candidate.id, status: candidate.status },
        data: { status: "PROCESSING", lockedAt: new Date(), attempts: { increment: 1 } },
      });
      if (claimed.count !== 1) continue;
      result.processed += 1;
      try {
        await dispatchEntity(candidate.entityType, candidate.entityId);
        await prisma.salesforceSyncJob.updateMany({
          where: { id: candidate.id, status: "PROCESSING" },
          data: { status: "SUCCEEDED", lockedAt: null, completedAt: new Date(), lastError: null },
        });
        result.succeeded += 1;
      } catch (error) {
        const attempts = candidate.attempts + 1;
        const permanent = attempts >= MAX_ATTEMPTS;
        const safeMessage = error instanceof SalesforceApiError || error instanceof Error ? error.message : "Salesforce synchronization failed.";
        await prisma.salesforceSyncJob.updateMany({
          where: { id: candidate.id, status: "PROCESSING" },
          data: { status: permanent ? "FAILED" : "RETRY", lockedAt: null, availableAt: new Date(Date.now() + Math.min(2 ** attempts, 360) * 60_000), lastError: safeMessage.slice(0, 500) },
        });
        if (permanent) result.failed += 1; else result.retried += 1;
      }
    }
  }
  return result;
}
