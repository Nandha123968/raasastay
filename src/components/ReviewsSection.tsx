import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronLeft, ChevronRight, Quote, Star } from 'lucide-react';
import { GUEST_TESTIMONIALS } from '../data/stays';
import { AdminTabId } from '../types/cms';
import { GuestTestimonial } from '../types/stay';
import { computeReviewSummary } from '../utils/booking';
import { AdminSectionEditTrigger, ARCHITECTURAL_EASE, RevealBlock } from './MotionPrimitives';

interface ReviewsSectionProps {
  chapterLabel?: string;
  heading?: string;
  testimonials?: GuestTestimonial[];
  adminAuthenticated?: boolean;
  onEditInAdmin?: (tab: AdminTabId) => void;
}

export function ReviewsSection({
  chapterLabel = 'Chapter 07 · Guest Voices',
  heading = 'Reflections from Our Guests',
  testimonials = GUEST_TESTIMONIALS,
  adminAuthenticated = false,
  onEditInAdmin,
}: ReviewsSectionProps) {
  const activeList = testimonials.length > 0 ? testimonials : GUEST_TESTIMONIALS;
  const [featuredIndex, setFeaturedIndex] = useState(0);
  const safeIndex = featuredIndex % activeList.length;
  const featured = activeList[safeIndex] ?? activeList[0];
  const summary = computeReviewSummary(activeList);

  const handlePrev = () => {
    setFeaturedIndex((prev) => (prev - 1 + activeList.length) % activeList.length);
  };

  const handleNext = () => {
    setFeaturedIndex((prev) => (prev + 1) % activeList.length);
  };

  return (
    <section
      id="reviews"
      className="raasa-section scroll-mt-16 w-full bg-[#0B0E0D] text-[#F4F0E8] py-20 sm:py-28 border-t border-[#C6A156]/20"
    >
      <div className="max-w-[1360px] 2xl:max-w-[1520px] mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header & Aggregate Guest Score */}
        <RevealBlock className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10 pb-6 border-b border-white/10">
          <div>
            <div className="flex flex-wrap items-center gap-3 mb-3">
              <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#DFC07C]">
                {chapterLabel}
              </p>
              <AdminSectionEditTrigger
                visible={adminAuthenticated}
                label="Edit Reviews"
                tab="reviews"
                tone="dark"
                onEdit={onEditInAdmin}
              />
            </div>
            <h2 className="font-display text-3xl sm:text-5xl font-semibold text-[#F4F0E8] leading-[1.08] tracking-tight [text-wrap:balance]">
              {heading}
            </h2>
          </div>

          <div className="flex items-center gap-6">
            <div className="text-left md:text-right">
              <div className="inline-flex items-center gap-1.5 text-lg font-semibold text-[#F4F0E8] tabular-nums">
                <Star className="w-4 h-4 fill-[#DFC07C] text-[#DFC07C]" />
                <span>{summary.averageRating.toFixed(2)} / 5.00</span>
              </div>
              <p className="text-xs text-[#A8A296] tabular-nums mt-0.5">
                Across Hasiru Farm Stay &amp; Zest 43 · {activeList.length} featured reviews
              </p>
            </div>

            <div className="flex items-center border border-[#C6A156]/35 bg-[#121614]">
              <button
                type="button"
                onClick={handlePrev}
                aria-label="Previous featured guest review"
                className="w-10 h-10 flex items-center justify-center text-[#F4F0E8] hover:bg-[#DFC07C] hover:text-[#0B0D0C] transition-colors border-r border-[#C6A156]/30 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleNext}
                aria-label="Next featured guest review"
                className="w-10 h-10 flex items-center justify-center text-[#F4F0E8] hover:bg-[#DFC07C] hover:text-[#0B0D0C] transition-colors cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </RevealBlock>

        {/* Featured Editorial Testimonial Spotlight */}
        <div className="bg-[#131815] text-[#F4F0E8] border border-[#C6A156]/40 p-7 sm:p-12 mb-10 overflow-hidden shadow-xl">
          <AnimatePresence mode="wait">
            <motion.div
              key={featured.id}
              initial={{ opacity: 0, x: 24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -24 }}
              transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
              className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center"
            >
              <div className="lg:col-span-8">
                <Quote className="w-8 h-8 text-[#DFC07C] mb-5" strokeWidth={1.25} />
                <h3 className="font-display text-2xl sm:text-3xl font-semibold text-[#F4F0E8] leading-snug mb-4 [text-wrap:balance]">
                  “{featured.headline}”
                </h3>
                <p className="text-sm sm:text-base text-[#D4CEC2] leading-[1.75] max-w-2xl">
                  {featured.quote}
                </p>
              </div>

              <div className="lg:col-span-4 lg:border-l lg:border-[#C6A156]/25 lg:pl-8 flex flex-col justify-between gap-4">
                <div>
                  <p className="text-base font-semibold text-[#DFC07C]">{featured.guestName}</p>
                  <p className="text-xs text-[#B8B2A6] mt-0.5">
                    {featured.guestRole} · {featured.city}
                  </p>
                </div>
                <div className="pt-4 border-t border-white/10 text-xs text-[#E5DFD2] space-y-1">
                  <p className="font-semibold text-[#F4F0E8]">{featured.residenceTitle}</p>
                  <p className="text-[#A8A296]">
                    {featured.house} · {featured.stayDate}
                  </p>
                </div>
              </div>
            </motion.div>
          </AnimatePresence>
        </div>

        {/* 3-Column Carbon-Matte Review Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {activeList.map((review, idx) => {
            const isHighlighted = review.id === featured.id;
            return (
              <motion.article
                key={review.id}
                initial={{ opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.15 }}
                transition={{
                  duration: 0.5,
                  delay: Math.min(idx * 0.07, 0.28),
                  ease: ARCHITECTURAL_EASE,
                }}
                className={`p-6 border flex flex-col justify-between gap-6 hover:-translate-y-1 hover:shadow-[0_20px_42px_-20px_rgba(0,0,0,0.8)] transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                  isHighlighted
                    ? 'bg-[#151B18] border-[#DFC07C]/70'
                    : 'bg-[#111513] border-[#C6A156]/20 hover:border-[#C6A156]/50'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs text-[#A8A296] mb-3">
                    <span className="font-semibold uppercase tracking-[0.14em] text-[#DFC07C]">
                      {review.house}
                    </span>
                    <span className="inline-flex items-center gap-1 font-semibold text-[#F4F0E8] tabular-nums">
                      <Star className="w-3.5 h-3.5 fill-[#DFC07C] text-[#DFC07C]" />
                      {review.rating.toFixed(1)}
                    </span>
                  </div>

                  <h4 className="font-display text-xl font-semibold text-[#F4F0E8] leading-snug mb-2.5">
                    {review.headline}
                  </h4>
                  <p className="text-sm text-[#B8B2A6] leading-[1.7]">“{review.quote}”</p>
                </div>

                <div className="pt-4 border-t border-white/10 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-[#F4F0E8]">{review.guestName}</p>
                    <p className="text-[11px] text-[#A8A296] mt-0.5">
                      {review.guestRole} · {review.stayDate}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setFeaturedIndex(idx)}
                    className="text-[11px] font-semibold uppercase tracking-[0.13em] text-[#DFC07C] hover:text-[#EAD092] cursor-pointer whitespace-nowrap"
                  >
                    Read Spotlight
                  </button>
                </div>
              </motion.article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
