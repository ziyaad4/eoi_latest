import nodemailer from "nodemailer";

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char] ?? char);
}

export async function sendOfferPaymentReceiptEmail(input: {
  to: string;
  customerName: string;
  projectName: string;
  offerNumber: string;
  amountPaid: string;
  paymentReference: string;
  paidAt: Date;
}) {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, SMTP_FROM } = process.env;
  if (!SMTP_HOST || !SMTP_PORT || !SMTP_USER || !SMTP_PASSWORD || !SMTP_FROM) return { sent: false as const };
  const transporter = nodemailer.createTransport({
    host: SMTP_HOST,
    port: Number(SMTP_PORT),
    secure: Number(SMTP_PORT) === 465,
    auth: { user: SMTP_USER, pass: SMTP_PASSWORD },
  });
  const date = input.paidAt.toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });
  await transporter.sendMail({
    from: SMTP_FROM,
    to: input.to,
    subject: `Payment receipt — ${input.offerNumber}`,
    text: [
      `Hello ${input.customerName},`,
      `We have received your payment for ${input.projectName}.`,
      `Offer: ${input.offerNumber}`,
      `Amount received: ${input.amountPaid}`,
      `Payment reference: ${input.paymentReference}`,
      `Date: ${date}`,
    ].join("\n\n"),
    html: `<div style="max-width:620px;margin:auto;padding:28px;background:#F6F3EC;color:#1D1C1A;font-family:Arial,sans-serif"><p style="color:#B9552F;font-size:11px;letter-spacing:2px;font-weight:700">ARVIND SMARTSPACES</p><h1 style="font-family:Georgia,serif;font-size:30px">Payment received</h1><p>Hello ${escapeHtml(input.customerName)},</p><p>We have received your payment for <strong>${escapeHtml(input.projectName)}</strong>.</p><div style="padding:18px;border:1px solid #E6E0D4;border-radius:12px;background:#fff"><p>Offer reference: <strong>${escapeHtml(input.offerNumber)}</strong></p><p>Amount received: <strong>${escapeHtml(input.amountPaid)}</strong></p><p>Payment reference: <strong>${escapeHtml(input.paymentReference)}</strong></p><p>Date: ${escapeHtml(date)}</p></div><p style="font-size:12px;color:#76706A">Keep this email for your records.</p></div>`,
  });
  return { sent: true as const };
}
