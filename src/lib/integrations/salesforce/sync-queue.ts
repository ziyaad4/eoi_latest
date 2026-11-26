import type { Prisma } from "@/src/generated/prisma/client";
type Transaction = Prisma.TransactionClient;
export type SalesforceSyncEntityType = "PROJECT" | "UNIT" | "CONTACT" | "ENQUIRY" | "OFFER" | "EOI" | "PRE_PAYMENT" | "COST_SHEET" | "APPLICANT" | "STAFF_USER";

export async function enqueueSalesforceSync(tx: Transaction, entityType: SalesforceSyncEntityType, entityId: string): Promise<void> {
  if (!entityId?.trim()) return;
  await tx.salesforceSyncJob.create({ data: { entityType, entityId, status: "PENDING", availableAt: new Date() } });
}
export async function enqueueSalesforceProjectSync(tx: Transaction, projectId: string): Promise<void> {
  await enqueueSalesforceSync(tx, "PROJECT", projectId);
}
