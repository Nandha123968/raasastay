import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, Check, MapPin } from 'lucide-react';
import { FLAGSHIP_BRANDS, FlagshipBrand, STAYS_CATALOG } from '../data/stays';
import { AdminTabId } from '../types/cms';
import { Stay, StayCategory } from '../types/stay';
import { formatINR } from '../utils/booking';
import { AdminSectionEditTrigger, ARCHITECTURAL_EASE, RevealBlock } from './MotionPrimitives';
import { ResilientImage } from './ResilientImage';

interface FlagshipShowcaseProps {
  chapterLabel?: string;
  heading?: string;
  flagships?: FlagshipBrand[];
  stays?: Stay[];
  adminAuthenticated?: boolean;
  onEditInAdmin?: (tab: AdminTabId) => void;
  onFilterBrand: (brand: StayCategory) => void;
  onOpenStay: (stay: Stay) => void;
}

export function FlagshipShowcase({
  chapterLabel = 'Chapter 03 · Under Raasa Stays',
  heading = 'Hasiru Farm Stay & Zest 43',
  flagships = FLAGSHIP_BRANDS,
  stays = STAYS_CATALOG,
  adminAuthenticated = false,
  onEditInAdmin,
  onFilterBrand,
  onOpenStay,
}: FlagshipShowcaseProps) {
  const [activeBrandId, setActiveBrandId] = useState<'Hasiru Farm Stay' | 'Zest 43'>(
    'Hasiru Farm Stay'
  );

  const activeBrand = flagships.find((b) => b.id === activeBrandId) ?? flagships[0];
  const primaryStay =
    stays.find((s) => s.id === activeBrand.primaryStayId) ??
    stays.find((s) => s.category === activeBrand.id) ??
    stays[0];

  return (
    <section
      id="flagships"
      className="raasa-section scroll-mt-16 w-full bg-[#0F1311] border-b border-[#C6A156]/20 py-20 sm:py-28"
    >
      <div className="max-w-[1360px] 2xl:max-w-[1520px] mx-auto px-4 sm:px-6 lg:px-8">
        <RevealBlock className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
          <div>
            <div className="flex flex-wrap items-center gap-3 mb-3">
              <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#DFC07C]">
                {chapterLabel}
              </p>
              <AdminSectionEditTrigger
                visible={adminAuthenticated}
                label="Edit Houses"
                tab="flagships"
                tone="dark"
                onEdit={onEditInAdmin}
              />
            </div>
            <h2 className="font-display text-3xl sm:text-5xl font-semibold text-[#F4F0E8] leading-[1.08] tracking-tight [text-wrap:balance]">
              {heading}
            </h2>
          </div>

          {/* Sharp Architectural Segmented Switcher */}
          <div
            role="tablist"
            aria-label="Raasa Stays flagship properties"
            className="relative z-0 inline-flex items-center p-1 rounded-none bg-[#151A17] border border-[#C6A156]/30 self-start"
          >
            {flagships.map((brand, idx) => {
              const isSelected = brand.id === activeBrandId;
              return (
                <button
                  key={brand.id}
                  role="tab"
                  type="button"
                  aria-selected={isSelected}
                  onClick={() => setActiveBrandId(brand.id)}
                  className={`relative px-4 sm:px-6 py-2.5 text-xs sm:text-sm font-semibold rounded-none transition-colors duration-200 whitespace-nowrap shrink-0 cursor-pointer ${
                    isSelected ? 'text-[#0B0D0C]' : 'text-[#B8B2A6] hover:text-[#F4F0E8]'
                  }`}
                >
                  {isSelected && (
                    <motion.span
                      layoutId="flagship-brand-pill"
                      transition={{ type: 'spring', stiffness: 400, damping: 32 }}
                      className="absolute inset-0 rounded-none bg-[#DFC07C] z-0"
                    />
                  )}
                  <span className="relative z-10 tabular-nums">
                    0{idx + 1}. {brand.name}
                  </span>
                </button>
              );
            })}
          </div>
        </RevealBlock>

        {/* Carbon Dark-Matte Split Architectural Stage */}
        <RevealBlock
          delay={0.08}
          className="rounded-none bg-[#131815] border border-[#C6A156]/28 overflow-hidden shadow-[0_24px_60px_-24px_rgba(0,0,0,0.8)]"
        >
          <AnimatePresence mode="wait">
            <motion.div
              key={activeBrand.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.36, ease: ARCHITECTURAL_EASE }}
              className="grid grid-cols-1 lg:grid-cols-12 items-stretch"
            >
              {/* Left Visual Media Frame */}
              <div className="lg:col-span-6 relative min-h-[300px] sm:min-h-[420px] lg:min-h-[480px] bg-[#0C0F0E] overflow-hidden group">
                <motion.div
                  initial={{ scale: 1.06 }}
                  animate={{ scale: 1 }}
                  transition={{ duration: 0.72, ease: ARCHITECTURAL_EASE }}
                  className="w-full h-full will-change-transform lg:absolute lg:inset-0"
                >
                  <ResilientImage
                    src={activeBrand.heroImage}
                    alt={`${activeBrand.name} architectural view in ${activeBrand.location}`}
                    className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-700 ease-[cubic-bezier(0.16,1,0.3,1)]"
                  />
                </motion.div>
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent"
                />
                <div className="absolute bottom-5 left-5 right-5 flex flex-wrap items-center justify-between gap-2 text-[#F4F0E8]">
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium tracking-wide">
                    <MapPin className="w-3.5 h-3.5 text-[#DFC07C]" />
                    {activeBrand.location}
                  </span>
                  <span className="text-xs font-semibold tabular-nums text-[#DFC07C]">
                    From {formatINR(activeBrand.startingRateINR)} / night
                  </span>
                </div>
              </div>

              {/* Right Editorial Brand Panel */}
              <div className="lg:col-span-6 p-6 sm:p-10 lg:p-12 flex flex-col justify-between gap-8">
                <div>
                  <div className="mb-6">
                    {activeBrand.logoUrl ? (
                      <motion.div
                        initial={{ opacity: 0, x: -12 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ duration: 0.35, delay: 0.05 }}
                        className="inline-flex items-center gap-4"
                      >
                        <img
                          src={activeBrand.logoUrl}
                          alt="Hasiru Farm Stay official logo"
                          className="h-20 w-20 sm:h-24 sm:w-24 rounded-none object-cover border border-[#C6A156]/35"
                        />
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#DFC07C]">
                            {activeBrand.subtitle}
                          </p>
                          <p className="font-display text-2xl font-semibold text-[#F4F0E8] mt-0.5">
                            {activeBrand.name}
                          </p>
                        </div>
                      </motion.div>
                    ) : (
                      <motion.div
                        initial={{ opacity: 0, x: -12 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ duration: 0.35, delay: 0.05 }}
                        className="inline-flex items-center gap-4"
                      >
                        <div className="h-20 w-20 sm:h-24 sm:w-24 rounded-none bg-[#0B0E0D] border border-[#C6A156]/45 flex flex-col items-center justify-center text-[#DFC07C] shrink-0">
                          <span className="font-display text-2xl font-semibold tracking-widest">
                            Z43
                          </span>
                          <span className="text-[9px] uppercase tracking-[0.22em] text-[#C6A156] mt-0.5">
                            Bengaluru
                          </span>
                        </div>
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#DFC07C]">
                            {activeBrand.subtitle}
                          </p>
                          <p className="font-display text-2xl font-semibold text-[#F4F0E8] mt-0.5">
                            {activeBrand.name}
                          </p>
                        </div>
                      </motion.div>
                    )}
                  </div>

                  <h3 className="font-display text-2xl sm:text-3xl font-semibold text-[#F4F0E8] leading-[1.18] [text-wrap:balance] mb-4">
                    {activeBrand.headline}
                  </h3>
                  <p className="text-sm sm:text-base text-[#B8B2A6] leading-[1.72] mb-6">
                    {activeBrand.story}
                  </p>

                  <ul className="space-y-2.5">
                    {activeBrand.highlights.map((highlight) => (
                      <li
                        key={highlight}
                        className="flex items-center gap-2.5 text-sm text-[#E5DFD2]"
                      >
                        <Check className="w-4 h-4 text-[#DFC07C] shrink-0" />
                        <span>{highlight}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="pt-6 border-t border-white/10 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => onOpenStay(primaryStay)}
                    className="px-5 py-3.5 rounded-none bg-[#DFC07C] hover:bg-[#EAD092] active:scale-[0.98] text-[#0B0D0C] text-xs uppercase tracking-[0.15em] font-semibold inline-flex items-center gap-2 transition-all duration-150 cursor-pointer whitespace-nowrap"
                  >
                    <span>Reserve {activeBrand.name}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => onFilterBrand(activeBrand.id)}
                    className="px-5 py-3.5 rounded-none border border-[#C6A156]/40 hover:border-[#DFC07C] hover:bg-white/[0.04] text-[#F4F0E8] text-xs uppercase tracking-[0.13em] font-semibold transition-colors cursor-pointer whitespace-nowrap"
                  >
                    View all {activeBrand.name} suites
                  </button>
                </div>
              </div>
            </motion.div>
          </AnimatePresence>
        </RevealBlock>
      </div>
    </section>
  );
}
