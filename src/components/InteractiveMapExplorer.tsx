import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { MapPin, Star } from 'lucide-react';
import { Stay } from '../types/stay';
import { formatINR } from '../utils/booking';
import { ResilientImage } from './ResilientImage';

interface InteractiveMapExplorerProps {
  stays: Stay[];
  onSelectStay: (stay: Stay) => void;
}

export function InteractiveMapExplorer({ stays, onSelectStay }: InteractiveMapExplorerProps) {
  const [activeId, setActiveId] = useState<string>(stays[0]?.id ?? '');
  const activeStay = stays.find((s) => s.id === activeId) ?? stays[0];

  if (!activeStay) {
    return null;
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
      {/* Left: Carbon-Topographic Bengaluru & Green Belt Map */}
      <div className="lg:col-span-7 relative min-h-[380px] sm:min-h-[480px] rounded-none bg-[#101412] border border-[#C6A156]/25 overflow-hidden p-5 sm:p-6 flex flex-col justify-between">
        <svg
          aria-hidden="true"
          viewBox="0 0 600 520"
          className="absolute inset-0 w-full h-full object-cover opacity-75 pointer-events-none"
        >
          <defs>
            <pattern id="grid-lines" width="40" height="40" patternUnits="userSpaceOnUse">
              <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#1E2521" strokeWidth="0.75" />
            </pattern>
          </defs>
          <rect width="600" height="520" fill="url(#grid-lines)" />
          <circle
            cx="300"
            cy="255"
            r="155"
            fill="#151B18"
            fillOpacity="0.65"
            stroke="#C6A156"
            strokeOpacity="0.3"
            strokeWidth="1.2"
            strokeDasharray="6 4"
          />
          <circle
            cx="300"
            cy="255"
            r="75"
            fill="#19201C"
            fillOpacity="0.55"
            stroke="#C6A156"
            strokeOpacity="0.22"
            strokeWidth="1"
          />
          <text x="242" y="72" fill="#8E887B" fontSize="10" fontWeight="600" letterSpacing="2">
            NANDI FOOTHILLS
          </text>
          <text x="235" y="255" fill="#A8A296" fontSize="11" fontWeight="600" letterSpacing="2.2">
            BENGALURU CORE
          </text>
          <text x="155" y="455" fill="#8E887B" fontSize="10" fontWeight="600" letterSpacing="2">
            KANAKAPURA GREEN BELT
          </text>
        </svg>

        <div className="relative z-10 flex items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#DFC07C]">
              Bengaluru Geographic Index
            </p>
            <h3 className="font-display text-2xl font-semibold text-[#F4F0E8] mt-0.5">
              Hasiru Green Belt &amp; Zest 43 City Sanctuaries
            </h3>
          </div>
          <span className="text-xs text-[#A8A296] tabular-nums shrink-0">
            {stays.length} pinned {stays.length === 1 ? 'residence' : 'residences'}
          </span>
        </div>

        {/* Interactive Price Markers (clamped safely away from viewport edges on compact phones) */}
        <div className="relative z-10 flex-1 my-4">
          {stays.map((stay) => {
            const isSelected = stay.id === activeStay.id;
            const safeX = Math.min(84, Math.max(16, stay.coordinates.xPercent));
            const safeY = Math.min(86, Math.max(14, stay.coordinates.yPercent));
            return (
              <motion.button
                key={stay.id}
                type="button"
                onClick={() => setActiveId(stay.id)}
                whileHover={{ scale: 1.06 }}
                whileTap={{ scale: 0.96 }}
                style={{
                  left: `${safeX}%`,
                  top: `${safeY}%`,
                }}
                aria-label={`Select ${stay.title} in ${stay.coordinates.regionLabel}`}
                aria-pressed={isSelected}
                className={`absolute -translate-x-1/2 -translate-y-1/2 px-3 py-1.5 rounded-none text-xs font-semibold tabular-nums shadow-lg transition-colors duration-150 cursor-pointer whitespace-nowrap border ${
                  isSelected
                    ? 'bg-[#DFC07C] text-[#0B0D0C] border-[#DFC07C] z-20'
                    : 'bg-[#151A17] text-[#F4F0E8] hover:bg-[#DFC07C] hover:text-[#0B0D0C] border-[#C6A156]/40 z-10'
                }`}
              >
                {formatINR(stay.nightlyRateINR)}
              </motion.button>
            );
          })}
        </div>

        <p className="relative z-10 text-xs text-[#A8A296]">
          Select any Bengaluru rate pin to preview Hasiru Farm Stay or Zest 43 availability.
        </p>
      </div>

      {/* Right: Highlighted Stay Card */}
      <div className="lg:col-span-5 flex flex-col gap-4 justify-between">
        <AnimatePresence mode="wait">
          <motion.div
            key={activeStay.id}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="bg-[#121614] rounded-none border border-[#C6A156]/28 overflow-hidden flex flex-col flex-1"
          >
            <div className="aspect-[16/10] w-full bg-[#0E1210] overflow-hidden">
              <ResilientImage
                src={activeStay.images[0].url}
                alt={activeStay.title}
                className="w-full h-full object-cover"
              />
            </div>

            <div className="p-6 flex flex-col flex-1 justify-between gap-5">
              <div>
                <div className="flex items-center justify-between text-xs text-[#A8A296] mb-2">
                  <span className="inline-flex items-center gap-1.5 font-medium text-[#DFC07C]">
                    <MapPin className="w-3.5 h-3.5 text-[#DFC07C]" />
                    {activeStay.location}
                  </span>
                  <span className="inline-flex items-center gap-1 font-semibold text-[#F4F0E8] tabular-nums">
                    <Star className="w-3.5 h-3.5 fill-[#DFC07C] text-[#DFC07C]" />
                    {activeStay.rating.toFixed(2)}
                  </span>
                </div>

                <h4 className="font-display text-2xl font-semibold text-[#F4F0E8] mb-2">
                  {activeStay.title}
                </h4>
                <p className="text-sm text-[#B8B2A6] leading-relaxed mb-3">
                  {activeStay.tagline}
                </p>
                <p className="text-xs text-[#A8A296]">
                  {activeStay.category} · {activeStay.bedrooms} Bedrooms · Up to{' '}
                  {activeStay.maxGuests} Guests
                </p>
              </div>

              <div className="pt-4 border-t border-white/10 flex items-center justify-between gap-4">
                <div className="tabular-nums">
                  <span className="text-lg font-semibold text-[#F4F0E8]">
                    {formatINR(activeStay.nightlyRateINR)}
                  </span>
                  <span className="text-xs text-[#A8A296]"> / night</span>
                </div>

                <button
                  type="button"
                  onClick={() => onSelectStay(activeStay)}
                  className="px-4 py-2.5 rounded-none bg-[#DFC07C] hover:bg-[#EAD092] text-[#0B0D0C] text-xs uppercase tracking-[0.13em] font-semibold transition-colors cursor-pointer whitespace-nowrap"
                >
                  Open Residence
                </button>
              </div>
            </div>
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
