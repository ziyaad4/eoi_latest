type AllotmentInvitationTemplateInput = {
  customerName: string;
  projectName: string;
  allotmentDate: string;
  venue: string;
  timeSlot: string;
  format: string;
  eoiNumber: string;
  managerName: string;
  managerContact: string;
};

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[char] ?? char);
}

export function renderAllotmentInvitationEmail(input: AllotmentInvitationTemplateInput): string {
  const customerName = escapeHtml(input.customerName);
  const projectName = escapeHtml(input.projectName);
  const allotmentDate = escapeHtml(input.allotmentDate);
  const venue = escapeHtml(input.venue);
  const timeSlot = escapeHtml(input.timeSlot);
  const format = escapeHtml(input.format);
  const eoiNumber = escapeHtml(input.eoiNumber);
  const managerName = escapeHtml(input.managerName);
  const managerContact = escapeHtml(input.managerContact);

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="x-apple-disable-message-reformatting">
  <title>Allotment Invitation</title>
</head>
<body style="margin:0;padding:0;background-color:#f2f3f0;font-family:Arial,Helvetica,sans-serif;color:#26332d;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f2f3f0;">
    <tr>
      <td align="center" style="padding:28px 12px;">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0" style="width:100%;max-width:600px;background-color:#ffffff;border-collapse:separate;border-spacing:0;border-radius:12px;overflow:hidden;">
          <tr>
            <td align="center" style="padding:22px 24px;background-color:#ffffff;">
              <img src="cid:arvind-smartspaces-logo" width="150" alt="Arvind SmartSpaces" style="display:block;width:150px;max-width:100%;height:auto;border:0;">
            </td>
          </tr>
          <tr>
            <td align="center" style="padding:34px 24px 30px;background-color:#254638;background-image:linear-gradient(135deg,#254638,#18382d);">
              <p style="margin:0 0 10px;color:#e7c477;font-size:12px;line-height:18px;letter-spacing:3px;font-weight:bold;">ARVIND SMARTSPACES</p>
              <h1 style="margin:0;color:#ffffff;font-size:27px;line-height:34px;font-weight:600;">Allotment Invitation</h1>
              <p style="margin:12px 0 0;color:#f1dfb5;font-size:14px;line-height:22px;">A special milestone in your journey</p>
            </td>
          </tr>
          <tr>
            <td style="padding:30px 32px 12px;">
              <p style="margin:0 0 16px;font-size:16px;line-height:25px;">Dear <strong>${customerName}</strong>,</p>
              <p style="margin:0 0 22px;font-size:15px;line-height:25px;color:#526159;">We are pleased to invite you to attend the allotment for <strong style="color:#254638;">${projectName}</strong>. Please find your appointment details below.</p>
            </td>
          </tr>
          <tr>
            <td style="padding:0 24px 24px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f7f7f2;border:1px solid #e8e8dc;border-radius:10px;">
                <tr>
                  <td colspan="2" style="padding:19px 20px 13px;">
                    <p style="margin:0;color:#254638;font-size:13px;line-height:18px;font-weight:bold;letter-spacing:1.4px;">YOUR ALLOTMENT DETAILS</p>
                  </td>
                </tr>
                <tr>
                  <td width="34%" style="padding:11px 20px;border-top:1px solid #e8e8dc;color:#748078;font-size:13px;">Date</td>
                  <td style="padding:11px 20px;border-top:1px solid #e8e8dc;color:#26332d;font-size:14px;font-weight:bold;">${allotmentDate}</td>
                </tr>
                <tr>
                  <td style="padding:11px 20px;border-top:1px solid #e8e8dc;color:#748078;font-size:13px;">Time</td>
                  <td style="padding:11px 20px;border-top:1px solid #e8e8dc;color:#26332d;font-size:14px;font-weight:bold;">${timeSlot}</td>
                </tr>
                <tr>
                  <td style="padding:11px 20px;border-top:1px solid #e8e8dc;color:#748078;font-size:13px;">Venue</td>
                  <td style="padding:11px 20px;border-top:1px solid #e8e8dc;color:#26332d;font-size:14px;font-weight:bold;">${venue}</td>
                </tr>
                <tr>
                  <td style="padding:11px 20px;border-top:1px solid #e8e8dc;color:#748078;font-size:13px;">Format</td>
                  <td style="padding:11px 20px;border-top:1px solid #e8e8dc;color:#26332d;font-size:14px;font-weight:bold;">${format}</td>
                </tr>
                <tr>
                  <td colspan="2" style="padding:16px 20px 19px;border-top:1px solid #e8e8dc;">
                    <p style="margin:0 0 6px;color:#748078;font-size:11px;line-height:16px;letter-spacing:1px;">EOI REFERENCE NUMBER</p>
                    <p style="margin:0;color:#254638;font-size:14px;line-height:21px;font-weight:bold;word-break:break-word;">${eoiNumber}</p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:0 32px 26px;">
              <p style="margin:0 0 12px;color:#254638;font-size:14px;line-height:21px;font-weight:bold;">Your Sales Manager</p>
              <p style="margin:0;color:#526159;font-size:14px;line-height:22px;">${managerName}<br>${managerContact}</p>
              <p style="margin:20px 0 0;color:#657168;font-size:13px;line-height:21px;">Please carry your EOI number for verification. Kindly keep your EOI reference confidential.</p>
              <p style="margin:18px 0 0;color:#526159;font-size:14px;line-height:22px;">We look forward to welcoming you.</p>
              <p style="margin:16px 0 0;color:#26332d;font-size:14px;line-height:22px;">Warm regards,<br><strong>Arvind SmartSpaces</strong></p>
            </td>
          </tr>
          <tr>
            <td align="center" style="padding:20px 24px;background-color:#254638;">
              <p style="margin:0 0 6px;color:#ffffff;font-size:13px;line-height:19px;font-weight:bold;letter-spacing:1px;">ARVIND SMARTSPACES</p>
              <p style="margin:0;color:#e7c477;font-size:12px;line-height:18px;">Building spaces. Creating experiences.</p>
              <p style="margin:10px 0 0;color:#ffffff;font-size:11px;line-height:17px;"><a href="https://www.arvindsmartspaces.com/" style="color:#f1dfb5;text-decoration:underline;">www.arvindsmartspaces.com</a></p>
            </td>
          </tr>
        </table>
        <p style="margin:14px 0 0;color:#879189;font-size:11px;line-height:17px;text-align:center;">This is an automated allotment communication. Please contact your sales manager for assistance.</p>
      </td>
    </tr>
  </table>
</body>
</html>`;
}
