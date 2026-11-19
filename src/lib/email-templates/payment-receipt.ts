type PaymentReceiptTemplateInput = {
  customerName: string;
  projectName: string;
  eoiNumber: string;
  receiptNumber: string;
  amountPaid: string;
  paymentMethod: string;
  paymentReference: string;
  paidAt: string;
};

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char] ?? char);
}

export function renderPaymentReceiptEmail(input: PaymentReceiptTemplateInput): string {
  const fields: Array<[string, string]> = [
    ["Receipt reference", input.receiptNumber],
    ["Customer", input.customerName],
    ["Project", input.projectName],
    ["EOI reference", input.eoiNumber],
    ["Amount received", input.amountPaid],
    ["Payment method", input.paymentMethod],
    ["Transaction reference", input.paymentReference],
    ["Payment date", input.paidAt],
    ["Payment status", "PAID / REALISED"],
  ];
  const rows = fields.map(([label, value]) =>
    `<tr><td style="padding:12px 16px;border-top:1px solid #e8e8dc;color:#748078;font-size:13px;width:40%;">${escapeHtml(label)}</td><td style="padding:12px 16px;border-top:1px solid #e8e8dc;color:#26332d;font-size:14px;font-weight:600;word-break:break-word;">${escapeHtml(value)}</td></tr>`
  ).join("");

  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="x-apple-disable-message-reformatting"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>Payment receipt</title></head>
<body style="margin:0;padding:0;background-color:#f2f3f0;font-family:Arial,Helvetica,sans-serif;color:#26332d;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="#f2f3f0"><tr><td align="center" style="padding:28px 12px;">
<table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0" style="width:100%;max-width:600px;background:#ffffff;border-collapse:separate;border-spacing:0;border-radius:12px;overflow:hidden;">
<tr><td align="center" bgcolor="#ffffff" style="padding:22px 24px;background-color:#ffffff;"><img src="cid:arvind-smartspaces-logo" width="150" alt="Arvind SmartSpaces" style="display:block;width:150px;max-width:100%;height:auto;border:0;"></td></tr>
<tr><td align="center" bgcolor="#254638" style="padding:34px 24px 30px;background-color:#254638;">
<p style="margin:0 0 10px;color:#e7c477;font-size:12px;line-height:18px;letter-spacing:3px;font-weight:bold;">ARVIND SMARTSPACES</p>
<h1 style="margin:0;color:#ffffff;font-size:27px;line-height:34px;font-weight:600;">Payment Receipt</h1>
<p style="margin:12px 0 0;color:#f1dfb5;font-size:14px;line-height:22px;">Your payment has been successfully verified</p>
</td></tr>
<tr><td style="padding:30px 32px 18px;">
<p style="margin:0 0 16px;font-size:16px;line-height:25px;">Dear <strong>${escapeHtml(input.customerName)}</strong>,</p>
<p style="margin:0;color:#526159;font-size:15px;line-height:25px;">We acknowledge receipt of your payment for <strong style="color:#254638;">${escapeHtml(input.projectName)}</strong>. Please find the payment details below. A downloadable PDF receipt is attached to this email for your records.</p>
</td></tr>
<tr><td style="padding:0 24px 24px;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="#f7f7f2" style="background:#f7f7f2;border:1px solid #e8e8dc;border-radius:10px;overflow:hidden;">
<tr><td style="padding:19px 20px 13px;"><p style="margin:0;color:#254638;font-size:13px;line-height:18px;font-weight:bold;letter-spacing:1.4px;">PAYMENT SUMMARY</p></td></tr>
<tr><td style="padding:0 20px 18px;"><p style="margin:0;color:#748078;font-size:11px;letter-spacing:1px;">AMOUNT RECEIVED</p><p style="margin:5px 0 0;color:#254638;font-size:27px;line-height:34px;font-weight:bold;">${escapeHtml(input.amountPaid)}</p></td></tr>
${rows}
</table></td></tr>
<tr><td style="padding:0 32px 28px;">
<p style="margin:0 0 12px;color:#526159;font-size:14px;line-height:22px;">Please keep the attached PDF receipt for your records and future reference. If you have any questions, please contact your sales representative.</p>
<p style="margin:16px 0 0;color:#26332d;font-size:14px;line-height:22px;">Warm regards,<br><strong>Arvind SmartSpaces</strong></p>
</td></tr>
<tr><td align="center" bgcolor="#254638" style="padding:20px 24px;background-color:#254638;">
<p style="margin:0 0 6px;color:#ffffff;font-size:13px;line-height:19px;font-weight:bold;letter-spacing:1px;">ARVIND SMARTSPACES</p>
<p style="margin:0;color:#e7c477;font-size:12px;line-height:18px;">Building spaces. Creating experiences.</p>
<p style="margin:10px 0 0;color:#ffffff;font-size:11px;line-height:17px;"><a href="https://www.arvindsmartspaces.com/" style="color:#f1dfb5;text-decoration:underline;">www.arvindsmartspaces.com</a></p>
</td></tr></table>
<p style="margin:14px 0 0;color:#879189;font-size:11px;line-height:17px;text-align:center;">This is an automatically generated payment acknowledgement.</p>
</td></tr></table></body></html>`;
}
