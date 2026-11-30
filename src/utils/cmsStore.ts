import { DEFAULT_CMS_PLUGINS, INITIAL_CMS_STATE } from '../data/cmsDefaults';
import { CmsBackupBundle, CmsPlugin, SiteCmsState } from '../types/cms';
import { AddOnOption, GuestTestimonial, Stay } from '../types/stay';

const CMS_STORAGE_KEY = 'raasa_cms_state_v1';

export function loadCmsState(): SiteCmsState {
  if (typeof window === 'undefined') {
    return INITIAL_CMS_STATE;
  }
  try {
    const raw = window.localStorage.getItem(CMS_STORAGE_KEY);
    if (!raw) return INITIAL_CMS_STATE;
    const parsed = JSON.parse(raw) as Partial<SiteCmsState>;
    return mergeCmsWithDefaults(parsed);
  } catch {
    return INITIAL_CMS_STATE;
  }
}

export function saveCmsState(state: SiteCmsState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CMS_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearCmsState(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(CMS_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

function mergePluginsWithDefaults(partialPlugins?: CmsPlugin[]): CmsPlugin[] {
  if (!Array.isArray(partialPlugins) || partialPlugins.length === 0) {
    return DEFAULT_CMS_PLUGINS;
  }
  const existingIds = new Set(partialPlugins.map((p) => p.id));
  const missingDefaults = DEFAULT_CMS_PLUGINS.filter((d) => !existingIds.has(d.id));
  const normalizedExisting = partialPlugins.map((p) => {
    const def = DEFAULT_CMS_PLUGINS.find((d) => d.id === p.id);
    if (!def) return p;
    return {
      ...def,
      ...p,
      settings: { ...def.settings, ...(p.settings ?? {}) },
    };
  });
  return [...normalizedExisting, ...missingDefaults];
}

export function mergeCmsWithDefaults(partial: Partial<SiteCmsState>): SiteCmsState {
  const incomingBrand = { ...(partial.brand ?? {}) } as Record<string, unknown>;
  delete incomingBrand.adminPasscode;
  // Migrate legacy default addresses to the 3 official Raasa Stays desks:
  // reservations@raasastays.com (inquiries & replies), contact@raasastays.com (general & support), bookings@raasastays.com (automated SMTP)
  if (!incomingBrand.reservationsEmail || incomingBrand.reservationsEmail === 'admin@raasastays.com') {
    incomingBrand.reservationsEmail = INITIAL_CMS_STATE.brand.reservationsEmail;
  }
  if (
    !incomingBrand.contactEmail ||
    incomingBrand.contactEmail === 'bookings@raasastays.com' ||
    incomingBrand.contactEmail === 'reservations@raasastays.com' ||
    incomingBrand.contactEmail === 'support@raasastays.com'
  ) {
    incomingBrand.contactEmail = INITIAL_CMS_STATE.brand.contactEmail;
  }
  if (!incomingBrand.bookingsEmail) {
    incomingBrand.bookingsEmail = INITIAL_CMS_STATE.brand.bookingsEmail;
  }
  if (incomingBrand.supportEmail === 'support@raasastays.com') {
    incomingBrand.supportEmail = INITIAL_CMS_STATE.brand.contactEmail;
  }
  if (incomingBrand.adminEmail === 'admin@raasastays.com') {
    incomingBrand.adminEmail = INITIAL_CMS_STATE.brand.reservationsEmail;
  }

  const incomingPreset = partial.media?.uploadPreset?.trim() || INITIAL_CMS_STATE.media.uploadPreset;
  const rawCloudName = partial.media?.cloudName?.trim();
  const resolvedCloudName =
    !rawCloudName || (rawCloudName === 'zcvc3fdh' && !incomingPreset)
      ? INITIAL_CMS_STATE.media.cloudName
      : rawCloudName;

  return {
    brand: { ...INITIAL_CMS_STATE.brand, ...(incomingBrand as Partial<SiteCmsState['brand']>) },
    hero: { ...INITIAL_CMS_STATE.hero, ...(partial.hero ?? {}) },
    cinema: { ...INITIAL_CMS_STATE.cinema, ...(partial.cinema ?? {}) },
    sections: { ...INITIAL_CMS_STATE.sections, ...(partial.sections ?? {}) },
    seo: { ...INITIAL_CMS_STATE.seo, ...(partial.seo ?? {}) },
    media: {
      ...INITIAL_CMS_STATE.media,
      ...(partial.media ?? {}),
      cloudName: resolvedCloudName,
      uploadPreset: incomingPreset,
      folder: partial.media?.folder?.trim() || INITIAL_CMS_STATE.media.folder,
    },
    flagships:
      Array.isArray(partial.flagships) && partial.flagships.length > 0
        ? partial.flagships
        : INITIAL_CMS_STATE.flagships,
    stays:
      Array.isArray(partial.stays) && partial.stays.length > 0
        ? partial.stays
        : INITIAL_CMS_STATE.stays,
    addOns:
      Array.isArray(partial.addOns) && partial.addOns.length > 0
        ? partial.addOns
        : INITIAL_CMS_STATE.addOns,
    about: {
      ...INITIAL_CMS_STATE.about,
      ...(partial.about ?? {}),
      milestones:
        Array.isArray(partial.about?.milestones) && partial.about.milestones.length > 0
          ? partial.about.milestones
          : INITIAL_CMS_STATE.about.milestones,
      standards:
        Array.isArray(partial.about?.standards) && partial.about.standards.length > 0
          ? partial.about.standards
          : INITIAL_CMS_STATE.about.standards,
    },
    testimonials: Array.isArray(partial.testimonials)
      ? partial.testimonials
      : INITIAL_CMS_STATE.testimonials,
    plugins: mergePluginsWithDefaults(partial.plugins),
    updatedAt: partial.updatedAt ?? new Date().toISOString(),
  };
}

export function togglePluginInList(plugins: CmsPlugin[], pluginId: string): CmsPlugin[] {
  return plugins.map((plugin) =>
    plugin.id === pluginId ? { ...plugin, enabled: !plugin.enabled } : plugin
  );
}

export function updatePluginSettingsInList(
  plugins: CmsPlugin[],
  pluginId: string,
  patch: Record<string, string>
): CmsPlugin[] {
  return plugins.map((plugin) =>
    plugin.id === pluginId
      ? { ...plugin, settings: { ...plugin.settings, ...patch } }
      : plugin
  );
}

export function addCustomPluginToList(
  plugins: CmsPlugin[],
  input: {
    name: string;
    category: CmsPlugin['category'];
    description: string;
    kicker: string;
    heading: string;
    body: string;
    ctaLabel: string;
    targetSection?: string;
    placement?: string;
  }
): CmsPlugin[] {
  const newPlugin: CmsPlugin = {
    id: `custom-plugin-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    name: input.name.trim(),
    version: '1.0.0',
    author: 'Site Admin',
    category: input.category,
    description: input.description.trim() || 'Custom editorial module added via Admin Panel.',
    enabled: true,
    isCustom: true,
    settings: {
      kicker: input.kicker.trim() || 'Raasa Feature',
      heading: input.heading.trim() || input.name.trim(),
      body: input.body.trim() || input.description.trim(),
      ctaLabel: input.ctaLabel.trim() || 'Explore Stays',
      targetSection: input.targetSection?.trim() || 'collections',
      placement: input.placement?.trim() || 'above-footer',
    },
  };
  return [newPlugin, ...plugins];
}

export function removeCustomPluginFromList(plugins: CmsPlugin[], pluginId: string): CmsPlugin[] {
  return plugins.filter((plugin) => !(plugin.id === pluginId && plugin.isCustom));
}

export function upsertStayInList(stays: Stay[], nextStay: Stay): Stay[] {
  const index = stays.findIndex((item) => item.id === nextStay.id);
  if (index === -1) {
    return [nextStay, ...stays];
  }
  const updated = [...stays];
  updated[index] = nextStay;
  return updated;
}

export function deleteStayFromList(stays: Stay[], stayId: string): Stay[] {
  return stays.filter((item) => item.id !== stayId);
}

export function upsertAddOnInList(addOns: AddOnOption[], nextAddOn: AddOnOption): AddOnOption[] {
  const index = addOns.findIndex((item) => item.id === nextAddOn.id);
  if (index === -1) {
    return [...addOns, nextAddOn];
  }
  const updated = [...addOns];
  updated[index] = nextAddOn;
  return updated;
}

export function deleteAddOnFromList(addOns: AddOnOption[], addOnId: string): AddOnOption[] {
  return addOns.filter((item) => item.id !== addOnId);
}

export function upsertTestimonialInList(
  testimonials: GuestTestimonial[],
  nextReview: GuestTestimonial
): GuestTestimonial[] {
  const index = testimonials.findIndex((item) => item.id === nextReview.id);
  if (index === -1) {
    return [nextReview, ...testimonials];
  }
  const updated = [...testimonials];
  updated[index] = nextReview;
  return updated;
}

export function deleteTestimonialFromList(
  testimonials: GuestTestimonial[],
  reviewId: string
): GuestTestimonial[] {
  return testimonials.filter((item) => item.id !== reviewId);
}

export function buildCmsBackupBundle(cms: SiteCmsState): CmsBackupBundle {
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    cms,
  };
}

export function parseCmsBackupJson(rawJson: string): {
  ok: boolean;
  cms?: SiteCmsState;
  error?: string;
} {
  try {
    const parsed = JSON.parse(rawJson) as Partial<CmsBackupBundle> & Partial<SiteCmsState>;
    const candidate = parsed.cms ? parsed.cms : parsed;
    if (!candidate || typeof candidate !== 'object' || !candidate.brand) {
      return { ok: false, error: 'Invalid Raasa Stays CMS backup JSON structure.' };
    }
    return {
      ok: true,
      cms: mergeCmsWithDefaults(candidate),
    };
  } catch {
    return { ok: false, error: 'Could not parse JSON file. Please select a valid backup.' };
  }
}
