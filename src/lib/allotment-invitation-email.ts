import nodemailer from "nodemailer";
function escapeHtml(value: string) { return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] ?? char); }
export async function sendAllotmentInvitationEmail(input: { to: string; customerName: string; projectName: string; allotmentDate: Date; venue: string; timeSlot: string; format: "PHYSICAL" | "VIDEO_CALL"; eoiNumber: string; managerName: string; managerContact: string }) {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, SMTP_FROM } = process.env;
  if (!SMTP_HOST || !SMTP_PORT || !SMTP_USER || !SMTP_PASSWORD || !SMTP_FROM) throw new Error("EMAIL_NOT_CONFIGURED");
  const transporter = nodemailer.createTransport({ host: SMTP_HOST, port: Number(SMTP_PORT), secure: Number(SMTP_PORT) === 465, auth: { user: SMTP_USER, pass: SMTP_PASSWORD } });
  const date = input.allotmentDate.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "long" });
  const formatLabel = input.format === "VIDEO_CALL" ? "Video call" : "Physical";
  const text = `Dear ${input.customerName},

You are cordially invited to attend the allotment for ${input.projectName}.
Allotment Date: ${date}
Venue: ${input.venue}
Time: ${input.timeSlot}
Format: ${formatLabel}
EOI Number: ${input.eoiNumber}
Sales Manager: ${input.managerName}
SM Contact Details: ${input.managerContact}

Please carry your EOI number for verification. Kindly keep the EOI confidential and do not share it with anyone.

We look forward to welcoming you.
Regards,
Arvind SmartSpaces`;
  await transporter.sendMail({ from: SMTP_FROM, to: input.to, subject: `Allotment invitation — ${input.projectName}`, text,
    html: `<div style="font-family:Arial,sans-serif;max-width:620px;margin:auto;padding:28px;color:#222"><p>Dear ${escapeHtml(input.customerName)},</p><p>You are cordially invited to attend the allotment for <strong>${escapeHtml(input.projectName)}</strong>.</p><p><strong>Allotment Date:</strong> ${escapeHtml(date)}<br/><strong>Venue:</strong> ${escapeHtml(input.venue)}<br/><strong>Time:</strong> ${escapeHtml(input.timeSlot)}<br/><strong>Format:</strong> ${formatLabel}<br/><strong>EOI Number:</strong> ${escapeHtml(input.eoiNumber)}<br/><strong>Sales Manager:</strong> ${escapeHtml(input.managerName)}<br/><strong>SM Contact Details:</strong> ${escapeHtml(input.managerContact)}</p><p>Please carry your EOI number for verification. Kindly keep the EOI confidential and do not share it with anyone.</p><p>We look forward to welcoming you.</p><p>Regards,<br/>Arvind SmartSpaces</p></div>` });
}
