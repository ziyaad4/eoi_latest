import { prisma } from "@/src/lib/prisma";
import { isoDate, upsertSalesforceRecord } from "./upsert-helper";

const INDIAN_STATES: Record<string, string> = {
  "andhra pradesh": "Andhra Pradesh", ap: "Andhra Pradesh",
  "arunachal pradesh": "Arunachal Pradesh", ar: "Arunachal Pradesh",
  assam: "Assam", as: "Assam",
  bihar: "Bihar", br: "Bihar",
  chhattisgarh: "Chhattisgarh", cg: "Chhattisgarh", ct: "Chhattisgarh",
  goa: "Goa", ga: "Goa",
  gujarat: "Gujarat", gj: "Gujarat",
  haryana: "Haryana", hr: "Haryana",
  "himachal pradesh": "Himachal Pradesh", hp: "Himachal Pradesh",
  jharkhand: "Jharkhand", jh: "Jharkhand",
  karnataka: "Karnataka", ka: "Karnataka",
  kerala: "Kerala", kl: "Kerala",
  "madhya pradesh": "Madhya Pradesh", mp: "Madhya Pradesh",
  maharashtra: "Maharashtra", maharastra: "Maharashtra", mh: "Maharashtra",
  manipur: "Manipur", mn: "Manipur",
  meghalaya: "Meghalaya", ml: "Meghalaya",
  mizoram: "Mizoram", mz: "Mizoram",
  nagaland: "Nagaland", nl: "Nagaland",
  odisha: "Odisha", orissa: "Odisha", od: "Odisha", or: "Odisha",
  punjab: "Punjab", pb: "Punjab",
  rajasthan: "Rajasthan", rj: "Rajasthan",
  sikkim: "Sikkim", sk: "Sikkim",
  "tamil nadu": "Tamil Nadu", tamilnadu: "Tamil Nadu", tn: "Tamil Nadu",
  telangana: "Telangana", ts: "Telangana", tg: "Telangana",
  tripura: "Tripura", tr: "Tripura",
  "uttar pradesh": "Uttar Pradesh", up: "Uttar Pradesh",
  uttarakhand: "Uttarakhand", uttaranchal: "Uttarakhand", uk: "Uttarakhand", ut: "Uttarakhand",
  "west bengal": "West Bengal", wb: "West Bengal",
  delhi: "Delhi", "new delhi": "Delhi", dl: "Delhi",
  chandigarh: "Chandigarh", ch: "Chandigarh",
  puducherry: "Puducherry", pondicherry: "Puducherry", py: "Puducherry",
  "jammu and kashmir": "Jammu and Kashmir", "jammu & kashmir": "Jammu and Kashmir", jk: "Jammu and Kashmir",
  ladakh: "Ladakh", la: "Ladakh",
};

function normalizeIndianState(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const key = raw.trim().toLowerCase().replace(/\s+/g, " ");
  return INDIAN_STATES[key] ?? null;
}

function splitName(fullName: string) {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  return parts.length <= 1 ? { FirstName: null, LastName: parts[0] || "Customer" } : { FirstName: parts.slice(0, -1).join(" "), LastName: parts[parts.length - 1] };
}

export async function syncContactRecord(customerId: string): Promise<void> {
  const customer = await prisma.customer.findUnique({
    where: { id: customerId },
    select: {
      id: true, fullName: true, mobileNumber: true, email: true, residenceType: true,
      enquiries: { orderBy: { createdAt: "desc" }, take: 1, select: { walkInForm: { select: { professionWithCompany: true, dateOfBirth: true, address: true, pinCode: true, city: true, state: true, nriAlternativeMobile: true, internationalMarket: true } } } },
      bookingApplicants: { orderBy: { updatedAt: "desc" }, take: 1, select: { panLast4: true, aadhaarLast4: true, panStatus: true, aadhaarStatus: true, passportStatus: true } },
      offers: { where: { workflowStage: "CLOSED_WON" }, take: 1, select: { id: true } },
    },
  });
  if (!customer) throw new Error("Local customer record was not found.");
  const { FirstName, LastName } = splitName(customer.fullName);
  const walkIn = customer.enquiries[0]?.walkInForm;
  const app = customer.bookingApplicants[0];
  const kycVerified = app && (app.panStatus === "VERIFIED" || app.aadhaarStatus === "VERIFIED" || app.passportStatus === "VERIFIED");
  const mailingState = normalizeIndianState(walkIn?.state);

  await upsertSalesforceRecord("Contact", "EOI_Capture_Customer_ID__c", customer.id, {
    EOI_Capture_Customer_ID__c: customer.id, FirstName, LastName, Phone: customer.mobileNumber, Email: customer.email ?? null,
    Residence_Type__c: customer.residenceType ?? null, NRI_Mobile__c: walkIn?.nriAlternativeMobile ?? null, International_Market__c: walkIn?.internationalMarket ?? null,
    Profession__c: walkIn?.professionWithCompany ?? null, Birthdate: isoDate(walkIn?.dateOfBirth), MailingStreet: walkIn?.address ?? null,
    MailingCity: walkIn?.city ?? null, MailingState: mailingState, MailingCountry: mailingState ? "India" : null, MailingPostalCode: walkIn?.pinCode ?? null,
    PAN_Last4__c: app?.panLast4 ?? null, Aadhaar_Last4__c: app?.aadhaarLast4 ?? null,
    KYC_Status__c: kycVerified ? "VERIFIED" : app ? "PENDING" : null, Has_Purchased_Before__c: customer.offers.length > 0,
  });
}
