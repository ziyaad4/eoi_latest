import nodemailer from "nodemailer";

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char] ?? char);
}

export async function sendBookingLinkEmail(input: {
  to: string;
  customerName: string;
  projectName: string;
  offerNumber: string;
  linkUrl: string;
  expiresAt: Date;
}) {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, SMTP_FROM } = process.env;
  if (!SMTP_HOST || !SMTP_PORT || !SMTP_USER || !SMTP_PASSWORD || !SMTP_FROM) {
    return { sent: false as const, reason: "not-configured" as const };
  }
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
    subject: `Complete your booking — ${input.offerNumber}`,
    text: [
      `Hello ${input.customerName},`,
      `Your booking link for ${input.projectName} is ready.`,
      `Offer reference: ${input.offerNumber}`,
      `Complete your booking: ${input.linkUrl}`,
      `This link expires on: ${expiry}`,
    ].join("\n\n"),
    html: `<div style="max-width:620px;margin:auto;padding:28px;background:#F6F3EC;color:#1D1C1A;font-family:Arial,sans-serif"><p style="color:#B9552F;font-size:11px;letter-spacing:2px;font-weight:700">ARVIND SMARTSPACES</p><h1 style="font-family:Georgia,serif;font-size:30px">Your booking journey is ready</h1><p>Hello ${escapeHtml(input.customerName)},</p><p>Continue your booking for <strong>${escapeHtml(input.projectName)}</strong>.</p><p>Offer reference: <strong>${escapeHtml(input.offerNumber)}</strong></p><p style="margin:28px 0"><a href="${escapeHtml(input.linkUrl)}" style="display:inline-block;padding:14px 22px;background:#0F5A5E;color:#fff;text-decoration:none;border-radius:10px;font-weight:700">Continue booking</a></p><p style="font-size:12px;color:#625C55">This secure link expires on ${escapeHtml(expiry)}. Do not share it with anyone.</p></div>`,
  });
  return { sent: true as const };
}
