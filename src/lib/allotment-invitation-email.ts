import nodemailer from "nodemailer";
import path from "node:path";
import { renderAllotmentInvitationEmail } from "@/src/lib/email-templates/allotment-invitation";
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
  const html = renderAllotmentInvitationEmail({
    customerName: input.customerName,
    projectName: input.projectName,
    allotmentDate: date,
    venue: input.venue,
    timeSlot: input.timeSlot,
    format: formatLabel,
    eoiNumber: input.eoiNumber,
    managerName: input.managerName,
    managerContact: input.managerContact,
  });
  await transporter.sendMail({
    from: SMTP_FROM,
    to: input.to,
    subject: `Allotment invitation — ${input.projectName}`,
    text,
    html,
    attachments: [{
      filename: "arvind-logo.png",
      path: path.join(process.cwd(), "public", "email-assets", "arvind-logo.png"),
      cid: "arvind-smartspaces-logo",
    }],
  });
}
