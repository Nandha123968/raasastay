import { useEffect, useState } from 'react';
import {
  ArrowRight,
  ExternalLink,
  Instagram,
  LayoutDashboard,
  LogOut,
  MessageCircle,
  Plug,
  ShieldAlert,
  X,
} from 'lucide-react';
import {
  AdminTabId,
  CmsPlugin,
  PluginPlacement,
  SiteBrandSettings,
  SiteSeoMetadata,
} from '../types/cms';
import { NavSectionId } from './Navbar';

interface WordPressAdminBarProps {
  siteTitle: string;
  activePluginsCount: number;
  onOpenAdmin: (tab?: AdminTabId) => void;
  onLogOut: () => void;
}

export function WordPressAdminBar({
  siteTitle,
  activePluginsCount,
  onOpenAdmin,
  onLogOut,
}: WordPressAdminBarProps) {
  return (
    <div
      role="region"
      aria-label="WordPress-style quick admin toolbar"
      className="w-full bg-[#071508] text-[#FAF8F4] border-b border-[#C6A156]/35 px-4 sm:px-8 py-2 text-xs"
    >
      <div className="max-w-[1360px] 2xl:max-w-[1520px] mx-auto flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5">
          <button
            type="button"
            onClick={() => onOpenAdmin('dashboard')}
            className="inline-flex items-center gap-1.5 font-semibold text-[#DFC07C] hover:underline underline-offset-4 cursor-pointer whitespace-nowrap"
          >
            <LayoutDashboard className="w-3.5 h-3.5" />
            <span>{siteTitle} WP Admin</span>
          </button>
          <span aria-hidden="true" className="text-[#C6A156]/35 hidden sm:inline">
            ·
          </span>
          <button
            type="button"
            onClick={() => onOpenAdmin('hero-cinema')}
            className="text-[#D6D0C4] hover:text-[#DFC07C] cursor-pointer whitespace-nowrap hidden sm:inline"
          >
            Hero &amp; Film
          </button>
          <button
            type="button"
            onClick={() => onOpenAdmin('flagships')}
            className="text-[#D6D0C4] hover:text-[#DFC07C] cursor-pointer whitespace-nowrap hidden lg:inline"
          >
            Houses
          </button>
          <button
            type="button"
            onClick={() => onOpenAdmin('stays')}
            className="text-[#D6D0C4] hover:text-[#DFC07C] cursor-pointer whitespace-nowrap hidden md:inline"
          >
            Residences
          </button>
          <button
            type="button"
            onClick={() => onOpenAdmin('gallery')}
            className="text-[#D6D0C4] hover:text-[#DFC07C] cursor-pointer whitespace-nowrap hidden md:inline"
          >
            Gallery
          </button>
          <button
            type="button"
            onClick={() => onOpenAdmin('reservations')}
            className="text-[#DFC07C] hover:underline underline-offset-4 cursor-pointer whitespace-nowrap"
          >
            Guests &amp; Bookings
          </button>
          <button
            type="button"
            onClick={() => onOpenAdmin('seo')}
            className="text-[#D6D0C4] hover:text-[#DFC07C] cursor-pointer whitespace-nowrap hidden xl:inline"
          >
            SEO
          </button>
          <button
            type="button"
            onClick={() => onOpenAdmin('plugins')}
            className="inline-flex items-center gap-1 text-[#D6D0C4] hover:text-[#DFC07C] cursor-pointer whitespace-nowrap tabular-nums"
          >
            <Plug className="w-3 h-3 text-[#DFC07C]" />
            <span>Plugins ({activePluginsCount})</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenAdmin('settings')}
            className="text-[#D6D0C4] hover:text-[#DFC07C] cursor-pointer whitespace-nowrap hidden xl:inline"
          >
            Settings
          </button>
        </div>

        <button
          type="button"
          onClick={onLogOut}
          className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-[0.1em] text-[#B8B3A6] hover:text-[#DFC07C] cursor-pointer whitespace-nowrap"
        >
          <LogOut className="w-3 h-3" />
          <span>Lock Admin</span>
        </button>
      </div>
    </div>
  );
}

interface AnnouncementRibbonProps {
  plugins: CmsPlugin[];
  onNavigateSection: (sectionId: NavSectionId) => void;
}

