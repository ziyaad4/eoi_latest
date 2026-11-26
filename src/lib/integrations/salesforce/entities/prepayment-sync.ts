import { prisma } from "@/src/lib/prisma";
import { decimalToNumber, isoDate, paiseToRupees, upsertSalesforceRecord } from "./upsert-helper";
import { syncEoiRecord } from "./eoi-sync";
import { syncOfferRecord } from "./offer-sync";

export async function syncPrePaymentRecord(paymentId: string): Promise<void> {
  const offerPayment = await prisma.offerPayment.findUnique({
    where: { id: paymentId },
    select: { id: true, offerId: true, paymentPurpose: true, method: true, status: true, amountPaise: true, gatewayOrderId: true, gatewayPaymentId: true, instrumentNumber: true, instrumentBank: true, instrumentDate: true, realisedAt: true },
  });
  if (offerPayment) {
    await syncOfferRecord(offerPayment.offerId);
    const amount = paiseToRupees(offerPayment.amountPaise);
    await upsertSalesforceRecord("Pre_Payment__c", "Payment_ID__c", offerPayment.id, {
      Offer__r: { Offer_ID__c: offerPayment.offerId }, Payment_Purpose__c: offerPayment.paymentPurpose,
      Payment_Method__c: offerPayment.method, Status__c: offerPayment.status, Amount_Due__c: amount, Amount_Paid__c: offerPayment.status === "REALISED" ? amount : 0,
      Gateway_Order_Id__c: offerPayment.gatewayOrderId ?? null, Gateway_Payment_Id__c: offerPayment.gatewayPaymentId ?? null,
      Instrument_Number__c: offerPayment.instrumentNumber ?? null, Instrument_Bank__c: offerPayment.instrumentBank ?? null,
      Instrument_Date__c: isoDate(offerPayment.instrumentDate), Realised_At__c: offerPayment.realisedAt?.toISOString() ?? null,
    });
    return;
  }
  const eoiPayment = await prisma.payment.findUnique({
    where: { id: paymentId },
    select: { id: true, eoiId: true, amountDue: true, amountPaid: true, status: true, instrumentType: true, instrumentNumber: true, instrumentBank: true, instrumentDate: true, gatewayOrderId: true, gatewayPaymentId: true, paidAt: true, eoi: { select: { offers: { orderBy: { createdAt: "desc" }, take: 1, select: { id: true } } } } },
  });
  if (!eoiPayment) throw new Error("Local payment record was not found.");
  await syncEoiRecord(eoiPayment.eoiId);
  const linkedOfferId = eoiPayment.eoi.offers[0]?.id;
  if (linkedOfferId) await syncOfferRecord(linkedOfferId);
  await upsertSalesforceRecord("Pre_Payment__c", "Payment_ID__c", eoiPayment.id, {
    EOI__r: { EOI_Capture_ID__c: eoiPayment.eoiId }, ...(linkedOfferId ? { Offer__r: { Offer_ID__c: linkedOfferId } } : {}),
    Payment_Purpose__c: "EOI", Payment_Method__c: eoiPayment.instrumentType ?? "RAZORPAY", Status__c: eoiPayment.status,
    Amount_Due__c: decimalToNumber(eoiPayment.amountDue), Amount_Paid__c: decimalToNumber(eoiPayment.amountPaid),
    Gateway_Order_Id__c: eoiPayment.gatewayOrderId ?? null, Gateway_Payment_Id__c: eoiPayment.gatewayPaymentId ?? null,
    Instrument_Number__c: eoiPayment.instrumentNumber ?? null, Instrument_Bank__c: eoiPayment.instrumentBank ?? null,
    Instrument_Date__c: isoDate(eoiPayment.instrumentDate), Realised_At__c: eoiPayment.paidAt?.toISOString() ?? null,
  });
}
