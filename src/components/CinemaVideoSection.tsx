import { useRef, useState } from 'react';
import { motion, useScroll, useTransform } from 'motion/react';
import { ArrowDown, Pause, Play } from 'lucide-react';
import { INITIAL_CMS_STATE } from '../data/cmsDefaults';
import { CINEMA_VIDEO_FALLBACK_URL } from '../data/stays';
import { AdminTabId, CinemaContent } from '../types/cms';
import { AdminSectionEditTrigger, ARCHITECTURAL_EASE } from './MotionPrimitives';

interface CinemaVideoSectionProps {
  content?: CinemaContent;
  adminAuthenticated?: boolean;
  onEditInAdmin?: (tab: AdminTabId) => void;
  onContinueToHouses: () => void;
}

const PRESET_CLASSES: Record<CinemaContent['visualPreset'], string> = {
  vivid: 'contrast-[1.06] saturate-[1.12] brightness-[1.03]',
  natural: 'contrast-100 saturate-100 brightness-100',
  cinematic: 'contrast-[1.1] saturate-[0.95] brightness-[0.96]',
};

export function CinemaVideoSection({
  content = INITIAL_CMS_STATE.cinema,
  adminAuthenticated = false,
  onEditInAdmin,
  onContinueToHouses,
}: CinemaVideoSectionProps) {
  const sectionRef = useRef<HTMLElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [isPlaying, setIsPlaying] = useState(true);
  const [videoReady, setVideoReady] = useState(false);

  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ['start end', 'end start'],
  });

  const videoScale = useTransform(scrollYProgress, [0, 0.5, 1], [1.04, 1, 1.03]);

  const handleTogglePlay = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      video.play().catch(() => {
        // Ignore browser autoplay interruption
      });
      setIsPlaying(true);
    } else {
      video.pause();
      setIsPlaying(false);
    }
  };

  return (
    <section
      id="cinema"
      ref={sectionRef}
      aria-label="Raasa Stays architectural cinema reel"
      className="raasa-section scroll-mt-16 relative w-full h-[78svh] sm:h-[82svh] lg:h-[calc(100vh-4rem)] min-h-[500px] sm:min-h-[580px] max-h-[960px] bg-[#080A09] text-[#F4F0E8] overflow-hidden flex flex-col justify-between border-y border-[#C6A156]/25"
    >
      {/* Full-Screen Video Backdrop with Smooth GPU Scroll Scale */}
      <motion.div
        style={{ scale: videoScale }}
        className="absolute inset-0 w-full h-full will-change-transform"
      >
        {!videoReady && !content.posterUrl && (
          <div aria-hidden="true" className="absolute inset-0 raasa-skeleton" />
        )}
        <video
          key={content.videoUrl}
          ref={videoRef}
          poster={content.posterUrl}
          autoPlay
          muted
          loop
          playsInline
          preload="metadata"
          onLoadedData={() => setVideoReady(true)}
          className={`w-full h-full object-cover object-center ${PRESET_CLASSES[content.visualPreset]}`}
        >
          <source src={content.videoUrl} type="video/mp4" />
          <source src={CINEMA_VIDEO_FALLBACK_URL} type="video/mp4" />
        </video>
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#080A09]/92 via-[#080A09]/15 to-[#080A09]/50"
        />
      </motion.div>

      {/* Top Editorial Bar inside Full-Screen Film Frame */}
      <div className="relative z-10 max-w-[1360px] 2xl:max-w-[1520px] w-full mx-auto px-5 sm:px-6 lg:px-8 pt-8 sm:pt-10 flex flex-wrap items-center justify-between gap-4">
        <div className="border-t border-[#DFC07C]/70 pt-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[#DFC07C]">
            {content.chapterLabel}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <AdminSectionEditTrigger
            visible={adminAuthenticated}
            label="Edit Film"
            tab="hero-cinema"
            onEdit={onEditInAdmin}
            tone="dark"
          />

          <div className="flex items-center border border-[#C6A156]/45 bg-[#0C0F0E]/85 backdrop-blur-md">
            <button
              type="button"
              onClick={handleTogglePlay}
              aria-label={isPlaying ? 'Pause showcase film' : 'Play showcase film'}
              className="px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.14em] text-[#F4F0E8] hover:bg-[#DFC07C] hover:text-[#0B0D0C] transition-colors inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
            >
              {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span>{isPlaying ? 'Pause' : 'Play'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Bottom Editorial Statement & Scroll Transition Action */}
      <div className="relative z-10 max-w-[1360px] 2xl:max-w-[1520px] w-full mx-auto px-5 sm:px-6 lg:px-8 pb-10 sm:pb-14 flex flex-col md:flex-row md:items-end justify-between gap-8">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.15 }}
          transition={{ duration: 0.65, ease: ARCHITECTURAL_EASE }}
          className="max-w-2xl"
        >
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#DFC07C] mb-3">
            {content.locationLabel}
          </p>
          <h2 className="font-display text-[clamp(2rem,4.2vw,3.9rem)] leading-[1.06] font-semibold text-[#F4F0E8] tracking-tight [text-wrap:balance]">
            {content.headline}
          </h2>
        </motion.div>

        <motion.button
          type="button"
          onClick={onContinueToHouses}
          whileHover={{ y: 2 }}
          whileTap={{ scale: 0.98 }}
          className="self-start md:self-end px-6 py-3.5 rounded-none bg-[#DFC07C] hover:bg-[#EAD092] text-[#0B0D0C] text-xs font-semibold uppercase tracking-[0.16em] inline-flex items-center gap-3 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <span>{content.ctaLabel}</span>
          <ArrowDown className="w-4 h-4" />
        </motion.button>
      </div>
    </section>
  );
}
