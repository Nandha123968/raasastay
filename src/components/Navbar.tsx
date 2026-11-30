import { useState } from 'react';
import { AnimatePresence, motion, useScroll, useSpring } from 'motion/react';
import { LogOut, Menu, User, X } from 'lucide-react';
import { GuestAccount } from '../types/stay';

export type NavSectionId =
  | 'top'
  | 'cinema'
  | 'flagships'
  | 'collections'
  | 'gallery'
  | 'about'
  | 'reviews';

interface NavbarProps {
  siteTitle?: string;
  activeSection: NavSectionId;
  reservationsCount: number;
  currentGuest?: GuestAccount | null;
  onOpenGuestAuth?: () => void;
  onSignOutGuest?: () => void;
  onOpenTrips: () => void;
  onNavigateSection: (sectionId: NavSectionId) => void;
  onOpenAdmin?: () => void;
}

const NAV_LINKS: { id: NavSectionId; label: string }[] = [
  { id: 'flagships', label: 'Houses' },
  { id: 'collections', label: 'Residences' },
  { id: 'gallery', label: 'Gallery' },
  { id: 'about', label: 'About' },
  { id: 'reviews', label: 'Reviews' },
];

export function Navbar({
  siteTitle = 'Raasa Stays',
  activeSection,
  reservationsCount,
  currentGuest = null,
  onOpenGuestAuth,
  onSignOutGuest,
  onOpenTrips,
  onNavigateSection,
  onOpenAdmin,
}: NavbarProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { scrollYProgress } = useScroll();
  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 220,
    damping: 30,
    restDelta: 0.001,
  });

  const handleLinkClick = (sectionId: NavSectionId) => {
    setMobileMenuOpen(false);
    onNavigateSection(sectionId);
  };

  const guestFirstName = currentGuest?.fullName?.trim().split(/\s+/)[0] || 'Guest';

  return (
    <header className="sticky top-0 z-40 w-full bg-[#0B0E0D]/95 backdrop-blur-xl border-b border-[#C6A156]/25">
      <div className="max-w-[1360px] 2xl:max-w-[1520px] mx-auto px-3.5 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2 sm:gap-4 md:gap-6 lg:gap-8">
        {/* Zone 1: Single-line Brand Wordmark */}
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            handleLinkClick('top');
          }}
          className="font-display text-base sm:text-xl lg:text-2xl font-semibold tracking-[0.08em] sm:tracking-[0.1em] uppercase text-[#DFC07C] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#DFC07C] transition-opacity hover:opacity-90"
        >
          {siteTitle}
        </a>

        {/* Zone 2: 5 Concise Single-Line Navigation Links */}
        <nav
          aria-label="Primary navigation"
          className="hidden lg:flex items-center gap-6 xl:gap-8 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#D8D2C5]"
        >
          {NAV_LINKS.map((link) => {
            const isActive = activeSection === link.id;
            return (
              <a
                key={link.id}
                href={`#${link.id}`}
                onClick={(e) => {
                  e.preventDefault();
                  handleLinkClick(link.id);
                }}
                aria-current={isActive ? 'page' : undefined}
                className={`relative py-2 transition-colors duration-200 whitespace-nowrap shrink-0 ${
                  isActive ? 'text-[#DFC07C]' : 'hover:text-[#DFC07C]'
                }`}
              >
                <span>{link.label}</span>
                {isActive && (
                  <motion.span
                    layoutId="nav-active-underline"
                    transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                    className="absolute left-0 right-0 bottom-0 h-[2px] bg-[#DFC07C]"
                  />
                )}
              </a>
            );
          })}
        </nav>

        {/* Zone 3: Guest Auth + Primary Reservations Action */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          {currentGuest ? (
            <div className="hidden sm:inline-flex items-center border border-[#C6A156]/35 bg-[#141917] text-[#F4F0E8]">
              <span className="px-2.5 py-2 text-[11px] font-semibold tracking-[0.06em] inline-flex items-center gap-1.5 max-w-[140px] truncate">
                <User className="w-3.5 h-3.5 text-[#DFC07C] shrink-0" />
                <span className="truncate">{guestFirstName}</span>
              </span>
              {onSignOutGuest && (
                <button
                  type="button"
                  onClick={onSignOutGuest}
                  aria-label="Sign out guest account"
                  title="Sign out"
                  className="px-2.5 py-2 border-l border-[#C6A156]/25 text-[#DFC07C] hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ) : (
            onOpenGuestAuth && (
              <button
                type="button"
                onClick={onOpenGuestAuth}
                className="px-2.5 sm:px-3.5 py-2 min-h-[38px] rounded-none border border-[#C6A156]/40 bg-[#121614] text-[#DFC07C] hover:bg-[#DFC07C] hover:text-[#0B0D0C] active:scale-[0.98] text-[10px] sm:text-xs font-semibold uppercase tracking-[0.1em] sm:tracking-[0.13em] transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Sign In
              </button>
            )
          )}

          <button
            type="button"
            onClick={onOpenTrips}
            className="px-2.5 sm:px-4 py-2 min-h-[38px] rounded-none text-[10px] sm:text-xs font-semibold uppercase tracking-[0.08em] sm:tracking-[0.13em] text-[#0B0D0C] bg-[#DFC07C] hover:bg-[#EAD092] active:scale-[0.98] transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer tabular-nums"
          >
            Reservations{reservationsCount > 0 ? ` (${reservationsCount})` : ''}
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
            className="lg:hidden w-10 h-10 flex items-center justify-center rounded-none text-[#DFC07C] border border-[#C6A156]/30 bg-[#121614] hover:bg-white/10 transition-colors cursor-pointer"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Scroll Reading Progress Hairline */}
      <motion.div
        aria-hidden="true"
        style={{ scaleX: smoothProgress }}
        className="h-[1.5px] w-full bg-[#DFC07C]/90 origin-left"
      />

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.nav
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            aria-label="Mobile navigation"
            className="lg:hidden border-t border-[#C6A156]/20 bg-[#0E1210] overflow-hidden"
          >
            <div className="px-5 py-4 flex flex-col gap-1 text-xs font-semibold uppercase tracking-[0.16em] text-[#D8D2C5]">
              {currentGuest ? (
                <div className="pb-3 mb-1 border-b border-white/10 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[10px] tracking-[0.18em] text-[#DFC07C]">Signed In Guest</p>
                    <p className="text-xs font-semibold text-[#F4F0E8] normal-case truncate mt-0.5">
                      {currentGuest.fullName} · {currentGuest.email}
                    </p>
                  </div>
                  {onSignOutGuest && (
                    <button
                      type="button"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        onSignOutGuest();
                      }}
                      className="px-3 py-1.5 border border-[#C6A156]/40 text-[#DFC07C] text-[10px] shrink-0 cursor-pointer"
                    >
                      Sign Out
                    </button>
                  )}
                </div>
              ) : (
                onOpenGuestAuth && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onOpenGuestAuth();
                    }}
                    className="text-left py-3 border-b border-white/10 text-[#DFC07C] hover:underline"
                  >
                    Guest Sign In / Register
                  </button>
                )
              )}

              <button
                type="button"
                onClick={() => handleLinkClick('cinema')}
                className="text-left py-3 border-b border-white/10 hover:text-[#DFC07C]"
              >
                The Film
              </button>
              {NAV_LINKS.map((link) => (
                <button
                  key={link.id}
                  type="button"
                  onClick={() => handleLinkClick(link.id)}
                  className={`text-left py-3 border-b border-white/10 ${
                    activeSection === link.id ? 'text-[#DFC07C]' : 'hover:text-[#DFC07C]'
                  }`}
                >
                  {link.label}
                </button>
              ))}
              {onOpenAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onOpenAdmin();
                  }}
                  className="text-left py-3 text-[#DFC07C] hover:underline"
                >
                  WP Admin Panel
                </button>
              )}
            </div>
          </motion.nav>
        )}
      </AnimatePresence>
    </header>
  );
}
