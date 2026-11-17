import nodemailer from "nodemailer";

type ReceiptEmailInput = {
  to: string;
  customerName: string;
  projectName: string;
  eoiNumber: string;
  amountPaid: string;
  paymentMethod: string;
  paymentReference: string | null;
  paidAt: Date;
};

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char] ?? char);
}

export async function sendPaymentReceiptEmail(input: ReceiptEmailInput) {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, SMTP_FROM } = process.env;
  if (!SMTP_HOST || !SMTP_PORT || !SMTP_USER || !SMTP_PASSWORD || !SMTP_FROM) {
    console.warn("Payment receipt email skipped: SMTP environment variables are incomplete.");
    return { sent: false as const, reason: "not-configured" as const };
  }

  const transporter = nodemailer.createTransport({
    host: SMTP_HOST,
    port: Number(SMTP_PORT),
    secure: Number(SMTP_PORT) === 465,
    auth: { user: SMTP_USER, pass: SMTP_PASSWORD },
  });

  const rows = [
    ["Customer", input.customerName],
    ["Project", input.projectName],
    ["EOI reference", input.eoiNumber],
    ["Amount paid", input.amountPaid],
    ["Payment method", input.paymentMethod],
    ["Gateway reference", input.paymentReference || "Not provided"],
    ["Paid on", input.paidAt.toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })],
    ["Payment status", "PAID"],
  ];

  const htmlRows = rows.map(([label, value]) =>
    `<tr><td style="padding:10px;border-bottom:1px solid #e5e7eb;color:#64748b">${escapeHtml(label)}</td><td style="padding:10px;border-bottom:1px solid #e5e7eb;font-weight:600">${escapeHtml(value)}</td></tr>`
  ).join("");

  await transporter.sendMail({
    from: SMTP_FROM,
    to: input.to,
    subject: `Payment receipt — EOI ${input.eoiNumber}`,
    text: [
      "Your EOI payment has been verified successfully.",
      ...rows.map(([label, value]) => `${label}: ${value}`),
    ].join("\n"),
    html: `<div style="font-family:Arial,sans-serif;max-width:620px;margin:auto;color:#0f172a"><h2 style="color:#047857">Payment receipt</h2><p>Hello ${escapeHtml(input.customerName)},</p><p>Your payment has been verified successfully. Please keep this email for your records.</p><table style="width:100%;border-collapse:collapse">${htmlRows}</table><p style="margin-top:24px;color:#64748b;font-size:13px">This is an automatically generated receipt from the EOI Portal.</p></div>`,
  });

  return { sent: true as const };
}
