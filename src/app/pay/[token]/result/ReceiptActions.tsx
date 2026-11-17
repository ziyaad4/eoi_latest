"use client";

export default function ReceiptActions({
  customerName, customerMobile, eoiNumber, projectName, amountPaid, paymentReference, paidOn,
}: {
  customerName: string; customerMobile: string; eoiNumber: string; projectName: string;
  amountPaid: string; paymentReference: string; paidOn: string;
}) {
  const message = [
    "EOI PAYMENT RECEIPT",
    "Customer: " + customerName,
    "Project: " + projectName,
    "EOI reference: " + eoiNumber,
    "Amount paid: " + amountPaid,
    "Payment status: PAID",
    "Payment reference: " + (paymentReference || "Not available"),
    "Paid on: " + paidOn,
    "This payment has been verified by the EOI Portal.",
  ].join("\n");
  const phone = customerMobile.replace(/\D/g, "");
  const whatsappUrl = phone
    ? "https://wa.me/" + phone + "?text=" + encodeURIComponent(message)
    : "https://wa.me/?text=" + encodeURIComponent(message);

  return (
    <div className="mt-6 grid gap-3 sm:grid-cols-2 print:hidden">
      <button type="button" onClick={() => window.print()} className="rounded-lg bg-slate-900 px-4 py-3 text-center text-sm font-semibold text-white hover:bg-slate-700">
        Print / Save receipt
      </button>
      <a href={whatsappUrl} target="_blank" rel="noreferrer" className="rounded-lg border border-green-300 bg-green-50 px-4 py-3 text-center text-sm font-semibold text-green-800 hover:bg-green-100">
        Share on WhatsApp
      </a>
      <p className="text-xs leading-5 text-slate-500 sm:col-span-2">
        WhatsApp opens a pre-filled receipt summary. Review and send it to the customer. This does not send automatically or attach a PDF.
      </p>
    </div>
  );
}
