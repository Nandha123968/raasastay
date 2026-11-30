import { ReactNode } from 'react';
import { motion } from 'motion/react';
import { Pencil } from 'lucide-react';
import { AdminTabId } from '../types/cms';

export const ARCHITECTURAL_EASE: [number, number, number, number] = [0.16, 1, 0.3, 1];

interface RevealBlockProps {
  children: ReactNode;
  className?: string;
  delay?: number;
  y?: number;
  duration?: number;
}

/**
 * Elementor-inspired GPU-composited scroll reveal block.
 * Animates only `opacity` and `transform` (zero layout thrash) and settles once.
 */
export function RevealBlock({
  children,
  className = '',
  delay = 0,
  y = 22,
  duration = 0.62,
}: RevealBlockProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.12 }}
      transition={{ duration, delay, ease: ARCHITECTURAL_EASE }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

interface StaggerContainerProps {
  children: ReactNode;
  className?: string;
  staggerDelay?: number;
}

export function StaggerContainer({
  children,
  className = '',
  staggerDelay = 0.08,
}: StaggerContainerProps) {
  return (
    <motion.div
      initial="hidden"
      whileInView="visible"
      viewport={{ once: true, amount: 0.1 }}
      variants={{
        hidden: {},
        visible: {
          transition: {
            staggerChildren: staggerDelay,
          },
        },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

interface StaggerItemProps {
  children: ReactNode;
  className?: string;
  y?: number;
}

export function StaggerItem({ children, className = '', y = 20 }: StaggerItemProps) {
  return (
    <motion.div
      variants={{
        hidden: { opacity: 0, y },
        visible: {
          opacity: 1,
          y: 0,
          transition: { duration: 0.55, ease: ARCHITECTURAL_EASE },
        },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

interface AdminSectionEditTriggerProps {
  visible?: boolean;
  label: string;
  tab: AdminTabId;
  onEdit?: (tab: AdminTabId) => void;
  tone?: 'light' | 'dark';
}

/**
 * WordPress / Elementor-style contextual quick-edit button shown on storefront
 * sections ONLY when the site administrator is signed in.
 */
export function AdminSectionEditTrigger({
  visible = false,
  label,
  tab,
  onEdit,
  tone = 'light',
}: AdminSectionEditTriggerProps) {
  if (!visible || !onEdit) return null;

  return (
    <button
      type="button"
      onClick={() => onEdit(tab)}
      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] transition-colors cursor-pointer shrink-0 ${
        tone === 'dark'
          ? 'border border-[#DFC07C]/55 bg-[#071508]/90 text-[#DFC07C] hover:bg-[#DFC07C] hover:text-[#071508]'
          : 'border border-[#0B1E0A]/30 bg-white/95 text-[#0B1E0A] hover:bg-[#0B1E0A] hover:text-[#DFC07C]'
      }`}
    >
      <Pencil className="w-3 h-3" />
      <span>{label}</span>
    </button>
  );
}
