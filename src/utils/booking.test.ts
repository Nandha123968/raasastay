import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CMS_PLUGINS, INITIAL_CMS_STATE } from '../data/cmsDefaults';
import { CONCIERGE_ADD_ONS, GALLERY_ITEMS, GUEST_TESTIMONIALS, STAYS_CATALOG } from '../data/stays';
import { GalleryItem, GuestTestimonial, Stay } from '../types/stay';
import {
  applyGalleryUploads,
  calculateNights,
  calculateStayQuote,
  computeReviewSummary,
  filterAndSortStays,
  filterGalleryItems,
  formatFilenameToTitle,
  formatINR,
  normalizeCheckInOutDates,
  removeGalleryItem,
  validateBookingForm,
  validateGalleryDrafts,
} from './booking';
import {
  addCustomPluginToList,
  buildCmsBackupBundle,
  deleteAddOnFromList,
  deleteStayFromList,
  deleteTestimonialFromList,
  mergeCmsWithDefaults,
  parseCmsBackupJson,
  removeCustomPluginFromList,
  togglePluginInList,
  updatePluginSettingsInList,
  upsertAddOnInList,
  upsertStayInList,
  upsertTestimonialInList,
} from './cmsStore';
import {
  buildCloudinaryOptimizedUrl,
  buildCloudinaryVideoUrl,
  getEffectiveCloudinaryConfig,
  isCloudinaryConfigured,
  isCloudinaryUrl,
} from './cloudinary';

test('formatINR formats Indian Rupee totals cleanly without decimals', () => {
  assert.equal(formatINR(101920), '₹1,01,920');
  assert.equal(formatINR(36000), '₹36,000');
});

test('calculateNights returns positive night difference and rejects invalid ranges', () => {
  assert.equal(calculateNights('2026-12-10', '2026-12-13'), 3);
  assert.equal(calculateNights('2026-12-10', '2026-12-10'), 0);
  assert.equal(calculateNights('2026-12-15', '2026-12-10'), 0);
  // Rejects calendar rollover dates like Feb 31
  assert.equal(calculateNights('2026-02-31', '2026-03-05'), 0);

  // Auto-advances checkout when check-in >= check-out
  const normalized = normalizeCheckInOutDates('2026-12-20', '2026-12-15');
  assert.equal(normalized.checkIn, '2026-12-20');
  assert.equal(normalized.checkOut, '2026-12-21');
});

test('calculateStayQuote computes per-night and per-stay add-ons with 12% GST', () => {
  const quote = calculateStayQuote(
    30000,
    2,
    ['private-chef', 'chauffeur-transfer'],
    CONCIERGE_ADD_ONS
  );
  // Base: 60000; Chef: 8500*2 = 17000; Chauffeur: 5500; Subtotal: 82500; GST 12%: 9900; Total: 92400
  assert.equal(quote.nights, 2);
  assert.equal(quote.baseAmount, 60000);
  assert.equal(quote.addOnsAmount, 22500);
  assert.equal(quote.serviceAndGstAmount, 9900);
  assert.equal(quote.totalAmount, 92400);
});

test('filterAndSortStays filters by Hasiru Farm Stay, Zest 43, query, guests, savedOnly, and sorts', () => {
  const hasiru = filterAndSortStays(
    STAYS_CATALOG,
    { query: '', category: 'Hasiru Farm Stay', guests: 1, savedOnly: false, sortBy: 'curated' },
    []
  );
  assert.equal(hasiru.length, 3);
  assert.ok(hasiru.every((s) => s.category === 'Hasiru Farm Stay'));

  const zest = filterAndSortStays(
    STAYS_CATALOG,
    { query: '', category: 'Zest 43', guests: 1, savedOnly: false, sortBy: 'curated' },
    []
  );
  assert.equal(zest.length, 3);
  assert.ok(zest.every((s) => s.category === 'Zest 43'));

  const indiranagarSearch = filterAndSortStays(
    STAYS_CATALOG,
    { query: 'indiranagar', category: 'All', guests: 4, savedOnly: false, sortBy: 'curated' },
    []
  );
  assert.equal(indiranagarSearch.length, 1);
  assert.equal(indiranagarSearch[0].id, 'zest43-courtyard-villa');

  const sortedByPrice = filterAndSortStays(
    STAYS_CATALOG,
    { query: '', category: 'All', guests: 1, savedOnly: false, sortBy: 'price-asc' },
    []
  );
  assert.ok(sortedByPrice[0].nightlyRateINR <= sortedByPrice[1].nightlyRateINR);

  const savedOnly = filterAndSortStays(
    STAYS_CATALOG,
    { query: '', category: 'All', guests: 1, savedOnly: true, sortBy: 'curated' },
    ['hasiru-timber-pavilion']
  );
  assert.equal(savedOnly.length, 1);
  assert.equal(savedOnly[0].id, 'hasiru-timber-pavilion');
});

