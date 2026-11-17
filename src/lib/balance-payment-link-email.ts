import nodemailer from "nodemailer";

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] ?? char);
}

export async function sendBalancePaymentLinkEmail(input: {
  to: string;
  customerName: string;
  projectName: string;
  offerNumber: string;
  amountDue: string;
  linkUrl: string;
  expiresAt: Date;
}) {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, SMTP_FROM } = process.env;
  if (!SMTP_HOST || !SMTP_PORT || !SMTP_USER || !SMTP_PASSWORD || !SMTP_FROM) return { sent: false as const };
  const transporter = nodemailer.createTransport({
    host: SMTP_HOST,
    port: Number(SMTP_PORT),
    secure: Number(SMTP_PORT) === 465,
    auth: { user: SMTP_USER, pass: SMTP_PASSWORD },
  });
  const expiry = input.expiresAt.toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });
  await transporter.sendMail({
    from: SMTP_FROM,
    to: input.to,
    subject: `Balance payment link — ${input.offerNumber}`,
    text: `Hello ${input.customerName},\n\nYour balance payment of ${input.amountDue} for ${input.projectName} is due. Complete it securely here: ${input.linkUrl}\n\nThis link expires on ${expiry}.\n\nArvind SmartSpaces`,
    html: `<div style="max-width:620px;margin:auto;padding:28px;background:#F6F3EC;color:#1D1C1A;font-family:Arial,sans-serif"><p style="color:#B9552F;font-size:11px;letter-spacing:2px;font-weight:700">ARVIND SMARTSPACES</p><h1 style="font-family:Georgia,serif;font-size:28px">Balance payment due</h1><p>Hello ${escapeHtml(input.customerName)},</p><p>Your balance payment for <strong>${escapeHtml(input.projectName)}</strong> is ready.</p><div style="padding:18px;border:1px solid #E6E0D4;border-radius:12px;background:#fff"><p>Offer: <strong>${escapeHtml(input.offerNumber)}</strong></p><p>Due now: <strong>${escapeHtml(input.amountDue)}</strong></p><p>Link expires: ${escapeHtml(expiry)}</p></div><p><a href="${escapeHtml(input.linkUrl)}" style="display:inline-block;margin-top:14px;padding:13px 20px;background:#0F5A5E;color:#fff;text-decoration:none;border-radius:8px;font-weight:700">Pay balance securely</a></p><p style="font-size:12px;color:#76706A">If you have already paid, please ignore this email.</p></div>`,
  });
  return { sent: true as const };
}
