import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ChevronLeft,
  ChevronRight,
  Expand,
  RefreshCw,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { GALLERY_CATEGORIES, GALLERY_ITEMS } from '../data/stays';
import { AdminTabId, CloudinaryMediaSettings } from '../types/cms';
import { GalleryCategory, GalleryItem } from '../types/stay';
import {
  applyGalleryUploads,
  filterGalleryItems,
  removeGalleryItem,
} from '../utils/booking';
import {
  clearPersistedGallery,
  loadPersistedGallery,
  savePersistedGallery,
} from '../utils/galleryStorage';
import { ServerCloudinaryStatus } from '../utils/cloudinary';
import { useBodyScrollLock } from '../utils/scrollLock';
import { GalleryUploadModal } from './GalleryUploadModal';
import { AdminSectionEditTrigger, RevealBlock } from './MotionPrimitives';
import { ResilientImage } from './ResilientImage';

export interface GallerySectionProps {
  chapterLabel?: string;
  heading?: string;
  items?: GalleryItem[];
  hasCustomGallery?: boolean;
  isHydrating?: boolean;
  mediaSettings?: CloudinaryMediaSettings;
  adminAuthenticated?: boolean;
  onEditInAdmin?: (tab: AdminTabId) => void;
  adminToken?: string | null;
  authMode?: 'env' | 'claimed' | 'unclaimed';
  serverCloudinary?: ServerCloudinaryStatus;
  onAuthenticateAdmin?: (token: string, nextMode?: 'env' | 'claimed' | 'unclaimed') => void;
  onUpdateMediaSettings?: (next: CloudinaryMediaSettings) => void;
  onSaveUploads?: (
    uploads: GalleryItem[],
    options: { replaceStock: boolean; replaceTargetId?: string | null }
  ) => void;
  onRemoveItem?: (itemId: string) => void;
  onRestoreDefaults?: () => void;
}

const CUSTOM_MODE_KEY = 'raasa-gallery-custom-active';

