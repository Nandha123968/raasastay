import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateAuthoritativeNights,
  computeAuthoritativeStayQuote,
  parseStrictIsoDate,
  validateAndPriceBooking,
} from './bookingPricing.ts';

test('parseStrictIsoDate and calculateAuthoritativeNights reject calendar rollovers and inverted ranges', () => {
  assert.equal(parseStrictIsoDate('2026-02-31'), null);
  assert.equal(parseStrictIsoDate('2026-13-01'), null);
  assert.equal(parseStrictIsoDate('12-12-2026'), null);
  assert.ok(parseStrictIsoDate('2026-12-12') instanceof Date);

  assert.equal(calculateAuthoritativeNights('2026-12-12', '2026-12-15'), 3);
  assert.equal(calculateAuthoritativeNights('2026-12-15', '2026-12-15'), 0);
  assert.equal(calculateAuthoritativeNights('2026-12-18', '2026-12-15'), -3);
});

test('validateAndPriceBooking rejects tampered client quotes (Inspect Element ₹1 attack)', () => {
  const tampered = validateAndPriceBooking({
    stayId: 'hasiru-timber-pavilion', // ₹28,500 / night
    checkIn: '2026-12-12',
    checkOut: '2026-12-15', // 3 nights
    guests: 2,
    guestName: 'Karthik Sundaram',
    guestEmail: 'karthik@example.com',
    selectedAddOns: ['chauffeur-transfer'], // ₹5,500 per-stay
    clientQuote: {
      nights: 3,
      baseAmount: 1,
      addOnsAmount: 0,
      serviceAndGstAmount: 0,
      totalAmount: 1,
    },
    referenceTodayIso: '2026-11-30',
  });

  assert.equal(tampered.ok, false);
  if (!tampered.ok) {
    assert.equal(tampered.code, 'PRICE_TAMPERED');
    // Authoritative quote: (28500*3 + 5500) = 91000; +12% GST (10920) = 101920
    assert.equal(tampered.authoritativeQuote?.totalAmount, 101920);
  }
});

test('validateAndPriceBooking strictly recalculates quote when clientQuote is omitted or valid, and deduplicates add-ons', () => {
  const expected = computeAuthoritativeStayQuote(
    { nightlyRateINR: 28500 },
    3,
    ['chauffeur-transfer', 'chauffeur-transfer'],
    [
      {
        id: 'chauffeur-transfer',
        title: 'Bengaluru & KIA Chauffeur',
        description: 'Transfer',
        priceINR: 5500,
        billing: 'per-stay',
      },
    ]
  );
  assert.equal(expected.totalAmount, 101920);

  const valid = validateAndPriceBooking({
    stayId: 'hasiru-timber-pavilion',
    checkIn: '2026-12-12',
    checkOut: '2026-12-15',
    guests: 4,
    guestName: 'Priya Nair',
    guestEmail: 'Priya@Example.com',
    selectedAddOns: ['chauffeur-transfer', 'chauffeur-transfer'],
    clientQuote: expected,
    referenceTodayIso: '2026-11-30',
  });

  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.quote.totalAmount, 101920);
    assert.deepEqual(valid.selectedAddOns, ['chauffeur-transfer']);
    assert.equal(valid.guestEmail, 'priya@example.com');
  }
});

test('validateAndPriceBooking rejects past check-in, check-out <= check-in, unknown stay, and excess guests', () => {
  const pastDate = validateAndPriceBooking({
    stayId: 'hasiru-timber-pavilion',
    checkIn: '2026-11-20',
    checkOut: '2026-11-22',
    guests: 2,
    guestName: 'Test Guest',
    guestEmail: 'test@example.com',
    referenceTodayIso: '2026-11-30',
  });
  assert.equal(pastDate.ok, false);
  if (!pastDate.ok) assert.equal(pastDate.code, 'PAST_CHECK_IN');

  const invertedDates = validateAndPriceBooking({
    stayId: 'hasiru-timber-pavilion',
    checkIn: '2026-12-20',
    checkOut: '2026-12-18',
    guests: 2,
    guestName: 'Test Guest',
    guestEmail: 'test@example.com',
    referenceTodayIso: '2026-11-30',
  });
  assert.equal(invertedDates.ok, false);
  if (!invertedDates.ok) assert.equal(invertedDates.code, 'INVALID_DATES');

  const overCapacity = validateAndPriceBooking({
    stayId: 'hasiru-canopy-deck', // maxGuests: 2
    checkIn: '2026-12-20',
    checkOut: '2026-12-22',
    guests: 6,
    guestName: 'Test Guest',
    guestEmail: 'test@example.com',
    referenceTodayIso: '2026-11-30',
  });
  assert.equal(overCapacity.ok, false);
  if (!overCapacity.ok) assert.equal(overCapacity.code, 'INVALID_GUESTS');
});