export function AnnouncementRibbon({
  plugins,
  onNavigateSection,
}: AnnouncementRibbonProps) {
  const [dismissed, setDismissed] = useState(false);
  const plugin = plugins.find((p) => p.id === 'announcement-bar' && p.enabled);

  if (!plugin || dismissed) return null;

  const isGold = plugin.settings.tone !== 'emerald';

  return (
    <div
      role="region"
      aria-label="Seasonal announcement"
      className={`w-full border-b px-4 sm:px-8 py-2.5 text-xs ${
        isGold
          ? 'bg-[#DFC07C] text-[#071508] border-[#B6944B]'
          : 'bg-[#071508] text-[#FAF8F4] border-[#C6A156]/35'
      }`}
    >
      <div className="max-w-[1360px] 2xl:max-w-[1520px] mx-auto flex items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
          {plugin.settings.kicker && (
            <span
              className={`font-semibold uppercase tracking-[0.16em] text-[10px] px-2 py-0.5 border ${
                isGold
                  ? 'border-[#071508]/35 text-[#071508]'
                  : 'border-[#DFC07C]/45 text-[#DFC07C]'
              }`}
            >
              {plugin.settings.kicker}
            </span>
          )}
          <span className="font-medium">{plugin.settings.message}</span>
          {plugin.settings.ctaLabel && (
            <button
              type="button"
              onClick={() => onNavigateSection('collections')}
              className={`inline-flex items-center gap-1 font-semibold uppercase tracking-[0.12em] text-[11px] underline underline-offset-4 cursor-pointer ${
                isGold ? 'text-[#071508]' : 'text-[#DFC07C]'
              }`}
            >
              <span>{plugin.settings.ctaLabel}</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label="Dismiss announcement"
          className="p-1 opacity-75 hover:opacity-100 transition-opacity cursor-pointer shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}

interface CustomPluginBandsProps {
  plugins: CmsPlugin[];
  placement: PluginPlacement;
  onNavigateSection: (sectionId: NavSectionId) => void;
}

export function CustomPluginBands({
  plugins,
  placement,
  onNavigateSection,
}: CustomPluginBandsProps) {
  const activeBlocks = plugins.filter((p) => {
    if (!p.enabled) return false;
    if (p.id !== 'custom-spotlight-band' && !p.isCustom) return false;
    const blockPlacement = (p.settings.placement as PluginPlacement) || 'above-footer';
    return blockPlacement === placement;
  });

  if (activeBlocks.length === 0) return null;

  return (
    <div aria-label={`Editorial modules (${placement})`}>
      {activeBlocks.map((plugin, idx) => {
        const target = (plugin.settings.targetSection as NavSectionId) || 'collections';
        const isDark = idx % 2 === 0;
        return (
          <section
            key={plugin.id}
            data-plugin-id={plugin.id}
            className={`w-full border-t py-14 sm:py-18 ${
              isDark
                ? 'bg-[#0E1210] text-[#F4F0E8] border-[#C6A156]/25'
                : 'bg-[#131815] text-[#F4F0E8] border-[#C6A156]/20'
            }`}
          >
            <div className="max-w-[1360px] 2xl:max-w-[1520px] mx-auto px-5 sm:px-6 lg:px-8 flex flex-col lg:flex-row lg:items-center justify-between gap-8">
              <div className="max-w-2xl">
                {plugin.settings.kicker && (
                  <p className="text-xs font-semibold uppercase tracking-[0.2em] mb-2.5 text-[#DFC07C]">
                    {plugin.settings.kicker}
                  </p>
                )}
                <h2 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight [text-wrap:balance] mb-3 text-[#F4F0E8]">
                  {plugin.settings.heading || plugin.name}
                </h2>
                <p className="text-sm sm:text-base leading-relaxed text-[#B8B2A6]">
                  {plugin.settings.body || plugin.description}
                </p>
              </div>

              {plugin.settings.ctaLabel && (
                <button
                  type="button"
                  onClick={() => onNavigateSection(target)}
                  className="self-start lg:self-center px-6 py-3.5 rounded-none text-xs font-semibold uppercase tracking-[0.15em] inline-flex items-center gap-2.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 bg-[#DFC07C] hover:bg-[#EAD092] text-[#0B0D0C]"
                >
                  <span>{plugin.settings.ctaLabel}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}

interface InstagramShowcaseBandProps {
  plugins: CmsPlugin[];
}

export function InstagramShowcaseBand({ plugins }: InstagramShowcaseBandProps) {
  const plugin = plugins.find((p) => p.id === 'instagram-showcase' && p.enabled);
  if (!plugin) return null;

  const url = plugin.settings.instagramUrl?.trim() || 'https://instagram.com';

  return (
    <section
      aria-label="Instagram & Journal"
      className="w-full bg-[#101412] text-[#F4F0E8] border-t border-[#C6A156]/20 py-12"
    >
      <div className="max-w-[1360px] 2xl:max-w-[1520px] mx-auto px-5 sm:px-6 lg:px-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div className="flex items-start gap-4">
          <div className="w-11 h-11 bg-[#161B18] border border-[#C6A156]/35 text-[#DFC07C] flex items-center justify-center shrink-0">
            <Instagram className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#DFC07C] mb-1">
              {plugin.settings.handle || '@raasastays'}
            </p>
            <h3 className="font-display text-xl sm:text-2xl font-semibold text-[#F4F0E8]">
              {plugin.settings.headline ||
                'Follow seasonal harvests, orchard mornings & architectural sketches.'}
            </h3>
          </div>
        </div>

        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="self-start sm:self-center px-5 py-3 bg-[#DFC07C] hover:bg-[#EAD092] text-[#0B0D0C] text-xs font-semibold uppercase tracking-[0.14em] inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
        >
          <span>{plugin.settings.buttonLabel || 'Follow @raasastays'}</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>
    </section>
  );
}

interface WhatsAppConciergeWidgetProps {
  plugins: CmsPlugin[];
}

export function WhatsAppConciergeWidget({ plugins }: WhatsAppConciergeWidgetProps) {
  const plugin = plugins.find((p) => p.id === 'whatsapp-concierge' && p.enabled);
  if (!plugin) return null;

  const digits = (plugin.settings.phoneNumber || '').replace(/[^\d]/g, '');
  if (!digits) return null;

  const text = encodeURIComponent(
    plugin.settings.prefillMessage || 'Hello Raasa Stays, I would like to enquire about a stay.'
  );
  const href = `https://wa.me/${digits}?text=${text}`;

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={plugin.settings.buttonLabel || 'WhatsApp Concierge'}
      className="fixed bottom-[max(1.25rem,env(safe-area-inset-bottom))] right-4 sm:right-5 z-40 px-4 py-3 rounded-none bg-[#101412] hover:bg-[#DFC07C] text-[#DFC07C] hover:text-[#0B0D0C] border border-[#C6A156]/60 shadow-2xl inline-flex items-center gap-2.5 text-xs font-semibold uppercase tracking-[0.13em] transition-colors"
    >
      <MessageCircle className="w-4 h-4 shrink-0" />
      <span>{plugin.settings.buttonLabel || 'WhatsApp Concierge'}</span>
    </a>
  );
}

interface MaintenanceShieldScreenProps {
  brand: SiteBrandSettings;
  plugin: CmsPlugin;
  onOpenAdmin: () => void;
}

export function MaintenanceShieldScreen({
  brand,
  plugin,
  onOpenAdmin,
}: MaintenanceShieldScreenProps) {
  return (
    <div className="min-h-screen bg-[#071508] text-[#FAF8F4] flex flex-col items-center justify-center p-6 text-center border-t-4 border-[#DFC07C]">
      <div className="max-w-xl w-full border border-[#C6A156]/40 bg-[#0A1D0A] p-8 sm:p-12">
        {brand.logoUrl && (
          <img
            src={brand.logoUrl}
            alt={brand.siteTitle}
            className="h-14 w-auto mx-auto mb-6 object-contain mix-blend-lighten"
          />
        )}
        <div className="inline-flex items-center gap-2 px-3 py-1 border border-[#C6A156]/35 text-[11px] uppercase tracking-[0.18em] text-[#DFC07C] mb-4">
          <ShieldAlert className="w-3.5 h-3.5" />
          <span>Private Maintenance Mode</span>
        </div>
        <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#FAF8F4] mb-4">
          {plugin.settings.headline || 'Raasa Stays is updating seasonal residences.'}
        </h1>
        <p className="text-sm sm:text-base text-[#D6D0C4] leading-relaxed mb-8">
          {plugin.settings.message ||
            `Reach our concierge desk directly at ${brand.contactEmail}.`}
        </p>

        <div className="flex flex-wrap items-center justify-center gap-3">
          <a
            href={`mailto:${brand.contactEmail}`}
            className="px-5 py-3 bg-[#DFC07C] hover:bg-[#EAD092] text-[#071508] text-xs font-semibold uppercase tracking-[0.14em] transition-colors"
          >
            Email Concierge
          </a>
          <button
            type="button"
            onClick={onOpenAdmin}
            className="px-5 py-3 border border-[#C6A156]/50 text-[#DFC07C] hover:bg-white/5 text-xs font-semibold uppercase tracking-[0.14em] transition-colors cursor-pointer"
          >
            Admin Login
          </button>
        </div>
      </div>
    </div>
  );
}

function upsertHeadMeta(attr: 'name' | 'property', key: string, content: string) {
  if (typeof document === 'undefined') return;
  const trimmed = content.trim();
  let tag = document.querySelector(`meta[${attr}="${key}"]`);
  if (!trimmed) {
    if (tag) tag.remove();
    return;
  }
  if (!tag) {
    tag = document.createElement('meta');
    tag.setAttribute(attr, key);
    document.head.appendChild(tag);
  }
  tag.setAttribute('content', trimmed);
}

function upsertCanonicalLink(href: string) {
  if (typeof document === 'undefined') return;
  const trimmed = href.trim();
  let link = document.querySelector('link[rel="canonical"]');
  if (!trimmed) {
    if (link) link.remove();
    return;
  }
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', trimmed);
}

export function useCmsHeadPlugins(
  plugins: CmsPlugin[],
  siteTitle: string,
  seo?: SiteSeoMetadata
) {
  const seoPlugin = plugins.find((p) => p.id === 'seo-meta-manager' && p.enabled);
  const analyticsPlugin = plugins.find((p) => p.id === 'analytics-pixel' && p.enabled);
  const customCssPlugin = plugins.find((p) => p.id === 'custom-css-theme' && p.enabled);

  useEffect(() => {
    const metaTitle =
      seo?.metaTitle?.trim() ||
      seoPlugin?.settings.metaTitle?.trim() ||
      `${siteTitle} — Experience the Extraordinary`;
    document.title = metaTitle;

    const metaDescription =
      seo?.metaDescription?.trim() || seoPlugin?.settings.metaDescription?.trim() || '';
    const ogTitle = seo?.ogTitle?.trim() || metaTitle;
    const ogDescription = seo?.ogDescription?.trim() || metaDescription;

    upsertHeadMeta('name', 'description', metaDescription);
    upsertHeadMeta('name', 'keywords', seo?.keywords ?? '');
    upsertHeadMeta('name', 'robots', seo?.robotsDirective ?? 'index, follow');
    upsertCanonicalLink(seo?.canonicalUrl ?? '');

    upsertHeadMeta('property', 'og:title', ogTitle);
    upsertHeadMeta('property', 'og:description', ogDescription);
    upsertHeadMeta('property', 'og:image', seo?.ogImage ?? '');
    upsertHeadMeta('property', 'og:type', seo?.ogType ?? 'website');
    upsertHeadMeta('property', 'og:url', seo?.canonicalUrl ?? '');

    upsertHeadMeta('name', 'twitter:card', seo?.twitterCard ?? 'summary_large_image');
    upsertHeadMeta('name', 'twitter:title', ogTitle);
    upsertHeadMeta('name', 'twitter:description', ogDescription);
    upsertHeadMeta('name', 'twitter:image', seo?.ogImage ?? '');
  }, [
    seo?.metaTitle,
    seo?.metaDescription,
    seo?.keywords,
    seo?.canonicalUrl,
    seo?.ogTitle,
    seo?.ogDescription,
    seo?.ogImage,
    seo?.ogType,
    seo?.twitterCard,
    seo?.robotsDirective,
    seoPlugin?.settings.metaTitle,
    seoPlugin?.settings.metaDescription,
    siteTitle,
  ]);

  useEffect(() => {
    const gaId = analyticsPlugin?.settings.ga4MeasurementId?.trim() || '';
    const pixelId = analyticsPlugin?.settings.metaPixelId?.trim() || '';
    if (typeof document !== 'undefined') {
      if (gaId) {
        document.documentElement.dataset.raasaGa4 = gaId;
      } else {
        delete document.documentElement.dataset.raasaGa4;
      }
      if (pixelId) {
        document.documentElement.dataset.raasaMetaPixel = pixelId;
      } else {
        delete document.documentElement.dataset.raasaMetaPixel;
      }
    }
  }, [analyticsPlugin?.settings.ga4MeasurementId, analyticsPlugin?.settings.metaPixelId]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const styleId = 'raasa-cms-custom-css';
    let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
    if (customCssPlugin && customCssPlugin.settings.customCss?.trim()) {
      if (!styleEl) {
        styleEl = document.createElement('style');
        styleEl.id = styleId;
        document.head.appendChild(styleEl);
      }
      styleEl.textContent = customCssPlugin.settings.customCss;
    } else if (styleEl) {
      styleEl.remove();
    }
  }, [customCssPlugin?.enabled, customCssPlugin?.settings.customCss]);
}
