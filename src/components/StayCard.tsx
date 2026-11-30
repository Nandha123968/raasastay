import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronLeft, ChevronRight, Heart, Star } from 'lucide-react';
import { Stay } from '../types/stay';
import { formatINR } from '../utils/booking';
import { ResilientImage } from './ResilientImage';

interface StayCardProps {
  stay: Stay;
  isSaved: boolean;
  index: number;
  onToggleSave: (stayId: string) => void;
  onSelectStay: (stay: Stay) => void;
}

export function StayCard({
  stay,
  isSaved,
  index,
  onToggleSave,
  onSelectStay,
}: StayCardProps) {
  const [imageIndex, setImageIndex] = useState(0);
  const totalImages = stay.images.length;

  const handlePrevImage = () => {
    setImageIndex((prev) => (prev - 1 + totalImages) % totalImages);
  };

  const handleNextImage = () => {
    setImageIndex((prev) => (prev + 1) % totalImages);
  };

  const activeImage = stay.images[imageIndex];

  return (
    <motion.article
      layout
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.96 }}
      transition={{
        layout: { type: 'spring', stiffness: 360, damping: 30 },
        opacity: { duration: 0.35, delay: Math.min(index * 0.05, 0.25) },
        y: { duration: 0.4, delay: Math.min(index * 0.05, 0.25), ease: [0.16, 1, 0.3, 1] },
      }}
      className="group flex flex-col bg-[#121614] rounded-none border border-[#C6A156]/22 overflow-hidden hover:-translate-y-1 hover:border-[#DFC07C]/65 hover:shadow-[0_24px_52px_-20px_rgba(0,0,0,0.85)] transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]"
    >
      {/* Image Frame (4:3 Aspect Ratio) */}
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#0E1210]">
        <button
          type="button"
          onClick={() => onSelectStay(stay)}
          aria-label={`View details for ${stay.title}`}
          className="block w-full h-full text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#DFC07C]"
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={activeImage.url}
              initial={{ opacity: 0.55, scale: 1.03 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0.55 }}
              transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
              className="w-full h-full"
            >
              <ResilientImage
                src={activeImage.url}
                alt={activeImage.caption}
                fallbackLabel={stay.title}
                className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)]"
              />
            </motion.div>
          </AnimatePresence>
        </button>

        {stay.featuredLabel && (
          <span className="absolute top-3.5 left-3.5 z-10 px-2.5 py-1 bg-[#0B0E0D]/90 backdrop-blur-sm border border-[#C6A156]/45 text-[10px] font-semibold uppercase tracking-[0.16em] text-[#DFC07C] pointer-events-none">
            {stay.featuredLabel}
          </span>
        )}

        {/* Sharp Wishlist Heart Control */}
        <motion.button
          type="button"
          whileTap={{ scale: 0.85 }}
          onClick={() => onToggleSave(stay.id)}
          aria-label={
            isSaved ? `Remove ${stay.title} from saved stays` : `Save ${stay.title} to wishlist`
          }
          aria-pressed={isSaved}
          className="absolute top-3.5 right-3.5 z-10 w-10 h-10 rounded-none bg-[#0B0E0D]/90 backdrop-blur-sm border border-[#C6A156]/35 text-[#F4F0E8] flex items-center justify-center shadow-sm hover:bg-[#DFC07C] hover:text-[#0B0D0C] transition-colors cursor-pointer"
        >
          <Heart
            className={`w-4.5 h-4.5 transition-colors duration-150 ${
              isSaved ? 'fill-[#DFC07C] text-[#DFC07C] group-hover:text-current' : 'text-current'
            }`}
          />
        </motion.button>

        {/* Carousel Navigation Arrows (touch-visible on mobile, hover-reveal on desktop) */}
        {totalImages > 1 && (
          <>
            <button
              type="button"
              onClick={handlePrevImage}
              aria-label={`Previous photo of ${stay.title}`}
              className="absolute left-3 top-1/2 -translate-y-1/2 z-10 w-9 h-9 rounded-none bg-[#0B0E0D]/88 border border-[#C6A156]/35 text-[#F4F0E8] flex items-center justify-center opacity-90 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-opacity duration-150 shadow-sm hover:bg-[#DFC07C] hover:text-[#0B0D0C] cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleNextImage}
              aria-label={`Next photo of ${stay.title}`}
              className="absolute right-3 top-1/2 -translate-y-1/2 z-10 w-9 h-9 rounded-none bg-[#0B0E0D]/88 border border-[#C6A156]/35 text-[#F4F0E8] flex items-center justify-center opacity-90 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-opacity duration-150 shadow-sm hover:bg-[#DFC07C] hover:text-[#0B0D0C] cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>

            <div
              aria-hidden="true"
              className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 flex items-center gap-1.5"
            >
              {stay.images.map((img, i) => (
                <span
                  key={img.url + i}
                  className={`h-[2px] rounded-none transition-all duration-200 ${
                    i === imageIndex ? 'w-6 bg-[#DFC07C]' : 'w-2 bg-white/55'
                  }`}
                />
              ))}
            </div>
          </>
        )}
      </div>

      {/* Card Editorial Content */}
      <div className="p-6 flex flex-col flex-1 justify-between gap-5">
        <div>
          <div className="flex items-center justify-between gap-2 text-xs text-[#A8A296] mb-2">
            <span className="truncate font-medium uppercase tracking-[0.12em] text-[#DFC07C]">
              {stay.category}
              <span aria-hidden="true" className="text-[#A8A296]"> · </span>
              <span className="normal-case tracking-normal text-[#A8A296]">{stay.region}</span>
            </span>
            <span className="inline-flex items-center gap-1 text-[#F4F0E8] font-semibold tabular-nums shrink-0">
              <Star className="w-3.5 h-3.5 fill-[#DFC07C] text-[#DFC07C]" />
              {stay.rating.toFixed(2)}
              <span className="text-[#A8A296] font-normal">({stay.reviewCount})</span>
            </span>
          </div>

          <h3 className="font-display text-2xl font-semibold text-[#F4F0E8] leading-snug mb-2">
            <button
              type="button"
              onClick={() => onSelectStay(stay)}
              className="text-left hover:text-[#DFC07C] transition-colors cursor-pointer"
            >
              {stay.title}
            </button>
          </h3>

          <p className="text-xs text-[#B8B2A6] leading-relaxed">
            {stay.bedrooms} {stay.bedrooms === 1 ? 'Bedroom' : 'Bedrooms'}
            <span aria-hidden="true"> · </span>
            Up to {stay.maxGuests} Guests
            <span aria-hidden="true"> · </span>
            {stay.location}
          </p>
        </div>

        <div className="pt-4 border-t border-white/10 flex items-center justify-between gap-4">
          <div className="tabular-nums">
            <span className="text-base font-semibold text-[#F4F0E8]">
              {formatINR(stay.nightlyRateINR)}
            </span>
            <span className="text-xs text-[#A8A296]"> / night</span>
          </div>

          <button
            type="button"
            onClick={() => onSelectStay(stay)}
            className="text-xs font-semibold uppercase tracking-[0.13em] text-[#DFC07C] group-hover:text-[#EAD092] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Reserve stay &rarr;
          </button>
        </div>
      </div>
    </motion.article>
  );
}
