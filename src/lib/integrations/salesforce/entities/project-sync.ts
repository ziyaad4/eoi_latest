import { prisma } from "@/src/lib/prisma";
import { upsertSalesforceRecord } from "./upsert-helper";

export async function syncProjectRecord(projectId: string): Promise<void> {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true, code: true, name: true, status: true, allotmentSettings: { select: { phase: true } } },
  });
  if (!project) throw new Error("Local project record was not found.");
  const [totalInventory, availableInventory] = await Promise.all([
    prisma.inventoryUnit.count({ where: { projectId } }),
    prisma.inventoryUnit.count({ where: { projectId, status: "AVAILABLE" } }),
  ]);
  await upsertSalesforceRecord("Project__c", "Project_ID__c", project.id, {
    Name: project.name, Project_ID__c: project.id, Project_Code__c: project.code, Project_Status__c: project.status,
    Allotment_Phase__c: project.allotmentSettings?.phase ?? "DIRECT", Total_Inventory__c: totalInventory, Available_Inventory__c: availableInventory,
  });
}
