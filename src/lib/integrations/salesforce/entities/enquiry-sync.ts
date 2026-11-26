import { prisma } from "@/src/lib/prisma";
import { decimalToNumber, upsertSalesforceRecord } from "./upsert-helper";
import { syncContactRecord } from "./contact-sync";
import { syncProjectRecord } from "./project-sync";

export async function syncEnquiryRecord(enquiryId: string): Promise<void> {
  const enquiry = await prisma.enquiry.findUnique({
    where: { id: enquiryId },
    select: {
      id: true, enquiryNumber: true, customerId: true, projectId: true, status: true, customerSourceType: true, source: true, sourceDetails: true, lastOtpTaggedAt: true, notes: true,
      attendingSM: { select: { fullName: true } },
      walkInForm: { select: { status: true, investmentAmount: true, purposeOfBuying: true, possessionTimeline: true, realEstateType: true, typology: true } },
    },
  });
  if (!enquiry) throw new Error("Local enquiry record was not found.");
  await syncContactRecord(enquiry.customerId);
  await syncProjectRecord(enquiry.projectId);
  await upsertSalesforceRecord("Enquiry__c", "Enquiry_ID__c", enquiry.id, {
    Enquiry_Number__c: enquiry.enquiryNumber, Contact__r: { EOI_Capture_Customer_ID__c: enquiry.customerId }, Project__r: { Project_ID__c: enquiry.projectId },
    Status__c: enquiry.status, Source_Type__c: enquiry.customerSourceType ?? enquiry.source, Source_Details__c: enquiry.sourceDetails ?? null,
    Attending_SM_Name__c: enquiry.attendingSM?.fullName ?? null, OTP_Tagged_At__c: enquiry.lastOtpTaggedAt?.toISOString() ?? null,
    WalkIn_Completed__c: enquiry.walkInForm?.status === "COMPLETED", Investment_Amount__c: decimalToNumber(enquiry.walkInForm?.investmentAmount),
    Purpose_Of_Buying__c: enquiry.walkInForm?.purposeOfBuying ?? null, Possession_Timeline__c: enquiry.walkInForm?.possessionTimeline ?? null,
    Real_Estate_Type__c: enquiry.walkInForm?.realEstateType ?? null, Typology__c: enquiry.walkInForm?.typology ?? null, Visit_Comments__c: enquiry.notes ?? null,
  });
}
