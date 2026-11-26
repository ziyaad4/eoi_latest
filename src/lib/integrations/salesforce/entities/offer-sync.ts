import { prisma } from "@/src/lib/prisma";
import { decimalToNumber, isoDate, paiseToRupees, upsertSalesforceRecord } from "./upsert-helper";
import { syncContactRecord } from "./contact-sync";
import { syncProjectRecord } from "./project-sync";
import { syncEnquiryRecord } from "./enquiry-sync";
import { syncUnitRecord } from "./unit-sync";

export async function syncOfferRecord(offerId: string): Promise<void> {
  const offer = await prisma.offer.findUnique({
    where: { id: offerId },
    select: {
      id: true, offerNumber: true, customerId: true, enquiryId: true, projectId: true, inventoryUnitId: true, status: true, workflowStage: true, baseAmount: true, discountAmount: true, finalAmount: true, closedWonAt: true,
      bookingPayments: { where: { status: "REALISED" }, select: { amountPaise: true } },
      allotmentParticipants: { orderBy: { createdAt: "desc" }, take: 1, select: { schedule: { select: { allotmentDate: true, venue: true, timeSlot: true, format: true } } } },
    },
  });
  if (!offer) throw new Error("Local offer record was not found.");
  await syncContactRecord(offer.customerId);
  await syncProjectRecord(offer.projectId);
  if (offer.enquiryId) await syncEnquiryRecord(offer.enquiryId);
  if (offer.inventoryUnitId) await syncUnitRecord(offer.inventoryUnitId);
  const realisedPaise = offer.bookingPayments.reduce((acc, p) => acc + p.amountPaise, BigInt(0));
  const schedule = offer.allotmentParticipants[0]?.schedule;
  await upsertSalesforceRecord("Offer__c", "Offer_ID__c", offer.id, {
    Offer_Number__c: offer.offerNumber, Contact__r: { EOI_Capture_Customer_ID__c: offer.customerId },
    ...(offer.enquiryId ? { Enquiry__r: { Enquiry_ID__c: offer.enquiryId } } : {}), Project__r: { Project_ID__c: offer.projectId },
    ...(offer.inventoryUnitId ? { Inventory_Unit__r: { Unit_ID__c: offer.inventoryUnitId } } : {}),
    Status__c: offer.status, Workflow_Stage__c: offer.workflowStage, Base_Amount__c: decimalToNumber(offer.baseAmount),
    Discount_Amount__c: decimalToNumber(offer.discountAmount), Final_Amount__c: decimalToNumber(offer.finalAmount), Total_Realised_Amount__c: paiseToRupees(realisedPaise),
    Allotment_Date__c: isoDate(schedule?.allotmentDate), Allotment_Venue__c: schedule?.venue ?? null, Allotment_Time_Slot__c: schedule?.timeSlot ?? null,
    Allotment_Format__c: schedule?.format ?? null, Closed_Won_At__c: offer.closedWonAt?.toISOString() ?? null,
  });
}