test('validateBookingForm catches invalid dates, guest capacity, and guest contact info', () => {
  const invalid = validateBookingForm(
    {
      checkIn: '2026-12-15',
      checkOut: '2026-12-14',
      guests: 10,
      guestName: 'A',
      guestEmail: 'not-an-email',
    },
    6
  );
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.dates);
  assert.ok(invalid.errors.guests);
  assert.ok(invalid.errors.guestName);
  assert.ok(invalid.errors.guestEmail);

  const valid = validateBookingForm(
    {
      checkIn: '2026-12-14',
      checkOut: '2026-12-17',
      guests: 4,
      guestName: 'Priya Nair',
      guestEmail: 'priya@example.com',
    },
    6
  );
  assert.equal(valid.valid, true);
});

test('filterGalleryItems filters gallery photographs by house and architecture category', () => {
  const all = filterGalleryItems(GALLERY_ITEMS, 'All');
  assert.equal(all.length, GALLERY_ITEMS.length);

  const hasiru = filterGalleryItems(GALLERY_ITEMS, 'Hasiru Farm Stay');
  assert.ok(hasiru.length >= 3);
  assert.ok(hasiru.every((item) => item.house === 'Hasiru Farm Stay' || item.category === 'Hasiru Farm Stay'));

  const pools = filterGalleryItems(GALLERY_ITEMS, 'Architecture & Pools');
  assert.ok(pools.length >= 2);
  assert.ok(pools.every((item) => item.category === 'Architecture & Pools'));
});

test('computeReviewSummary aggregates verified customer ratings accurately', () => {
  const summary = computeReviewSummary(GUEST_TESTIMONIALS);
  assert.equal(summary.totalReviews, GUEST_TESTIMONIALS.length);
  assert.ok(summary.averageRating >= 4.9 && summary.averageRating <= 5);
  assert.deepEqual(computeReviewSummary([]), { averageRating: 0, totalReviews: 0 });
});

test('validateGalleryDrafts and formatFilenameToTitle handle gallery upload drafts cleanly', () => {
  assert.equal(formatFilenameToTitle('hasiru_mango-orchard_01.jpg'), 'Hasiru Mango Orchard 01');
  assert.equal(validateGalleryDrafts([]).valid, false);
  assert.equal(
    validateGalleryDrafts([
      { title: 'A', location: 'Bengaluru', caption: 'Test', imageUrl: 'data:image/webp;base64,abc' },
    ]).valid,
    false
  );
  assert.equal(
    validateGalleryDrafts([
      {
        title: 'Hasiru Deck View',
        location: 'Kanakapura Green Belt',
        caption: 'Morning sunlight across the orchard.',
        imageUrl: 'data:image/webp;base64,abc',
      },
    ]).valid,
    true
  );
});

