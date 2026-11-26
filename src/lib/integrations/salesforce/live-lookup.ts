import { salesforceApiJson, salesforceApiPath } from "./api-client";

const SIXTY_DAYS_MS = 60 * 24 * 60 * 60 * 1000;

function escapeSoqlString(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

type SfContactRecord = {
  Id: string;
  Name?: string;
  Phone?: string;
  Email?: string;
  Residence_Type__c?: string;
  Has_Purchased_Before__c?: boolean;
  EOI_Capture_Customer_ID__c?: string;
};

type SfEnquiryRecord = {
  Id: string;
  Enquiry_ID__c?: string;
  Enquiry_Number__c?: string;
  OTP_Tagged_At__c?: string;
  WalkIn_Completed__c?: boolean;
  Status__c?: string;
  Project__r?: { Project_ID__c?: string };
};

export async function lookupCustomerInSalesforce(mobileNumber: string, projectId: string) {
  try {
    const safePhone = escapeSoqlString(mobileNumber);
    const contactSoql = `SELECT Id, Name, Phone, Email, Residence_Type__c, Has_Purchased_Before__c, EOI_Capture_Customer_ID__c FROM Contact WHERE Phone = '${safePhone}' LIMIT 1`;
    const contactRes = await salesforceApiJson<{ records?: SfContactRecord[] }>(
      salesforceApiPath(`/query?q=${encodeURIComponent(contactSoql)}`)
    );
    const contact = contactRes.records?.[0] ?? null;
    if (!contact) return { available: true as const, found: false as const };

    const safeContactId = escapeSoqlString(contact.Id);
    const enqSoql = `SELECT Id, Enquiry_ID__c, Enquiry_Number__c, OTP_Tagged_At__c, WalkIn_Completed__c, Status__c, Project__r.Project_ID__c FROM Enquiry__c WHERE Contact__c = '${safeContactId}' ORDER BY CreatedDate DESC LIMIT 20`;
    const enqRes = await salesforceApiJson<{ records?: SfEnquiryRecord[] }>(
      salesforceApiPath(`/query?q=${encodeURIComponent(enqSoql)}`)
    );
    const enquiries = enqRes.records ?? [];
    const sameProject = enquiries.find((e) => e.Project__r?.Project_ID__c === projectId) ?? null;
    const hasOtherProject = enquiries.some((e) => e.Project__r?.Project_ID__c !== projectId);
    const otpTaggedAt = sameProject?.OTP_Tagged_At__c ? new Date(sameProject.OTP_Tagged_At__c) : null;
    const sourceExpired = otpTaggedAt ? Date.now() - otpTaggedAt.getTime() > SIXTY_DAYS_MS : false;

    return {
      available: true as const,
      found: true as const,
      contact,
      sameProjectEnquiry: sameProject,
      hasOtherProjectEnquiry: hasOtherProject,
      sourceExpired,
    };
  } catch {
    return { available: false as const, found: false as const };
  }
}
