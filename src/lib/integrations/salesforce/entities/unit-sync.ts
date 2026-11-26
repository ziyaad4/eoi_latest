import { prisma } from "@/src/lib/prisma";
import { upsertSalesforceRecord } from "./upsert-helper";

export async function syncUnitRecord(unitId: string): Promise<void> {
  const unit = await prisma.inventoryUnit.findUnique({
    where: { id: unitId },
    select: { id: true, projectId: true, code: true, type: true, status: true, tower: { select: { code: true } }, inventoryHolds: { where: { status: "ACTIVE" }, orderBy: { createdAt: "desc" }, take: 1, select: { expiresAt: true } } },
  });
  if (!unit) throw new Error("Local inventory unit record was not found.");
  await upsertSalesforceRecord("Inventory_Unit__c", "Unit_ID__c", unit.id, {
    Name: unit.code, Unit_ID__c: unit.id, Project__r: { Project_ID__c: unit.projectId }, Tower_Code__c: unit.tower?.code ?? null,
    Unit_Code__c: unit.code, Typology__c: unit.type, Unit_Status__c: unit.status, Hold_Expires_At__c: unit.inventoryHolds[0]?.expiresAt?.toISOString() ?? null,
  });
}
