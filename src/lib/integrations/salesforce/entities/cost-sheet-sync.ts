import { prisma } from "@/src/lib/prisma";
import { paiseToRupees, upsertSalesforceRecord } from "./upsert-helper";
import { syncOfferRecord } from "./offer-sync";

export async function syncCostSheetRecord(costSheetId: string): Promise<void> {
  const cs = await prisma.costSheet.findUnique({
    where: { id: costSheetId },
    select: { id: true, offerId: true, revision: true, status: true, baseAmountPaise: true, discountAmountPaise: true, promoDiscountPaise: true, totalAmountPaise: true, bookingPercentBasisPoints: true, bookingAmountPaise: true, approvedAt: true, promoCode: { select: { code: true } } },
  });
  if (!cs) throw new Error("Local cost sheet record was not found.");
  await syncOfferRecord(cs.offerId);
  await upsertSalesforceRecord("Cost_Sheet__c", "Cost_Sheet_ID__c", cs.id, {
    Offer__r: { Offer_ID__c: cs.offerId }, Revision__c: cs.revision, Status__c: cs.status,
    Base_Amount__c: paiseToRupees(cs.baseAmountPaise), Discount_Amount__c: paiseToRupees(cs.discountAmountPaise + cs.promoDiscountPaise),
    Promo_Code__c: cs.promoCode?.code ?? null, Total_Amount__c: paiseToRupees(cs.totalAmountPaise),
    Booking_Percent__c: cs.bookingPercentBasisPoints / 100, Booking_Amount__c: paiseToRupees(cs.bookingAmountPaise), Approved_At__c: cs.approvedAt?.toISOString() ?? null,
  });
}