export function GallerySection({
  chapterLabel = 'Chapter 05 · Architectural Gallery',
  heading = 'Spaces Crafted in Timber, Stone & Light',
  items: controlledItems,
  hasCustomGallery: controlledHasCustom,
  isHydrating: controlledHydrating,
  mediaSettings,
  adminAuthenticated = false,
  onEditInAdmin,
  adminToken,
  authMode,
  serverCloudinary,
  onAuthenticateAdmin,
  onUpdateMediaSettings,
  onSaveUploads: controlledSaveUploads,
  onRemoveItem: controlledRemoveItem,
  onRestoreDefaults: controlledRestoreDefaults,
}: GallerySectionProps = {}) {
  const isControlled = controlledItems !== undefined;
  const hasStoredHint =
    typeof window !== 'undefined' && window.localStorage.getItem(CUSTOM_MODE_KEY) === '1';

  const [internalItems, setInternalItems] = useState<GalleryItem[]>(
    hasStoredHint ? [] : GALLERY_ITEMS
  );
  const [internalHasCustom, setInternalHasCustom] = useState(hasStoredHint);
  const [internalHydrating, setInternalHydrating] = useState(!isControlled && hasStoredHint);
  const [activeCategory, setActiveCategory] = useState<GalleryCategory>('All');
  const [lightboxItem, setLightboxItem] = useState<GalleryItem | null>(null);
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [replaceTarget, setReplaceTarget] = useState<GalleryItem | null>(null);

  useBodyScrollLock(Boolean(lightboxItem));

  useEffect(() => {
    if (isControlled) return;
    let mounted = true;
    void loadPersistedGallery().then((stored) => {
      if (!mounted) return;
      if (stored !== null) {
        setInternalItems(stored);
        setInternalHasCustom(true);
      } else {
        setInternalItems(GALLERY_ITEMS);
        setInternalHasCustom(false);
        if (typeof window !== 'undefined') {
          window.localStorage.removeItem(CUSTOM_MODE_KEY);
        }
      }
      setInternalHydrating(false);
    });
    return () => {
      mounted = false;
    };
  }, [isControlled]);

  const galleryItems = isControlled ? controlledItems : internalItems;
  const hasCustomGallery = controlledHasCustom ?? internalHasCustom;
  const isHydrating = controlledHydrating ?? internalHydrating;

  const visibleItems = filterGalleryItems(galleryItems, activeCategory);
  const hasStockItems = galleryItems.some((item) => !item.isCustom);

  const activeLightboxIndex = lightboxItem
    ? visibleItems.findIndex((item) => item.id === lightboxItem.id)
    : -1;

  useEffect(() => {
    if (!lightboxItem) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxItem(null);
      } else if (e.key === 'ArrowRight' && visibleItems.length > 1) {
        const nextIdx = (activeLightboxIndex + 1) % visibleItems.length;
        setLightboxItem(visibleItems[nextIdx]);
      } else if (e.key === 'ArrowLeft' && visibleItems.length > 1) {
        const prevIdx = (activeLightboxIndex - 1 + visibleItems.length) % visibleItems.length;
        setLightboxItem(visibleItems[prevIdx]);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [lightboxItem, activeLightboxIndex, visibleItems]);

  const handleOpenUpload = (target: GalleryItem | null = null) => {
    setReplaceTarget(target);
    setIsUploadOpen(true);
  };

  const handleSaveUploads = (
    uploads: GalleryItem[],
    options: { replaceStock: boolean; replaceTargetId?: string | null }
  ) => {
    if (controlledSaveUploads) {
      controlledSaveUploads(uploads, options);
    } else {
      const nextItems = applyGalleryUploads(galleryItems, uploads, options);
      setInternalItems(nextItems);
      setInternalHasCustom(true);
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(CUSTOM_MODE_KEY, '1');
      }
      void savePersistedGallery(nextItems);
    }
    if (options.replaceStock) {
      setActiveCategory('All');
    }
  };

  const handleRemoveItem = (itemId: string) => {
    if (controlledRemoveItem) {
      controlledRemoveItem(itemId);
    } else {
      const nextItems = removeGalleryItem(galleryItems, itemId);
      setInternalItems(nextItems);
      setInternalHasCustom(true);
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(CUSTOM_MODE_KEY, '1');
      }
      void savePersistedGallery(nextItems);
    }
    if (lightboxItem?.id === itemId) {
      setLightboxItem(null);
    }
  };

  const handleRestoreDefaults = () => {
    if (controlledRestoreDefaults) {
      controlledRestoreDefaults();
    } else {
      setInternalItems(GALLERY_ITEMS);
      setInternalHasCustom(false);
      if (typeof window !== 'undefined') {
        window.localStorage.removeItem(CUSTOM_MODE_KEY);
      }
      void clearPersistedGallery();
    }
    setLightboxItem(null);
    setActiveCategory('All');
  };

  return (
    <section
      id="gallery"
      className="raasa-section scroll-mt-16 w-full bg-[#090C0B] text-[#F4F0E8] py-20 sm:py-28 border-y border-[#C6A156]/20"
    >
      <div className="max-w-[1360px] 2xl:max-w-[1520px] mx-auto px-5 sm:px-6 lg:px-8">
        {/* Header + Sharp Filter Bar + Upload Action */}
        <RevealBlock className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-10 pb-6 border-b border-[#FAF8F4]/15">
          <div className="max-w-xl">
            <div className="flex flex-wrap items-center gap-3 mb-2">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#DFC07C]">
                {chapterLabel}
              </p>
              <AdminSectionEditTrigger
                visible={adminAuthenticated}
                label="Edit Gallery"
                tab="gallery"
                onEdit={onEditInAdmin}
                tone="dark"
              />
            </div>
            <h2 className="font-display text-3xl sm:text-5xl font-semibold text-[#FAF8F4] tracking-tight [text-wrap:balance]">
              {heading}
            </h2>
            {hasCustomGallery && !isHydrating && (
              <p className="text-xs text-[#D8D3C6] mt-2">
                Custom gallery active · {galleryItems.length}{' '}
                {galleryItems.length === 1 ? 'photograph' : 'photographs'} saved
              </p>
            )}
          </div>

          <div className="flex flex-wrap lg:flex-nowrap items-center gap-2.5 self-start lg:self-end">
            <div
              role="tablist"
              aria-label="Gallery categories"
              className="relative z-0 inline-flex flex-wrap items-center border border-[#C6A156]/30 bg-[#061007] p-1"
            >
              {GALLERY_CATEGORIES.map((category) => {
                const isSelected = activeCategory === category;
                return (
                  <button
                    key={category}
                    role="tab"
                    type="button"
                    aria-selected={isSelected}
                    onClick={() => setActiveCategory(category)}
                    className={`relative px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.11em] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isSelected ? 'text-[#071508]' : 'text-[#D6D0C4] hover:text-[#DFC07C]'
                    }`}
                  >
                    {isSelected && (
                      <motion.span
                        layoutId="gallery-tab-bar"
                        transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                        className="absolute inset-0 bg-[#DFC07C] z-0"
                      />
                    )}
                    <span className="relative z-10">{category}</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => handleOpenUpload(null)}
              className="px-4 py-2.5 bg-[#DFC07C] hover:bg-[#EAD092] text-[#071508] text-[11px] font-semibold uppercase tracking-[0.13em] inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 rounded-none"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Upload Photos</span>
            </button>

            {hasCustomGallery && (
              <button
                type="button"
                onClick={handleRestoreDefaults}
                aria-label="Restore default stock gallery photos"
                className="px-3.5 py-2.5 border border-[#C6A156]/40 text-[#DFC07C] hover:bg-[#DFC07C] hover:text-[#071508] text-[11px] font-semibold uppercase tracking-[0.12em] inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 rounded-none"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Restore</span>
              </button>
            )}
          </div>
        </RevealBlock>

        {/* Loading Shimmer Skeletons / Empty State */}
        {isHydrating ? (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-5" aria-busy="true">
            <div className="md:col-span-7 h-[320px] sm:h-[380px] lg:h-[420px] raasa-skeleton border border-[#C6A156]/20 flex flex-col justify-end p-6">
              <div className="h-3 w-32 bg-white/10 mb-2" />
              <div className="h-6 w-2/3 bg-white/10" />
            </div>
            <div className="md:col-span-5 h-[320px] sm:h-[380px] lg:h-[420px] raasa-skeleton border border-[#C6A156]/20 flex flex-col justify-end p-6">
              <div className="h-3 w-28 bg-white/10 mb-2" />
              <div className="h-6 w-3/4 bg-white/10" />
            </div>
          </div>
        ) : visibleItems.length === 0 ? (
          <div className="border border-[#C6A156]/30 bg-[#061007] px-6 py-14 text-center">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#DFC07C] mb-2">
              {galleryItems.length === 0 ? 'Gallery Empty' : `${activeCategory} · 0 Photos`}
            </p>
            <h3 className="font-display text-2xl sm:text-3xl font-semibold text-[#FAF8F4] mb-3">
              {galleryItems.length === 0
                ? 'Upload your Hasiru Farm Stay & Zest 43 photographs.'
                : `No photographs added under ${activeCategory} yet.`}
            </h3>
            <p className="text-sm text-[#D8D3C6] max-w-lg mx-auto mb-6">
              Add real estate or courtyard photography directly from your device, or switch tabs to browse existing entries.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => handleOpenUpload(null)}
                className="px-5 py-2.5 bg-[#DFC07C] hover:bg-[#EAD092] text-[#071508] text-xs font-semibold uppercase tracking-[0.14em] inline-flex items-center gap-2 transition-colors cursor-pointer rounded-none"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Upload Photos</span>
              </button>
              {activeCategory !== 'All' && galleryItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveCategory('All')}
                  className="px-5 py-2.5 border border-[#C6A156]/45 text-[#FAF8F4] hover:border-[#DFC07C] hover:text-[#DFC07C] text-xs font-semibold uppercase tracking-[0.14em] transition-colors cursor-pointer rounded-none"
                >
                  Show All Photos
                </button>
              )}
              {hasCustomGallery && (
                <button
                  type="button"
                  onClick={handleRestoreDefaults}
                  className="px-5 py-2.5 border border-[#C6A156]/45 text-[#DFC07C] hover:bg-[#DFC07C] hover:text-[#071508] text-xs font-semibold uppercase tracking-[0.14em] transition-colors cursor-pointer rounded-none"
                >
                  Restore Default Photos
                </button>
              )}
            </div>
          </div>
        ) : (
          /* Sharp-Edged Asymmetric Editorial Gallery Grid */
          <motion.div
            layout
            className="grid grid-cols-1 md:grid-cols-12 gap-5 items-stretch"
          >
            <AnimatePresence mode="popLayout">
              {visibleItems.map((item, idx) => {
                const colSpanClass =
                  item.span === 'wide' ? 'md:col-span-7' : 'md:col-span-5';
                return (
                  <motion.figure
                    key={item.id}
                    layout
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.96 }}
                    transition={{
                      layout: { type: 'spring', stiffness: 320, damping: 30 },
                      duration: 0.4,
                      delay: Math.min(idx * 0.04, 0.2),
                      ease: [0.16, 1, 0.3, 1],
                    }}
                    className={`${colSpanClass} group relative bg-[#061107] border border-[#C6A156]/25 overflow-hidden h-[320px] sm:h-[380px] lg:h-[420px]`}
                  >
                    <button
                      type="button"
                      onClick={() => setLightboxItem(item)}
                      aria-label={`Inspect ${item.title} in gallery lightbox`}
                      className="block w-full h-full text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-[#DFC07C]"
                    >
                      <div className="relative w-full h-full overflow-hidden">
                        <ResilientImage
                          src={item.imageUrl}
                          alt={`${item.title} — ${item.caption}`}
                          className="w-full h-full object-cover group-hover:scale-[1.04] transition-transform duration-700 ease-[cubic-bezier(0.16,1,0.3,1)]"
                        />
                        <div
                          aria-hidden="true"
                          className="absolute inset-0 bg-gradient-to-t from-[#050E06]/90 via-[#050E06]/25 to-transparent"
                        />

                        <figcaption className="absolute bottom-0 left-0 right-0 p-5 sm:p-6">
                          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#DFC07C] mb-1">
                            {item.house} · {item.location}
                          </p>
                          <h3 className="font-display text-2xl font-semibold text-[#FAF8F4] leading-tight mb-1">
                            {item.title}
                          </h3>
                          <p className="text-xs sm:text-sm text-[#D8D3C6] line-clamp-2">
                            {item.caption}
                          </p>
                        </figcaption>
                      </div>
                    </button>

                    {/* Sibling Top-Right Curate Controls (No Nested Interactive Buttons) */}
                    <div className="absolute top-3.5 right-3.5 z-20 flex items-center gap-1.5 opacity-95 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100 transition-opacity duration-200">
                      <button
                        type="button"
                        onClick={() => handleOpenUpload(item)}
                        aria-label={`Replace photo for ${item.title}`}
                        title="Replace this photo"
                        className="h-9 px-2.5 bg-[#071508]/90 border border-[#DFC07C]/45 text-[#DFC07C] hover:bg-[#DFC07C] hover:text-[#071508] text-[11px] font-semibold uppercase tracking-[0.1em] inline-flex items-center gap-1.5 transition-colors cursor-pointer rounded-none"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Replace</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleRemoveItem(item.id)}
                        aria-label={`Remove ${item.title} from gallery`}
                        title="Remove photo"
                        className="w-9 h-9 bg-[#071508]/90 border border-[#DFC07C]/45 text-[#DFC07C] hover:bg-[#DFC07C] hover:text-[#071508] flex items-center justify-center transition-colors cursor-pointer rounded-none"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => setLightboxItem(item)}
                        aria-label={`Expand ${item.title}`}
                        title="View full screen"
                        className="w-9 h-9 bg-[#071508]/90 border border-[#DFC07C]/45 text-[#DFC07C] hover:bg-[#DFC07C] hover:text-[#071508] flex items-center justify-center transition-colors cursor-pointer rounded-none"
                      >
                        <Expand className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </motion.figure>
                );
              })}
            </AnimatePresence>
          </motion.div>
        )}
      </div>

      {/* Full-Screen Sharp Lightbox Modal */}
      <AnimatePresence>
        {lightboxItem && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={lightboxItem.title}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-8"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setLightboxItem(null)}
              className="fixed inset-0 bg-black/85 backdrop-blur-xs"
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 14 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
              className="relative z-10 w-full max-w-5xl bg-[#071508] border border-[#C6A156]/40 overflow-hidden"
            >
              <div className="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-[#C6A156]/25">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#DFC07C]">
                    {lightboxItem.house} · {lightboxItem.location}
                  </p>
                  <h3 className="font-display text-xl sm:text-2xl font-semibold text-[#FAF8F4] truncate">
                    {lightboxItem.title}
                  </h3>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      const current = lightboxItem;
                      setLightboxItem(null);
                      handleOpenUpload(current);
                    }}
                    className="px-3 py-2 border border-[#C6A156]/40 text-[#DFC07C] hover:bg-[#DFC07C] hover:text-[#071508] text-[11px] font-semibold uppercase tracking-[0.12em] inline-flex items-center gap-1.5 transition-colors cursor-pointer rounded-none"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Replace</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setLightboxItem(null)}
                    aria-label="Close gallery lightbox"
                    className="w-9 h-9 border border-[#C6A156]/40 text-[#DFC07C] hover:bg-[#DFC07C] hover:text-[#071508] flex items-center justify-center transition-colors cursor-pointer shrink-0 rounded-none"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="relative aspect-[16/9] bg-black">
                <AnimatePresence mode="wait">
                  <motion.div
                    key={lightboxItem.id}
                    initial={{ opacity: 0.35 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0.35 }}
                    transition={{ duration: 0.22 }}
                    className="w-full h-full"
                  >
                    <ResilientImage
                      src={lightboxItem.imageUrl}
                      alt={lightboxItem.title}
                      className="w-full h-full object-cover"
                    />
                  </motion.div>
                </AnimatePresence>

                {visibleItems.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        const prevIdx =
                          (activeLightboxIndex - 1 + visibleItems.length) % visibleItems.length;
                        setLightboxItem(visibleItems[prevIdx]);
                      }}
                      aria-label="Previous gallery image"
                      className="absolute left-4 top-1/2 -translate-y-1/2 w-10 h-10 bg-[#071508]/85 border border-[#C6A156]/40 text-[#DFC07C] hover:bg-[#DFC07C] hover:text-[#071508] flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <ChevronLeft className="w-5 h-5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const nextIdx = (activeLightboxIndex + 1) % visibleItems.length;
                        setLightboxItem(visibleItems[nextIdx]);
                      }}
                      aria-label="Next gallery image"
                      className="absolute right-4 top-1/2 -translate-y-1/2 w-10 h-10 bg-[#071508]/85 border border-[#C6A156]/40 text-[#DFC07C] hover:bg-[#DFC07C] hover:text-[#071508] flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <ChevronRight className="w-5 h-5" />
                    </button>
                  </>
                )}
              </div>

              <div className="px-5 py-3.5 border-t border-[#C6A156]/25 flex items-center justify-between gap-4 text-xs text-[#D8D3C6]">
                <span>{lightboxItem.caption}</span>
                <span className="tabular-nums text-[#DFC07C] shrink-0">
                  {activeLightboxIndex + 1} / {visibleItems.length}
                </span>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Sharp Gallery Upload & Replacement Studio Modal */}
      <GalleryUploadModal
        isOpen={isUploadOpen}
        replaceTarget={replaceTarget}
        hasStockItems={hasStockItems}
        mediaSettings={mediaSettings}
        adminToken={adminToken}
        authMode={authMode}
        serverCloudinary={serverCloudinary}
        onAuthenticateAdmin={onAuthenticateAdmin}
        onUpdateMediaSettings={onUpdateMediaSettings}
        onClose={() => {
          setIsUploadOpen(false);
          setReplaceTarget(null);
        }}
        onSave={handleSaveUploads}
      />
    </section>
  );
}
