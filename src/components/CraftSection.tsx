import { motion } from 'motion/react';
import { INITIAL_CMS_STATE } from '../data/cmsDefaults';
import { RAASA_LOGO_URL } from '../data/stays';
import { AboutContent, AdminTabId } from '../types/cms';
import {
  AdminSectionEditTrigger,
  ARCHITECTURAL_EASE,
  StaggerContainer,
  StaggerItem,
} from './MotionPrimitives';

interface CraftSectionProps {
  content?: AboutContent;
  logoUrl?: string;
  adminAuthenticated?: boolean;
  onEditInAdmin?: (tab: AdminTabId) => void;
}

export function CraftSection({
  content = INITIAL_CMS_STATE.about,
  logoUrl = RAASA_LOGO_URL,
  adminAuthenticated = false,
  onEditInAdmin,
}: CraftSectionProps) {
  return (
    <section
      id="about"
      className="raasa-section scroll-mt-16 w-full bg-[#0E1210] text-[#F4F0E8] py-20 sm:py-28 border-t border-[#C6A156]/20"
    >
      <div className="max-w-[1360px] 2xl:max-w-[1520px] mx-auto px-4 sm:px-6 lg:px-8">
        {/* Top Split Editorial Story */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 pb-14 border-b border-white/10 items-end">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.6, ease: ARCHITECTURAL_EASE }}
            className="lg:col-span-7"
          >
            <div className="flex flex-wrap items-center gap-3 mb-3">
              <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#DFC07C]">
                {content.chapterLabel}
              </p>
              <AdminSectionEditTrigger
                visible={adminAuthenticated}
                label="Edit About"
                tab="about"
                tone="dark"
                onEdit={onEditInAdmin}
              />
            </div>
            <h2 className="font-display text-3xl sm:text-5xl font-semibold text-[#F4F0E8] leading-[1.08] tracking-tight [text-wrap:balance] mb-5">
              {content.headline}
            </h2>
            <p className="text-sm sm:text-base text-[#B8B2A6] leading-[1.75] max-w-2xl">
              {content.description}
            </p>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.6, delay: 0.1, ease: ARCHITECTURAL_EASE }}
            className="lg:col-span-5 bg-[#131815] text-[#F4F0E8] border border-[#C6A156]/35 p-6 sm:p-8 shadow-xl"
          >
            <img
              src={logoUrl}
              alt="Raasa Stays emblem"
              className="h-12 w-auto object-contain mb-4 mix-blend-lighten"
            />
            <div className="grid grid-cols-2 gap-5 pt-4 border-t border-[#C6A156]/25">
              {content.milestones.map((stat, idx) => (
                <div key={`${stat.label}-${idx}`}>
                  <p className="font-display text-2xl sm:text-3xl font-semibold text-[#DFC07C] tabular-nums">
                    {stat.value}
                  </p>
                  <p className="text-[11px] uppercase tracking-[0.12em] text-[#B8B2A6] mt-0.5">
                    {stat.label}
                  </p>
                </div>
              ))}
            </div>
          </motion.div>
        </div>

        {/* 3 Numbered Pillars with Staggered Entrance */}
        <StaggerContainer className="grid grid-cols-1 md:grid-cols-3 gap-6 lg:gap-8 pt-12">
          {content.standards.map((item) => (
            <StaggerItem key={item.index} className="h-full">
              <div className="h-full p-7 bg-[#121614] border border-[#C6A156]/22 hover:border-[#DFC07C]/60 hover:-translate-y-1 hover:shadow-[0_22px_44px_-20px_rgba(0,0,0,0.8)] transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] flex flex-col justify-between gap-6">
                <div>
                  <span className="text-xs font-semibold text-[#DFC07C] tabular-nums block mb-2.5 tracking-[0.14em]">
                    {item.index}
                  </span>
                  <h3 className="font-display text-2xl font-semibold text-[#F4F0E8] mb-2.5">
                    {item.title}
                  </h3>
                  <p className="text-sm text-[#B8B2A6] leading-[1.72]">{item.description}</p>
                </div>
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#DFC07C] tabular-nums pt-4 border-t border-white/10">
                  {item.metric}
                </p>
              </div>
            </StaggerItem>
          ))}
        </StaggerContainer>
      </div>
    </section>
  );
}
