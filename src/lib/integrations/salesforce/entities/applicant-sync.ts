import { prisma } from "@/src/lib/prisma";
import { upsertSalesforceRecord } from "./upsert-helper";
import { syncOfferRecord } from "./offer-sync";
import { syncContactRecord } from "./contact-sync";

export async function syncApplicantRecord(applicantId: string): Promise<void> {
  const applicant = await prisma.bookingApplicant.findUnique({
    where: { id: applicantId },
    select: { id: true, offerId: true, customerId: true, fullName: true, mobileNumber: true, email: true, isPrimary: true, sortOrder: true, relationship: true, consents: { where: { policyType: "E_SIGN" }, orderBy: { acceptedAt: "desc" }, take: 1, select: { signatureStatus: true } } },
  });
  if (!applicant) throw new Error("Local booking applicant record was not found.");
  await syncOfferRecord(applicant.offerId);
  if (applicant.customerId) await syncContactRecord(applicant.customerId);
  await upsertSalesforceRecord("Offer_Applicant__c", "Applicant_ID__c", applicant.id, {
    Offer__r: { Offer_ID__c: applicant.offerId },
    ...(applicant.customerId ? { Contact__r: { EOI_Capture_Customer_ID__c: applicant.customerId } } : {}),
    Full_Name__c: applicant.fullName, Mobile_Number__c: applicant.mobileNumber, Email__c: applicant.email ?? null,
    Is_Primary__c: applicant.isPrimary, Sort_Order__c: applicant.sortOrder, Relationship__c: applicant.relationship ?? null,
    ESign_Status__c: applicant.consents[0]?.signatureStatus ?? "NOT_STARTED",
  });
}
