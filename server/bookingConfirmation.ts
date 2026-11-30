import PDFDocument from 'pdfkit';
import nodemailer from 'nodemailer';

export interface BookingVoucherInput {
  id: string;
  confirmationCode: string;
  stayId?: string;
  stayTitle: string;
  stayLocation: string;
  checkIn: string;
  checkOut: string;
  guests: number;
  guestName: string;
  guestEmail: string;
  guestPhone?: string;
  authProvider?: 'google' | 'email';
  selectedAddOns?: string[];
  paymentTxnId?: string;
  status?: 'confirmed' | 'cancelled' | 'completed';
  quote: {
    nights: number;
    baseAmount: number;
    addOnsAmount: number;
    serviceAndGstAmount: number;
    totalAmount: number;
  };
  createdAt?: string;
}

export interface BookingEmailDispatchResult {
  sent: boolean;
  configured: boolean;
  recipient: string;
  filename: string;
  messageId?: string;
  errorCode?:
    | 'UNCONFIGURED'
    | 'INVALID_EMAIL'
    | 'SMTP_AUTH_FAILED'
    | 'SMTP_CONNECTION_FAILED'
    | 'DELIVERY_FAILED';
  message: string;
}

export interface SmtpPublicStatus {
  configured: boolean;
  provider: 'gmail' | 'smtp' | 'unconfigured';
  fromEmail: string | null;
}

const CHECK_IN_TIME_LABEL = '2:00 PM IST';
const CHECK_OUT_TIME_LABEL = '11:00 AM IST';

