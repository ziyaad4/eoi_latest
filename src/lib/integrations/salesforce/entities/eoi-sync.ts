import { prisma } from "@/src/lib/prisma";
import { decimalToNumber, upsertSalesforceRecord } from "./upsert-helper";
import { syncContactRecord } from "./contact-sync";
import { syncProjectRecord } from "./project-sync";
import { syncEnquiryRecord } from "./enquiry-sync";
import { syncOfferRecord } from "./offer-sync";

export async function syncEoiRecord(eoiId: string): Promise<void> {
  const eoi = await prisma.eOI.findUnique({
    where: { id: eoiId },
    select: {
      id: true, eoiNumber: true, customerId: true, projectId: true, enquiryId: true, status: true, amount: true, preferredUnitType: true,
      payment: { select: { status: true } }, kycCase: { select: { status: true } }, offers: { orderBy: { createdAt: "desc" }, take: 1, select: { id: true } },
    },
  });
  if (!eoi) throw new Error("Local EOI record was not found.");
  await syncContactRecord(eoi.customerId);
  await syncProjectRecord(eoi.projectId);
  if (eoi.enquiryId) await syncEnquiryRecord(eoi.enquiryId);
  if (eoi.offers[0]?.id) await syncOfferRecord(eoi.offers[0].id);
  await upsertSalesforceRecord("EOI__c", "EOI_Capture_ID__c", eoi.id, {
    EOI_Number__c: eoi.eoiNumber, Customer__r: { EOI_Capture_Customer_ID__c: eoi.customerId }, Project__r: { Project_ID__c: eoi.projectId },
    ...(eoi.enquiryId ? { Enquiry__r: { Enquiry_ID__c: eoi.enquiryId } } : {}), ...(eoi.offers[0]?.id ? { Offer__r: { Offer_ID__c: eoi.offers[0].id } } : {}),
    EOI_Status__c: eoi.status, EOI_Amount__c: decimalToNumber(eoi.amount), Preferred_Unit_Type__c: eoi.preferredUnitType ?? null,
    Payment_Status__c: eoi.payment?.status ?? "LINK_CREATED", KYC_Status__c: eoi.kycCase?.status ?? "PENDING",
  });
}
