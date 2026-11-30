import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBookingConfirmationEmail,
  escapeHtml,
  generateBookingVoucherPdf,
  getSafeVoucherFilename,
  sendBookingConfirmationEmail,
  type BookingVoucherInput,
} from './bookingConfirmation';

const SAMPLE_BOOKING: BookingVoucherInput = {
  id: 'res-test-1001',
  confirmationCode: 'RS-884210',
  stayId: 'hasiru-timber-pavilion',
  stayTitle: 'Hasiru Main Timber Pavilion',
  stayLocation: 'Kanakapura Green Belt, Bengaluru',
  checkIn: '2026-12-12',
  checkOut: '2026-12-15',
  guests: 4,
  guestName: 'Karthik Sundaram',
  guestEmail: 'karthik@example.com',
  guestPhone: '+91 98450 11223',
  authProvider: 'google',
  selectedAddOns: ['private-chef', 'airport-chauffeur'],
  quote: {
    nights: 3,
    baseAmount: 85500,
    addOnsAmount: 14500,
    serviceAndGstAmount: 12000,
    totalAmount: 112000,
  },
  status: 'confirmed',
  createdAt: '2026-11-29T13:35:00.000Z',
};

test('generateBookingVoucherPdf produces a valid binary PDF document', async () => {
  const pdfBuffer = await generateBookingVoucherPdf(SAMPLE_BOOKING);
  assert.ok(Buffer.isBuffer(pdfBuffer), 'Output must be a Buffer');
  assert.ok(pdfBuffer.length > 1500, `Expected non-trivial PDF size, got ${pdfBuffer.length}`);
  assert.equal(pdfBuffer.subarray(0, 5).toString('ascii'), '%PDF-', 'Must start with PDF header');
});

test('buildBookingConfirmationEmail includes booking details and escapes HTML safely', () => {
  const maliciousBooking: BookingVoucherInput = {
    ...SAMPLE_BOOKING,
    guestName: 'Aarav <script>alert(1)</script>',
    stayTitle: 'Zest 43 & "Courtyard" Villa',
  };
  const email = buildBookingConfirmationEmail(maliciousBooking);

  assert.match(email.subject, /RS-884210/);
  assert.match(email.html, /2:00 PM IST/);
  assert.match(email.html, /11:00 AM IST/);
  assert.match(email.html, /4 Guests/);
  assert.match(email.html, /INR 1,12,000/);
  assert.ok(!email.html.includes('<script>'), 'HTML email must escape script tags');
  assert.ok(
    email.html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'),
    'Guest name should be safely HTML-escaped'
  );
  assert.equal(escapeHtml('<b>"Hi"</b>'), '&lt;b&gt;&quot;Hi&quot;&lt;/b&gt;');
  assert.equal(getSafeVoucherFilename('RS-884210/../../etc'), 'Raasa-Stays-Booking-RS-884210etc.pdf');
});

test('sendBookingConfirmationEmail reports unconfigured SMTP honestly without throwing', async () => {
  const prevGmailUser = process.env.GMAIL_USER;
  const prevSmtpHost = process.env.SMTP_HOST;
  delete process.env.GMAIL_USER;
  delete process.env.SMTP_HOST;

  try {
    const result = await sendBookingConfirmationEmail(SAMPLE_BOOKING);
    assert.equal(result.configured, false);
    assert.equal(result.sent, false);
    assert.equal(result.errorCode, 'UNCONFIGURED');
    assert.equal(result.recipient, 'karthik@example.com');
    assert.equal(result.filename, 'Raasa-Stays-Booking-RS-884210.pdf');
    assert.doesNotMatch(result.message, /Secrets/i);
  } finally {
    if (prevGmailUser !== undefined) process.env.GMAIL_USER = prevGmailUser;
    if (prevSmtpHost !== undefined) process.env.SMTP_HOST = prevSmtpHost;
  }
});

test('sendBookingConfirmationEmail catches unreachable SMTP cleanly without crashing or leaking credentials', async () => {
  const prevHost = process.env.SMTP_HOST;
  const prevPort = process.env.SMTP_PORT;
  const prevUser = process.env.SMTP_USER;
  const prevPass = process.env.SMTP_PASS;

  process.env.SMTP_HOST = '127.0.0.1';
  process.env.SMTP_PORT = '1'; // Immediate connection refused
  process.env.SMTP_USER = 'bookings@raasastays.com';
  process.env.SMTP_PASS = 'super-secret-smtp-password';

  try {
    const result = await sendBookingConfirmationEmail(SAMPLE_BOOKING);
    assert.equal(result.configured, true);
    assert.equal(result.sent, false);
    assert.equal(result.errorCode, 'SMTP_CONNECTION_FAILED');
    assert.equal(result.message.includes('super-secret-smtp-password'), false);
    assert.match(result.message, /PDF voucher/i);
  } finally {
    if (prevHost !== undefined) process.env.SMTP_HOST = prevHost;
    else delete process.env.SMTP_HOST;
    if (prevPort !== undefined) process.env.SMTP_PORT = prevPort;
    else delete process.env.SMTP_PORT;
    if (prevUser !== undefined) process.env.SMTP_USER = prevUser;
    else delete process.env.SMTP_USER;
    if (prevPass !== undefined) process.env.SMTP_PASS = prevPass;
    else delete process.env.SMTP_PASS;
  }
});
