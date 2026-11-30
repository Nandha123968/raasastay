import { ChangeEvent, DragEvent, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, Cloud, ImagePlus, Trash2, Upload, X } from 'lucide-react';
import { CloudinaryMediaSettings } from '../types/cms';
import { GalleryCategory, GalleryItem, StayCategory } from '../types/stay';
import { formatFilenameToTitle, validateGalleryDrafts } from '../utils/booking';
import {
  getEffectiveCloudinaryConfig,
  isCloudinaryConfigured,
  isCloudinaryUrl,
  ServerCloudinaryStatus,
  uploadImageWithCloudinary,
} from '../utils/cloudinary';
import { useBodyScrollLock } from '../utils/scrollLock';

type HouseOption = Exclude<StayCategory, 'All'>;
type CategoryOption = Exclude<GalleryCategory, 'All'>;

interface StagedGalleryDraft {
  id: string;
  title: string;
  caption: string;
  house: HouseOption;
  location: string;
  category: CategoryOption;
  imageUrl: string;
  span: 'wide' | 'standard';
  storageSource?: 'cloudinary' | 'local';
}

interface GalleryUploadModalProps {
  isOpen: boolean;
  replaceTarget: GalleryItem | null;
  hasStockItems: boolean;
  mediaSettings?: CloudinaryMediaSettings;
  adminToken?: string | null;
  authMode?: 'env' | 'claimed' | 'unclaimed';
  serverCloudinary?: ServerCloudinaryStatus;
  onAuthenticateAdmin?: (token: string, nextMode?: 'env' | 'claimed' | 'unclaimed') => void;
  onUpdateMediaSettings?: (next: CloudinaryMediaSettings) => void;
  onClose: () => void;
  onSave: (uploads: GalleryItem[], options: { replaceStock: boolean; replaceTargetId?: string | null }) => void;
}

const DEFAULT_LOCATIONS: Record<HouseOption, string> = {
  'Hasiru Farm Stay': 'Kanakapura Green Belt',
  'Zest 43': 'Indiranagar 100ft Belt',
};