const ADD_ON_LABELS: Record<string, string> = {
  'private-chef': 'Private Karnataka Estate Chef',
  'chauffeur-transfer': 'Bengaluru & KIA Chauffeur Transfer',
  'airport-chauffeur': 'Bengaluru Airport Chauffeur Transfer',
  'orchard-table': 'Candlelit Orchard Tasting Dinner',
  'wellness-ritual': 'In-Villa Botanical Wellness Ritual',
};

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function stripHeaderBreaks(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

export function formatVoucherINR(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `INR ${safe.toLocaleString('en-IN')}`;
}

export function formatBookingDate(dateStr: string): string {
  if (!dateStr) return 'TBD';
  const parsed = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function formatConfirmedTimestamp(isoStr?: string): string {
  const date = isoStr ? new Date(isoStr) : new Date();
  if (Number.isNaN(date.getTime())) return new Date().toUTCString();
  return `${date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  })} IST`;
}

export function getSafeVoucherFilename(confirmationCode: string): string {
  const clean = (confirmationCode || 'BOOKING').replace(/[^a-zA-Z0-9_-]/g, '');
  return `Raasa-Stays-Booking-${clean || 'CONFIRMED'}.pdf`;
}

export function resolveAddOnLabels(addOnIds?: string[]): string[] {
  if (!Array.isArray(addOnIds) || addOnIds.length === 0) return [];
  return addOnIds.map(
    (id) =>
      ADD_ON_LABELS[id] ||
      id
        .replace(/[-_]+/g, ' ')
        .replace(/\b\w/g, (ch) => ch.toUpperCase())
  );
}

export async function generateBookingVoucherPdf(
  booking: BookingVoucherInput
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 44,
      info: {
        Title: `Raasa Stays Booking Confirmation - ${booking.confirmationCode}`,
        Author: 'Raasa Stays Hospitality Pvt. Ltd.',
        Subject: `Confirmed Reservation Voucher for ${booking.stayTitle}`,
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const pageWidth = doc.page.width;
    const contentWidth = pageWidth - 88;
    const leftX = 44;

    const FOREST = '#0A1D0A';
    const GOLD = '#C6A156';
    const GOLD_DARK = '#8A6724';
    const IVORY = '#FAF8F4';
    const SAND = '#F3EFE4';
    const BORDER = '#D7CEBC';
    const INK = '#141413';
    const MUTED = '#5C5850';

    // Page background accent
    doc.rect(0, 0, pageWidth, 128).fill(FOREST);
    doc.rect(0, 128, pageWidth, 4).fill(GOLD);

    // Header Left: Brand Wordmark
    doc
      .fillColor(GOLD)
      .font('Times-Bold')
      .fontSize(26)
      .text('RAASA STAYS', leftX, 34, { characterSpacing: 3 });

    doc
      .fillColor('#E8DEC8')
      .font('Helvetica')
      .fontSize(8.5)
      .text('EXPERIENCE THE EXTRAORDINARY  ·  HASIRU FARM STAY & ZEST 43', leftX, 68, {
        characterSpacing: 1.2,
      });

    doc
      .fillColor('#C9C2B3')
      .font('Helvetica')
      .fontSize(8.5)
      .text('Bengaluru, Karnataka  ·  www.raasastays.com', leftX, 84);

    // Header Right: Confirmed Status & Booking ID Box
    const badgeWidth = 178;
    const badgeX = pageWidth - 44 - badgeWidth;
    doc
      .rect(badgeX, 28, badgeWidth, 74)
      .fillColor('#132E13')
      .fill()
      .lineWidth(1)
      .strokeColor(GOLD)
      .stroke();

    const statusLabel =
      booking.status === 'cancelled'
        ? 'BOOKING CANCELLED'
        : booking.status === 'completed'
        ? 'STAY COMPLETED'
        : 'BOOKING CONFIRMED';

    doc
      .fillColor(GOLD)
      .font('Helvetica-Bold')
      .fontSize(8)
      .text(statusLabel, badgeX + 12, 39, {
        width: badgeWidth - 24,
        align: 'right',
        characterSpacing: 1.1,
      });

    doc
      .fillColor('#FFFFFF')
      .font('Helvetica-Bold')
      .fontSize(16)
      .text(booking.confirmationCode || 'RS-CONFIRMED', badgeX + 12, 55, {
        width: badgeWidth - 24,
        align: 'right',
      });

    doc
      .fillColor('#D6CEBC')
      .font('Helvetica')
      .fontSize(7.5)
      .text('OFFICIAL RESERVATION VOUCHER', badgeX + 12, 81, {
        width: badgeWidth - 24,
        align: 'right',
      });

    let y = 152;

    // Section 1: Guest & Booking Metadata (2 columns)
    const halfWidth = (contentWidth - 16) / 2;

    // Left Box: Guest Details
    doc
      .rect(leftX, y, halfWidth, 108)
      .fillColor(IVORY)
      .fill()
      .lineWidth(0.8)
      .strokeColor(BORDER)
      .stroke();

    doc
      .fillColor(GOLD_DARK)
      .font('Helvetica-Bold')
      .fontSize(8)
      .text('PRIMARY GUEST DETAILS', leftX + 14, y + 12, { characterSpacing: 1 });

    doc
      .fillColor(INK)
      .font('Helvetica-Bold')
      .fontSize(12.5)
      .text(booking.guestName || 'Valued Guest', leftX + 14, y + 29, {
        width: halfWidth - 28,
        ellipsis: true,
      });

    doc
      .fillColor(MUTED)
      .font('Helvetica')
      .fontSize(9.5)
      .text(`Email: ${booking.guestEmail}`, leftX + 14, y + 50, {
        width: halfWidth - 28,
        ellipsis: true,
      });

    doc.text(
      `Phone / WhatsApp: ${booking.guestPhone || 'To be confirmed at check-in'}`,
      leftX + 14,
      y + 66,
      { width: halfWidth - 28, ellipsis: true }
    );

    doc.text(
      `Account: ${booking.authProvider === 'google' ? 'Google Verified Guest' : 'Raasa Guest Account'}`,
      leftX + 14,
      y + 82,
      { width: halfWidth - 28, ellipsis: true }
    );

    // Right Box: Reservation Metadata
    const rightColX = leftX + halfWidth + 16;
    doc
      .rect(rightColX, y, halfWidth, 108)
      .fillColor(IVORY)
      .fill()
      .lineWidth(0.8)
      .strokeColor(BORDER)
      .stroke();

    doc
      .fillColor(GOLD_DARK)
      .font('Helvetica-Bold')
      .fontSize(8)
      .text('RESERVATION SUMMARY', rightColX + 14, y + 12, { characterSpacing: 1 });

    doc
      .fillColor(INK)
      .font('Helvetica-Bold')
      .fontSize(10)
      .text(`Booking ID: ${booking.confirmationCode}`, rightColX + 14, y + 30);

    doc
      .fillColor(MUTED)
      .font('Helvetica')
      .fontSize(9.5)
      .text(`Issued On: ${formatConfirmedTimestamp(booking.createdAt)}`, rightColX + 14, y + 48, {
        width: halfWidth - 28,
      });

    doc.text(
      `Status: ${(booking.status || 'confirmed').toUpperCase()}`,
      rightColX + 14,
      y + 65
    );

    doc.text(
      `Payment Ref: ${booking.paymentTxnId || 'Payable via Concierge / Check-in'}`,
      rightColX + 14,
      y + 82,
      { width: halfWidth - 28, ellipsis: true }
    );

    y += 126;

    // Section 2: Residence & Schedule Box
    doc
      .rect(leftX, y, contentWidth, 128)
      .fillColor('#FFFFFF')
      .fill()
      .lineWidth(1)
      .strokeColor(BORDER)
      .stroke();

    doc.rect(leftX, y, contentWidth, 44).fillColor(SAND).fill();
    doc
      .moveTo(leftX, y + 44)
      .lineTo(leftX + contentWidth, y + 44)
      .lineWidth(0.8)
      .strokeColor(BORDER)
      .stroke();

    doc
      .fillColor(GOLD_DARK)
      .font('Helvetica-Bold')
      .fontSize(8)
      .text('RESERVED RESIDENCE', leftX + 14, y + 9, { characterSpacing: 1 });

    doc
      .fillColor(INK)
      .font('Times-Bold')
      .fontSize(15)
      .text(booking.stayTitle, leftX + 14, y + 21, { width: contentWidth - 28 });

    doc
      .fillColor(MUTED)
      .font('Helvetica')
      .fontSize(9)
      .text(booking.stayLocation, leftX + 14, y + 52);

    // 4-Column Schedule Strip
    const stripY = y + 72;
    const colW = contentWidth / 4;
    const scheduleCols = [
      { label: 'CHECK-IN', primary: formatBookingDate(booking.checkIn), sub: `From ${CHECK_IN_TIME_LABEL}` },
      { label: 'CHECK-OUT', primary: formatBookingDate(booking.checkOut), sub: `By ${CHECK_OUT_TIME_LABEL}` },
      {
        label: 'DURATION',
        primary: `${booking.quote.nights} ${booking.quote.nights === 1 ? 'Night' : 'Nights'}`,
        sub: 'Private Sanctuary Access',
      },
      {
        label: 'GUEST COUNT',
        primary: `${booking.guests} ${booking.guests === 1 ? 'Guest' : 'Guests'}`,
        sub: 'Confirmed Occupancy',
      },
    ];

    scheduleCols.forEach((col, i) => {
      const cx = leftX + i * colW;
      if (i > 0) {
        doc
          .moveTo(cx, stripY - 4)
          .lineTo(cx, stripY + 42)
          .lineWidth(0.6)
          .strokeColor('#E5DFD2')
          .stroke();
      }
      doc
        .fillColor(GOLD_DARK)
        .font('Helvetica-Bold')
        .fontSize(7.5)
        .text(col.label, cx + 14, stripY, { characterSpacing: 0.9 });
      doc
        .fillColor(INK)
        .font('Helvetica-Bold')
        .fontSize(11)
        .text(col.primary, cx + 14, stripY + 13);
      doc
        .fillColor(MUTED)
        .font('Helvetica')
        .fontSize(8)
        .text(col.sub, cx + 14, stripY + 29);
    });

    y += 148;

    // Section 3: Itemized Tariff & GST Breakdown
    doc
      .fillColor(GOLD_DARK)
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .text('TARIFF & TAX BREAKDOWN', leftX, y, { characterSpacing: 1.1 });

    y += 16;

    const addOnLabels = resolveAddOnLabels(booking.selectedAddOns);
    const rows: { label: string; detail: string; amount: string }[] = [
      {
        label: 'Residence Accommodation',
        detail: `${booking.stayTitle} (${booking.quote.nights} ${booking.quote.nights === 1 ? 'night' : 'nights'})`,
        amount: formatVoucherINR(booking.quote.baseAmount),
      },
    ];

    if (booking.quote.addOnsAmount > 0 || addOnLabels.length > 0) {
      rows.push({
        label: 'Curated Estate Add-Ons',
        detail: addOnLabels.length > 0 ? addOnLabels.join(', ') : 'Concierge selections',
        amount: formatVoucherINR(booking.quote.addOnsAmount),
      });
    }

    rows.push({
      label: 'Estate Care & Luxury Hospitality GST (12%)',
      detail: 'Statutory tax and housekeeping service',
      amount: formatVoucherINR(booking.quote.serviceAndGstAmount),
    });

    // Table Header
    doc.rect(leftX, y, contentWidth, 24).fillColor(SAND).fill();
    doc
      .fillColor(MUTED)
      .font('Helvetica-Bold')
      .fontSize(8)
      .text('DESCRIPTION', leftX + 14, y + 8, { characterSpacing: 0.8 });
    doc.text('AMOUNT (INR)', leftX + contentWidth - 134, y + 8, {
      width: 120,
      align: 'right',
      characterSpacing: 0.8,
    });
    y += 24;

    rows.forEach((row) => {
      const rowHeight = 36;
      doc
        .rect(leftX, y, contentWidth, rowHeight)
        .fillColor('#FFFFFF')
        .fill()
        .lineWidth(0.5)
        .strokeColor('#E8E2D6')
        .stroke();

      doc
        .fillColor(INK)
        .font('Helvetica-Bold')
        .fontSize(9.5)
        .text(row.label, leftX + 14, y + 7, { width: contentWidth - 160 });

      doc
        .fillColor(MUTED)
        .font('Helvetica')
        .fontSize(8)
        .text(row.detail, leftX + 14, y + 20, { width: contentWidth - 160, ellipsis: true });

      doc
        .fillColor(INK)
        .font('Helvetica-Bold')
        .fontSize(10)
        .text(row.amount, leftX + contentWidth - 134, y + 12, {
          width: 120,
          align: 'right',
        });

      y += rowHeight;
    });

    // Total Row
    doc.rect(leftX, y, contentWidth, 38).fillColor(FOREST).fill();
    doc
      .fillColor('#E8DEC8')
      .font('Helvetica-Bold')
      .fontSize(10)
      .text('TOTAL CONFIRMED TARIFF (INCL. TAXES)', leftX + 14, y + 13, {
        characterSpacing: 0.8,
      });
    doc
      .fillColor(GOLD)
      .font('Helvetica-Bold')
      .fontSize(14)
      .text(formatVoucherINR(booking.quote.totalAmount), leftX + contentWidth - 164, y + 11, {
        width: 150,
        align: 'right',
      });

    y += 58;

    // Section 4: Arrival & Concierge Guidelines
    doc
      .rect(leftX, y, contentWidth, 106)
      .fillColor(IVORY)
      .fill()
      .lineWidth(0.8)
      .strokeColor(BORDER)
      .stroke();

    doc
      .fillColor(GOLD_DARK)
      .font('Helvetica-Bold')
      .fontSize(8)
      .text('ARRIVAL & CONCIERGE NOTES', leftX + 14, y + 12, { characterSpacing: 1 });

    const notes = [
      `1. Standard Check-in is from ${CHECK_IN_TIME_LABEL} and Check-out is by ${CHECK_OUT_TIME_LABEL}. Early check-in or late check-out is subject to estate availability.`,
      '2. Please carry a valid government-issued photo ID (Aadhaar, Passport, or Driving Licence) for all adult guests at arrival.',
      '3. Our Bengaluru estate concierge will share exact private driveway pins and caretaker details ahead of your check-in.',
      '4. For guest support, cancellations, or reschedules, email support@raasastays.com. Booking desk: bookings@raasastays.com.',
    ];

    let noteY = y + 28;
    doc.fillColor(MUTED).font('Helvetica').fontSize(8.5);
    notes.forEach((line) => {
      doc.text(line, leftX + 14, noteY, { width: contentWidth - 28, lineGap: 2 });
      noteY += 18;
    });

    // Footer bar
    const footerY = doc.page.height - 62;
    doc
      .moveTo(leftX, footerY)
      .lineTo(leftX + contentWidth, footerY)
      .lineWidth(0.8)
      .strokeColor(GOLD)
      .stroke();

    doc
      .fillColor(MUTED)
      .font('Helvetica')
      .fontSize(8)
      .text(
        `Raasa Stays Hospitality Pvt. Ltd.  ·  Bengaluru  ·  Booking ID: ${booking.confirmationCode}`,
        leftX,
        footerY + 10,
        { width: contentWidth, align: 'center' }
      );

    doc.end();
  });
}

export function buildBookingConfirmationEmail(booking: BookingVoucherInput): {
  subject: string;
  text: string;
  html: string;
} {
  const safeCode = stripHeaderBreaks(booking.confirmationCode || 'RS-CONFIRMED');
  const safeStayTitle = stripHeaderBreaks(booking.stayTitle || 'Raasa Stays Residence');
  const safeGuestName = escapeHtml(booking.guestName || 'Valued Guest');
  const safeStayHtml = escapeHtml(safeStayTitle);
  const safeLocationHtml = escapeHtml(booking.stayLocation || 'Bengaluru');
  const safePhoneHtml = escapeHtml(booking.guestPhone || 'Not provided');
  const checkInPretty = formatBookingDate(booking.checkIn);
  const checkOutPretty = formatBookingDate(booking.checkOut);
  const totalPretty = formatVoucherINR(booking.quote.totalAmount);
  const addOns = resolveAddOnLabels(booking.selectedAddOns);

  const subject = `Booking Confirmed (${safeCode}) — ${safeStayTitle} | Raasa Stays`;

  const text = [
    `Dear ${booking.guestName},`,
    '',
    `Your reservation with Raasa Stays is confirmed!`,
    '',
    `Booking ID: ${safeCode}`,
    `Residence: ${safeStayTitle} (${booking.stayLocation})`,
    `Check-In: ${checkInPretty} (from ${CHECK_IN_TIME_LABEL})`,
    `Check-Out: ${checkOutPretty} (by ${CHECK_OUT_TIME_LABEL})`,
    `Duration: ${booking.quote.nights} ${booking.quote.nights === 1 ? 'night' : 'nights'}`,
    `Guests: ${booking.guests}`,
    `Contact Phone: ${booking.guestPhone || 'Not provided'}`,
    addOns.length > 0 ? `Selected Add-Ons: ${addOns.join(', ')}` : '',
    `Total Confirmed Tariff (incl. GST): ${totalPretty}`,
    '',
    `Your official PDF Booking Confirmation Voucher is attached to this email. Please keep it handy along with valid Government Photo IDs at check-in.`,
    '',
    `Warm regards,`,
    `Raasa Stays Bookings Desk · Bengaluru`,
    `Bookings: bookings@raasastays.com · Guest Support: support@raasastays.com · www.raasastays.com`,
  ]
    .filter(Boolean)
    .join('\n');

  const html = `<!doctype html>
<html lang="en">
<body style="margin:0;padding:24px;background-color:#FAF8F4;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#141413;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;margin:0 auto;background:#FFFFFF;border:1px solid #CFC5B1;">
    <tr>
      <td style="background:#0A1D0A;padding:28px 28px 24px;border-bottom:3px solid #C6A156;">
        <div style="font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#DFC07C;font-weight:700;">Raasa Stays · Bengaluru</div>
        <h1 style="margin:8px 0 4px;font-family:Georgia,serif;font-size:24px;color:#FAF8F4;font-weight:600;">Reservation Confirmed</h1>
        <div style="font-size:13px;color:#D8D2C5;">Booking ID: <strong style="color:#DFC07C;">${escapeHtml(safeCode)}</strong></div>
      </td>
    </tr>
    <tr>
      <td style="padding:26px 28px;">
        <p style="margin:0 0 16px;font-size:14px;line-height:1.6;">Dear <strong>${safeGuestName}</strong>,</p>
        <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#44423C;">
          Thank you for booking with <strong>Raasa Stays</strong>. Your sanctuary stay at <strong>${safeStayHtml}</strong> (${safeLocationHtml}) is confirmed. Your official PDF booking voucher is attached to this email.
        </p>

        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#FAF8F4;border:1px solid #DFD7C6;margin-bottom:20px;">
          <tr>
            <td style="padding:12px 16px;border-bottom:1px solid #EAE3D5;font-size:12px;color:#66635C;width:40%;">Booking ID</td>
            <td style="padding:12px 16px;border-bottom:1px solid #EAE3D5;font-size:13px;font-weight:700;color:#8A6724;">${escapeHtml(safeCode)}</td>
          </tr>
          <tr>
            <td style="padding:12px 16px;border-bottom:1px solid #EAE3D5;font-size:12px;color:#66635C;">Residence</td>
            <td style="padding:12px 16px;border-bottom:1px solid #EAE3D5;font-size:13px;font-weight:600;color:#141413;">${safeStayHtml}</td>
          </tr>
          <tr>
            <td style="padding:12px 16px;border-bottom:1px solid #EAE3D5;font-size:12px;color:#66635C;">Check-In</td>
            <td style="padding:12px 16px;border-bottom:1px solid #EAE3D5;font-size:13px;font-weight:600;color:#141413;">${escapeHtml(checkInPretty)} · From ${CHECK_IN_TIME_LABEL}</td>
          </tr>
          <tr>
            <td style="padding:12px 16px;border-bottom:1px solid #EAE3D5;font-size:12px;color:#66635C;">Check-Out</td>
            <td style="padding:12px 16px;border-bottom:1px solid #EAE3D5;font-size:13px;font-weight:600;color:#141413;">${escapeHtml(checkOutPretty)} · By ${CHECK_OUT_TIME_LABEL}</td>
          </tr>
          <tr>
            <td style="padding:12px 16px;border-bottom:1px solid #EAE3D5;font-size:12px;color:#66635C;">Guests &amp; Duration</td>
            <td style="padding:12px 16px;border-bottom:1px solid #EAE3D5;font-size:13px;color:#141413;">${booking.guests} ${booking.guests === 1 ? 'Guest' : 'Guests'} · ${booking.quote.nights} ${booking.quote.nights === 1 ? 'Night' : 'Nights'}</td>
          </tr>
          <tr>
            <td style="padding:12px 16px;border-bottom:1px solid #EAE3D5;font-size:12px;color:#66635C;">Contact Phone</td>
            <td style="padding:12px 16px;border-bottom:1px solid #EAE3D5;font-size:13px;color:#141413;">${safePhoneHtml}</td>
          </tr>
          <tr>
            <td style="padding:14px 16px;background:#0A1D0A;font-size:12px;color:#E8DEC8;font-weight:600;text-transform:uppercase;letter-spacing:1px;">Total Tariff (Incl. GST)</td>
            <td style="padding:14px 16px;background:#0A1D0A;font-size:15px;color:#DFC07C;font-weight:700;">${escapeHtml(totalPretty)}</td>
          </tr>
        </table>

        <p style="margin:0 0 8px;font-size:12px;line-height:1.6;color:#5C5850;">
          Please present your attached PDF confirmation voucher along with valid Government Photo IDs at check-in.
        </p>
        <p style="margin:0;font-size:12px;line-height:1.6;color:#5C5850;">
          Need help, reschedule, or cancellation support? Email <a href="mailto:support@raasastays.com" style="color:#0A1D0A;font-weight:600;">support@raasastays.com</a> · Bookings &amp; Invoices: <a href="mailto:bookings@raasastays.com" style="color:#0A1D0A;font-weight:600;">bookings@raasastays.com</a>.
        </p>
      </td>
    </tr>
    <tr>
      <td style="padding:16px 28px;background:#F3EFE4;border-top:1px solid #DFD7C6;font-size:11px;color:#66635C;text-align:center;">
        Raasa Stays Hospitality Pvt. Ltd. · Hasiru Farm Stay &amp; Zest 43 · Bengaluru · Partnerships: admin@raasastays.com
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { subject, text, html };
}

function getSmtpRuntimeConfig(): {
  configured: boolean;
  provider: 'gmail' | 'smtp' | 'unconfigured';
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
  bcc: string;
} {
  const gmailUser = (process.env.GMAIL_USER || '').trim();
  const gmailPass = (process.env.GMAIL_APP_PASSWORD || '').trim();
  const smtpHost = (process.env.SMTP_HOST || '').trim();
  const smtpUser = (process.env.SMTP_USER || '').trim();
  const smtpPass = (process.env.SMTP_PASS || '').trim();

  if (smtpHost && smtpUser && smtpPass) {
    const port = Number(process.env.SMTP_PORT || 587);
    const secure =
      process.env.SMTP_SECURE === 'true' || port === 465;
    return {
      configured: true,
      provider: 'smtp',
      host: smtpHost,
      port: Number.isFinite(port) ? port : 587,
      secure,
      user: smtpUser,
      pass: smtpPass,
      from: (process.env.SMTP_FROM || `Raasa Stays Reservations <${smtpUser}>`).trim(),
      bcc: (process.env.SMTP_ADMIN_BCC || '').trim(),
    };
  }

  if (gmailUser && gmailPass) {
    return {
      configured: true,
      provider: 'gmail',
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      user: gmailUser,
      pass: gmailPass,
      from: (process.env.SMTP_FROM || `Raasa Stays Reservations <${gmailUser}>`).trim(),
      bcc: (process.env.SMTP_ADMIN_BCC || '').trim(),
    };
  }

  return {
    configured: false,
    provider: 'unconfigured',
    host: '',
    port: 587,
    secure: false,
    user: '',
    pass: '',
    from: '',
    bcc: '',
  };
}

export function getSmtpStatus(): SmtpPublicStatus {
  const cfg = getSmtpRuntimeConfig();
  return {
    configured: cfg.configured,
    provider: cfg.provider,
    fromEmail: cfg.configured ? cfg.user : null,
  };
}

export async function sendBookingConfirmationEmail(
  booking: BookingVoucherInput
): Promise<BookingEmailDispatchResult> {
  const recipient = stripHeaderBreaks(booking.guestEmail || '').toLowerCase();
  const filename = getSafeVoucherFilename(booking.confirmationCode);
  const smtp = getSmtpRuntimeConfig();

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
    return {
      sent: false,
      configured: smtp.configured,
      recipient,
      filename,
      errorCode: 'INVALID_EMAIL',
      message: 'Valid guest email address is required to send confirmation.',
    };
  }

  try {
    // Always generate the PDF voucher inside try/catch to guarantee safe fallback handling
    const pdfBuffer = await generateBookingVoucherPdf(booking);

    if (!smtp.configured) {
      return {
        sent: false,
        configured: false,
        recipient,
        filename,
        errorCode: 'UNCONFIGURED',
        message:
          'Your reservation is confirmed and your official PDF voucher is ready to download below.',
      };
    }

    const emailContent = buildBookingConfirmationEmail(booking);

    const transporter = nodemailer.createTransport({
      host: smtp.host,
      port: smtp.port,
      secure: smtp.secure,
      connectionTimeout: 8_000,
      greetingTimeout: 8_000,
      socketTimeout: 12_000,
      auth: {
        user: smtp.user,
        pass: smtp.pass,
      },
    });

    const info = await transporter.sendMail({
      from: smtp.from,
      to: recipient,
      replyTo: 'support@raasastays.com',
      bcc: smtp.bcc || undefined,
      subject: emailContent.subject,
      text: emailContent.text,
      html: emailContent.html,
      attachments: [
        {
          filename,
          content: pdfBuffer,
          contentType: 'application/pdf',
        },
      ],
    });

    return {
      sent: true,
      configured: true,
      recipient,
      filename,
      messageId: info.messageId,
      message: `Confirmation email with PDF voucher sent to ${recipient}.`,
    };
  } catch (err) {
    const rawCode =
      typeof (err as { code?: unknown })?.code === 'string'
        ? String((err as { code: string }).code)
        : '';
    const reason = err instanceof Error ? err.message : 'SMTP delivery failed';
    console.error('[Raasa Email] Failed to dispatch confirmation email:', rawCode || reason);

    const errorCode =
      rawCode === 'EAUTH' || /auth|535|credentials/i.test(reason)
        ? 'SMTP_AUTH_FAILED'
        : rawCode === 'ETIMEDOUT' ||
          rawCode === 'ECONNECTION' ||
          rawCode === 'ESOCKET' ||
          rawCode === 'ECONNREFUSED'
        ? 'SMTP_CONNECTION_FAILED'
        : 'DELIVERY_FAILED';

    return {
      sent: false,
      configured: smtp.configured,
      recipient,
      filename,
      errorCode,
      message:
        'Your reservation is confirmed and saved. Automated email delivery experienced a temporary delay — please download your official PDF voucher below or tap Retry Email.',
    };
  }
}