test('applyGalleryUploads replaces stock items, swaps targeted slots, or appends cleanly', () => {
  const customOne: GalleryItem = {
    id: 'custom-1',
    title: 'Real Orchard Deck',
    caption: 'Captured on site at Hasiru.',
    house: 'Hasiru Farm Stay',
    location: 'Kanakapura Green Belt',
    category: 'Hasiru Farm Stay',
    imageUrl: 'data:image/webp;base64,one',
    span: 'wide',
    isCustom: true,
  };
  const customTwo: GalleryItem = {
    id: 'custom-2',
    title: 'Zest 43 Courtyard',
    caption: 'Evening lights at Zest 43.',
    house: 'Zest 43',
    location: 'Indiranagar 100ft Belt',
    category: 'Zest 43',
    imageUrl: 'data:image/webp;base64,two',
    span: 'standard',
    isCustom: true,
  };

  // Replace stock photos mode
  const replaced = applyGalleryUploads(GALLERY_ITEMS, [customOne], { replaceStock: true });
  assert.equal(replaced.length, 1);
  assert.equal(replaced[0].id, 'custom-1');
  assert.equal(replaced[0].isCustom, true);

  // Subsequent upload in replaceStock mode preserves earlier custom uploads
  const secondUpload = applyGalleryUploads(replaced, [customTwo], { replaceStock: true });
  assert.equal(secondUpload.length, 2);
  assert.deepEqual(
    secondUpload.map((i) => i.id),
    ['custom-1', 'custom-2']
  );

  // Targeted replacement swaps single stock slot in place
  const targetId = GALLERY_ITEMS[1].id;
  const swappedSlot = applyGalleryUploads(GALLERY_ITEMS, [customTwo], {
    replaceStock: false,
    replaceTargetId: targetId,
  });
  assert.equal(swappedSlot.length, GALLERY_ITEMS.length);
  assert.equal(swappedSlot[1].id, 'custom-2');

  // Remove photo removes cleanly
  const afterRemove = removeGalleryItem(secondUpload, 'custom-1');
  assert.equal(afterRemove.length, 1);
  assert.equal(afterRemove[0].id, 'custom-2');
});

test('CMS store manages plugins toggle, settings, custom plugins, stays, reviews, and JSON backups', () => {
  // Merging partial CMS preserves defaults cleanly
  const merged = mergeCmsWithDefaults({
    hero: { ...INITIAL_CMS_STATE.hero, headline: 'Updated Bengaluru Sanctuary' },
  });
  assert.equal(merged.hero.headline, 'Updated Bengaluru Sanctuary');
  assert.equal(merged.stays.length, INITIAL_CMS_STATE.stays.length);

  // Plugin toggle & setting updates
  const toggled = togglePluginInList(DEFAULT_CMS_PLUGINS, 'announcement-bar');
  const bar = toggled.find((p) => p.id === 'announcement-bar');
  assert.equal(bar?.enabled, true);

  const configured = updatePluginSettingsInList(toggled, 'announcement-bar', {
    kicker: 'Monsoon Special',
  });
  assert.equal(
    configured.find((p) => p.id === 'announcement-bar')?.settings.kicker,
    'Monsoon Special'
  );

  // Add & remove custom plugin with placement
  const withCustom = addCustomPluginToList(configured, {
    name: 'Monsoon Retreat Promo',
    category: 'Custom Block',
    description: 'Custom promotional banner.',
    kicker: 'Seasonal Offer',
    heading: 'Complimentary orchard breakfast',
    body: 'Valid on direct weekend stays.',
    ctaLabel: 'Book Weekend',
    placement: 'below-hero',
  });
  assert.equal(withCustom.length, DEFAULT_CMS_PLUGINS.length + 1);
  assert.equal(withCustom[0].isCustom, true);
  assert.equal(withCustom[0].enabled, true);
  assert.equal(withCustom[0].settings.placement, 'below-hero');

  const withoutCustom = removeCustomPluginFromList(withCustom, withCustom[0].id);
  assert.equal(withoutCustom.length, DEFAULT_CMS_PLUGINS.length);

  // Older saved plugins array still merges newly shipped default plugins and SEO metadata
  const olderSaved = mergeCmsWithDefaults({
    plugins: [DEFAULT_CMS_PLUGINS[0]],
    seo: { ...INITIAL_CMS_STATE.seo, ogTitle: 'Custom OG Title' },
  });
  assert.ok(olderSaved.plugins.some((p) => p.id === 'instagram-showcase'));
  assert.ok(olderSaved.plugins.some((p) => p.id === 'custom-css-theme'));
  assert.equal(olderSaved.sections.collectionsHeading, 'Reserve Your Stay');
  assert.equal(olderSaved.seo.ogTitle, 'Custom OG Title');
  assert.equal(olderSaved.seo.ogType, 'website');

  // Add-ons CRUD
  const customAddOn = {
    id: 'bonfire-evening',
    title: 'Orchard Bonfire & Acoustic',
    description: 'Private evening setup.',
    priceINR: 4500,
    billing: 'per-stay' as const,
  };
  const withAddOn = upsertAddOnInList(CONCIERGE_ADD_ONS, customAddOn);
  assert.equal(withAddOn.length, CONCIERGE_ADD_ONS.length + 1);
  assert.equal(deleteAddOnFromList(withAddOn, 'bonfire-evening').length, CONCIERGE_ADD_ONS.length);

  // Stays CRUD
  const sampleStay: Stay = {
    ...STAYS_CATALOG[0],
    id: 'custom-villa-test',
    title: 'Zest 43 Rooftop Loft',
  };
  const withStay = upsertStayInList(STAYS_CATALOG, sampleStay);
  assert.equal(withStay.length, STAYS_CATALOG.length + 1);
  const updatedStayList = upsertStayInList(withStay, { ...sampleStay, nightlyRateINR: 42000 });
  assert.equal(
    updatedStayList.find((s) => s.id === 'custom-villa-test')?.nightlyRateINR,
    42000
  );
  assert.equal(deleteStayFromList(updatedStayList, 'custom-villa-test').length, STAYS_CATALOG.length);

  // Testimonials CRUD
  const sampleReview: GuestTestimonial = {
    ...GUEST_TESTIMONIALS[0],
    id: 'rev-test',
    guestName: 'Meera Krishnan',
  };
  const withReview = upsertTestimonialInList(GUEST_TESTIMONIALS, sampleReview);
  assert.equal(withReview.length, GUEST_TESTIMONIALS.length + 1);
  assert.equal(deleteTestimonialFromList(withReview, 'rev-test').length, GUEST_TESTIMONIALS.length);

  // Backup export & import validation
  const bundle = buildCmsBackupBundle(merged);
  const validImport = parseCmsBackupJson(JSON.stringify(bundle));
  assert.equal(validImport.ok, true);
  assert.equal(validImport.cms?.hero.headline, 'Updated Bengaluru Sanctuary');

  const invalidImport = parseCmsBackupJson('{invalid-json');
  assert.equal(invalidImport.ok, false);
});