export function GalleryUploadModal({
  isOpen,
  replaceTarget,
  hasStockItems,
  mediaSettings,
  adminToken,
  authMode = 'claimed',
  serverCloudinary,
  onAuthenticateAdmin,
  onUpdateMediaSettings,
  onClose,
  onSave,
}: GalleryUploadModalProps) {
  useBodyScrollLock(isOpen);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [drafts, setDrafts] = useState<StagedGalleryDraft[]>([]);
  const [defaultHouse, setDefaultHouse] = useState<HouseOption>('Hasiru Farm Stay');
  const [replaceStock, setReplaceStock] = useState<boolean>(true);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [uploadProgress, setUploadProgress] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [warningMessage, setWarningMessage] = useState<string | null>(null);

  const effectiveMedia = getEffectiveCloudinaryConfig(mediaSettings);
  const signedUploadActive = Boolean(serverCloudinary?.signedReady && adminToken);
  const unsignedUploadActive = isCloudinaryConfigured(effectiveMedia);
  const cloudinaryReady = signedUploadActive || unsignedUploadActive;
  const needsAdminSignInForSigned = Boolean(serverCloudinary?.signedReady && !adminToken);

  const [inlineCloudName, setInlineCloudName] = useState(effectiveMedia.cloudName);
  const [inlinePreset, setInlinePreset] = useState(effectiveMedia.uploadPreset);
  const [showPresetForm, setShowPresetForm] = useState(false);
  const [unlockPasscode, setUnlockPasscode] = useState('');
  const [unlockBusy, setUnlockBusy] = useState(false);
  const [unlockError, setUnlockError] = useState<string | null>(null);

  useEffect(() => {
    setInlineCloudName(effectiveMedia.cloudName);
    setInlinePreset(effectiveMedia.uploadPreset);
  }, [effectiveMedia.cloudName, effectiveMedia.uploadPreset]);

  useEffect(() => {
    if (!isOpen) return;
    setDrafts([]);
    setErrorMessage(null);
    setWarningMessage(null);
    setUploadProgress(null);
    setIsDragging(false);
    setShowPresetForm(false);
    setUnlockPasscode('');
    setUnlockError(null);
    setDefaultHouse(replaceTarget?.house ?? 'Hasiru Farm Stay');
    setReplaceStock(replaceTarget ? false : true);
  }, [isOpen, replaceTarget]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const handleSaveInlineCloudinary = () => {
    if (!onUpdateMediaSettings) return;
    onUpdateMediaSettings({
      ...effectiveMedia,
      cloudName: inlineCloudName.trim() || 'bixpkcvs',
      uploadPreset: inlinePreset.trim(),
    });
    setShowPresetForm(false);
    setWarningMessage(null);
  };

  const handleUnlockSignedUploads = async () => {
    if (!onAuthenticateAdmin || !unlockPasscode.trim()) return;
    setUnlockBusy(true);
    setUnlockError(null);
    try {
      const endpoint = authMode === 'unclaimed' ? '/api/admin/claim' : '/api/admin/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: unlockPasscode.trim() }),
      });
      const data = (await res.json().catch(() => null)) as {
        token?: string;
        mode?: 'env' | 'claimed' | 'unclaimed';
        error?: string;
      } | null;
      if (!res.ok || !data?.token) {
        setUnlockError(data?.error || 'Could not verify passcode.');
        return;
      }
      onAuthenticateAdmin(data.token, data.mode ?? 'claimed');
      setUnlockPasscode('');
      setShowPresetForm(false);
      setWarningMessage(null);
    } catch {
      setUnlockError('Unable to reach server authentication.');
    } finally {
      setUnlockBusy(false);
    }
  };

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setErrorMessage(null);
    setWarningMessage(null);
    setIsProcessing(true);

    const files = Array.from(fileList);
    const nextDrafts: StagedGalleryDraft[] = [];
    const errors: string[] = [];
    let usedLocalFallback = false;

    for (let i = 0; i < files.length; i += 1) {
      const file = files[i];
      setUploadProgress(
        cloudinaryReady
          ? `Uploading ${i + 1} of ${files.length} to Cloudinary CDN...`
          : `Processing ${i + 1} of ${files.length}...`
      );
      try {
        const result = await uploadImageWithCloudinary(file, {
          media: effectiveMedia,
          subfolder: 'gallery',
          maxDimension: 1920,
          fallbackToLocal: true,
          authToken: adminToken,
        });
        if (result.source === 'local') {
          usedLocalFallback = true;
        }
        const houseForItem: HouseOption = replaceTarget?.house ?? defaultHouse;
        const categoryForItem: CategoryOption =
          replaceTarget?.category ?? houseForItem;
        const fallbackTitle = replaceTarget
          ? replaceTarget.title
          : formatFilenameToTitle(file.name);

        nextDrafts.push({
          id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 7)}-${i}`,
          title: fallbackTitle,
          caption:
            replaceTarget?.caption ??
            `Architectural photography from ${houseForItem} in Bengaluru.`,
          house: houseForItem,
          location: replaceTarget?.location ?? DEFAULT_LOCATIONS[houseForItem],
          category: categoryForItem,
          imageUrl: result.url,
          span:
            replaceTarget?.span === 'wide'
              ? 'wide'
              : i === 0 && !replaceTarget
              ? 'wide'
              : 'standard',
          storageSource: result.source,
        });
      } catch (err) {
        errors.push(err instanceof Error ? err.message : `Could not upload ${file.name}.`);
      }
    }

    setIsProcessing(false);
    setUploadProgress(null);
    if (nextDrafts.length > 0) {
      setDrafts((prev) => (replaceTarget ? [nextDrafts[0]] : [...prev, ...nextDrafts]));
    }
    if (usedLocalFallback) {
      setWarningMessage(
        needsAdminSignInForSigned
          ? 'Sign in with your Admin passcode above to upload directly to Cloudinary CDN (bixpkcvs).'
          : 'Cloudinary signed secrets or an Unsigned Upload Preset are not active yet, so these photos were compressed locally.'
      );
    }
    if (errors.length > 0) {
      setErrorMessage(errors[0]);
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    void handleFilesSelected(e.target.files);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    void handleFilesSelected(e.dataTransfer.files);
  };

  const updateDraft = (id: string, patch: Partial<StagedGalleryDraft>) => {
    setDrafts((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const updated = { ...item, ...patch };
        if (patch.house && patch.house !== item.house) {
          if (item.location === DEFAULT_LOCATIONS[item.house]) {
            updated.location = DEFAULT_LOCATIONS[patch.house];
          }
          if (item.category === item.house) {
            updated.category = patch.house;
          }
        }
        return updated;
      })
    );
  };

  const removeStagedDraft = (id: string) => {
    setDrafts((prev) => prev.filter((item) => item.id !== id));
    setErrorMessage(null);
  };

  const handleConfirmSave = () => {
    const validation = validateGalleryDrafts(drafts);
    if (!validation.valid) {
      setErrorMessage(validation.error ?? 'Please review the staged photos.');
      return;
    }

    const readyItems: GalleryItem[] = drafts.map((draft) => ({
      id: draft.id,
      title: draft.title.trim(),
      caption: draft.caption.trim() || `${draft.house} · ${draft.location}`,
      house: draft.house,
      location: draft.location.trim() || DEFAULT_LOCATIONS[draft.house],
      category: draft.category,
      imageUrl: draft.imageUrl,
      span: draft.span,
      isCustom: true,
    }));

    onSave(readyItems, {
      replaceStock: replaceTarget ? false : replaceStock,
      replaceTargetId: replaceTarget?.id ?? null,
    });
    onClose();
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={replaceTarget ? `Replace photo for ${replaceTarget.title}` : 'Upload Gallery Photos'}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/80 backdrop-blur-xs"
          />

          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.98 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 w-full max-w-3xl max-h-[90vh] flex flex-col bg-[#071508] text-[#FAF8F4] border border-[#C6A156]/45 rounded-none overflow-hidden"
          >
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-[#C6A156]/25">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#DFC07C] mb-1">
                  Chapter 05 · Curate Gallery
                </p>
                <h3 className="font-display text-2xl sm:text-3xl font-semibold text-[#FAF8F4]">
                  {replaceTarget ? `Replace "${replaceTarget.title}"` : 'Upload Property Photos'}
                </h3>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close gallery uploader"
                className="w-9 h-9 border border-[#C6A156]/40 text-[#DFC07C] hover:bg-[#DFC07C] hover:text-[#071508] flex items-center justify-center transition-colors cursor-pointer shrink-0 rounded-none"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
              {!replaceTarget && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#FAF8F4]/10">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#DFC07C]">
                      Default House for New Uploads
                    </p>
                    <p className="text-xs text-[#D8D3C6] mt-0.5">
                      Each photo can also be tagged individually below.
                    </p>
                  </div>

                  <div className="inline-flex border border-[#C6A156]/35 bg-[#050E06] p-1 self-start">
                    {(['Hasiru Farm Stay', 'Zest 43'] as HouseOption[]).map((house) => {
                      const active = defaultHouse === house;
                      return (
                        <button
                          key={house}
                          type="button"
                          onClick={() => setDefaultHouse(house)}
                          className={`px-3.5 py-1.5 text-xs font-semibold uppercase tracking-[0.1em] transition-colors cursor-pointer whitespace-nowrap rounded-none ${
                            active
                              ? 'bg-[#DFC07C] text-[#071508]'
                              : 'text-[#D8D3C6] hover:text-[#DFC07C]'
                          }`}
                        >
                          {house}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Cloudinary CDN Connection Banner */}
              <div className="border border-[#C6A156]/30 bg-[#050E06] p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Cloud className="w-4 h-4 text-[#DFC07C] shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#FAF8F4] truncate">
                        {signedUploadActive
                          ? `Cloudinary CDN Ready (Signed) · Cloud "${serverCloudinary?.cloudName || effectiveMedia.cloudName}"`
                          : unsignedUploadActive
                          ? `Cloudinary CDN Ready · Cloud "${effectiveMedia.cloudName}"`
                          : needsAdminSignInForSigned
                          ? `Cloudinary Signed Upload Ready ("${serverCloudinary?.cloudName}") · Unlock Admin`
                          : `Cloudinary Cloud "${effectiveMedia.cloudName}" · Setup Needed`}
                      </p>
                      <p className="text-[11px] text-[#B8B3A6]">
                        {cloudinaryReady
                          ? `Uploads go straight to Cloudinary (${effectiveMedia.folder}/gallery) with auto WebP/AVIF delivery.`
                          : needsAdminSignInForSigned
                          ? 'Unlock your admin session to sign uploads directly to Cloudinary without an unsigned preset.'
                          : 'Set server Cloudinary Secrets or enter an Unsigned Upload Preset for CDN hosting.'}
                      </p>
                    </div>
                  </div>
                  {(onUpdateMediaSettings || needsAdminSignInForSigned) && (
                    <button
                      type="button"
                      onClick={() => setShowPresetForm((prev) => !prev)}
                      className="px-3 py-1.5 border border-[#C6A156]/40 text-[#DFC07C] hover:bg-[#DFC07C] hover:text-[#071508] text-[11px] font-semibold uppercase tracking-[0.1em] transition-colors cursor-pointer shrink-0"
                    >
                      {showPresetForm
                        ? 'Hide'
                        : needsAdminSignInForSigned
                        ? 'Unlock Signing'
                        : cloudinaryReady
                        ? 'Edit Cloudinary'
                        : 'Connect Preset'}
                    </button>
                  )}
                </div>

                {showPresetForm && needsAdminSignInForSigned && onAuthenticateAdmin && (
                  <div className="pt-3 border-t border-[#FAF8F4]/10 space-y-2">
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                      <div className="sm:col-span-8">
                        <label className="block text-[10px] font-semibold uppercase tracking-[0.12em] text-[#D8D3C6] mb-1">
                          {authMode === 'unclaimed'
                            ? 'Create Admin Passcode (Min 6 Chars)'
                            : 'Administrator Passcode'}
                        </label>
                        <input
                          type="password"
                          value={unlockPasscode}
                          onChange={(e) => setUnlockPasscode(e.target.value)}
                          placeholder="Enter admin passcode"
                          className="w-full px-2.5 py-1.5 bg-[#0A1A0C] border border-[#C6A156]/30 text-xs text-[#FAF8F4] focus:outline-none focus:border-[#DFC07C]"
                        />
                      </div>
                      <div className="sm:col-span-4">
                        <button
                          type="button"
                          disabled={unlockBusy}
                          onClick={() => void handleUnlockSignedUploads()}
                          className="w-full py-1.5 px-3 bg-[#DFC07C] hover:bg-[#EAD092] disabled:opacity-50 text-[#071508] text-[11px] font-semibold uppercase tracking-[0.1em] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>{unlockBusy ? 'Verifying...' : 'Unlock Signing'}</span>
                        </button>
                      </div>
                    </div>
                    {unlockError && (
                      <p className="text-[11px] text-[#FAD9D0]">{unlockError}</p>
                    )}
                  </div>
                )}

                {showPresetForm && !needsAdminSignInForSigned && onUpdateMediaSettings && (
                  <div className="pt-3 border-t border-[#FAF8F4]/10 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                    <div className="sm:col-span-4">
                      <label className="block text-[10px] font-semibold uppercase tracking-[0.12em] text-[#D8D3C6] mb-1">
                        Cloud Name
                      </label>
                      <input
                        type="text"
                        value={inlineCloudName}
                        onChange={(e) => setInlineCloudName(e.target.value)}
                        placeholder="bixpkcvs"
                        className="w-full px-2.5 py-1.5 bg-[#0A1A0C] border border-[#C6A156]/30 text-xs text-[#FAF8F4] focus:outline-none focus:border-[#DFC07C]"
                      />
                    </div>
                    <div className="sm:col-span-5">
                      <label className="block text-[10px] font-semibold uppercase tracking-[0.12em] text-[#D8D3C6] mb-1">
                        Unsigned Upload Preset
                      </label>
                      <input
                        type="text"
                        value={inlinePreset}
                        onChange={(e) => setInlinePreset(e.target.value)}
                        placeholder="e.g. raasa_unsigned"
                        className="w-full px-2.5 py-1.5 bg-[#0A1A0C] border border-[#C6A156]/30 text-xs text-[#FAF8F4] focus:outline-none focus:border-[#DFC07C]"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <button
                        type="button"
                        onClick={handleSaveInlineCloudinary}
                        className="w-full py-1.5 px-3 bg-[#DFC07C] hover:bg-[#EAD092] text-[#071508] text-[11px] font-semibold uppercase tracking-[0.1em] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Save Preset</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* File Dropzone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                className={`border border-dashed p-5 text-center transition-colors rounded-none ${
                  isDragging
                    ? 'border-[#DFC07C] bg-[#0D2610]'
                    : 'border-[#C6A156]/45 bg-[#050E06]/70'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  multiple={!replaceTarget}
                  onChange={handleInputChange}
                  aria-label="Select gallery image files"
                  className="sr-only"
                />

                <div className="flex flex-col items-center gap-2">
                  <div className="w-9 h-9 border border-[#C6A156]/40 bg-[#0A1A0C] text-[#DFC07C] flex items-center justify-center">
                    <ImagePlus className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="font-display text-lg sm:text-xl font-semibold text-[#FAF8F4]">
                      {isProcessing
                        ? uploadProgress || 'Uploading photos...'
                        : replaceTarget
                        ? 'Drop a replacement photograph here'
                        : 'Drag & drop Hasiru Farm Stay or Zest 43 photos'}
                    </p>
                    <p className="text-xs text-[#D8D3C6] mt-0.5">
                      {cloudinaryReady
                        ? 'Uploads directly to Cloudinary CDN with f_auto & q_auto fast delivery'
                        : 'Supports JPG, PNG, and WebP · Resized cleanly up to 1920px'}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={isProcessing}
                    onClick={() => fileInputRef.current?.click()}
                    className="mt-1 px-4 py-2 bg-[#DFC07C] hover:bg-[#EAD092] disabled:opacity-50 text-[#071508] text-xs font-semibold uppercase tracking-[0.14em] inline-flex items-center gap-2 transition-colors cursor-pointer rounded-none"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{drafts.length > 0 ? 'Add More Photos' : 'Browse Photos'}</span>
                  </button>
                </div>
              </div>

              {warningMessage && (
                <div className="px-4 py-3 border border-[#DFC07C]/50 bg-[#1B1A0E] text-[#F5E6BE] text-xs">
                  {warningMessage}
                </div>
              )}

              {errorMessage && (
                <div
                  role="alert"
                  className="px-4 py-3 border border-[#E07A5F]/60 bg-[#2C130E] text-[#FAD9D0] text-xs"
                >
                  {errorMessage}
                </div>
              )}

              {/* Staged Photos List */}
              {drafts.length > 0 && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#DFC07C]">
                      Staged Photos ({drafts.length})
                    </p>
                  </div>

                  {drafts.map((draft, idx) => {
                    const hostedOnCloudinary =
                      draft.storageSource === 'cloudinary' || isCloudinaryUrl(draft.imageUrl);
                    return (
                    <div
                      key={draft.id}
                      className="grid grid-cols-1 sm:grid-cols-12 gap-4 p-4 border border-[#C6A156]/25 bg-[#0A1A0C]"
                    >
                      <div className="sm:col-span-4 relative aspect-[4/3] bg-[#050E06] border border-[#C6A156]/20 overflow-hidden">
                        <img
                          src={draft.imageUrl}
                          alt={draft.title || `Uploaded preview ${idx + 1}`}
                          className="w-full h-full object-cover"
                        />
                        <span
                          className={`absolute bottom-2 left-2 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] ${
                            hostedOnCloudinary
                              ? 'bg-[#071508]/90 text-[#DFC07C] border border-[#DFC07C]/40'
                              : 'bg-[#2C130E]/90 text-[#FAD9D0] border border-[#E07A5F]/40'
                          }`}
                        >
                          {hostedOnCloudinary ? 'Cloudinary CDN' : 'Local Fallback'}
                        </span>
                        <button
                          type="button"
                          onClick={() => removeStagedDraft(draft.id)}
                          aria-label={`Remove staged photo ${draft.title}`}
                          className="absolute top-2 right-2 w-8 h-8 bg-[#071508]/90 border border-[#C6A156]/40 text-[#DFC07C] hover:bg-[#DFC07C] hover:text-[#071508] flex items-center justify-center transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="sm:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="sm:col-span-2">
                          <label
                            htmlFor={`title-${draft.id}`}
                            className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#D8D3C6] mb-1"
                          >
                            Photo Title
                          </label>
                          <input
                            id={`title-${draft.id}`}
                            type="text"
                            value={draft.title}
                            onChange={(e) => updateDraft(draft.id, { title: e.target.value })}
                            placeholder="e.g., Mango Orchard Pool Deck"
                            className="w-full px-3 py-2 bg-[#050E06] border border-[#C6A156]/30 text-sm text-[#FAF8F4] focus:outline-none focus:border-[#DFC07C] rounded-none"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor={`house-${draft.id}`}
                            className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#D8D3C6] mb-1"
                          >
                            House
                          </label>
                          <select
                            id={`house-${draft.id}`}
                            value={draft.house}
                            onChange={(e) =>
                              updateDraft(draft.id, { house: e.target.value as HouseOption })
                            }
                            className="w-full px-3 py-2 bg-[#050E06] border border-[#C6A156]/30 text-sm text-[#FAF8F4] focus:outline-none focus:border-[#DFC07C] rounded-none"
                          >
                            <option value="Hasiru Farm Stay">Hasiru Farm Stay</option>
                            <option value="Zest 43">Zest 43</option>
                          </select>
                        </div>

                        <div>
                          <label
                            htmlFor={`category-${draft.id}`}
                            className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#D8D3C6] mb-1"
                          >
                            Gallery Tab
                          </label>
                          <select
                            id={`category-${draft.id}`}
                            value={draft.category}
                            onChange={(e) =>
                              updateDraft(draft.id, { category: e.target.value as CategoryOption })
                            }
                            className="w-full px-3 py-2 bg-[#050E06] border border-[#C6A156]/30 text-sm text-[#FAF8F4] focus:outline-none focus:border-[#DFC07C] rounded-none"
                          >
                            <option value="Hasiru Farm Stay">Hasiru Farm Stay</option>
                            <option value="Zest 43">Zest 43</option>
                            <option value="Architecture & Pools">Architecture &amp; Pools</option>
                          </select>
                        </div>

                        <div>
                          <label
                            htmlFor={`location-${draft.id}`}
                            className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#D8D3C6] mb-1"
                          >
                            Bengaluru Location
                          </label>
                          <input
                            id={`location-${draft.id}`}
                            type="text"
                            value={draft.location}
                            onChange={(e) => updateDraft(draft.id, { location: e.target.value })}
                            placeholder="e.g., Kanakapura Green Belt"
                            className="w-full px-3 py-2 bg-[#050E06] border border-[#C6A156]/30 text-sm text-[#FAF8F4] focus:outline-none focus:border-[#DFC07C] rounded-none"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor={`span-${draft.id}`}
                            className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#D8D3C6] mb-1"
                          >
                            Layout Width
                          </label>
                          <select
                            id={`span-${draft.id}`}
                            value={draft.span}
                            onChange={(e) =>
                              updateDraft(draft.id, {
                                span: e.target.value as 'wide' | 'standard',
                              })
                            }
                            className="w-full px-3 py-2 bg-[#050E06] border border-[#C6A156]/30 text-sm text-[#FAF8F4] focus:outline-none focus:border-[#DFC07C] rounded-none"
                          >
                            <option value="wide">Wide Feature (7 Columns)</option>
                            <option value="standard">Standard Frame (5 Columns)</option>
                          </select>
                        </div>

                        <div className="sm:col-span-2">
                          <label
                            htmlFor={`caption-${draft.id}`}
                            className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#D8D3C6] mb-1"
                          >
                            Caption
                          </label>
                          <input
                            id={`caption-${draft.id}`}
                            type="text"
                            value={draft.caption}
                            onChange={(e) => updateDraft(draft.id, { caption: e.target.value })}
                            placeholder="Short description of the space and lighting"
                            className="w-full px-3 py-2 bg-[#050E06] border border-[#C6A156]/30 text-sm text-[#FAF8F4] focus:outline-none focus:border-[#DFC07C] rounded-none"
                          />
                        </div>
                      </div>
                    </div>
                  );
                  })}
                </div>
              )}

              {/* Stock Replacement Option */}
              {!replaceTarget && hasStockItems && (
                <label className="flex items-start gap-3 p-4 border border-[#C6A156]/30 bg-[#050E06] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={replaceStock}
                    onChange={(e) => setReplaceStock(e.target.checked)}
                    className="mt-0.5 w-4 h-4 accent-[#DFC07C] cursor-pointer"
                  />
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#FAF8F4]">
                      Replace stock gallery photos with my uploaded photos
                    </p>
                    <p className="text-xs text-[#D8D3C6] mt-0.5">
                      Removes the placeholder stock photos once you save, keeping only your real Raasa Stays images.
                    </p>
                  </div>
                </label>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-4 border-t border-[#C6A156]/25 bg-[#050E06] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-xs text-[#A8A397]">
                Saved in this browser across reloads · You can restore default photos anytime.
              </p>

              <div className="flex items-center gap-3 self-end sm:self-auto">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2.5 border border-[#C6A156]/40 text-xs font-semibold uppercase tracking-[0.14em] text-[#FAF8F4] hover:border-[#DFC07C] hover:text-[#DFC07C] transition-colors cursor-pointer rounded-none"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={handleConfirmSave}
                  className="px-5 py-2.5 bg-[#DFC07C] hover:bg-[#EAD092] disabled:opacity-50 text-[#071508] text-xs font-semibold uppercase tracking-[0.14em] transition-colors cursor-pointer whitespace-nowrap rounded-none"
                >
                  {replaceTarget
                    ? 'Save Replacement'
                    : `Save to Gallery (${drafts.length})`}
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
