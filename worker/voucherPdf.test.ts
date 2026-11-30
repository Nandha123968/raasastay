import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateWorkerVoucherPdf,
  getSafeWorkerVoucherFilename,
  type WorkerVoucherBooking,
} from './voucherPdf.ts';

const SAMPLE_BOOKING: WorkerVoucherBooking = {
  id: 'res-worker-101',
  confirmationCode: 'RS-991042',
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
  selectedAddOns: ['private-chef', 'chauffeur-transfer'],
  quote: {
    nights: 3,
    baseAmount: 85500,
    addOnsAmount: 31000,
    serviceAndGstAmount: 13980,
    totalAmount: 130480,
  },
  status: 'confirmed',
  createdAt: '2026-11-30T10:30:00.000Z',
};

test('generateWorkerVoucherPdf produces a valid PDF 1.4 binary with zero filesystem dependencies', () => {
  const bytes = generateWorkerVoucherPdf(SAMPLE_BOOKING);
  assert.ok(bytes instanceof Uint8Array);
  assert.ok(bytes.byteLength > 1800, `Expected full voucher PDF, got ${bytes.byteLength} bytes`);

  const text = new TextDecoder().decode(bytes);
  assert.ok(text.startsWith('%PDF-1.4\n'), 'Must start with %PDF-1.4 header');
  assert.ok(text.includes('RS-991042'), 'Must embed confirmation code');
  assert.ok(text.includes('INR 1,30,480'), 'Must embed formatted total amount');
  assert.ok(text.includes('xref\n'), 'Must contain xref table');
  assert.ok(text.trimEnd().endsWith('%%EOF'), 'Must end with %%EOF marker');
  assert.equal(
    getSafeWorkerVoucherFilename('RS-991042/../x'),
    'Raasa-Stays-Booking-RS-991042x.pdf'
  );
});
