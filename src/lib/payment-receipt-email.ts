import nodemailer from "nodemailer";
import path from "node:path";
import { renderPaymentReceiptEmail } from "@/src/lib/email-templates/payment-receipt";

type ReceiptEmailInput = {
  to: string;
  customerName: string;
  projectName: string;
  eoiNumber: string;
  receiptNumber: string;
  amountPaid: string;
  paymentMethod: string;
  paymentReference: string | null;
  paidAt: Date;
};

function pdfSafe(value: string): string {
  return value
    .replace(/₹/g, "INR ")
    .replace(/[–—]/g, "-")
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[^\x20-\x7E]/g, "?");
}

function pdfLiteral(value: string): string {
  return pdfSafe(value).replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

function wrapPdfText(value: string, max = 66): string[] {
  const words = pdfSafe(value).split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (next.length > max && line) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

function createReceiptPdf(input: ReceiptEmailInput, paidAt: string): Buffer {
  const details: Array<[string, string]> = [
    ["Receipt reference", input.receiptNumber],
    ["Customer", input.customerName],
    ["Project", input.projectName],
    ["EOI reference", input.eoiNumber],
    ["Amount received", input.amountPaid],
    ["Payment method", input.paymentMethod],
    ["Transaction reference", input.paymentReference || "Not provided"],
    ["Payment date", paidAt],
    ["Payment status", "PAID / REALISED"],
  ];

  const commands: string[] = [
    "q",
    "0.145 0.275 0.220 rg",
    "0 700 595 142 re f",
    "Q",
    "1 1 1 rg",
    "BT /F2 10 Tf 48 805 Td (ARVIND SMARTSPACES) Tj ET",
    "BT /F2 25 Tf 48 758 Td (PAYMENT RECEIPT) Tj ET",
    "BT /F1 10 Tf 48 730 Td (Your payment has been successfully verified) Tj ET",
    "0.91 0.77 0.43 rg",
    "48 714 499 2 re f",
    "0.145 0.275 0.220 rg",
    "48 655 499 48 re f",
    "1 1 1 rg",
    "BT /F2 9 Tf 64 684 Td (AMOUNT RECEIVED) Tj ET",
    "BT /F2 19 Tf 64 664 Td (" + pdfLiteral(input.amountPaid) + ") Tj ET",
    "0 0 0 rg",
  ];

  let y = 625;
  for (const [label, value] of details) {
    commands.push(`0.91 0.91 0.86 RG 48 ${y - 12} m 547 ${y - 12} l S`);
    commands.push(`BT /F1 10 Tf 60 ${y} Td (${pdfLiteral(label)}) Tj ET`);
    const wrapped = wrapPdfText(value, 47);
    commands.push(`BT /F2 10 Tf 240 ${y} Td (${pdfLiteral(wrapped[0] ?? "")}) Tj ET`);
    for (let i = 1; i < wrapped.length; i++) {
      y -= 13;
      commands.push(`BT /F2 10 Tf 240 ${y} Td (${pdfLiteral(wrapped[i])}) Tj ET`);
    }
    y -= 29;
  }

  commands.push("BT /F1 9 Tf 48 95 Td (Please retain this receipt for your records and future reference.) Tj ET");
  commands.push("BT /F2 10 Tf 48 72 Td (Arvind SmartSpaces) Tj ET");
  commands.push("BT /F1 8 Tf 48 48 Td (www.arvindsmartspaces.com) Tj ET");
  const stream = commands.join("\n");

  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>",
    `<< /Length ${Buffer.byteLength(stream, "ascii")} >>\nstream\n${stream}\nendstream`,
  ];

  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (let i = 0; i < objects.length; i++) {
    offsets.push(Buffer.byteLength(pdf, "ascii"));
    pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
  }
  const xrefOffset = Buffer.byteLength(pdf, "ascii");
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1)) {
    pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return Buffer.from(pdf, "ascii");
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

  const paidAt = input.paidAt.toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });
  const paymentReference = input.paymentReference || "Not provided";
  const html = renderPaymentReceiptEmail({ ...input, paymentReference, paidAt });
  const pdf = createReceiptPdf(input, paidAt);
  const safeReceiptName = input.eoiNumber.replace(/[^a-zA-Z0-9_-]/g, "-");

  await transporter.sendMail({
    from: SMTP_FROM,
    to: input.to,
    subject: `Payment receipt — EOI ${input.eoiNumber}`,
    text: [
      `Dear ${input.customerName},`,
      "Your payment has been verified successfully. A PDF receipt is attached.",
      `Receipt reference: ${input.receiptNumber}`,
      `Project: ${input.projectName}`,
      `EOI reference: ${input.eoiNumber}`,
      `Amount received: ${input.amountPaid}`,
      `Payment method: ${input.paymentMethod}`,
      `Transaction reference: ${paymentReference}`,
      `Payment date: ${paidAt}`,
      "Payment status: PAID / REALISED",
    ].join("\n"),
    html,
    attachments: [
      {
        filename: "arvind-logo.png",
        path: path.join(process.cwd(), "public", "email-assets", "arvind-logo.png"),
        cid: "arvind-smartspaces-logo",
      },
      {
        filename: `Payment-Receipt-${safeReceiptName}.pdf`,
        content: pdf,
        contentType: "application/pdf",
      },
    ],
  });

  return { sent: true as const };
}
