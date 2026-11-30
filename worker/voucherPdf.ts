export interface WorkerVoucherBooking {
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

const CHECK_IN_TIME_LABEL = '2:00 PM IST';
const CHECK_OUT_TIME_LABEL = '11:00 AM IST';

const ADD_ON_LABELS: Record<string, string> = {
  'private-chef': 'Private Karnataka Estate Chef',
  'chauffeur-transfer': 'Bengaluru & KIA Chauffeur Transfer',
  'airport-chauffeur': 'Bengaluru Airport Chauffeur Transfer',
  'orchard-table': 'Candlelit Orchard Tasting Dinner',
  'wellness-ritual': 'In-Villa Botanical Wellness Ritual',
};

export function getSafeWorkerVoucherFilename(confirmationCode: string): string {
  const clean = (confirmationCode || 'BOOKING').replace(/[^a-zA-Z0-9_-]/g, '');
  return `Raasa-Stays-Booking-${clean || 'CONFIRMED'}.pdf`;
}

export function formatWorkerVoucherINR(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `INR ${safe.toLocaleString('en-IN')}`;
}

export function formatWorkerBookingDate(dateStr: string): string {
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

function formatTimestampIST(isoStr?: string): string {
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

export function resolveWorkerAddOnLabels(addOnIds?: string[]): string[] {
  if (!Array.isArray(addOnIds) || addOnIds.length === 0) return [];
  return addOnIds.map(
    (id) =>
      ADD_ON_LABELS[id] ||
      id
        .replace(/[-_]+/g, ' ')
        .replace(/\b\w/g, (ch) => ch.toUpperCase())
  );
}

function sanitizePdfText(raw: string, maxLen = 110): string {
  const asciiSafe = (raw || '')
    .replace(/[·•]/g, '|')
    .replace(/[—–]/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[^\x20-\x7E]/g, '')
    .trim();
  const clipped =
    asciiSafe.length > maxLen ? `${asciiSafe.slice(0, Math.max(1, maxLen - 3))}...` : asciiSafe;
  return clipped
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function hexToRgb01(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return [Number(r.toFixed(3)), Number(g.toFixed(3)), Number(b.toFixed(3))];
}

/**
 * Pure TypeScript, zero-filesystem PDF 1.4 generator built specifically for
 * Cloudflare Workers isolates (no `fs` or external font metric files required).
 */
export function generateWorkerVoucherPdf(booking: WorkerVoucherBooking): Uint8Array {
  const pageWidth = 595.28;
  const pageHeight = 841.89;
  const leftX = 44;
  const contentWidth = pageWidth - 88;

  // Convert top-down coordinates (matching PDFKit layout) into bottom-up PDF coordinates
  const toPdfY = (topY: number, height = 0) => Number((pageHeight - topY - height).toFixed(2));
  const ops: string[] = [];

  const fillRect = (x: number, topY: number, w: number, h: number, hex: string) => {
    const [r, g, b] = hexToRgb01(hex);
    ops.push(
      `q ${r} ${g} ${b} rg ${x.toFixed(2)} ${toPdfY(topY, h)} ${w.toFixed(2)} ${h.toFixed(2)} re f Q`
    );
  };

  const strokeRect = (
    x: number,
    topY: number,
    w: number,
    h: number,
    fillHex: string,
    strokeHex: string,
    lineW = 0.8
  ) => {
    const [fr, fg, fb] = hexToRgb01(fillHex);
    const [sr, sg, sb] = hexToRgb01(strokeHex);
    ops.push(
      `q ${fr} ${fg} ${fb} rg ${sr} ${sg} ${sb} RG ${lineW} w ${x.toFixed(2)} ${toPdfY(
        topY,
        h
      )} ${w.toFixed(2)} ${h.toFixed(2)} re B Q`
    );
  };

  const drawLine = (
    x1: number,
    topY1: number,
    x2: number,
    topY2: number,
    strokeHex: string,
    lineW = 0.8
  ) => {
    const [sr, sg, sb] = hexToRgb01(strokeHex);
    ops.push(
      `q ${sr} ${sg} ${sb} RG ${lineW} w ${x1.toFixed(2)} ${toPdfY(topY1)} m ${x2.toFixed(
        2
      )} ${toPdfY(topY2)} l S Q`
    );
  };

  const drawText = (
    text: string,
    x: number,
    topY: number,
    options: {
      font?: 'F1' | 'F2' | 'F3'; // F1=Helvetica, F2=Helvetica-Bold, F3=Times-Bold
      size?: number;
      color?: string;
      maxChars?: number;
    } = {}
  ) => {
    const font = options.font || 'F1';
    const size = options.size || 10;
    const [r, g, b] = hexToRgb01(options.color || '#141413');
    const safe = sanitizePdfText(text, options.maxChars ?? 95);
    const baselineY = toPdfY(topY + size * 0.82);
    ops.push(`BT /${font} ${size} Tf ${r} ${g} ${b} rg ${x.toFixed(2)} ${baselineY} Td (${safe}) Tj ET`);
  };

  const CARBON = '#0B0E0D';
  const GOLD = '#DFC07C';
  const GOLD_DARK = '#8A6724';
  const IVORY = '#FAF8F4';
  const SAND = '#F3EFE4';
  const BORDER = '#D7CEBC';
  const INK = '#141413';
  const MUTED = '#5C5850';

  // Top Header Band
  fillRect(0, 0, pageWidth, 124, CARBON);
  fillRect(0, 124, pageWidth, 4, GOLD);

  drawText('RAASA STAYS', leftX, 34, { font: 'F3', size: 24, color: GOLD });
  drawText('EXPERIENCE THE EXTRAORDINARY  |  HASIRU FARM STAY & ZEST 43', leftX, 66, {
    font: 'F2',
    size: 8.5,
    color: '#E8DEC8',
  });
  drawText('Bengaluru, Karnataka  |  www.raasastays.com', leftX, 84, {
    font: 'F1',
    size: 8.5,
    color: '#B8B2A6',
  });

  // Booking ID Badge
  const badgeW = 182;
  const badgeX = pageWidth - 44 - badgeW;
  strokeRect(badgeX, 26, badgeW, 74, '#141917', GOLD, 1);

  const statusLabel =
    booking.status === 'cancelled'
      ? 'BOOKING CANCELLED'
      : booking.status === 'completed'
      ? 'STAY COMPLETED'
      : 'BOOKING CONFIRMED';

  drawText(statusLabel, badgeX + 14, 38, { font: 'F2', size: 8, color: GOLD });
  drawText(booking.confirmationCode || 'RS-CONFIRMED', badgeX + 14, 54, {
    font: 'F2',
    size: 15,
    color: '#FFFFFF',
  });
  drawText('OFFICIAL RESERVATION VOUCHER', badgeX + 14, 78, {
    font: 'F1',
    size: 7.5,
    color: '#D6CEBC',
  });

  let y = 148;
  const halfW = (contentWidth - 16) / 2;

  // Guest Details Box
  strokeRect(leftX, y, halfW, 106, IVORY, BORDER, 0.8);
  drawText('PRIMARY GUEST DETAILS', leftX + 14, y + 12, {
    font: 'F2',
    size: 8,
    color: GOLD_DARK,
  });
  drawText(booking.guestName || 'Valued Guest', leftX + 14, y + 29, {
    font: 'F2',
    size: 12,
    color: INK,
    maxChars: 36,
  });
  drawText(`Email: ${booking.guestEmail}`, leftX + 14, y + 49, {
    font: 'F1',
    size: 9,
    color: MUTED,
    maxChars: 42,
  });
  drawText(
    `Phone: ${booking.guestPhone || 'To be confirmed at check-in'}`,
    leftX + 14,
    y + 66,
    { font: 'F1', size: 9, color: MUTED, maxChars: 42 }
  );
  drawText(
    `Account: ${booking.authProvider === 'google' ? 'Google Verified Guest' : 'Raasa Guest Account'}`,
    leftX + 14,
    y + 83,
    { font: 'F1', size: 9, color: MUTED, maxChars: 42 }
  );

  // Reservation Summary Box
  const rightX = leftX + halfW + 16;
  strokeRect(rightX, y, halfW, 106, IVORY, BORDER, 0.8);
  drawText('RESERVATION SUMMARY', rightX + 14, y + 12, {
    font: 'F2',
    size: 8,
    color: GOLD_DARK,
  });
  drawText(`Booking ID: ${booking.confirmationCode}`, rightX + 14, y + 30, {
    font: 'F2',
    size: 10,
    color: INK,
    maxChars: 38,
  });
  drawText(`Issued On: ${formatTimestampIST(booking.createdAt)}`, rightX + 14, y + 48, {
    font: 'F1',
    size: 8.5,
    color: MUTED,
    maxChars: 44,
  });
  drawText(`Status: ${(booking.status || 'confirmed').toUpperCase()}`, rightX + 14, y + 65, {
    font: 'F2',
    size: 9,
    color: INK,
  });
  drawText(
    `Payment Ref: ${booking.paymentTxnId || 'Payable via Concierge / Check-in'}`,
    rightX + 14,
    y + 82,
    { font: 'F1', size: 8.5, color: MUTED, maxChars: 42 }
  );

  y += 124;

  // Residence & Schedule Box
  strokeRect(leftX, y, contentWidth, 126, '#FFFFFF', BORDER, 1);
  fillRect(leftX + 0.5, y + 0.5, contentWidth - 1, 44, SAND);
  drawLine(leftX, y + 44, leftX + contentWidth, y + 44, BORDER, 0.8);

  drawText('RESERVED RESIDENCE', leftX + 14, y + 9, {
    font: 'F2',
    size: 8,
    color: GOLD_DARK,
  });
  drawText(booking.stayTitle, leftX + 14, y + 23, {
    font: 'F3',
    size: 14,
    color: INK,
    maxChars: 64,
  });
  drawText(booking.stayLocation, leftX + 14, y + 52, {
    font: 'F1',
    size: 9,
    color: MUTED,
    maxChars: 75,
  });

  const stripY = y + 72;
  const colW = contentWidth / 4;
  const cols = [
    {
      label: 'CHECK-IN',
      primary: formatWorkerBookingDate(booking.checkIn),
      sub: `From ${CHECK_IN_TIME_LABEL}`,
    },
    {
      label: 'CHECK-OUT',
      primary: formatWorkerBookingDate(booking.checkOut),
      sub: `By ${CHECK_OUT_TIME_LABEL}`,
    },
    {
      label: 'DURATION',
      primary: `${booking.quote.nights} ${booking.quote.nights === 1 ? 'Night' : 'Nights'}`,
      sub: 'Private Sanctuary',
    },
    {
      label: 'GUEST COUNT',
      primary: `${booking.guests} ${booking.guests === 1 ? 'Guest' : 'Guests'}`,
      sub: 'Confirmed Occupancy',
    },
  ];

  cols.forEach((col, i) => {
    const cx = leftX + i * colW;
    if (i > 0) {
      drawLine(cx, stripY - 4, cx, stripY + 42, '#E5DFD2', 0.6);
    }
    drawText(col.label, cx + 12, stripY, { font: 'F2', size: 7.5, color: GOLD_DARK });
    drawText(col.primary, cx + 12, stripY + 13, { font: 'F2', size: 10.5, color: INK });
    drawText(col.sub, cx + 12, stripY + 28, { font: 'F1', size: 8, color: MUTED });
  });

  y += 146;

  // Tariff Breakdown Table
  drawText('SERVER-VERIFIED TARIFF & GST BREAKDOWN', leftX, y, {
    font: 'F2',
    size: 8.5,
    color: GOLD_DARK,
  });
  y += 15;

  fillRect(leftX, y, contentWidth, 24, SAND);
  drawText('DESCRIPTION', leftX + 14, y + 8, { font: 'F2', size: 8, color: MUTED });
  drawText('AMOUNT (INR)', leftX + contentWidth - 95, y + 8, {
    font: 'F2',
    size: 8,
    color: MUTED,
  });
  y += 24;

  const addOnLabels = resolveWorkerAddOnLabels(booking.selectedAddOns);
  const rows: Array<{ label: string; detail: string; amount: string }> = [
    {
      label: 'Residence Accommodation',
      detail: `${booking.stayTitle} (${booking.quote.nights} ${
        booking.quote.nights === 1 ? 'night' : 'nights'
      })`,
      amount: formatWorkerVoucherINR(booking.quote.baseAmount),
    },
  ];

  if (booking.quote.addOnsAmount > 0 || addOnLabels.length > 0) {
    rows.push({
      label: 'Curated Estate Add-Ons',
      detail: addOnLabels.length > 0 ? addOnLabels.join(', ') : 'Concierge selections',
      amount: formatWorkerVoucherINR(booking.quote.addOnsAmount),
    });
  }

  rows.push({
    label: 'Estate Care & Luxury Hospitality GST (12%)',
    detail: 'Statutory tax and private housekeeping service',
    amount: formatWorkerVoucherINR(booking.quote.serviceAndGstAmount),
  });

  rows.forEach((row) => {
    const rowH = 36;
    strokeRect(leftX, y, contentWidth, rowH, '#FFFFFF', '#E8E2D6', 0.6);
    drawText(row.label, leftX + 14, y + 8, { font: 'F2', size: 9.5, color: INK, maxChars: 60 });
    drawText(row.detail, leftX + 14, y + 21, { font: 'F1', size: 8, color: MUTED, maxChars: 70 });
    drawText(row.amount, leftX + contentWidth - 105, y + 13, {
      font: 'F2',
      size: 10,
      color: INK,
      maxChars: 24,
    });
    y += rowH;
  });

  // Total Banner
  fillRect(leftX, y, contentWidth, 38, CARBON);
  drawText('TOTAL CONFIRMED TARIFF (INCL. TAXES)', leftX + 14, y + 13, {
    font: 'F2',
    size: 10,
    color: '#E8DEC8',
  });
  drawText(formatWorkerVoucherINR(booking.quote.totalAmount), leftX + contentWidth - 115, y + 11, {
    font: 'F2',
    size: 13,
    color: GOLD,
    maxChars: 24,
  });

  y += 54;

  // Concierge Notes
  strokeRect(leftX, y, contentWidth, 98, IVORY, BORDER, 0.8);
  drawText('ARRIVAL & CONCIERGE NOTES', leftX + 14, y + 12, {
    font: 'F2',
    size: 8,
    color: GOLD_DARK,
  });

  const notes = [
    `1. Check-in is from ${CHECK_IN_TIME_LABEL} and Check-out is by ${CHECK_OUT_TIME_LABEL}.`,
    '2. Please carry a valid government-issued photo ID (Aadhaar, Passport, or Driving Licence) at arrival.',
    '3. Our Bengaluru concierge shares private estate driveway pins and caretaker contacts prior to arrival.',
    '4. Support & reschedules: support@raasastays.com  |  Bookings desk: bookings@raasastays.com.',
  ];
  notes.forEach((line, idx) => {
    drawText(line, leftX + 14, y + 29 + idx * 16, {
      font: 'F1',
      size: 8.2,
      color: MUTED,
      maxChars: 96,
    });
  });

  // Footer
  const footerY = pageHeight - 48;
  drawLine(leftX, footerY, leftX + contentWidth, footerY, GOLD, 0.8);
  drawText(
    `Raasa Stays Hospitality Pvt. Ltd.  |  Bengaluru  |  Booking ID: ${booking.confirmationCode}`,
    leftX + 85,
    footerY + 11,
    { font: 'F1', size: 8, color: MUTED, maxChars: 90 }
  );

  const encoder = new TextEncoder();
  const streamContent = ops.join('\n');
  const streamBytes = encoder.encode(streamContent);

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 4 0 R /F2 5 0 R /F3 6 0 R >> >> /Contents 7 0 R >>\nendobj\n`,
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n',
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n',
    '6 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Times-Bold /Encoding /WinAnsiEncoding >>\nendobj\n',
    `7 0 obj\n<< /Length ${streamBytes.byteLength} >>\nstream\n${streamContent}\nendstream\nendobj\n`,
  ];

  const header = '%PDF-1.4\n';
  const chunks: Uint8Array[] = [encoder.encode(header)];
  const offsets: number[] = [];
  let cursor = chunks[0].byteLength;

  for (const obj of objects) {
    offsets.push(cursor);
    const encoded = encoder.encode(obj);
    chunks.push(encoded);
    cursor += encoded.byteLength;
  }

  const xrefStart = cursor;
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) {
    xref += `${String(off).padStart(10, '0')} 00000 n \n`;
  }
  const trailer = `${xref}trailer\n<< /Size ${
    objects.length + 1
  } /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  chunks.push(encoder.encode(trailer));

  const totalLength = chunks.reduce((sum, c) => sum + c.byteLength, 0);
  const out = new Uint8Array(totalLength);
  let writePos = 0;
  for (const chunk of chunks) {
    out.set(chunk, writePos);
    writePos += chunk.byteLength;
  }
  return out;
}