test('Cloudinary utilities optimize CDN URLs and merge media config cleanly', () => {
  const rawImageUrl =
    'https://res.cloudinary.com/zcvc3fdh/image/upload/v1795926502/raasa-stays/orchard.jpg';
  assert.equal(isCloudinaryUrl(rawImageUrl), true);
  assert.equal(isCloudinaryUrl('https://example.com/photo.jpg'), false);

  const optimized = buildCloudinaryOptimizedUrl(rawImageUrl, {
    autoOptimize: true,
    maxWidth: 1920,
  });
  assert.equal(
    optimized,
    'https://res.cloudinary.com/zcvc3fdh/image/upload/f_auto,q_auto,w_1920,c_limit/v1795926502/raasa-stays/orchard.jpg'
  );

  // Idempotent when already transformed
  assert.equal(buildCloudinaryOptimizedUrl(optimized, { autoOptimize: true }), optimized);

  // Video URL optimization
  const rawVideoUrl = 'https://res.cloudinary.com/zcvc3fdh/video/upload/v1795926502/reel.mp4';
  assert.equal(
    buildCloudinaryVideoUrl(rawVideoUrl, { autoOptimize: true }),
    'https://res.cloudinary.com/zcvc3fdh/video/upload/vc_h264,w_1440,q_auto:best,f_mp4/v1795926502/reel.mp4'
  );

  // Config & merge checks
  assert.equal(isCloudinaryConfigured({ cloudName: 'zcvc3fdh', uploadPreset: '' }), false);
  assert.equal(
    isCloudinaryConfigured({ cloudName: 'zcvc3fdh', uploadPreset: 'raasa_unsigned' }),
    true
  );

  const mergedMedia = mergeCmsWithDefaults({
    media: {
      cloudName: 'mycloud',
      uploadPreset: 'raasa_preset',
      folder: 'raasa-prod',
      autoOptimize: false,
    },
  });
  const effective = getEffectiveCloudinaryConfig(mergedMedia.media);
  assert.equal(effective.cloudName, 'mycloud');
  assert.equal(effective.uploadPreset, 'raasa_preset');
  assert.equal(effective.folder, 'raasa-prod');
  assert.equal(effective.autoOptimize, false);
});

