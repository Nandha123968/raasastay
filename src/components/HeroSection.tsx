import { FormEvent, useMemo, useRef, useState } from 'react';
import { motion, useScroll, useTransform } from 'motion/react';
import { Calendar, MapPin, Minus, Plus, Search, Users } from 'lucide-react';
import { INITIAL_CMS_STATE } from '../data/cmsDefaults';
import { RAASA_LOGO_URL } from '../data/stays';
import { AdminTabId, HeroContent } from '../types/cms';
import {
  addDaysToIsoDate,
  getTodayIsoIST,
  normalizeCheckInOutDates,
} from '../utils/booking';
import { AdminSectionEditTrigger, ARCHITECTURAL_EASE } from './MotionPrimitives';
import { ResilientImage } from './ResilientImage';

interface HeroSectionProps {
  content?: HeroContent;
  logoUrl?: string;
  query: string;
  checkIn: string;
  checkOut: string;
  guests: number;
  adminAuthenticated?: boolean;
  onEditInAdmin?: (tab: AdminTabId) => void;
  onQueryChange: (q: string) => void;
  onDatesChange: (checkIn: string, checkOut: string) => void;
  onGuestsChange: (guests: number) => void;
  onSubmitSearch: () => void;
}

export function HeroSection({
  content = INITIAL_CMS_STATE.hero,
  logoUrl = RAASA_LOGO_URL,
  query,
  checkIn,
  checkOut,
  guests,
  adminAuthenticated = false,
  onEditInAdmin,
  onQueryChange,
  onDatesChange,
  onGuestsChange,
  onSubmitSearch,
}: HeroSectionProps) {
  const [showSuggestions, setShowSuggestions] = useState(false);
  const heroContainerRef = useRef<HTMLDivElement>(null);
  const todayIso = useMemo(() => getTodayIsoIST(), []);
  const minCheckOutIso = useMemo(
    () => addDaysToIsoDate(checkIn || todayIso, 1),
    [checkIn, todayIso]
  );

  const { scrollYProgress } = useScroll({
    target: heroContainerRef,
    offset: ['start start', 'end start'],
  });

  const parallaxY = useTransform(scrollYProgress, [0, 1], ['0%', '12%']);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setShowSuggestions(false);
    onSubmitSearch();
  };

  return (
    <section
      id="top"
      className="max-w-[1360px] 2xl:max-w-[1520px] mx-auto px-4 sm:px-6 lg:px-8 pt-4 sm:pt-6 pb-10"
    >
      <div
        ref={heroContainerRef}
        className="relative rounded-none overflow-hidden bg-[#0D1110] border border-[#C6A156]/30 min-h-[560px] sm:min-h-[620px] lg:min-h-[670px] 2xl:min-h-[750px] flex flex-col justify-end shadow-[0_28px_64px_-24px_rgba(0,0,0,0.85)]"
      >
        {/* Background Hero Misty Forest Pavilion Image with Smooth GPU Parallax */}
        <motion.div
          style={{ y: parallaxY }}
          initial={{ scale: 1.07, opacity: 0.85 }}
          animate={{ scale: 1.01, opacity: 1 }}
          transition={{ duration: 1.05, ease: ARCHITECTURAL_EASE }}
          className="absolute inset-0 will-change-transform"
        >
          <ResilientImage
            src={content.backgroundImageUrl}
            alt="Raasa Stays architectural timber pavilion surrounded by misty emerald greenery in Bengaluru"
            priority
            className="w-full h-full object-cover"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-[#080A09]/95 via-[#0B0E0D]/55 to-[#080A09]/40"
          />
        </motion.div>

        {adminAuthenticated && onEditInAdmin && (
          <div className="absolute top-4 right-4 z-20">
            <AdminSectionEditTrigger
              visible={adminAuthenticated}
              label="Edit Hero"
              tab="hero-cinema"
              onEdit={onEditInAdmin}
              tone="dark"
            />
          </div>
        )}

        {/* Hero Brand Crest + Editorial Copy + Search Module */}
        <div className="relative z-10 p-5 sm:p-8 md:p-10 lg:p-14 w-full">
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, ease: ARCHITECTURAL_EASE }}
            className="inline-block mb-6 rounded-none overflow-hidden border border-[#C6A156]/50 shadow-lg"
          >
            <img
              src={logoUrl}
              alt="Raasa Stays — Experience the Extraordinary"
              className="h-14 sm:h-18 2xl:h-20 w-auto object-cover block"
            />
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.68, delay: 0.08, ease: ARCHITECTURAL_EASE }}
            className="max-w-2xl 2xl:max-w-3xl mb-8 sm:mb-9"
          >
            <h1 className="font-display text-[clamp(2.25rem,4.5vw,4.45rem)] leading-[1.06] font-semibold text-[#F4F0E8] tracking-tight [text-wrap:balance] mb-4">
              {content.headline}
            </h1>
            <p className="text-sm sm:text-base 2xl:text-lg text-[#D8D2C5] leading-[1.72] max-w-xl">
              {content.subheadline}
            </p>
          </motion.div>

          {/* Carbon Dark-Matte Search & Availability Bar */}
          <motion.form
            onSubmit={handleSubmit}
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.68, delay: 0.16, ease: ARCHITECTURAL_EASE }}
            className="bg-[#101412]/94 backdrop-blur-xl rounded-none p-3 sm:p-4 shadow-2xl border border-[#C6A156]/35 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-center"
          >
            {/* Destination Field */}
            <div className="relative sm:col-span-2 lg:col-span-4 px-3 py-2 rounded-none hover:bg-white/[0.04] transition-colors">
              <label
                htmlFor="hero-destination"
                className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#A8A296] mb-1"
              >
                <MapPin className="w-3.5 h-3.5 text-[#DFC07C]" />
                Property or Neighbourhood
              </label>
              <input
                id="hero-destination"
                type="text"
                value={query}
                onFocus={() => setShowSuggestions(true)}
                onBlur={() => setTimeout(() => setShowSuggestions(false), 180)}
                onChange={(e) => onQueryChange(e.target.value)}
                placeholder="Hasiru Farm Stay, Zest 43, Indiranagar..."
                className="w-full bg-transparent text-sm font-medium text-[#F4F0E8] placeholder:text-[#706B62] focus:outline-none"
              />

              {showSuggestions && (
                <div
                  role="listbox"
                  aria-label="Popular Bengaluru stays and areas"
                  className="absolute left-0 right-0 top-full mt-2 bg-[#141917] rounded-none border border-[#C6A156]/40 shadow-2xl p-2.5 z-30 flex flex-wrap gap-1.5"
                >
                  {content.quickDestinations.map((city) => (
                    <button
                      key={city}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        onQueryChange(city);
                        setShowSuggestions(false);
                      }}
                      className="px-3 py-1.5 text-xs font-medium rounded-none bg-[#1B211E] hover:bg-[#DFC07C] hover:text-[#0B0D0C] text-[#E5DFD2] border border-white/10 transition-colors cursor-pointer"
                    >
                      {city}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Check-In Date */}
            <div className="sm:col-span-1 lg:col-span-2 px-3 py-2 rounded-none hover:bg-white/[0.04] transition-colors border-t border-white/10 sm:border-t-0 lg:border-l lg:border-white/10">
              <label
                htmlFor="hero-checkin"
                className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#A8A296] mb-1"
              >
                <Calendar className="w-3.5 h-3.5 text-[#DFC07C]" />
                Check in
              </label>
              <input
                id="hero-checkin"
                type="date"
                min={todayIso}
                value={checkIn}
                onChange={(e) => {
                  const normalized = normalizeCheckInOutDates(e.target.value, checkOut);
                  onDatesChange(normalized.checkIn, normalized.checkOut);
                }}
                className="w-full bg-transparent text-xs sm:text-sm font-medium text-[#F4F0E8] focus:outline-none tabular-nums"
              />
            </div>

            {/* Check-Out Date */}
            <div className="sm:col-span-1 lg:col-span-2 px-3 py-2 rounded-none hover:bg-white/[0.04] transition-colors border-t border-white/10 sm:border-t-0 sm:border-l sm:border-white/10">
              <label
                htmlFor="hero-checkout"
                className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#A8A296] mb-1"
              >
                <Calendar className="w-3.5 h-3.5 text-[#DFC07C]" />
                Check out
              </label>
              <input
                id="hero-checkout"
                type="date"
                min={minCheckOutIso}
                value={checkOut}
                onChange={(e) => onDatesChange(checkIn, e.target.value)}
                className="w-full bg-transparent text-xs sm:text-sm font-medium text-[#F4F0E8] focus:outline-none tabular-nums"
              />
            </div>

            {/* Guests Stepper */}
            <div className="sm:col-span-1 lg:col-span-2 px-3 py-2 rounded-none border-t border-white/10 sm:border-t-0 lg:border-l lg:border-white/10 flex items-center justify-between gap-2">
              <div>
                <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#A8A296] mb-0.5">
                  <Users className="w-3.5 h-3.5 text-[#DFC07C]" />
                  Guests
                </span>
                <span className="text-sm font-medium text-[#F4F0E8] tabular-nums">
                  {guests} {guests === 1 ? 'Guest' : 'Guests'}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onGuestsChange(Math.max(1, guests - 1))}
                  aria-label="Decrease guests"
                  className="w-9 h-9 rounded-none border border-[#C6A156]/30 bg-[#151A17] flex items-center justify-center text-[#F4F0E8] hover:bg-[#DFC07C] hover:text-[#0B0D0C] disabled:opacity-35 cursor-pointer transition-colors"
                  disabled={guests <= 1}
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onGuestsChange(Math.min(8, guests + 1))}
                  aria-label="Increase guests"
                  className="w-9 h-9 rounded-none border border-[#C6A156]/30 bg-[#151A17] flex items-center justify-center text-[#F4F0E8] hover:bg-[#DFC07C] hover:text-[#0B0D0C] disabled:opacity-35 cursor-pointer transition-colors"
                  disabled={guests >= 8}
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Primary Search CTA */}
            <div className="sm:col-span-1 lg:col-span-2">
              <button
                type="submit"
                className="w-full py-3.5 px-5 min-h-[48px] rounded-none bg-[#DFC07C] hover:bg-[#EAD092] active:scale-[0.98] text-[#0B0D0C] text-xs uppercase tracking-[0.15em] font-semibold flex items-center justify-center gap-2 transition-all duration-150 cursor-pointer whitespace-nowrap"
              >
                <Search className="w-4 h-4" />
                <span>Search Stays</span>
              </button>
            </div>
          </motion.form>
        </div>
      </div>
    </section>
  );
}
