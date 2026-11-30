import { Lock } from 'lucide-react';
import { INITIAL_CMS_STATE } from '../data/cmsDefaults';
import { SiteBrandSettings } from '../types/cms';
import { NavSectionId } from './Navbar';

interface FooterProps {
  brand?: SiteBrandSettings;
  quickDestinations?: string[];
  onSelectDestination: (destination: string) => void;
  onNavigateSection: (sectionId: NavSectionId) => void;
  onOpenAdmin?: () => void;
}

export function Footer({
  brand = INITIAL_CMS_STATE.brand,
  quickDestinations = INITIAL_CMS_STATE.hero.quickDestinations,
  onSelectDestination,
  onNavigateSection,
  onOpenAdmin,
}: FooterProps) {
  const pageLinks: { id: NavSectionId; label: string }[] = [
    { id: 'top', label: 'Home' },
    { id: 'cinema', label: 'The Film' },
    { id: 'flagships', label: 'Our Houses' },
    { id: 'collections', label: 'Residences' },
    { id: 'gallery', label: 'Gallery' },
    { id: 'about', label: 'About' },
    { id: 'reviews', label: 'Guest Reviews' },
  ];

  const normalizedDomainUrl = brand.websiteUrl.startsWith('http')
    ? brand.websiteUrl
    : `https://${brand.websiteUrl}`;

  return (
    <footer className="border-t border-[#C6A156]/25 bg-[#080A09] text-[#F4F0E8]">
      <div className="max-w-[1360px] 2xl:max-w-[1520px] mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-10 pb-12 border-b border-[#C6A156]/20">
          {/* Brand Column */}
          <div className="md:col-span-5">
            <img
              src={brand.logoUrl}
              alt={`${brand.siteTitle} — ${brand.tagline}`}
              className="h-14 w-auto object-contain mb-4 mix-blend-lighten"
            />
            <p className="text-sm text-[#D6D0C4] leading-relaxed max-w-md mb-5">
              {brand.footerDescription}
            </p>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs uppercase tracking-[0.14em] text-[#DFC07C]">
              <a
                href={normalizedDomainUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:underline underline-offset-4"
              >
                {brand.websiteUrl}
              </a>
              <span aria-hidden="true" className="text-[#C6A156]/40">·</span>
              <a
                href={`mailto:${brand.bookingsEmail || brand.contactEmail || 'bookings@raasastays.com'}`}
                className="hover:underline underline-offset-4"
              >
                {brand.bookingsEmail || brand.contactEmail || 'bookings@raasastays.com'}
              </a>
            </div>
          </div>

          {/* Pages Navigation Column */}
          <div className="md:col-span-3">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#DFC07C] mb-4">
              Pages
            </p>
            <ul className="space-y-2.5 text-sm text-[#E5DFD2]">
              {pageLinks.map((page) => (
                <li key={page.id}>
                  <button
                    type="button"
                    onClick={() => onNavigateSection(page.id)}
                    className="hover:text-[#DFC07C] transition-colors cursor-pointer"
                  >
                    {page.label}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {/* Neighbourhood & Houses Column */}
          <div className="md:col-span-4">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#DFC07C] mb-4">
              Bengaluru Locations
            </p>
            <div className="grid grid-cols-2 gap-2.5 text-sm text-[#E5DFD2] mb-6">
              {quickDestinations.map((city) => (
                <button
                  key={city}
                  type="button"
                  onClick={() => onSelectDestination(city)}
                  className="text-left hover:text-[#DFC07C] transition-colors cursor-pointer"
                >
                  {city}
                </button>
              ))}
            </div>
            <div className="pt-4 border-t border-[#C6A156]/20 text-xs text-[#C8C3B6] space-y-2">
              <p className="uppercase tracking-[0.14em] text-[#DFC07C] font-semibold">
                Official Contact Desks
              </p>
              <div className="space-y-1.5">
                <p className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[#A5A095]">Bookings &amp; Invoices</span>
                  <a
                    href={`mailto:${brand.bookingsEmail || brand.contactEmail || 'bookings@raasastays.com'}`}
                    className="text-[#FAF8F4] hover:text-[#DFC07C] transition-colors font-medium"
                  >
                    {brand.bookingsEmail || brand.contactEmail || 'bookings@raasastays.com'}
                  </a>
                </p>
                <p className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[#A5A095]">Guest Support</span>
                  <a
                    href={`mailto:${brand.supportEmail || 'support@raasastays.com'}`}
                    className="text-[#FAF8F4] hover:text-[#DFC07C] transition-colors font-medium"
                  >
                    {brand.supportEmail || 'support@raasastays.com'}
                  </a>
                </p>
                <p className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[#A5A095]">Admin &amp; Partnerships</span>
                  <a
                    href={`mailto:${brand.adminEmail || 'admin@raasastays.com'}`}
                    className="text-[#FAF8F4] hover:text-[#DFC07C] transition-colors font-medium"
                  >
                    {brand.adminEmail || 'admin@raasastays.com'}
                  </a>
                </p>
              </div>
              <p className="pt-1 text-[11px] text-[#9A9488]">Bengaluru, Karnataka</p>
            </div>
          </div>
        </div>

        <div className="pt-7 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[#A5A095]">
          <div className="flex flex-wrap items-center gap-4">
            <p>&copy; {new Date().getFullYear()} {brand.copyrightText}</p>
            {onOpenAdmin && (
              <button
                type="button"
                onClick={onOpenAdmin}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[#C6A156]/35 text-[#DFC07C] hover:bg-[#DFC07C] hover:text-[#071508] text-[11px] font-semibold uppercase tracking-[0.12em] transition-colors cursor-pointer"
              >
                <Lock className="w-3 h-3" />
                <span>Admin Panel</span>
              </button>
            )}
          </div>
          <p>{brand.websiteUrl} · Hasiru Farm Stay · Zest 43</p>
        </div>
      </div>
    </footer>
  );
}
