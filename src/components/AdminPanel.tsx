import { ChangeEvent, FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  CalendarCheck,
  Check,
  Cloud,
  Copy,
  Database,
  Download,
  ExternalLink,
  Film,
  Globe,
  Home,
  Image as ImageIcon,
  LayoutDashboard,
  Lock,
  LogOut,
  Mail,
  Menu,
  MessageSquareQuote,
  Plug,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  Sparkles,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { INITIAL_CMS_STATE, PLUGIN_LIBRARY_TEMPLATES } from '../data/cmsDefaults';
import { HASIRU_LOGO_URL } from '../data/stays';
import { sanitizeUiAuthError } from '../lib/authErrors';
import { isStaticFallbackResponse } from '../lib/localGuestFallback';
import {
  AdminTabId,
  CmsPlugin,
  PluginCategory,
  SiteCmsState,
} from '../types/cms';
import {
  AddOnOption,
  GalleryCategory,
  GalleryItem,
  GovIdStatus,
  GuestAccount,
  GuestRole,
  GuestTestimonial,
  Reservation,
  ReservationStatus,
  Stay,
  StayCategory,
} from '../types/stay';
import { formatINR } from '../utils/booking';
import {
  addCustomPluginToList,
  buildCmsBackupBundle,
  deleteAddOnFromList,
  deleteStayFromList,
  deleteTestimonialFromList,
  parseCmsBackupJson,
  removeCustomPluginFromList,
  togglePluginInList,
  updatePluginSettingsInList,
  upsertAddOnInList,
  upsertStayInList,
  upsertTestimonialInList,
} from '../utils/cmsStore';
import {
  getEffectiveCloudinaryConfig,
  isCloudinaryConfigured,
  isCloudinaryUrl,
  ServerCloudinaryStatus,
  testCloudinaryConnection,
  uploadImageWithCloudinary,
  uploadVideoWithCloudinary,
} from '../utils/cloudinary';
import {
  downloadReservationVoucherPdf,
  resendReservationEmailOnServer,
} from '../lib/guestApi';
import {
  ServerSupabaseStatus,
  testSupabaseConnection,
} from '../lib/supabaseApi';
import supabaseSchemaSql from '../../supabase/schema.sql?raw';
import { GoogleLogo } from './GoogleLogo';
import { ResilientImage } from './ResilientImage';

interface AdminPanelProps {
  cms: SiteCmsState;
  initialTab?: AdminTabId;
  galleryItems: GalleryItem[];
  reservations: Reservation[];
  guestsDirectory?: GuestAccount[];
  isAuthenticated: boolean;
  adminToken?: string | null;
  authMode?: 'env' | 'claimed' | 'unclaimed';
  googleUserEmail?: string | null;
  isFirebaseAdmin?: boolean;
  serverCloudinary?: ServerCloudinaryStatus;
  serverSupabase?: ServerSupabaseStatus;
  onAuthenticate: (token: string, nextMode?: 'env' | 'claimed' | 'unclaimed') => void;
  onGoogleSignIn?: () => Promise<void>;
  onGoogleSignOut?: () => Promise<void>;
  onPushToSupabase?: () => Promise<{ ok: boolean; message: string }>;
  onPullFromSupabase?: () => Promise<{ ok: boolean; message: string }>;
  onRefreshDirectory?: () => Promise<void>;
  onUpdateGuestRecord?: (
    guestId: string,
    patch: { role?: GuestRole; govIdStatus?: GovIdStatus; whatsappNumber?: string }
  ) => Promise<boolean>;
  onUpdateReservationRecord?: (
    reservationId: string,
    patch: { status?: ReservationStatus; paymentTxnId?: string }
  ) => Promise<boolean>;
  onLockSession?: () => void;
  onUpdateCms: (next: SiteCmsState | ((prev: SiteCmsState) => SiteCmsState)) => void;
  onResetCms: () => void;
  onAddGalleryItems: (items: GalleryItem[]) => void;
  onUpdateGalleryItem: (item: GalleryItem) => void;
  onRemoveGalleryItem: (id: string) => void;
  onRestoreGalleryDefaults: () => void;
  onCancelReservation: (id: string) => void;
  onExitToSite: () => void;
}

const ADMIN_NAV: { id: AdminTabId; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'hero-cinema', label: 'Hero & Cinema', icon: Film },
  { id: 'flagships', label: 'Flagship Houses', icon: Home },
  { id: 'stays', label: 'Residences & Rates', icon: Building2 },
  { id: 'gallery', label: 'Gallery Media', icon: ImageIcon },
  { id: 'about', label: 'About & Pillars', icon: Sparkles },
  { id: 'reviews', label: 'Guest Reviews', icon: MessageSquareQuote },
  { id: 'reservations', label: 'Guests & Bookings', icon: CalendarCheck },
  { id: 'seo', label: 'SEO & Metadata', icon: Globe },
  { id: 'plugins', label: 'Plugins', icon: Plug },
  { id: 'settings', label: 'Settings & Backup', icon: Settings },
];

const PLUGIN_CATEGORIES: ('All' | PluginCategory)[] = [
  'All',
  'Concierge',
  'Marketing',
  'SEO & Analytics',
  'Site Control',
  'Custom Block',
];

const INPUT_CLASS =
  'w-full px-3 py-2 text-sm border border-[#CFC5B1] rounded-none bg-white text-[#0D1E10] focus:outline-none focus:border-[#0B1E0A]';
const LABEL_CLASS =
  'block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#5C5850] mb-1.5';

function createEmptyStay(): Stay {
  return {
    id: `stay-${Date.now()}`,
    title: '',
    location: 'Indiranagar, Bengaluru',
    region: 'Central Bengaluru',
    category: 'Zest 43',
    architect: 'Raasa Design Studio',
    nightlyRateINR: 25000,
    rating: 4.95,
    reviewCount: 1,
    maxGuests: 4,
    bedrooms: 2,
    bathrooms: 2,
    areaSqFt: 2800,
    tagline: '',
    description: '',
    images: [
      {
        url: '/src/assets/images/villa_interior_living_1795799950206.jpg',
        caption: 'Primary architectural residence view',
      },
      {
        url: '/src/assets/images/villa_interior_suite_1795799950301.jpg',
        caption: 'Guest suite interior',
      },
      {
        url: '/src/assets/images/villa_alibaug_pavilion_1795799949493.jpg',
        caption: 'Courtyard and pool terrace',
      },
    ],
    amenities: ['Private concierge', 'Breakfast included', 'High-speed Wi-Fi'],
    host: {
      name: 'Raasa Estate Hosts',
      role: 'Bengaluru Stewards',
      sinceYear: 2024,
      responseTime: 'Within 15 mins',
    },
    coordinates: {
      xPercent: 52,
      yPercent: 50,
      regionLabel: 'Bengaluru',
    },
  };
}

function createEmptyReview(): GuestTestimonial {
  return {
    id: `rev-${Date.now()}`,
    guestName: '',
    guestRole: 'Guest',
    city: 'Bengaluru',
    house: 'Hasiru Farm Stay',
    residenceTitle: 'Hasiru Main Timber Pavilion',
    stayDate: 'November 2026',
    rating: 5,
    headline: '',
    quote: '',
  };
}

export function AdminPanel({
  cms,
  initialTab = 'dashboard',
  galleryItems,
  reservations,
  guestsDirectory = [],
  isAuthenticated,
  adminToken = null,
  authMode = 'unclaimed',
  googleUserEmail = null,
  isFirebaseAdmin = false,
  serverCloudinary,
  serverSupabase,
  onAuthenticate,
  onGoogleSignIn,
  onGoogleSignOut,
  onPushToSupabase,
  onPullFromSupabase,
  onRefreshDirectory,
  onUpdateGuestRecord,
  onUpdateReservationRecord,
  onLockSession,
  onUpdateCms,
  onResetCms,
  onAddGalleryItems,
  onUpdateGalleryItem,
  onRemoveGalleryItem,
  onRestoreGalleryDefaults,
  onCancelReservation,
  onExitToSite,
}: AdminPanelProps) {
  const [activeTab, setActiveTab] = useState<AdminTabId>(initialTab);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [guestSearch, setGuestSearch] = useState('');
  const [refreshingDirectory, setRefreshingDirectory] = useState(false);
  const [txnDrafts, setTxnDrafts] = useState<Record<string, string>>({});
  const [savingCrmId, setSavingCrmId] = useState<string | null>(null);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  // Server-backed Passcode login / first-run claim state
  const [passcodeInput, setPasscodeInput] = useState('');
  const [passcodeConfirm, setPasscodeConfirm] = useState('');
  const [passcodeBusy, setPasscodeBusy] = useState(false);
  const [passcodeError, setPasscodeError] = useState('');
  const [googleBusy, setGoogleBusy] = useState(false);
  const [googleError, setGoogleError] = useState('');
  const [newAdminPasscode, setNewAdminPasscode] = useState('');
  const [passcodeUpdateMsg, setPasscodeUpdateMsg] = useState<string | null>(null);

  // Status & confirmation helpers (no window.alert/confirm)
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [confirmResetAll, setConfirmResetAll] = useState(false);

  // Residences & Add-ons CRUD editor state
  const [editingStay, setEditingStay] = useState<Stay | null>(null);
  const [newAddOnDraft, setNewAddOnDraft] = useState<{
    title: string;
    description: string;
    priceINR: number;
    billing: AddOnOption['billing'];
  }>({
    title: '',
    description: '',
    priceINR: 3500,
    billing: 'per-stay',
  });
  const [showAddOnForm, setShowAddOnForm] = useState(false);

  // Reviews CRUD editor state
  const [editingReview, setEditingReview] = useState<GuestTestimonial | null>(null);

  // Plugin filter, search, inline config, & custom plugin creator
  const [pluginFilter, setPluginFilter] = useState<'All' | PluginCategory>('All');
  const [pluginSearch, setPluginSearch] = useState('');
  const [expandedPluginId, setExpandedPluginId] = useState<string | null>(null);
  const [showAddPluginForm, setShowAddPluginForm] = useState(false);
  const [showPluginLibrary, setShowPluginLibrary] = useState(false);
  const [newPluginDraft, setNewPluginDraft] = useState({
    name: '',
    category: 'Custom Block' as PluginCategory,
    description: '',
    kicker: '',
    heading: '',
    body: '',
    ctaLabel: 'Explore Residences',
    targetSection: 'collections',
    placement: 'above-footer',
  });

  // Upload input refs
  const galleryFileRef = useRef<HTMLInputElement>(null);
  const backupFileRef = useRef<HTMLInputElement>(null);
  const heroBgFileRef = useRef<HTMLInputElement>(null);
  const cinemaPosterFileRef = useRef<HTMLInputElement>(null);
  const cinemaVideoFileRef = useRef<HTMLInputElement>(null);
  const stayCoverFileRef = useRef<HTMLInputElement>(null);
  const brandLogoFileRef = useRef<HTMLInputElement>(null);
  const ogImageFileRef = useRef<HTMLInputElement>(null);
  const flagshipFileRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const [galleryBusy, setGalleryBusy] = useState(false);
  const [uploadingSlot, setUploadingSlot] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [cloudinaryTestStatus, setCloudinaryTestStatus] = useState<{
    testing: boolean;
    ok?: boolean;
    message?: string;
  }>({ testing: false });
  const [supabaseActionStatus, setSupabaseActionStatus] = useState<{
    busy: boolean;
    ok?: boolean;
    message?: string;
  }>({ busy: false });
  const [showSupabaseSql, setShowSupabaseSql] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);
  const [backupError, setBackupError] = useState<string | null>(null);

  const effectiveMedia = getEffectiveCloudinaryConfig(cms.media);
  const signedUploadActive = Boolean(serverCloudinary?.signedReady && adminToken);
  const unsignedUploadActive = isCloudinaryConfigured(effectiveMedia);
  const cloudinaryReady = signedUploadActive || unsignedUploadActive;

  const activePluginsCount = useMemo(
    () => cms.plugins.filter((p) => p.enabled).length,
    [cms.plugins]
  );

  const notifySaved = (message: string) => {
    setSaveNotice(message);
    window.setTimeout(() => {
      setSaveNotice((prev) => (prev === message ? null : prev));
    }, 2600);
  };

  const commitCms = (updater: (prev: SiteCmsState) => SiteCmsState, notice?: string) => {
    onUpdateCms((prev) => ({
      ...updater(prev),
      updatedAt: new Date().toISOString(),
    }));
    if (notice) notifySaved(notice);
  };

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = passcodeInput.trim();
    if (!trimmed) {
      setPasscodeError('Please enter an administrator passcode.');
      return;
    }

    if (authMode === 'unclaimed') {
      if (trimmed.length < 6) {
        setPasscodeError('Choose an administrator passcode with at least 6 characters.');
        return;
      }
      if (passcodeConfirm.trim() !== trimmed) {
        setPasscodeError('Passcodes do not match. Please re-enter to confirm.');
        return;
      }
    }

    setPasscodeBusy(true);
    setPasscodeError('');
    try {
      const endpoint = authMode === 'unclaimed' ? '/api/admin/claim' : '/api/admin/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: trimmed }),
      });
      if (isStaticFallbackResponse(res)) {
        setPasscodeError(
          'Server passcode login requires the Node backend server. On static hosting (like Netlify), please sign in with your authorized Google account above.'
        );
        return;
      }
      const data = (await res.json().catch(() => null)) as {
        token?: string;
        mode?: 'env' | 'claimed' | 'unclaimed';
        error?: string;
      } | null;

      if (!res.ok || !data?.token) {
        setPasscodeError(
          data?.error || 'Could not authenticate. Please verify your administrator passcode.'
        );
        return;
      }

      setPasscodeInput('');
      setPasscodeConfirm('');
      onAuthenticate(data.token, data.mode ?? 'claimed');
    } catch {
      setPasscodeError('Unable to reach server authentication. Please try again.');
    } finally {
      setPasscodeBusy(false);
    }
  };

  // Unauthenticated Passcode Gate (Server-Verified Login or First-Run Setup)
  if (!isAuthenticated) {
    const isClaimMode = authMode === 'unclaimed';
    return (
      <div className="min-h-screen bg-[#071508] text-[#FAF8F4] flex flex-col items-center justify-center p-5">
        <div className="w-full max-w-md bg-[#FAF8F4] text-[#0D1E10] border border-[#C6A156] p-7 sm:p-9">
          <div className="flex items-center justify-between gap-4 pb-5 mb-6 border-b border-[#DCD4C2]">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#8A6724]">
                Raasa CMS
              </p>
              <h1 className="font-display text-2xl font-semibold text-[#0D1E10]">
                {isClaimMode ? 'Setup Admin Passcode' : 'Admin Console Login'}
              </h1>
            </div>
            <Lock className="w-5 h-5 text-[#0B1E0A]" />
          </div>

          {onGoogleSignIn && (
            <div className="mb-5 space-y-2.5">
              <button
                type="button"
                disabled={passcodeBusy || googleBusy}
                onClick={async () => {
                  setGoogleBusy(true);
                  setGoogleError('');
                  setPasscodeError('');
                  try {
                    await onGoogleSignIn();
                  } catch (err) {
                    setGoogleError(sanitizeUiAuthError(err));
                  } finally {
                    setGoogleBusy(false);
                  }
                }}
                className="w-full py-3 px-4 bg-[#FFFFFF] border border-[#CFC5B1] hover:border-[#0B1E0A] hover:bg-[#F7F4EC] text-[#1F1F1F] text-sm font-medium flex items-center justify-center gap-3 shadow-xs transition-colors cursor-pointer disabled:opacity-50"
              >
                <GoogleLogo className="w-[18px] h-[18px] shrink-0" />
                <span>{googleBusy ? 'Connecting to Google...' : 'Sign in with Google'}</span>
              </button>
              {googleError && (
                <p
                  role="alert"
                  className="text-xs font-medium text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] px-3 py-2 leading-relaxed"
                >
                  {googleError}
                </p>
              )}
              {googleUserEmail && !isFirebaseAdmin && (
                <div
                  role="alert"
                  className="flex items-center justify-between gap-2 text-xs font-medium text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] px-3 py-2"
                >
                  <span>Wrong email ID</span>
                  {onGoogleSignOut && (
                    <button
                      type="button"
                      onClick={async () => {
                        setGoogleError('');
                        await onGoogleSignOut();
                      }}
                      className="underline font-semibold shrink-0 cursor-pointer"
                    >
                      Switch
                    </button>
                  )}
                </div>
              )}
              <div className="flex items-center gap-3 pt-1">
                <div className="h-px flex-1 bg-[#DCD4C2]" />
                <span className="text-[10px] uppercase tracking-[0.14em] text-[#78736A] font-semibold">
                  Or use server passcode
                </span>
                <div className="h-px flex-1 bg-[#DCD4C2]" />
              </div>
            </div>
          )}

          <form onSubmit={(e) => void handleLogin(e)} className="space-y-4">
            <div>
              <label htmlFor="admin-passcode" className={LABEL_CLASS}>
                {isClaimMode ? 'Create Administrator Passcode' : 'Administrator Passcode'}
              </label>
              <input
                id="admin-passcode"
                type="password"
                value={passcodeInput}
                onChange={(e) => setPasscodeInput(e.target.value)}
                placeholder={isClaimMode ? 'Min 6 characters' : 'Enter admin passcode'}
                className={INPUT_CLASS}
                autoFocus
              />
            </div>

            {isClaimMode && (
              <div>
                <label htmlFor="admin-passcode-confirm" className={LABEL_CLASS}>
                  Confirm Passcode
                </label>
                <input
                  id="admin-passcode-confirm"
                  type="password"
                  value={passcodeConfirm}
                  onChange={(e) => setPasscodeConfirm(e.target.value)}
                  placeholder="Re-enter passcode"
                  className={INPUT_CLASS}
                />
                <p className="text-[11px] text-[#66635C] mt-1.5">
                  First-run setup: this passcode is hashed securely on the server. You can also override it anytime with <code className="font-semibold">ADMIN_PASSCODE</code> in Secrets.
                </p>
              </div>
            )}

            {passcodeError && (
              <p role="alert" className="text-xs font-medium text-[#B91C1C]">
                {passcodeError}
              </p>
            )}

            <div className="flex items-center gap-3 pt-2">
              <button
                type="submit"
                disabled={passcodeBusy}
                className="flex-1 py-3 px-4 bg-[#0B1E0A] hover:bg-[#173615] disabled:opacity-50 text-[#DFC07C] text-xs font-semibold uppercase tracking-[0.14em] transition-colors cursor-pointer"
              >
                {passcodeBusy
                  ? 'Verifying...'
                  : isClaimMode
                  ? 'Claim & Unlock Admin'
                  : 'Unlock Admin Panel'}
              </button>
              <button
                type="button"
                onClick={onExitToSite}
                className="py-3 px-4 border border-[#CFC5B1] hover:border-[#0B1E0A] text-xs font-semibold uppercase tracking-[0.12em] text-[#0D1E10] transition-colors cursor-pointer"
              >
                Back
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  const activeNavMeta = ADMIN_NAV.find((item) => item.id === activeTab) ?? ADMIN_NAV[0];

  const handleGalleryUploadFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setGalleryBusy(true);
    setUploadError(null);
    try {
      const created: GalleryItem[] = [];
      let uploadedViaCloudinary = 0;
      for (const file of Array.from(files)) {
        const result = await uploadImageWithCloudinary(file, {
          media: effectiveMedia,
          subfolder: 'gallery',
          maxDimension: 1920,
          fallbackToLocal: true,
          authToken: adminToken,
        });
        if (result.source === 'cloudinary') {
          uploadedViaCloudinary += 1;
        }
        const cleanTitle =
          file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() || 'Raasa Photograph';
        created.push({
          id: `custom-admin-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          title: cleanTitle,
          caption: 'Uploaded via Raasa Admin Gallery Manager.',
          house: 'Hasiru Farm Stay',
          location: 'Bengaluru',
          category: 'Hasiru Farm Stay',
          imageUrl: result.url,
          span: 'standard',
          isCustom: true,
        });
      }
      if (created.length > 0) {
        onAddGalleryItems(created);
        notifySaved(
          uploadedViaCloudinary > 0
            ? `Uploaded ${created.length} photo${created.length > 1 ? 's' : ''} to Cloudinary CDN.`
            : `Added ${created.length} gallery photo${created.length > 1 ? 's' : ''} locally (add Cloudinary Preset in Settings for CDN).`
        );
      }
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Failed to upload gallery image.');
    } finally {
      setGalleryBusy(false);
      if (galleryFileRef.current) {
        galleryFileRef.current.value = '';
      }
    }
  };

  const handleHeroBgUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingSlot('hero-bg');
    setUploadError(null);
    try {
      const result = await uploadImageWithCloudinary(file, {
        media: effectiveMedia,
        subfolder: 'hero',
        maxDimension: 2200,
        fallbackToLocal: true,
        authToken: adminToken,
      });
      commitCms(
        (prev) => ({
          ...prev,
          hero: { ...prev.hero, backgroundImageUrl: result.url },
        }),
        result.source === 'cloudinary'
          ? 'Uploaded hero backdrop to Cloudinary CDN.'
          : 'Updated hero backdrop image locally (set Cloudinary Secrets or Preset for CDN).'
      );
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Hero image upload failed.');
    } finally {
      setUploadingSlot(null);
      e.target.value = '';
    }
  };

  const handleCinemaPosterUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingSlot('cinema-poster');
    setUploadError(null);
    try {
      const result = await uploadImageWithCloudinary(file, {
        media: effectiveMedia,
        subfolder: 'cinema',
        maxDimension: 1920,
        fallbackToLocal: true,
        authToken: adminToken,
      });
      commitCms(
        (prev) => ({
          ...prev,
          cinema: { ...prev.cinema, posterUrl: result.url },
        }),
        result.source === 'cloudinary'
          ? 'Uploaded cinema poster to Cloudinary CDN.'
          : 'Updated cinema poster locally (set Cloudinary Secrets or Preset for CDN).'
      );
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Cinema poster upload failed.');
    } finally {
      setUploadingSlot(null);
      e.target.value = '';
    }
  };

  const handleCinemaVideoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingSlot('cinema-video');
    setUploadError(null);
    try {
      const result = await uploadVideoWithCloudinary(file, effectiveMedia, adminToken);
      commitCms(
        (prev) => ({
          ...prev,
          cinema: { ...prev.cinema, videoUrl: result.url },
        }),
        'Uploaded cinema video reel to Cloudinary CDN.'
      );
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Cinema video upload failed.');
    } finally {
      setUploadingSlot(null);
      e.target.value = '';
    }
  };

  const handleFlagshipPhotoUpload = async (
    flagshipId: string,
    e: ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingSlot(`flagship-${flagshipId}`);
    setUploadError(null);
    try {
      const result = await uploadImageWithCloudinary(file, {
        media: effectiveMedia,
        subfolder: 'flagships',
        maxDimension: 1920,
        fallbackToLocal: true,
        authToken: adminToken,
      });
      commitCms(
        (prev) => ({
          ...prev,
          flagships: prev.flagships.map((f) =>
            f.id === flagshipId ? { ...f, heroImage: result.url } : f
          ),
        }),
        result.source === 'cloudinary'
          ? `Uploaded ${flagshipId} photo to Cloudinary CDN.`
          : `Updated ${flagshipId} showcase photo locally.`
      );
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Flagship photo upload failed.');
    } finally {
      setUploadingSlot(null);
      e.target.value = '';
    }
  };

  const handleStayCoverUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !editingStay) return;
    setUploadingSlot('stay-cover');
    setUploadError(null);
    try {
      const result = await uploadImageWithCloudinary(file, {
        media: effectiveMedia,
        subfolder: 'stays',
        maxDimension: 1920,
        fallbackToLocal: true,
        authToken: adminToken,
      });
      const nextImages = [...editingStay.images];
      nextImages[0] = {
        url: result.url,
        caption: editingStay.title || 'Residence cover',
      };
      setEditingStay({ ...editingStay, images: nextImages });
      if (result.source === 'cloudinary') {
        notifySaved('Uploaded residence cover to Cloudinary CDN.');
      }
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Residence cover upload failed.');
    } finally {
      setUploadingSlot(null);
      e.target.value = '';
    }
  };

  const handleOgImageUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingSlot('og-image');
    setUploadError(null);
    try {
      const result = await uploadImageWithCloudinary(file, {
        media: effectiveMedia,
        subfolder: 'seo',
        maxDimension: 1200,
        fallbackToLocal: true,
        authToken: adminToken,
      });
      commitCms(
        (prev) => ({
          ...prev,
          seo: { ...prev.seo, ogImage: result.url },
        }),
        result.source === 'cloudinary'
          ? 'Uploaded Open Graph preview image to Cloudinary CDN.'
          : 'Updated Open Graph social preview image locally.'
      );
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Open Graph image upload failed.');
    } finally {
      setUploadingSlot(null);
      e.target.value = '';
    }
  };

  const handleBrandLogoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingSlot('brand-logo');
    setUploadError(null);
    try {
      const result = await uploadImageWithCloudinary(file, {
        media: effectiveMedia,
        subfolder: 'brand',
        maxDimension: 800,
        fallbackToLocal: true,
        authToken: adminToken,
      });
      commitCms(
        (prev) => ({
          ...prev,
          brand: { ...prev.brand, logoUrl: result.url },
        }),
        result.source === 'cloudinary'
          ? 'Uploaded brand logo to Cloudinary CDN.'
          : 'Updated site brand logo locally.'
      );
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Brand logo upload failed.');
    } finally {
      setUploadingSlot(null);
      e.target.value = '';
    }
  };

  const handleExportBackup = () => {
    const bundle = {
      ...buildCmsBackupBundle(cms),
      gallery: galleryItems,
    };
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `raasa-stays-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notifySaved('Exported full Raasa Stays JSON backup.');
  };

  const handleImportBackup = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const parsed = parseCmsBackupJson(text);
    if (!parsed.ok || !parsed.cms) {
      setBackupError(parsed.error || 'Invalid backup file.');
      e.target.value = '';
      return;
    }
    setBackupError(null);
    onUpdateCms(parsed.cms);
    try {
      const raw = JSON.parse(text) as { gallery?: GalleryItem[] };
      if (Array.isArray(raw.gallery)) {
        onAddGalleryItems(raw.gallery);
      }
    } catch {
      // Optional gallery payload
    }
    notifySaved('Restored site configuration from JSON backup.');
    e.target.value = '';
  };

  const handleAddCustomPlugin = (e: FormEvent) => {
    e.preventDefault();
    if (!newPluginDraft.name.trim()) return;
    commitCms(
      (prev) => ({
        ...prev,
        plugins: addCustomPluginToList(prev.plugins, newPluginDraft),
      }),
      `Installed and activated "${newPluginDraft.name.trim()}".`
    );
    setNewPluginDraft({
      name: '',
      category: 'Custom Block',
      description: '',
      kicker: '',
      heading: '',
      body: '',
      ctaLabel: 'Explore Residences',
      targetSection: 'collections',
      placement: 'above-footer',
    });
    setShowAddPluginForm(false);
  };

  const filteredPlugins = cms.plugins.filter((p) => {
    const matchesCategory = pluginFilter === 'All' || p.category === pluginFilter;
    const term = pluginSearch.trim().toLowerCase();
    const matchesSearch =
      !term ||
      p.name.toLowerCase().includes(term) ||
      p.description.toLowerCase().includes(term) ||
      p.category.toLowerCase().includes(term);
    return matchesCategory && matchesSearch;
  });

  return (
    <div className="min-h-screen bg-[#F3EFE6] text-[#0D1E10] flex flex-col lg:flex-row">
      {/* Left Sidebar Navigation (WordPress wp-admin style) */}
      <aside className="lg:w-[264px] bg-[#071508] text-[#FAF8F4] border-b lg:border-b-0 lg:border-r border-[#C6A156]/25 shrink-0 flex flex-col">
        <div className="h-16 px-5 border-b border-[#C6A156]/20 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="font-display text-lg font-semibold tracking-[0.06em] uppercase text-[#DFC07C] truncate">
              {cms.brand.siteTitle}
            </p>
            <p className="text-[10px] uppercase tracking-[0.18em] text-[#B8B3A6]">
              WP-Style Site Admin
            </p>
          </div>
          <button
            type="button"
            onClick={() => setMobileNavOpen((prev) => !prev)}
            aria-label="Toggle admin menu"
            className="lg:hidden p-2 border border-[#C6A156]/35 text-[#DFC07C] cursor-pointer"
          >
            {mobileNavOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
        </div>

        <nav
          aria-label="Admin sections"
          className={`${
            mobileNavOpen ? 'flex' : 'hidden'
          } lg:flex flex-col py-3 px-2.5 gap-0.5 flex-1`}
        >
          {ADMIN_NAV.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileNavOpen(false);
                }}
                className={`w-full px-3.5 py-2.5 text-left text-xs font-semibold uppercase tracking-[0.11em] flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#DFC07C] text-[#071508]'
                    : 'text-[#DED8CA] hover:bg-white/5 hover:text-[#DFC07C]'
                }`}
              >
                <span className="inline-flex items-center gap-2.5 truncate">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'plugins' && (
                  <span
                    className={`px-1.5 py-0.5 text-[10px] tabular-nums ${
                      active ? 'bg-[#071508] text-[#DFC07C]' : 'bg-white/10 text-[#DFC07C]'
                    }`}
                  >
                    {activePluginsCount}
                  </span>
                )}
                {item.id === 'reservations' && (
                  <span
                    className={`px-1.5 py-0.5 text-[10px] tabular-nums ${
                      active ? 'bg-[#071508] text-[#DFC07C]' : 'bg-white/10 text-[#DFC07C]'
                    }`}
                  >
                    {reservations.length}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="hidden lg:block p-4 border-t border-[#C6A156]/20 text-[11px] text-[#B8B3A6]">
          <p className="text-[#DFC07C] font-semibold uppercase tracking-[0.12em] mb-1">
            {isFirebaseAdmin ? 'Cloud Sync Active' : 'Local & Backup Sync'}
          </p>
          <p className="leading-relaxed break-words">
            {isFirebaseAdmin && googleUserEmail
              ? `Signed in as ${googleUserEmail}. All edits sync automatically across devices.`
              : 'Changes save locally in this browser. Sign in with Google for automatic cross-device sync.'}
          </p>
        </div>
      </aside>

      {/* Main Workspace */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Breadcrumb Bar */}
        <header className="sticky top-0 z-30 h-16 bg-[#FAF8F4] border-b border-[#CFC5B1] px-5 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-xs sm:text-sm min-w-0">
            <span className="text-[#66635C] font-medium whitespace-nowrap">Raasa Admin</span>
            <span className="text-[#B8B09E]">/</span>
            <h1 className="font-display text-lg sm:text-xl font-semibold text-[#0D1E10] truncate">
              {activeNavMeta.label}
            </h1>
            {saveNotice && (
              <span className="hidden md:inline-flex items-center gap-1.5 ml-3 px-2.5 py-1 bg-[#0B1E0A] text-[#DFC07C] text-[11px] font-semibold uppercase tracking-[0.1em]">
                <Check className="w-3 h-3" />
                <span>{saveNotice}</span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onLockSession && (
              <button
                type="button"
                onClick={onLockSession}
                aria-label="Lock admin session"
                className="px-3 py-2 border border-[#CFC5B1] hover:border-[#0B1E0A] text-[#0D1E10] text-xs font-semibold uppercase tracking-[0.12em] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Lock</span>
              </button>
            )}
            <button
              type="button"
              onClick={onExitToSite}
              className="px-4 py-2 bg-[#0B1E0A] hover:bg-[#173615] text-[#DFC07C] text-xs font-semibold uppercase tracking-[0.13em] inline-flex items-center gap-2 transition-colors cursor-pointer shrink-0"
            >
              <span>View Live Site</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </button>
          </div>
        </header>

        <main className="flex-1 p-5 sm:p-8 max-w-[1180px] w-full space-y-6">
          {uploadError && (
            <div
              role="alert"
              className="px-4 py-3 border border-[#B91C1C] bg-[#FEF2F2] text-[#991B1B] text-xs flex items-center justify-between gap-3"
            >
              <span>{uploadError}</span>
              <button
                type="button"
                onClick={() => setUploadError(null)}
                aria-label="Dismiss upload error"
                className="p-1 hover:bg-[#FEE2E2] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* 1. DASHBOARD */}
          {activeTab === 'dashboard' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
                {[
                  { label: 'Published Stays', value: cms.stays.length, tab: 'stays' as AdminTabId },
                  { label: 'Active Plugins', value: activePluginsCount, tab: 'plugins' as AdminTabId },
                  { label: 'Gallery Photos', value: galleryItems.length, tab: 'gallery' as AdminTabId },
                  { label: 'Registered Guests', value: guestsDirectory.length, tab: 'reservations' as AdminTabId },
                  { label: 'Reservations', value: reservations.length, tab: 'reservations' as AdminTabId },
                ].map((card) => (
                  <button
                    key={card.label}
                    type="button"
                    onClick={() => setActiveTab(card.tab)}
                    className="p-5 bg-white border border-[#CFC5B1] hover:border-[#0B1E0A] text-left transition-colors cursor-pointer"
                  >
                    <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8A6724] mb-1">
                      {card.label}
                    </p>
                    <p className="font-display text-3xl font-semibold text-[#0D1E10] tabular-nums">
                      {card.value}
                    </p>
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-white border border-[#CFC5B1] p-6 space-y-4">
                  <h2 className="font-display text-2xl font-semibold text-[#0D1E10]">
                    Quick Site Editors
                  </h2>
                  <p className="text-sm text-[#54524C]">
                    Jump straight to any section of Raasa Stays to edit headlines, imagery, tariffs,
                    or WordPress-style plugins.
                  </p>
                  <div className="grid grid-cols-2 gap-2.5 pt-2">
                    {ADMIN_NAV.filter((n) => n.id !== 'dashboard').map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => setActiveTab(n.id)}
                        className="px-3.5 py-2.5 border border-[#DCD4C2] hover:border-[#0B1E0A] hover:bg-[#FAF8F4] text-left text-xs font-semibold uppercase tracking-[0.1em] text-[#0D1E10] transition-colors cursor-pointer"
                      >
                        {n.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="bg-white border border-[#CFC5B1] p-6 space-y-4">
                  <div className="flex items-center justify-between gap-4">
                    <h2 className="font-display text-2xl font-semibold text-[#0D1E10]">
                      Active Plugins
                    </h2>
                    <button
                      type="button"
                      onClick={() => setActiveTab('plugins')}
                      className="text-xs font-semibold uppercase tracking-[0.12em] text-[#8A6724] hover:underline cursor-pointer"
                    >
                      Manage Plugins
                    </button>
                  </div>
                  <div className="divide-y divide-[#EFECE4]">
                    {cms.plugins.slice(0, 5).map((plugin) => (
                      <div key={plugin.id} className="py-2.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[#0D1E10] truncate">
                            {plugin.name}
                          </p>
                          <p className="text-xs text-[#66635C]">{plugin.category}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            commitCms(
                              (prev) => ({
                                ...prev,
                                plugins: togglePluginInList(prev.plugins, plugin.id),
                              }),
                              `${plugin.name} ${plugin.enabled ? 'deactivated' : 'activated'}.`
                            )
                          }
                          className={`px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.1em] border cursor-pointer shrink-0 ${
                            plugin.enabled
                              ? 'bg-[#0B1E0A] text-[#DFC07C] border-[#0B1E0A]'
                              : 'bg-white text-[#54524C] border-[#CFC5B1] hover:border-[#0B1E0A]'
                          }`}
                        >
                          {plugin.enabled ? 'Active' : 'Activate'}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 2. HERO & CINEMA */}
          {activeTab === 'hero-cinema' && (
            <div className="space-y-6">
              <div className="bg-white border border-[#CFC5B1] p-6 space-y-4">
                <h2 className="font-display text-2xl font-semibold text-[#0D1E10]">
                  Chapter 01 · Hero Sanctuary
                </h2>
                <div>
                  <label htmlFor="cms-hero-headline" className={LABEL_CLASS}>
                    Hero Headline
                  </label>
                  <input
                    id="cms-hero-headline"
                    type="text"
                    value={cms.hero.headline}
                    onChange={(e) =>
                      commitCms((prev) => ({
                        ...prev,
                        hero: { ...prev.hero, headline: e.target.value },
                      }))
                    }
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label htmlFor="cms-hero-sub" className={LABEL_CLASS}>
                    Hero Subheadline
                  </label>
                  <textarea
                    id="cms-hero-sub"
                    rows={3}
                    value={cms.hero.subheadline}
                    onChange={(e) =>
                      commitCms((prev) => ({
                        ...prev,
                        hero: { ...prev.hero, subheadline: e.target.value },
                      }))
                    }
                    className={INPUT_CLASS}
                  />
                </div>
                <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
                  <div className="md:col-span-8">
                    <label htmlFor="cms-hero-bg" className={LABEL_CLASS}>
                      Hero Background Image URL
                    </label>
                    <input
                      id="cms-hero-bg"
                      type="text"
                      value={cms.hero.backgroundImageUrl}
                      onChange={(e) =>
                        commitCms((prev) => ({
                          ...prev,
                          hero: { ...prev.hero, backgroundImageUrl: e.target.value },
                        }))
                      }
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div className="md:col-span-4">
                    <input
                      ref={heroBgFileRef}
                      type="file"
                      accept="image/*"
                      onChange={handleHeroBgUpload}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={uploadingSlot === 'hero-bg'}
                      onClick={() => heroBgFileRef.current?.click()}
                      className="w-full py-2.5 px-4 border border-[#0B1E0A] text-[#0B1E0A] hover:bg-[#0B1E0A] hover:text-[#DFC07C] disabled:opacity-50 text-xs font-semibold uppercase tracking-[0.12em] inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>
                        {uploadingSlot === 'hero-bg'
                          ? 'Uploading...'
                          : cloudinaryReady
                          ? 'Upload to Cloudinary'
                          : 'Upload Hero Photo'}
                      </span>
                    </button>
                  </div>
                </div>
                <div>
                  <label htmlFor="cms-hero-dests" className={LABEL_CLASS}>
                    Quick Destination Chips (Comma Separated)
                  </label>
                  <input
                    id="cms-hero-dests"
                    type="text"
                    value={cms.hero.quickDestinations.join(', ')}
                    onChange={(e) =>
                      commitCms((prev) => ({
                        ...prev,
                        hero: {
                          ...prev.hero,
                          quickDestinations: e.target.value
                            .split(',')
                            .map((s) => s.trim())
                            .filter(Boolean),
                        },
                      }))
                    }
                    className={INPUT_CLASS}
                  />
                </div>
              </div>

              <div className="bg-white border border-[#CFC5B1] p-6 space-y-4">
                <h2 className="font-display text-2xl font-semibold text-[#0D1E10]">
                  Chapter 02 · Cinema Video Reel
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="cms-cinema-chapter" className={LABEL_CLASS}>
                      Chapter Label
                    </label>
                    <input
                      id="cms-cinema-chapter"
                      type="text"
                      value={cms.cinema.chapterLabel}
                      onChange={(e) =>
                        commitCms((prev) => ({
                          ...prev,
                          cinema: { ...prev.cinema, chapterLabel: e.target.value },
                        }))
                      }
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label htmlFor="cms-cinema-loc" className={LABEL_CLASS}>
                      Location Kicker
                    </label>
                    <input
                      id="cms-cinema-loc"
                      type="text"
                      value={cms.cinema.locationLabel}
                      onChange={(e) =>
                        commitCms((prev) => ({
                          ...prev,
                          cinema: { ...prev.cinema, locationLabel: e.target.value },
                        }))
                      }
                      className={INPUT_CLASS}
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="cms-cinema-headline" className={LABEL_CLASS}>
                    Cinema Statement Headline
                  </label>
                  <input
                    id="cms-cinema-headline"
                    type="text"
                    value={cms.cinema.headline}
                    onChange={(e) =>
                      commitCms((prev) => ({
                        ...prev,
                        cinema: { ...prev.cinema, headline: e.target.value },
                      }))
                    }
                    className={INPUT_CLASS}
                  />
                </div>
                <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
                  <div className="md:col-span-6">
                    <label htmlFor="cms-cinema-video" className={LABEL_CLASS}>
                      Video MP4 URL
                    </label>
                    <input
                      id="cms-cinema-video"
                      type="text"
                      value={cms.cinema.videoUrl}
                      onChange={(e) =>
                        commitCms((prev) => ({
                          ...prev,
                          cinema: { ...prev.cinema, videoUrl: e.target.value },
                        }))
                      }
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div className="md:col-span-3">
                    <input
                      ref={cinemaVideoFileRef}
                      type="file"
                      accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov"
                      onChange={(e) => void handleCinemaVideoUpload(e)}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={uploadingSlot === 'cinema-video'}
                      onClick={() => cinemaVideoFileRef.current?.click()}
                      className="w-full py-2.5 px-3 border border-[#0B1E0A] text-[#0B1E0A] hover:bg-[#0B1E0A] hover:text-[#DFC07C] disabled:opacity-50 text-xs font-semibold uppercase tracking-[0.11em] inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>
                        {uploadingSlot === 'cinema-video' ? 'Uploading...' : 'Upload Video'}
                      </span>
                    </button>
                  </div>
                  <div className="md:col-span-3">
                    <label htmlFor="cms-cinema-preset" className={LABEL_CLASS}>
                      Visual Grade Preset
                    </label>
                    <select
                      id="cms-cinema-preset"
                      value={cms.cinema.visualPreset}
                      onChange={(e) =>
                        commitCms((prev) => ({
                          ...prev,
                          cinema: {
                            ...prev.cinema,
                            visualPreset: e.target.value as SiteCmsState['cinema']['visualPreset'],
                          },
                        }))
                      }
                      className={INPUT_CLASS}
                    >
                      <option value="vivid">Vivid Crisp (Default)</option>
                      <option value="natural">Natural Balanced</option>
                      <option value="cinematic">Moody Cinematic</option>
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
                  <div className="md:col-span-8">
                    <label htmlFor="cms-cinema-poster" className={LABEL_CLASS}>
                      Cinema Poster Image URL
                    </label>
                    <input
                      id="cms-cinema-poster"
                      type="text"
                      value={cms.cinema.posterUrl}
                      onChange={(e) =>
                        commitCms((prev) => ({
                          ...prev,
                          cinema: { ...prev.cinema, posterUrl: e.target.value },
                        }))
                      }
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div className="md:col-span-4">
                    <input
                      ref={cinemaPosterFileRef}
                      type="file"
                      accept="image/*"
                      onChange={handleCinemaPosterUpload}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={uploadingSlot === 'cinema-poster'}
                      onClick={() => cinemaPosterFileRef.current?.click()}
                      className="w-full py-2.5 px-4 border border-[#0B1E0A] text-[#0B1E0A] hover:bg-[#0B1E0A] hover:text-[#DFC07C] disabled:opacity-50 text-xs font-semibold uppercase tracking-[0.12em] inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>
                        {uploadingSlot === 'cinema-poster'
                          ? 'Uploading...'
                          : cloudinaryReady
                          ? 'Upload to Cloudinary'
                          : 'Upload Poster Photo'}
                      </span>
                    </button>
                  </div>
                </div>
                <div>
                  <label htmlFor="cms-cinema-cta" className={LABEL_CLASS}>
                    CTA Button Label
                  </label>
                  <input
                    id="cms-cinema-cta"
                    type="text"
                    value={cms.cinema.ctaLabel}
                    onChange={(e) =>
                      commitCms((prev) => ({
                        ...prev,
                        cinema: { ...prev.cinema, ctaLabel: e.target.value },
                      }))
                    }
                    className={INPUT_CLASS}
                  />
                </div>
              </div>

              <div className="bg-white border border-[#CFC5B1] p-6 space-y-4">
                <h2 className="font-display text-2xl font-semibold text-[#0D1E10]">
                  Chapter Headings Across Storefront
                </h2>
                <p className="text-xs text-[#66635C]">
                  Customize every section kicker and display title on Chapters 03, 04, 05, and 07.
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className={LABEL_CLASS}>Chapter 03 Kicker (Flagships)</label>
                    <input
                      type="text"
                      value={cms.sections.flagshipsChapter}
                      onChange={(e) =>
                        commitCms((prev) => ({
                          ...prev,
                          sections: { ...prev.sections, flagshipsChapter: e.target.value },
                        }))
                      }
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Chapter 03 Heading</label>
                    <input
                      type="text"
                      value={cms.sections.flagshipsHeading}
                      onChange={(e) =>
                        commitCms((prev) => ({
                          ...prev,
                          sections: { ...prev.sections, flagshipsHeading: e.target.value },
                        }))
                      }
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Chapter 04 Kicker (Residences)</label>
                    <input
                      type="text"
                      value={cms.sections.collectionsChapter}
                      onChange={(e) =>
                        commitCms((prev) => ({
                          ...prev,
                          sections: { ...prev.sections, collectionsChapter: e.target.value },
                        }))
                      }
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Chapter 04 Heading</label>
                    <input
                      type="text"
                      value={cms.sections.collectionsHeading}
                      onChange={(e) =>
                        commitCms((prev) => ({
                          ...prev,
                          sections: { ...prev.sections, collectionsHeading: e.target.value },
                        }))
                      }
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Chapter 05 Kicker (Gallery)</label>
                    <input
                      type="text"
                      value={cms.sections.galleryChapter}
                      onChange={(e) =>
                        commitCms((prev) => ({
                          ...prev,
                          sections: { ...prev.sections, galleryChapter: e.target.value },
                        }))
                      }
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Chapter 05 Heading</label>
                    <input
                      type="text"
                      value={cms.sections.galleryHeading}
                      onChange={(e) =>
                        commitCms((prev) => ({
                          ...prev,
                          sections: { ...prev.sections, galleryHeading: e.target.value },
                        }))
                      }
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Chapter 07 Kicker (Reviews)</label>
                    <input
                      type="text"
                      value={cms.sections.reviewsChapter}
                      onChange={(e) =>
                        commitCms((prev) => ({
                          ...prev,
                          sections: { ...prev.sections, reviewsChapter: e.target.value },
                        }))
                      }
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Chapter 07 Heading</label>
                    <input
                      type="text"
                      value={cms.sections.reviewsHeading}
                      onChange={(e) =>
                        commitCms((prev) => ({
                          ...prev,
                          sections: { ...prev.sections, reviewsHeading: e.target.value },
                        }))
                      }
                      className={INPUT_CLASS}
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 3. FLAGSHIP HOUSES */}
          {activeTab === 'flagships' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {cms.flagships.map((house, idx) => (
                <div key={house.id} className="bg-white border border-[#CFC5B1] p-6 space-y-4">
                  <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#EFECE4]">
                    <h2 className="font-display text-2xl font-semibold text-[#0D1E10]">
                      0{idx + 1}. {house.name}
                    </h2>
                    <span className="text-xs font-semibold uppercase tracking-[0.12em] text-[#8A6724]">
                      {house.id}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className={LABEL_CLASS}>House Name</label>
                      <input
                        type="text"
                        value={house.name}
                        onChange={(e) =>
                          commitCms((prev) => ({
                            ...prev,
                            flagships: prev.flagships.map((f) =>
                              f.id === house.id ? { ...f, name: e.target.value } : f
                            ),
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Starting Rate (INR)</label>
                      <input
                        type="number"
                        value={house.startingRateINR}
                        onChange={(e) =>
                          commitCms((prev) => ({
                            ...prev,
                            flagships: prev.flagships.map((f) =>
                              f.id === house.id
                                ? { ...f, startingRateINR: Number(e.target.value) || 0 }
                                : f
                            ),
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                  </div>

                  <div>
                    <label className={LABEL_CLASS}>Subtitle</label>
                    <input
                      type="text"
                      value={house.subtitle}
                      onChange={(e) =>
                        commitCms((prev) => ({
                          ...prev,
                          flagships: prev.flagships.map((f) =>
                            f.id === house.id ? { ...f, subtitle: e.target.value } : f
                          ),
                        }))
                      }
                      className={INPUT_CLASS}
                    />
                  </div>

                  <div>
                    <label className={LABEL_CLASS}>Location</label>
                    <input
                      type="text"
                      value={house.location}
                      onChange={(e) =>
                        commitCms((prev) => ({
                          ...prev,
                          flagships: prev.flagships.map((f) =>
                            f.id === house.id ? { ...f, location: e.target.value } : f
                          ),
                        }))
                      }
                      className={INPUT_CLASS}
                    />
                  </div>

                  <div>
                    <label className={LABEL_CLASS}>Headline</label>
                    <input
                      type="text"
                      value={house.headline}
                      onChange={(e) =>
                        commitCms((prev) => ({
                          ...prev,
                          flagships: prev.flagships.map((f) =>
                            f.id === house.id ? { ...f, headline: e.target.value } : f
                          ),
                        }))
                      }
                      className={INPUT_CLASS}
                    />
                  </div>

                  <div>
                    <label className={LABEL_CLASS}>Story Paragraph</label>
                    <textarea
                      rows={3}
                      value={house.story}
                      onChange={(e) =>
                        commitCms((prev) => ({
                          ...prev,
                          flagships: prev.flagships.map((f) =>
                            f.id === house.id ? { ...f, story: e.target.value } : f
                          ),
                        }))
                      }
                      className={INPUT_CLASS}
                    />
                  </div>

                  <div>
                    <label className={LABEL_CLASS}>Highlights (One per line)</label>
                    <textarea
                      rows={3}
                      value={house.highlights.join('\n')}
                      onChange={(e) =>
                        commitCms((prev) => ({
                          ...prev,
                          flagships: prev.flagships.map((f) =>
                            f.id === house.id
                              ? {
                                  ...f,
                                  highlights: e.target.value
                                    .split('\n')
                                    .map((line) => line.trim())
                                    .filter(Boolean),
                                }
                              : f
                          ),
                        }))
                      }
                      className={INPUT_CLASS}
                    />
                  </div>

                  <div className="space-y-2">
                    <label className={LABEL_CLASS}>Hero Photo URL or Upload</label>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={house.heroImage}
                        onChange={(e) =>
                          commitCms((prev) => ({
                            ...prev,
                            flagships: prev.flagships.map((f) =>
                              f.id === house.id ? { ...f, heroImage: e.target.value } : f
                            ),
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                      <input
                        ref={(el) => {
                          flagshipFileRefs.current[house.id] = el;
                        }}
                        type="file"
                        accept="image/*"
                        onChange={(e) => void handleFlagshipPhotoUpload(house.id, e)}
                        className="hidden"
                      />
                      <button
                        type="button"
                        disabled={uploadingSlot === `flagship-${house.id}`}
                        onClick={() => flagshipFileRefs.current[house.id]?.click()}
                        className="px-3.5 py-2 border border-[#0B1E0A] text-[#0B1E0A] hover:bg-[#0B1E0A] hover:text-[#DFC07C] disabled:opacity-50 text-xs font-semibold uppercase tracking-[0.11em] inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 transition-colors"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>
                          {uploadingSlot === `flagship-${house.id}` ? 'Uploading...' : 'Upload'}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* 4. RESIDENCES & RATES */}
          {activeTab === 'stays' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-2xl font-semibold text-[#0D1E10]">
                    Residences &amp; Suites ({cms.stays.length})
                  </h2>
                  <p className="text-xs text-[#66635C]">
                    Add, update, or remove bookable villas and nightly INR tariffs.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingStay(createEmptyStay())}
                  className="px-4 py-2.5 bg-[#0B1E0A] hover:bg-[#173615] text-[#DFC07C] text-xs font-semibold uppercase tracking-[0.13em] inline-flex items-center gap-2 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Residence</span>
                </button>
              </div>

              {editingStay && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!editingStay.title.trim()) return;
                    const normalizedStay: Stay = {
                      ...editingStay,
                      brandLogoUrl:
                        editingStay.category === 'Hasiru Farm Stay' ? HASIRU_LOGO_URL : undefined,
                    };
                    commitCms(
                      (prev) => ({
                        ...prev,
                        stays: upsertStayInList(prev.stays, normalizedStay),
                      }),
                      `Saved residence "${normalizedStay.title}".`
                    );
                    setEditingStay(null);
                  }}
                  className="bg-white border-2 border-[#0B1E0A] p-6 space-y-4"
                >
                  <div className="flex items-center justify-between gap-4 pb-3 border-b border-[#EFECE4]">
                    <h3 className="font-display text-xl font-semibold text-[#0D1E10]">
                      {cms.stays.some((s) => s.id === editingStay.id)
                        ? `Editing: ${editingStay.title}`
                        : 'New Residence'}
                    </h3>
                    <button
                      type="button"
                      onClick={() => setEditingStay(null)}
                      className="p-1.5 border border-[#CFC5B1] cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div>
                      <label className={LABEL_CLASS}>Title</label>
                      <input
                        type="text"
                        required
                        value={editingStay.title}
                        onChange={(e) =>
                          setEditingStay({ ...editingStay, title: e.target.value })
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Flagship House</label>
                      <select
                        value={editingStay.category}
                        onChange={(e) =>
                          setEditingStay({
                            ...editingStay,
                            category: e.target.value as Exclude<StayCategory, 'All'>,
                          })
                        }
                        className={INPUT_CLASS}
                      >
                        <option value="Hasiru Farm Stay">Hasiru Farm Stay</option>
                        <option value="Zest 43">Zest 43</option>
                      </select>
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Nightly Rate (INR)</label>
                      <input
                        type="number"
                        value={editingStay.nightlyRateINR}
                        onChange={(e) =>
                          setEditingStay({
                            ...editingStay,
                            nightlyRateINR: Number(e.target.value) || 0,
                          })
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                    <div className="md:col-span-2">
                      <label className={LABEL_CLASS}>Location</label>
                      <input
                        type="text"
                        value={editingStay.location}
                        onChange={(e) =>
                          setEditingStay({ ...editingStay, location: e.target.value })
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Bedrooms</label>
                      <input
                        type="number"
                        value={editingStay.bedrooms}
                        onChange={(e) =>
                          setEditingStay({
                            ...editingStay,
                            bedrooms: Math.max(1, Number(e.target.value) || 1),
                          })
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Max Guests</label>
                      <input
                        type="number"
                        value={editingStay.maxGuests}
                        onChange={(e) =>
                          setEditingStay({
                            ...editingStay,
                            maxGuests: Math.max(1, Number(e.target.value) || 1),
                          })
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                    <div>
                      <label className={LABEL_CLASS}>Region</label>
                      <input
                        type="text"
                        value={editingStay.region}
                        onChange={(e) =>
                          setEditingStay({ ...editingStay, region: e.target.value })
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Architect</label>
                      <input
                        type="text"
                        value={editingStay.architect}
                        onChange={(e) =>
                          setEditingStay({ ...editingStay, architect: e.target.value })
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Area (sq. ft.)</label>
                      <input
                        type="number"
                        value={editingStay.areaSqFt}
                        onChange={(e) =>
                          setEditingStay({
                            ...editingStay,
                            areaSqFt: Math.max(400, Number(e.target.value) || 2000),
                          })
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Bathrooms</label>
                      <input
                        type="number"
                        value={editingStay.bathrooms}
                        onChange={(e) =>
                          setEditingStay({
                            ...editingStay,
                            bathrooms: Math.max(1, Number(e.target.value) || 1),
                          })
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
                    <div className="md:col-span-8">
                      <label className={LABEL_CLASS}>Primary Cover Image URL</label>
                      <input
                        type="text"
                        value={editingStay.images[0]?.url ?? ''}
                        onChange={(e) => {
                          const nextImages = [...editingStay.images];
                          nextImages[0] = {
                            url: e.target.value,
                            caption: editingStay.title || 'Residence cover',
                          };
                          setEditingStay({ ...editingStay, images: nextImages });
                        }}
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div className="md:col-span-4">
                      <input
                        ref={stayCoverFileRef}
                        type="file"
                        accept="image/*"
                        onChange={(e) => void handleStayCoverUpload(e)}
                        className="hidden"
                      />
                      <button
                        type="button"
                        disabled={uploadingSlot === 'stay-cover'}
                        onClick={() => stayCoverFileRef.current?.click()}
                        className="w-full py-2.5 px-4 border border-[#0B1E0A] text-[#0B1E0A] hover:bg-[#0B1E0A] hover:text-[#DFC07C] disabled:opacity-50 text-xs font-semibold uppercase tracking-[0.12em] inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>
                          {uploadingSlot === 'stay-cover'
                            ? 'Uploading...'
                            : cloudinaryReady
                            ? 'Upload to Cloudinary'
                            : 'Upload Cover Photo'}
                        </span>
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className={LABEL_CLASS}>Amenities (Comma Separated)</label>
                    <input
                      type="text"
                      value={editingStay.amenities.join(', ')}
                      onChange={(e) =>
                        setEditingStay({
                          ...editingStay,
                          amenities: e.target.value
                            .split(',')
                            .map((s) => s.trim())
                            .filter(Boolean),
                        })
                      }
                      className={INPUT_CLASS}
                    />
                  </div>

                  <div>
                    <label className={LABEL_CLASS}>Short Tagline</label>
                    <input
                      type="text"
                      value={editingStay.tagline}
                      onChange={(e) =>
                        setEditingStay({ ...editingStay, tagline: e.target.value })
                      }
                      className={INPUT_CLASS}
                    />
                  </div>

                  <div>
                    <label className={LABEL_CLASS}>Description</label>
                    <textarea
                      rows={3}
                      value={editingStay.description}
                      onChange={(e) =>
                        setEditingStay({ ...editingStay, description: e.target.value })
                      }
                      className={INPUT_CLASS}
                    />
                  </div>

                  <div className="flex items-center gap-3">
                    <button
                      type="submit"
                      className="px-5 py-2.5 bg-[#0B1E0A] hover:bg-[#173615] text-[#DFC07C] text-xs font-semibold uppercase tracking-[0.14em] cursor-pointer"
                    >
                      Save Residence
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingStay(null)}
                      className="px-4 py-2.5 border border-[#CFC5B1] text-xs font-semibold uppercase tracking-[0.12em] cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}

              <div className="bg-white border border-[#CFC5B1] overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-[#FAF8F4] border-b border-[#CFC5B1] text-[11px] uppercase tracking-[0.12em] text-[#5C5850]">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Residence</th>
                      <th className="px-4 py-3 font-semibold">House</th>
                      <th className="px-4 py-3 font-semibold">Rate / Night</th>
                      <th className="px-4 py-3 font-semibold">Capacity</th>
                      <th className="px-4 py-3 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFECE4]">
                    {cms.stays.map((stay) => (
                      <tr key={stay.id} className="hover:bg-[#FAF8F4]">
                        <td className="px-4 py-3 font-medium text-[#0D1E10]">
                          <div>{stay.title}</div>
                          <div className="text-xs text-[#66635C]">{stay.location}</div>
                        </td>
                        <td className="px-4 py-3 text-xs font-semibold text-[#8A6724]">
                          {stay.category}
                        </td>
                        <td className="px-4 py-3 tabular-nums font-semibold">
                          {formatINR(stay.nightlyRateINR)}
                        </td>
                        <td className="px-4 py-3 text-xs text-[#54524C] tabular-nums">
                          {stay.bedrooms} Bed · {stay.maxGuests} Guests
                        </td>
                        <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setEditingStay(stay)}
                            className="px-3 py-1 border border-[#CFC5B1] hover:border-[#0B1E0A] text-xs font-semibold uppercase tracking-[0.1em] cursor-pointer"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              commitCms(
                                (prev) => ({
                                  ...prev,
                                  stays: deleteStayFromList(prev.stays, stay.id),
                                }),
                                `Removed "${stay.title}".`
                              )
                            }
                            aria-label={`Delete ${stay.title}`}
                            className="p-1.5 border border-[#CFC5B1] hover:border-[#B91C1C] hover:text-[#B91C1C] inline-flex items-center cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Concierge Add-Ons Pricing Editor */}
              <div className="bg-white border border-[#CFC5B1] p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="font-display text-xl font-semibold text-[#0D1E10]">
                    Concierge Estate Add-Ons ({cms.addOns.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() => setShowAddOnForm((prev) => !prev)}
                    className="px-3.5 py-2 border border-[#0B1E0A] text-[#0B1E0A] hover:bg-[#0B1E0A] hover:text-[#DFC07C] text-xs font-semibold uppercase tracking-[0.12em] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Service</span>
                  </button>
                </div>

                {showAddOnForm && (
                  <div className="p-4 border border-[#0B1E0A] bg-[#FAF8F4] grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                    <div className="md:col-span-4">
                      <label className={LABEL_CLASS}>Service Title</label>
                      <input
                        type="text"
                        placeholder="e.g. Bonfire & Orchard Music"
                        value={newAddOnDraft.title}
                        onChange={(e) =>
                          setNewAddOnDraft({ ...newAddOnDraft, title: e.target.value })
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div className="md:col-span-3">
                      <label className={LABEL_CLASS}>Price (INR)</label>
                      <input
                        type="number"
                        value={newAddOnDraft.priceINR}
                        onChange={(e) =>
                          setNewAddOnDraft({
                            ...newAddOnDraft,
                            priceINR: Number(e.target.value) || 0,
                          })
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div className="md:col-span-3">
                      <label className={LABEL_CLASS}>Billing Mode</label>
                      <select
                        value={newAddOnDraft.billing}
                        onChange={(e) =>
                          setNewAddOnDraft({
                            ...newAddOnDraft,
                            billing: e.target.value as AddOnOption['billing'],
                          })
                        }
                        className={INPUT_CLASS}
                      >
                        <option value="per-stay">Per Stay</option>
                        <option value="per-night">Per Night</option>
                      </select>
                    </div>
                    <div className="md:col-span-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (!newAddOnDraft.title.trim()) return;
                          const created: AddOnOption = {
                            id: `addon-${Date.now()}`,
                            title: newAddOnDraft.title.trim(),
                            description:
                              newAddOnDraft.description.trim() || 'Curated Raasa Stays service.',
                            priceINR: newAddOnDraft.priceINR,
                            billing: newAddOnDraft.billing,
                          };
                          commitCms(
                            (prev) => ({
                              ...prev,
                              addOns: upsertAddOnInList(prev.addOns, created),
                            }),
                            `Added add-on "${created.title}".`
                          );
                          setNewAddOnDraft({
                            title: '',
                            description: '',
                            priceINR: 3500,
                            billing: 'per-stay',
                          });
                          setShowAddOnForm(false);
                        }}
                        className="w-full py-2.5 px-3 bg-[#0B1E0A] text-[#DFC07C] text-xs font-semibold uppercase tracking-[0.12em] cursor-pointer"
                      >
                        Save
                      </button>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {cms.addOns.map((addOn) => (
                    <div key={addOn.id} className="p-4 border border-[#DED7C7] space-y-2.5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex-1">
                          <label className={LABEL_CLASS}>Service Title</label>
                          <input
                            type="text"
                            value={addOn.title}
                            onChange={(e) =>
                              commitCms((prev) => ({
                                ...prev,
                                addOns: prev.addOns.map((a) =>
                                  a.id === addOn.id ? { ...a, title: e.target.value } : a
                                ),
                              }))
                            }
                            className={INPUT_CLASS}
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            commitCms(
                              (prev) => ({
                                ...prev,
                                addOns: deleteAddOnFromList(prev.addOns, addOn.id),
                              }),
                              `Removed add-on "${addOn.title}".`
                            )
                          }
                          aria-label={`Delete ${addOn.title}`}
                          className="mt-6 p-2 border border-[#CFC5B1] hover:border-[#B91C1C] hover:text-[#B91C1C] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className={LABEL_CLASS}>Price (INR)</label>
                          <input
                            type="number"
                            value={addOn.priceINR}
                            onChange={(e) =>
                              commitCms((prev) => ({
                                ...prev,
                                addOns: prev.addOns.map((a) =>
                                  a.id === addOn.id
                                    ? { ...a, priceINR: Number(e.target.value) || 0 }
                                    : a
                                ),
                              }))
                            }
                            className={INPUT_CLASS}
                          />
                        </div>
                        <div>
                          <label className={LABEL_CLASS}>Billing Mode</label>
                          <select
                            value={addOn.billing}
                            onChange={(e) =>
                              commitCms((prev) => ({
                                ...prev,
                                addOns: prev.addOns.map((a) =>
                                  a.id === addOn.id
                                    ? { ...a, billing: e.target.value as AddOnOption['billing'] }
                                    : a
                                ),
                              }))
                            }
                            className={INPUT_CLASS}
                          >
                            <option value="per-stay">Per Stay</option>
                            <option value="per-night">Per Night</option>
                          </select>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* 5. GALLERY MANAGER */}
          {activeTab === 'gallery' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-2xl font-semibold text-[#0D1E10]">
                    Gallery Photographs ({galleryItems.length})
                  </h2>
                  <p className="text-xs text-[#66635C]">
                    {cloudinaryReady
                      ? `Cloudinary CDN active (${effectiveMedia.cloudName} · ${effectiveMedia.folder}/gallery) — uploaded photos return lightweight WebP/AVIF URLs.`
                      : 'Add an Unsigned Upload Preset in Settings & Backup to upload directly to Cloudinary CDN instead of local storage.'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  {!cloudinaryReady && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('settings')}
                      className="px-3.5 py-2.5 border border-[#8A6724] text-[#8A6724] hover:bg-[#8A6724] hover:text-white text-xs font-semibold uppercase tracking-[0.12em] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Cloud className="w-3.5 h-3.5" />
                      <span>Connect Cloudinary</span>
                    </button>
                  )}
                  <input
                    ref={galleryFileRef}
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={(e) => void handleGalleryUploadFiles(e.target.files)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={galleryBusy}
                    onClick={() => galleryFileRef.current?.click()}
                    className="px-4 py-2.5 bg-[#0B1E0A] hover:bg-[#173615] disabled:opacity-50 text-[#DFC07C] text-xs font-semibold uppercase tracking-[0.13em] inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>
                      {galleryBusy
                        ? cloudinaryReady
                          ? 'Uploading to Cloudinary...'
                          : 'Optimizing...'
                        : cloudinaryReady
                        ? 'Upload to Cloudinary'
                        : 'Upload Photos'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onRestoreGalleryDefaults();
                      notifySaved('Restored default stock gallery photos.');
                    }}
                    className="px-4 py-2.5 border border-[#CFC5B1] hover:border-[#0B1E0A] text-xs font-semibold uppercase tracking-[0.12em] inline-flex items-center gap-2 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Restore Defaults</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {galleryItems.map((item) => (
                  <div
                    key={item.id}
                    className="bg-white border border-[#CFC5B1] overflow-hidden flex flex-col"
                  >
                    <div className="h-44 bg-[#071508] relative overflow-hidden">
                      <ResilientImage
                        src={item.imageUrl}
                        alt={item.title}
                        className="w-full h-full object-cover"
                      />
                      <span
                        className={`absolute bottom-3 left-3 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.1em] ${
                          isCloudinaryUrl(item.imageUrl)
                            ? 'bg-[#071508]/90 text-[#DFC07C] border border-[#DFC07C]/40'
                            : 'bg-white/90 text-[#5C5850] border border-[#CFC5B1]'
                        }`}
                      >
                        {isCloudinaryUrl(item.imageUrl)
                          ? 'Cloudinary CDN'
                          : item.imageUrl.startsWith('data:')
                          ? 'Local Browser'
                          : 'Static Asset'}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          onRemoveGalleryItem(item.id);
                          notifySaved(`Removed "${item.title}" from gallery.`);
                        }}
                        aria-label={`Delete ${item.title}`}
                        className="absolute top-3 right-3 p-2 bg-[#071508]/90 text-[#DFC07C] border border-[#DFC07C]/40 hover:bg-[#DFC07C] hover:text-[#071508] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="p-4 space-y-3">
                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className={LABEL_CLASS}>Title</label>
                          <input
                            type="text"
                            value={item.title}
                            onChange={(e) =>
                              onUpdateGalleryItem({ ...item, title: e.target.value })
                            }
                            className={INPUT_CLASS}
                          />
                        </div>
                        <div>
                          <label className={LABEL_CLASS}>House</label>
                          <select
                            value={item.house}
                            onChange={(e) =>
                              onUpdateGalleryItem({
                                ...item,
                                house: e.target.value as GalleryItem['house'],
                              })
                            }
                            className={INPUT_CLASS}
                          >
                            <option value="Hasiru Farm Stay">Hasiru Farm Stay</option>
                            <option value="Zest 43">Zest 43</option>
                          </select>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className={LABEL_CLASS}>Category</label>
                          <select
                            value={item.category}
                            onChange={(e) =>
                              onUpdateGalleryItem({
                                ...item,
                                category: e.target.value as Exclude<GalleryCategory, 'All'>,
                              })
                            }
                            className={INPUT_CLASS}
                          >
                            <option value="Hasiru Farm Stay">Hasiru Farm Stay</option>
                            <option value="Zest 43">Zest 43</option>
                            <option value="Architecture & Pools">Architecture & Pools</option>
                          </select>
                        </div>
                        <div>
                          <label className={LABEL_CLASS}>Location</label>
                          <input
                            type="text"
                            value={item.location}
                            onChange={(e) =>
                              onUpdateGalleryItem({ ...item, location: e.target.value })
                            }
                            className={INPUT_CLASS}
                          />
                        </div>
                      </div>
                      <div>
                        <label className={LABEL_CLASS}>Caption</label>
                        <input
                          type="text"
                          value={item.caption}
                          onChange={(e) =>
                            onUpdateGalleryItem({ ...item, caption: e.target.value })
                          }
                          className={INPUT_CLASS}
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 6. ABOUT & PILLARS */}
          {activeTab === 'about' && (
            <div className="space-y-6">
              <div className="bg-white border border-[#CFC5B1] p-6 space-y-4">
                <h2 className="font-display text-2xl font-semibold text-[#0D1E10]">
                  Chapter 06 · About Raasa Stays
                </h2>
                <div>
                  <label className={LABEL_CLASS}>Chapter Label</label>
                  <input
                    type="text"
                    value={cms.about.chapterLabel}
                    onChange={(e) =>
                      commitCms((prev) => ({
                        ...prev,
                        about: { ...prev.about, chapterLabel: e.target.value },
                      }))
                    }
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={LABEL_CLASS}>Section Headline</label>
                  <input
                    type="text"
                    value={cms.about.headline}
                    onChange={(e) =>
                      commitCms((prev) => ({
                        ...prev,
                        about: { ...prev.about, headline: e.target.value },
                      }))
                    }
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={LABEL_CLASS}>Editorial Story</label>
                  <textarea
                    rows={3}
                    value={cms.about.description}
                    onChange={(e) =>
                      commitCms((prev) => ({
                        ...prev,
                        about: { ...prev.about, description: e.target.value },
                      }))
                    }
                    className={INPUT_CLASS}
                  />
                </div>
              </div>

              <div className="bg-white border border-[#CFC5B1] p-6 space-y-4">
                <h3 className="font-display text-xl font-semibold text-[#0D1E10]">
                  House Metrics (4 Blocks)
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {cms.about.milestones.map((m, idx) => (
                    <div key={idx} className="p-4 border border-[#DED7C7] grid grid-cols-2 gap-3">
                      <div>
                        <label className={LABEL_CLASS}>Value</label>
                        <input
                          type="text"
                          value={m.value}
                          onChange={(e) =>
                            commitCms((prev) => ({
                              ...prev,
                              about: {
                                ...prev.about,
                                milestones: prev.about.milestones.map((item, i) =>
                                  i === idx ? { ...item, value: e.target.value } : item
                                ),
                              },
                            }))
                          }
                          className={INPUT_CLASS}
                        />
                      </div>
                      <div>
                        <label className={LABEL_CLASS}>Label</label>
                        <input
                          type="text"
                          value={m.label}
                          onChange={(e) =>
                            commitCms((prev) => ({
                              ...prev,
                              about: {
                                ...prev.about,
                                milestones: prev.about.milestones.map((item, i) =>
                                  i === idx ? { ...item, label: e.target.value } : item
                                ),
                              },
                            }))
                          }
                          className={INPUT_CLASS}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-white border border-[#CFC5B1] p-6 space-y-4">
                <h3 className="font-display text-xl font-semibold text-[#0D1E10]">
                  Hospitality Pillars (3 Columns)
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {cms.about.standards.map((std, idx) => (
                    <div key={std.index} className="p-4 border border-[#DED7C7] space-y-3">
                      <div>
                        <label className={LABEL_CLASS}>Pillar Title</label>
                        <input
                          type="text"
                          value={std.title}
                          onChange={(e) =>
                            commitCms((prev) => ({
                              ...prev,
                              about: {
                                ...prev.about,
                                standards: prev.about.standards.map((s, i) =>
                                  i === idx ? { ...s, title: e.target.value } : s
                                ),
                              },
                            }))
                          }
                          className={INPUT_CLASS}
                        />
                      </div>
                      <div>
                        <label className={LABEL_CLASS}>Description</label>
                        <textarea
                          rows={3}
                          value={std.description}
                          onChange={(e) =>
                            commitCms((prev) => ({
                              ...prev,
                              about: {
                                ...prev.about,
                                standards: prev.about.standards.map((s, i) =>
                                  i === idx ? { ...s, description: e.target.value } : s
                                ),
                              },
                            }))
                          }
                          className={INPUT_CLASS}
                        />
                      </div>
                      <div>
                        <label className={LABEL_CLASS}>Footer Metric</label>
                        <input
                          type="text"
                          value={std.metric}
                          onChange={(e) =>
                            commitCms((prev) => ({
                              ...prev,
                              about: {
                                ...prev.about,
                                standards: prev.about.standards.map((s, i) =>
                                  i === idx ? { ...s, metric: e.target.value } : s
                                ),
                              },
                            }))
                          }
                          className={INPUT_CLASS}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* 7. GUEST REVIEWS */}
          {activeTab === 'reviews' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-2xl font-semibold text-[#0D1E10]">
                    Guest Reviews ({cms.testimonials.length})
                  </h2>
                  <p className="text-xs text-[#66635C]">
                    Publish new verified testimonials or edit spotlight stories.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingReview(createEmptyReview())}
                  className="px-4 py-2.5 bg-[#0B1E0A] hover:bg-[#173615] text-[#DFC07C] text-xs font-semibold uppercase tracking-[0.13em] inline-flex items-center gap-2 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Guest Review</span>
                </button>
              </div>

              {editingReview && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!editingReview.guestName.trim() || !editingReview.headline.trim()) return;
                    commitCms(
                      (prev) => ({
                        ...prev,
                        testimonials: upsertTestimonialInList(prev.testimonials, editingReview),
                      }),
                      `Saved review by ${editingReview.guestName}.`
                    );
                    setEditingReview(null);
                  }}
                  className="bg-white border-2 border-[#0B1E0A] p-6 space-y-4"
                >
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div>
                      <label className={LABEL_CLASS}>Guest Name</label>
                      <input
                        type="text"
                        required
                        value={editingReview.guestName}
                        onChange={(e) =>
                          setEditingReview({ ...editingReview, guestName: e.target.value })
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Role / Profession</label>
                      <input
                        type="text"
                        value={editingReview.guestRole}
                        onChange={(e) =>
                          setEditingReview({ ...editingReview, guestRole: e.target.value })
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>House</label>
                      <select
                        value={editingReview.house}
                        onChange={(e) =>
                          setEditingReview({
                            ...editingReview,
                            house: e.target.value as GuestTestimonial['house'],
                          })
                        }
                        className={INPUT_CLASS}
                      >
                        <option value="Hasiru Farm Stay">Hasiru Farm Stay</option>
                        <option value="Zest 43">Zest 43</option>
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div>
                      <label className={LABEL_CLASS}>City</label>
                      <input
                        type="text"
                        value={editingReview.city}
                        onChange={(e) =>
                          setEditingReview({ ...editingReview, city: e.target.value })
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Stay Date</label>
                      <input
                        type="text"
                        value={editingReview.stayDate}
                        onChange={(e) =>
                          setEditingReview({ ...editingReview, stayDate: e.target.value })
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Rating (1 - 5)</label>
                      <input
                        type="number"
                        step="0.1"
                        min="1"
                        max="5"
                        value={editingReview.rating}
                        onChange={(e) =>
                          setEditingReview({
                            ...editingReview,
                            rating: Math.min(5, Math.max(1, Number(e.target.value) || 5)),
                          })
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className={LABEL_CLASS}>Residence / Suite Title</label>
                      <input
                        type="text"
                        value={editingReview.residenceTitle}
                        onChange={(e) =>
                          setEditingReview({ ...editingReview, residenceTitle: e.target.value })
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Quote Headline</label>
                      <input
                        type="text"
                        required
                        value={editingReview.headline}
                        onChange={(e) =>
                          setEditingReview({ ...editingReview, headline: e.target.value })
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Full Review Quote</label>
                    <textarea
                      rows={3}
                      value={editingReview.quote}
                      onChange={(e) =>
                        setEditingReview({ ...editingReview, quote: e.target.value })
                      }
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      type="submit"
                      className="px-5 py-2.5 bg-[#0B1E0A] text-[#DFC07C] text-xs font-semibold uppercase tracking-[0.14em] cursor-pointer"
                    >
                      Save Review
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingReview(null)}
                      className="px-4 py-2.5 border border-[#CFC5B1] text-xs font-semibold uppercase tracking-[0.12em] cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {cms.testimonials.map((review) => (
                  <div key={review.id} className="bg-white border border-[#CFC5B1] p-5 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#8A6724]">
                          {review.house} · {review.rating.toFixed(1)}
                        </p>
                        <h3 className="font-display text-xl font-semibold text-[#0D1E10]">
                          {review.headline}
                        </h3>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setEditingReview(review)}
                          className="px-2.5 py-1 border border-[#CFC5B1] hover:border-[#0B1E0A] text-[11px] font-semibold uppercase tracking-[0.1em] cursor-pointer"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            commitCms(
                              (prev) => ({
                                ...prev,
                                testimonials: deleteTestimonialFromList(
                                  prev.testimonials,
                                  review.id
                                ),
                              }),
                              `Removed review by ${review.guestName}.`
                            )
                          }
                          aria-label={`Delete review by ${review.guestName}`}
                          className="p-1.5 border border-[#CFC5B1] hover:border-[#B91C1C] hover:text-[#B91C1C] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <p className="text-xs text-[#4B4943] leading-relaxed">“{review.quote}”</p>
                    <p className="text-[11px] font-semibold text-[#0D1E10]">
                      {review.guestName} · {review.city} ({review.stayDate})
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 8. GUESTS & BOOKINGS CRM */}
          {activeTab === 'reservations' && (() => {
            const term = guestSearch.trim().toLowerCase();
            const filteredGuests = guestsDirectory.filter((g) => {
              if (!term) return true;
              return (
                g.fullName.toLowerCase().includes(term) ||
                g.email.toLowerCase().includes(term) ||
                (g.phone || '').toLowerCase().includes(term) ||
                g.authProvider.toLowerCase().includes(term)
              );
            });
            const googleGuestsCount = guestsDirectory.filter((g) => g.authProvider === 'google').length;
            const emailGuestsCount = guestsDirectory.filter((g) => g.authProvider !== 'google').length;
            const totalRevenueINR = reservations.reduce(
              (sum, res) => sum + (res.quote?.totalAmount || 0),
              0
            );

            const exportCsv = (
              filename: string,
              headers: string[],
              rows: (string | number | undefined)[][]
            ) => {
              const escapeCell = (val: string | number | undefined) => {
                const str = String(val ?? '');
                if (/[",\n]/.test(str)) {
                  return `"${str.replace(/"/g, '""')}"`;
                }
                return str;
              };
              const csv = [
                headers.map(escapeCell).join(','),
                ...rows.map((r) => r.map(escapeCell).join(',')),
              ].join('\n');
              const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
              const url = URL.createObjectURL(blob);
              const link = document.createElement('a');
              link.href = url;
              link.download = filename;
              link.click();
              URL.revokeObjectURL(url);
            };

            return (
              <div className="space-y-6">
                {/* Header & Export Bar */}
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h2 className="font-display text-2xl font-semibold text-[#0D1E10]">
                      Guests &amp; Bookings CRM
                    </h2>
                    <p className="text-xs text-[#66635C]">
                      Unified guest directory (Google ID &amp; Email/Password) and confirmed stay itineraries for concierge follow-up.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {onRefreshDirectory && (
                      <button
                        type="button"
                        disabled={refreshingDirectory}
                        onClick={async () => {
                          setRefreshingDirectory(true);
                          try {
                            await onRefreshDirectory();
                            notifySaved('Refreshed guest directory and reservations.');
                          } finally {
                            setRefreshingDirectory(false);
                          }
                        }}
                        className="px-3.5 py-2 border border-[#CFC5B1] bg-white hover:border-[#0B1E0A] text-xs font-semibold uppercase tracking-[0.11em] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${refreshingDirectory ? 'animate-spin' : ''}`} />
                        <span>Refresh</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        exportCsv(
                          `raasa-guests-${new Date().toISOString().slice(0, 10)}.csv`,
                          [
                            'Full Name',
                            'Email',
                            'Phone',
                            'WhatsApp',
                            'Login Method',
                            'Role',
                            'Gov ID Status',
                            'Wishlist Stays',
                            'Total Bookings',
                            'Last Active',
                          ],
                          guestsDirectory.map((g) => [
                            g.fullName,
                            g.email,
                            g.phone || '',
                            g.whatsappNumber || g.phone || '',
                            g.authProvider === 'google' ? 'Google ID' : 'Email & Password',
                            g.role || 'guest',
                            g.govIdStatus || 'unverified',
                            (g.wishlistStayIds || []).join('; '),
                            g.totalBookings ?? 0,
                            g.lastLoginAt ? g.lastLoginAt.slice(0, 16).replace('T', ' ') : '',
                          ])
                        );
                        notifySaved('Exported registered guests CSV.');
                      }}
                      className="px-3.5 py-2 border border-[#0B1E0A] bg-white hover:bg-[#0B1E0A] hover:text-[#DFC07C] text-[#0D1E10] text-xs font-semibold uppercase tracking-[0.11em] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Export Guests CSV</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        exportCsv(
                          `raasa-bookings-${new Date().toISOString().slice(0, 10)}.csv`,
                          [
                            'Code',
                            'Status',
                            'Payment Txn ID',
                            'Guest Name',
                            'Email',
                            'Phone / WhatsApp',
                            'Login Method',
                            'Residence',
                            'Check In',
                            'Check Out',
                            'Guests',
                            'Total INR',
                          ],
                          reservations.map((r) => [
                            r.confirmationCode,
                            r.status || 'confirmed',
                            r.paymentTxnId || '',
                            r.guestName,
                            r.guestEmail,
                            r.guestPhone || '',
                            r.authProvider === 'google' ? 'Google ID' : r.authProvider === 'email' ? 'Email & Password' : 'Direct',
                            r.stayTitle,
                            r.checkIn,
                            r.checkOut,
                            r.guests,
                            r.quote.totalAmount,
                          ])
                        );
                        notifySaved('Exported confirmed bookings CSV.');
                      }}
                      className="px-3.5 py-2 bg-[#0B1E0A] hover:bg-[#173615] text-[#DFC07C] text-xs font-semibold uppercase tracking-[0.11em] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Export Bookings CSV</span>
                    </button>
                  </div>
                </div>

                {/* CRM KPI Strip */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="p-4 bg-white border border-[#CFC5B1]">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.13em] text-[#8A6724]">
                      Registered Guests
                    </p>
                    <p className="font-display text-2xl font-semibold text-[#0D1E10] tabular-nums mt-1">
                      {guestsDirectory.length}
                    </p>
                  </div>
                  <div className="p-4 bg-white border border-[#CFC5B1]">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.13em] text-[#8A6724]">
                      Google ID / Email
                    </p>
                    <p className="font-display text-2xl font-semibold text-[#0D1E10] tabular-nums mt-1">
                      {googleGuestsCount} <span className="text-sm font-sans text-[#66635C]">/ {emailGuestsCount}</span>
                    </p>
                  </div>
                  <div className="p-4 bg-white border border-[#CFC5B1]">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.13em] text-[#8A6724]">
                      Confirmed Stays
                    </p>
                    <p className="font-display text-2xl font-semibold text-[#0D1E10] tabular-nums mt-1">
                      {reservations.length}
                    </p>
                  </div>
                  <div className="p-4 bg-white border border-[#CFC5B1]">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.13em] text-[#8A6724]">
                      Booked Value
                    </p>
                    <p className="font-display text-2xl font-semibold text-[#0D1E10] tabular-nums mt-1">
                      {formatINR(totalRevenueINR)}
                    </p>
                  </div>
                </div>

                {/* Section A: Registered Guests Directory */}
                <div className="bg-white border border-[#CFC5B1]">
                  <div className="px-5 py-4 border-b border-[#EFECE4] flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <Users className="w-4 h-4 text-[#8A6724]" />
                      <h3 className="font-display text-xl font-semibold text-[#0D1E10]">
                        Registered Guests Directory ({filteredGuests.length})
                      </h3>
                    </div>
                    <div className="relative w-full sm:w-72">
                      <Search className="w-3.5 h-3.5 text-[#8C867A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="search"
                        value={guestSearch}
                        onChange={(e) => setGuestSearch(e.target.value)}
                        placeholder="Search by name, email, or phone..."
                        aria-label="Search registered guests"
                        className="w-full pl-8 pr-3 py-1.5 text-xs border border-[#CFC5B1] bg-[#FAF8F4] text-[#0D1E10] focus:outline-none focus:border-[#0B1E0A]"
                      />
                    </div>
                  </div>

                  {filteredGuests.length === 0 ? (
                    <div className="p-8 text-center text-sm text-[#54524C]">
                      {guestsDirectory.length === 0
                        ? 'No guests have signed in yet. Once guests sign in with Google ID or Name & Password, their profile appears here automatically.'
                        : 'No registered guests match your search.'}
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead className="bg-[#FAF8F4] border-b border-[#CFC5B1] text-[11px] uppercase tracking-[0.12em] text-[#5C5850]">
                          <tr>
                            <th className="px-4 py-3 font-semibold">Guest Profile</th>
                            <th className="px-4 py-3 font-semibold">Email &amp; Phone / WhatsApp</th>
                            <th className="px-4 py-3 font-semibold">Login &amp; Role</th>
                            <th className="px-4 py-3 font-semibold">Gov ID Proof</th>
                            <th className="px-4 py-3 font-semibold">Activity</th>
                            <th className="px-4 py-3 font-semibold text-right">Last Active</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#EFECE4]">
                          {filteredGuests.map((guest) => {
                            const roleVal: GuestRole = guest.role || 'guest';
                            const govIdVal: GovIdStatus = guest.govIdStatus || 'unverified';
                            const wishlistCount = guest.wishlistStayIds?.length ?? 0;
                            const govIdTone =
                              govIdVal === 'verified'
                                ? 'bg-[#E9F3E8] text-[#0B1E0A] border-[#8BB589]'
                                : govIdVal === 'pending'
                                ? 'bg-[#FDF6E4] text-[#8A6724] border-[#DFC07C]'
                                : 'bg-[#FAF8F4] text-[#66635C] border-[#CFC5B1]';

                            return (
                              <tr key={guest.id || guest.email}>
                                <td className="px-4 py-3">
                                  <div className="flex items-center gap-2.5">
                                    {guest.avatarUrl ? (
                                      <img
                                        src={guest.avatarUrl}
                                        alt={guest.fullName}
                                        className="w-8 h-8 object-cover border border-[#CFC5B1] shrink-0"
                                      />
                                    ) : (
                                      <div className="w-8 h-8 bg-[#0B1E0A] text-[#DFC07C] flex items-center justify-center text-xs font-semibold uppercase shrink-0">
                                        {guest.fullName.slice(0, 1) || 'G'}
                                      </div>
                                    )}
                                    <div className="min-w-0">
                                      <div className="font-medium text-[#0D1E10] truncate">
                                        {guest.fullName}
                                      </div>
                                      <div className="text-[11px] text-[#66635C]">
                                        {wishlistCount} saved {wishlistCount === 1 ? 'stay' : 'stays'}
                                      </div>
                                    </div>
                                  </div>
                                </td>
                                <td className="px-4 py-3">
                                  <div className="text-xs font-medium text-[#0D1E10]">
                                    {guest.email}
                                  </div>
                                  <div className="text-xs text-[#66635C] tabular-nums">
                                    {guest.phone || guest.whatsappNumber || 'No phone provided yet'}
                                  </div>
                                </td>
                                <td className="px-4 py-3">
                                  <div className="flex flex-col gap-1.5 items-start">
                                    <span
                                      className={`inline-block px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.11em] border ${
                                        guest.authProvider === 'google'
                                          ? 'bg-[#0B1E0A] text-[#DFC07C] border-[#0B1E0A]'
                                          : 'bg-[#F4F1EA] text-[#0D1E10] border-[#CFC5B1]'
                                      }`}
                                    >
                                      {guest.authProvider === 'google' ? 'Google ID' : 'Email & Password'}
                                    </span>
                                    <select
                                      aria-label={`Role for ${guest.fullName}`}
                                      value={roleVal}
                                      disabled={!onUpdateGuestRecord || savingCrmId === guest.id}
                                      onChange={async (e) => {
                                        if (!onUpdateGuestRecord) return;
                                        const nextRole = e.target.value as GuestRole;
                                        setSavingCrmId(guest.id);
                                        try {
                                          const ok = await onUpdateGuestRecord(guest.id, { role: nextRole });
                                          if (ok) notifySaved(`Updated ${guest.fullName} role to ${nextRole}.`);
                                        } finally {
                                          setSavingCrmId(null);
                                        }
                                      }}
                                      className="px-2 py-1 text-[11px] uppercase tracking-[0.08em] border border-[#CFC5B1] bg-white text-[#0D1E10] focus:outline-none focus:border-[#0B1E0A] cursor-pointer disabled:opacity-60"
                                    >
                                      <option value="guest">Guest</option>
                                      <option value="host">Host</option>
                                      <option value="admin">Admin</option>
                                    </select>
                                  </div>
                                </td>
                                <td className="px-4 py-3">
                                  <select
                                    aria-label={`Government ID verification status for ${guest.fullName}`}
                                    value={govIdVal}
                                    disabled={!onUpdateGuestRecord || savingCrmId === guest.id}
                                    onChange={async (e) => {
                                      if (!onUpdateGuestRecord) return;
                                      const nextStatus = e.target.value as GovIdStatus;
                                      setSavingCrmId(guest.id);
                                      try {
                                        const ok = await onUpdateGuestRecord(guest.id, {
                                          govIdStatus: nextStatus,
                                        });
                                        if (ok) {
                                          notifySaved(
                                            `Gov ID status for ${guest.fullName} marked ${nextStatus}.`
                                          );
                                        }
                                      } finally {
                                        setSavingCrmId(null);
                                      }
                                    }}
                                    className={`px-2 py-1 text-[11px] font-semibold uppercase tracking-[0.08em] border focus:outline-none cursor-pointer disabled:opacity-60 ${govIdTone}`}
                                  >
                                    <option value="unverified">Unverified</option>
                                    <option value="pending">Pending Check</option>
                                    <option value="verified">ID Verified</option>
                                  </select>
                                </td>
                                <td className="px-4 py-3 font-semibold tabular-nums text-[#0D1E10]">
                                  {guest.totalBookings ?? 0}{' '}
                                  <span className="text-[11px] font-normal text-[#66635C]">
                                    {(guest.totalBookings ?? 0) === 1 ? 'stay' : 'stays'}
                                  </span>
                                </td>
                                <td className="px-4 py-3 text-right text-xs text-[#66635C] tabular-nums whitespace-nowrap">
                                  {guest.lastLoginAt
                                    ? new Date(guest.lastLoginAt).toLocaleDateString('en-IN', {
                                        day: '2-digit',
                                        month: 'short',
                                        year: 'numeric',
                                      })
                                    : '—'}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Section B: Confirmed Guest Reservations */}
                <div className="bg-white border border-[#CFC5B1]">
                  <div className="px-5 py-4 border-b border-[#EFECE4] flex items-center justify-between gap-3">
                    <h3 className="font-display text-xl font-semibold text-[#0D1E10]">
                      Guest Reservations &amp; Payment Ledger ({reservations.length})
                    </h3>
                    <span className="text-[11px] uppercase tracking-[0.12em] text-[#66635C]">
                      Concierge Queue
                    </span>
                  </div>

                  {reservations.length === 0 ? (
                    <div className="p-10 text-center text-sm text-[#54524C]">
                      No active reservations at the moment.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead className="bg-[#FAF8F4] border-b border-[#CFC5B1] text-[11px] uppercase tracking-[0.12em] text-[#5C5850]">
                          <tr>
                            <th className="px-4 py-3 font-semibold">Code &amp; Status</th>
                            <th className="px-4 py-3 font-semibold">Guest &amp; Contact</th>
                            <th className="px-4 py-3 font-semibold">Residence &amp; Dates</th>
                            <th className="px-4 py-3 font-semibold">Razorpay / UPI Ref</th>
                            <th className="px-4 py-3 font-semibold">Total INR</th>
                            <th className="px-4 py-3 font-semibold text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#EFECE4]">
                          {reservations.map((res) => {
                            const statusVal: ReservationStatus = res.status || 'confirmed';
                            const currentTxn =
                              txnDrafts[res.id] !== undefined
                                ? txnDrafts[res.id]
                                : res.paymentTxnId || '';
                            const statusTone =
                              statusVal === 'completed'
                                ? 'bg-[#E9F3E8] text-[#0B1E0A] border-[#8BB589]'
                                : statusVal === 'cancelled'
                                ? 'bg-[#FDECEC] text-[#991B1B] border-[#E5A4A4]'
                                : 'bg-[#FDF6E4] text-[#8A6724] border-[#DFC07C]';

                            return (
                              <tr key={res.id}>
                                <td className="px-4 py-3 whitespace-nowrap">
                                  <div className="font-semibold tabular-nums text-[#8A6724]">
                                    {res.confirmationCode}
                                  </div>
                                  <select
                                    aria-label={`Booking status for ${res.confirmationCode}`}
                                    value={statusVal}
                                    disabled={!onUpdateReservationRecord || savingCrmId === res.id}
                                    onChange={async (e) => {
                                      if (!onUpdateReservationRecord) return;
                                      const nextStatus = e.target.value as ReservationStatus;
                                      setSavingCrmId(res.id);
                                      try {
                                        const ok = await onUpdateReservationRecord(res.id, {
                                          status: nextStatus,
                                        });
                                        if (ok) {
                                          notifySaved(
                                            `Reservation ${res.confirmationCode} marked ${nextStatus}.`
                                          );
                                        }
                                      } finally {
                                        setSavingCrmId(null);
                                      }
                                    }}
                                    className={`mt-1 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] border focus:outline-none cursor-pointer disabled:opacity-60 ${statusTone}`}
                                  >
                                    <option value="confirmed">Confirmed</option>
                                    <option value="completed">Completed</option>
                                    <option value="cancelled">Cancelled</option>
                                  </select>
                                </td>
                                <td className="px-4 py-3">
                                  <div className="font-medium text-[#0D1E10] flex items-center gap-2 flex-wrap">
                                    <span>{res.guestName}</span>
                                    {res.authProvider && (
                                      <span className="px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.1em] border border-[#DCD4C2] text-[#66635C] bg-[#FAF8F4]">
                                        {res.authProvider === 'google' ? 'Google' : 'Email'}
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-xs text-[#66635C]">{res.guestEmail}</div>
                                  {res.guestPhone && (
                                    <div className="text-xs font-medium text-[#0B1E0A] tabular-nums">
                                      {res.guestPhone}
                                    </div>
                                  )}
                                </td>
                                <td className="px-4 py-3">
                                  <div className="font-medium text-[#0D1E10]">{res.stayTitle}</div>
                                  <div className="text-xs text-[#66635C] tabular-nums">
                                    {res.checkIn} &rarr; {res.checkOut} · {res.guests} guests
                                  </div>
                                </td>
                                <td className="px-4 py-3">
                                  <div className="flex items-center gap-1.5 min-w-[190px]">
                                    <input
                                      type="text"
                                      value={currentTxn}
                                      onChange={(e) =>
                                        setTxnDrafts((prev) => ({
                                          ...prev,
                                          [res.id]: e.target.value,
                                        }))
                                      }
                                      placeholder="pay_... / UPI Ref"
                                      aria-label={`Payment transaction reference for ${res.confirmationCode}`}
                                      className="w-full px-2 py-1 text-xs font-mono border border-[#CFC5B1] bg-[#FAF8F4] text-[#0D1E10] focus:outline-none focus:border-[#0B1E0A]"
                                    />
                                    <button
                                      type="button"
                                      disabled={!onUpdateReservationRecord || savingCrmId === res.id}
                                      onClick={async () => {
                                        if (!onUpdateReservationRecord) return;
                                        setSavingCrmId(res.id);
                                        try {
                                          const ok = await onUpdateReservationRecord(res.id, {
                                            paymentTxnId: currentTxn.trim(),
                                          });
                                          if (ok) {
                                            notifySaved(
                                              `Saved payment ref for ${res.confirmationCode}.`
                                            );
                                          }
                                        } finally {
                                          setSavingCrmId(null);
                                        }
                                      }}
                                      className="px-2.5 py-1 border border-[#0B1E0A] bg-[#0B1E0A] text-[#DFC07C] text-[10px] font-semibold uppercase tracking-[0.1em] hover:bg-[#173615] cursor-pointer disabled:opacity-50 shrink-0"
                                    >
                                      Save
                                    </button>
                                  </div>
                                </td>
                                <td className="px-4 py-3 font-semibold tabular-nums whitespace-nowrap">
                                  {formatINR(res.quote.totalAmount)}
                                </td>
                                <td className="px-4 py-3 text-right whitespace-nowrap">
                                  <div className="inline-flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        const ok = await downloadReservationVoucherPdf(res);
                                        if (ok) {
                                          notifySaved(`Downloaded PDF voucher ${res.confirmationCode}.`);
                                        }
                                      }}
                                      title="Download official PDF booking voucher"
                                      className="px-2.5 py-1 border border-[#CFC5B1] bg-white hover:border-[#0B1E0A] text-[#0D1E10] text-[11px] font-semibold uppercase tracking-[0.08em] inline-flex items-center gap-1 cursor-pointer"
                                    >
                                      <Download className="w-3 h-3" />
                                      <span>PDF</span>
                                    </button>
                                    {adminToken && (
                                      <button
                                        type="button"
                                        disabled={savingCrmId === `email-${res.id}`}
                                        onClick={async () => {
                                          setSavingCrmId(`email-${res.id}`);
                                          try {
                                            const emailRes = await resendReservationEmailOnServer(
                                              res.id,
                                              adminToken
                                            );
                                            if (emailRes.emailStatus?.message) {
                                              notifySaved(emailRes.emailStatus.message);
                                            } else if (emailRes.error) {
                                              notifySaved(emailRes.error);
                                            }
                                          } finally {
                                            setSavingCrmId(null);
                                          }
                                        }}
                                        title="Resend confirmation email with PDF voucher"
                                        className="px-2.5 py-1 border border-[#CFC5B1] bg-white hover:border-[#0B1E0A] text-[#0D1E10] text-[11px] font-semibold uppercase tracking-[0.08em] inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                      >
                                        <Mail className="w-3 h-3" />
                                        <span>Email</span>
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => {
                                        onCancelReservation(res.id);
                                        notifySaved(`Cancelled reservation ${res.confirmationCode}.`);
                                      }}
                                      className="px-2.5 py-1 border border-[#CFC5B1] hover:border-[#B91C1C] hover:text-[#B91C1C] text-[11px] font-semibold uppercase tracking-[0.08em] cursor-pointer"
                                    >
                                      Remove
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            );
          })()}

          {/* 9. SEO & METADATA */}
          {activeTab === 'seo' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-2xl font-semibold text-[#0D1E10]">
                    SEO &amp; Open Graph Metadata
                  </h2>
                  <p className="text-xs text-[#66635C]">
                    Configure search engine titles, descriptions, canonical URLs, and Open Graph social sharing cards stored in CMS state.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    commitCms(
                      (prev) => ({
                        ...prev,
                        seo: { ...INITIAL_CMS_STATE.seo },
                        plugins: updatePluginSettingsInList(prev.plugins, 'seo-meta-manager', {
                          metaTitle: INITIAL_CMS_STATE.seo.metaTitle,
                          metaDescription: INITIAL_CMS_STATE.seo.metaDescription,
                        }),
                      }),
                      'Restored default SEO & Open Graph metadata.'
                    )
                  }
                  className="px-4 py-2 border border-[#CFC5B1] hover:border-[#0B1E0A] text-xs font-semibold uppercase tracking-[0.12em] inline-flex items-center gap-2 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset SEO Defaults</span>
                </button>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Left Column: Search & Open Graph Editors */}
                <div className="lg:col-span-7 space-y-6">
                  <div className="bg-white border border-[#CFC5B1] p-6 space-y-4">
                    <h3 className="font-display text-xl font-semibold text-[#0D1E10]">
                      Search Engine Meta Tags
                    </h3>

                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <label htmlFor="cms-seo-meta-title" className={LABEL_CLASS}>
                          Meta Title
                        </label>
                        <span className="text-[11px] text-[#66635C] tabular-nums">
                          {cms.seo.metaTitle.length} / 60 chars
                        </span>
                      </div>
                      <input
                        id="cms-seo-meta-title"
                        type="text"
                        value={cms.seo.metaTitle}
                        onChange={(e) => {
                          const nextTitle = e.target.value;
                          commitCms((prev) => ({
                            ...prev,
                            seo: { ...prev.seo, metaTitle: nextTitle },
                            plugins: updatePluginSettingsInList(prev.plugins, 'seo-meta-manager', {
                              metaTitle: nextTitle,
                            }),
                          }));
                        }}
                        className={INPUT_CLASS}
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <label htmlFor="cms-seo-meta-desc" className={LABEL_CLASS}>
                          Meta Description
                        </label>
                        <span className="text-[11px] text-[#66635C] tabular-nums">
                          {cms.seo.metaDescription.length} / 160 chars
                        </span>
                      </div>
                      <textarea
                        id="cms-seo-meta-desc"
                        rows={3}
                        value={cms.seo.metaDescription}
                        onChange={(e) => {
                          const nextDesc = e.target.value;
                          commitCms((prev) => ({
                            ...prev,
                            seo: { ...prev.seo, metaDescription: nextDesc },
                            plugins: updatePluginSettingsInList(prev.plugins, 'seo-meta-manager', {
                              metaDescription: nextDesc,
                            }),
                          }));
                        }}
                        className={INPUT_CLASS}
                      />
                    </div>

                    <div>
                      <label htmlFor="cms-seo-keywords" className={LABEL_CLASS}>
                        Meta Keywords (Comma Separated)
                      </label>
                      <input
                        id="cms-seo-keywords"
                        type="text"
                        value={cms.seo.keywords}
                        onChange={(e) =>
                          commitCms((prev) => ({
                            ...prev,
                            seo: { ...prev.seo, keywords: e.target.value },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label htmlFor="cms-seo-canonical" className={LABEL_CLASS}>
                          Canonical URL
                        </label>
                        <input
                          id="cms-seo-canonical"
                          type="text"
                          value={cms.seo.canonicalUrl}
                          onChange={(e) =>
                            commitCms((prev) => ({
                              ...prev,
                              seo: { ...prev.seo, canonicalUrl: e.target.value },
                            }))
                          }
                          className={INPUT_CLASS}
                        />
                      </div>
                      <div>
                        <label htmlFor="cms-seo-robots" className={LABEL_CLASS}>
                          Search Indexing (Robots)
                        </label>
                        <select
                          id="cms-seo-robots"
                          value={cms.seo.robotsDirective}
                          onChange={(e) =>
                            commitCms((prev) => ({
                              ...prev,
                              seo: {
                                ...prev.seo,
                                robotsDirective: e.target.value as SiteCmsState['seo']['robotsDirective'],
                              },
                            }))
                          }
                          className={INPUT_CLASS}
                        >
                          <option value="index, follow">Index &amp; Follow (Public)</option>
                          <option value="noindex, follow">Noindex, Follow</option>
                          <option value="noindex, nofollow">Noindex, Nofollow (Private)</option>
                        </select>
                      </div>
                    </div>
                  </div>

                  <div className="bg-white border border-[#CFC5B1] p-6 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="font-display text-xl font-semibold text-[#0D1E10]">
                        Open Graph &amp; Social Cards
                      </h3>
                      <button
                        type="button"
                        onClick={() =>
                          commitCms(
                            (prev) => ({
                              ...prev,
                              seo: {
                                ...prev.seo,
                                ogTitle: prev.seo.metaTitle,
                                ogDescription: prev.seo.metaDescription,
                              },
                            }),
                            'Copied meta title & description to Open Graph fields.'
                          )
                        }
                        className="text-xs font-semibold uppercase tracking-[0.11em] text-[#8A6724] hover:underline cursor-pointer"
                      >
                        Sync from Meta Tags
                      </button>
                    </div>

                    <div>
                      <label htmlFor="cms-seo-og-title" className={LABEL_CLASS}>
                        Open Graph Title (og:title)
                      </label>
                      <input
                        id="cms-seo-og-title"
                        type="text"
                        value={cms.seo.ogTitle}
                        onChange={(e) =>
                          commitCms((prev) => ({
                            ...prev,
                            seo: { ...prev.seo, ogTitle: e.target.value },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>

                    <div>
                      <label htmlFor="cms-seo-og-desc" className={LABEL_CLASS}>
                        Open Graph Description (og:description)
                      </label>
                      <textarea
                        id="cms-seo-og-desc"
                        rows={2}
                        value={cms.seo.ogDescription}
                        onChange={(e) =>
                          commitCms((prev) => ({
                            ...prev,
                            seo: { ...prev.seo, ogDescription: e.target.value },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                      <div className="sm:col-span-8">
                        <label htmlFor="cms-seo-og-image" className={LABEL_CLASS}>
                          Open Graph Image URL (og:image)
                        </label>
                        <input
                          id="cms-seo-og-image"
                          type="text"
                          value={cms.seo.ogImage}
                          onChange={(e) =>
                            commitCms((prev) => ({
                              ...prev,
                              seo: { ...prev.seo, ogImage: e.target.value },
                            }))
                          }
                          className={INPUT_CLASS}
                        />
                      </div>
                      <div className="sm:col-span-4">
                        <input
                          ref={ogImageFileRef}
                          type="file"
                          accept="image/*"
                          onChange={(e) => void handleOgImageUpload(e)}
                          className="hidden"
                        />
                        <button
                          type="button"
                          disabled={uploadingSlot === 'og-image'}
                          onClick={() => ogImageFileRef.current?.click()}
                          className="w-full py-2.5 px-4 border border-[#0B1E0A] text-[#0B1E0A] hover:bg-[#0B1E0A] hover:text-[#DFC07C] disabled:opacity-50 text-xs font-semibold uppercase tracking-[0.12em] inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
                        >
                          <Upload className="w-3.5 h-3.5" />
                          <span>
                            {uploadingSlot === 'og-image'
                              ? 'Uploading...'
                              : cloudinaryReady
                              ? 'Upload to Cloudinary'
                              : 'Upload Image'}
                          </span>
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label htmlFor="cms-seo-og-type" className={LABEL_CLASS}>
                          Open Graph Type (og:type)
                        </label>
                        <select
                          id="cms-seo-og-type"
                          value={cms.seo.ogType}
                          onChange={(e) =>
                            commitCms((prev) => ({
                              ...prev,
                              seo: {
                                ...prev.seo,
                                ogType: e.target.value as SiteCmsState['seo']['ogType'],
                              },
                            }))
                          }
                          className={INPUT_CLASS}
                        >
                          <option value="website">website</option>
                          <option value="business.business">business.business</option>
                          <option value="article">article</option>
                        </select>
                      </div>
                      <div>
                        <label htmlFor="cms-seo-twitter-card" className={LABEL_CLASS}>
                          Twitter / X Card Format
                        </label>
                        <select
                          id="cms-seo-twitter-card"
                          value={cms.seo.twitterCard}
                          onChange={(e) =>
                            commitCms((prev) => ({
                              ...prev,
                              seo: {
                                ...prev.seo,
                                twitterCard: e.target.value as SiteCmsState['seo']['twitterCard'],
                              },
                            }))
                          }
                          className={INPUT_CLASS}
                        >
                          <option value="summary_large_image">Summary Large Image</option>
                          <option value="summary">Compact Summary</option>
                        </select>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Right Column: Live Search & Social Share Card Previews */}
                <div className="lg:col-span-5 space-y-6">
                  <div className="bg-white border border-[#CFC5B1] p-6 space-y-3">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8A6724]">
                      Search Result Preview
                    </p>
                    <div className="p-4 border border-[#E5DFD2] bg-[#FAF8F4] space-y-1">
                      <p className="text-xs text-[#3C4A3B] truncate">
                        {cms.seo.canonicalUrl || 'https://www.raasastays.com'}
                      </p>
                      <p className="font-display text-xl font-semibold text-[#0B1E0A] leading-snug">
                        {cms.seo.metaTitle || cms.brand.siteTitle}
                      </p>
                      <p className="text-xs text-[#54524C] leading-relaxed">
                        {cms.seo.metaDescription}
                      </p>
                    </div>
                  </div>

                  <div className="bg-white border border-[#CFC5B1] p-6 space-y-3">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8A6724]">
                      Open Graph Share Card Preview
                    </p>
                    <div className="border border-[#D5CCB8] bg-[#FAF8F4] overflow-hidden">
                      <div className="h-44 bg-[#071508] overflow-hidden">
                        <ResilientImage
                          src={cms.seo.ogImage || cms.hero.backgroundImageUrl}
                          alt="Open Graph share preview"
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="p-4 space-y-1">
                        <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#66635C]">
                          {cms.brand.websiteUrl} · {cms.seo.ogType}
                        </p>
                        <p className="font-display text-lg font-semibold text-[#0D1E10] leading-snug">
                          {cms.seo.ogTitle || cms.seo.metaTitle}
                        </p>
                        <p className="text-xs text-[#54524C] line-clamp-2">
                          {cms.seo.ogDescription || cms.seo.metaDescription}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 10. WORDPRESS-STYLE PLUGINS DIRECTORY */}
          {activeTab === 'plugins' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-2xl font-semibold text-[#0D1E10]">
                    Installed Plugins ({cms.plugins.length})
                  </h2>
                  <p className="text-xs text-[#66635C]">
                    Activate, configure, search, or install new WordPress-style feature plugins across your live site.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setShowPluginLibrary((prev) => !prev);
                      setShowAddPluginForm(false);
                    }}
                    className="px-4 py-2.5 border border-[#0B1E0A] text-[#0D1E10] hover:bg-[#0B1E0A] hover:text-[#DFC07C] text-xs font-semibold uppercase tracking-[0.12em] inline-flex items-center gap-2 cursor-pointer transition-colors"
                  >
                    <Plug className="w-3.5 h-3.5" />
                    <span>Add from Plugin Library</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowAddPluginForm((prev) => !prev);
                      setShowPluginLibrary(false);
                    }}
                    className="px-4 py-2.5 bg-[#0B1E0A] hover:bg-[#173615] text-[#DFC07C] text-xs font-semibold uppercase tracking-[0.13em] inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Install Custom Plugin</span>
                  </button>
                </div>
              </div>

              {/* WordPress-style One-Click Plugin Library */}
              {showPluginLibrary && (
                <div className="bg-white border-2 border-[#0B1E0A] p-6 space-y-4">
                  <div className="flex items-center justify-between gap-4 pb-3 border-b border-[#EFECE4]">
                    <div>
                      <h3 className="font-display text-xl font-semibold text-[#0D1E10]">
                        Raasa Plugin Directory (One-Click Install)
                      </h3>
                      <p className="text-xs text-[#66635C]">
                        Install ready-made WordPress-style modules and configure their copy or placement.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowPluginLibrary(false)}
                      className="p-1.5 border border-[#CFC5B1] cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {PLUGIN_LIBRARY_TEMPLATES.map((tpl) => (
                      <div
                        key={tpl.templateId}
                        className="p-4 border border-[#DED7C7] bg-[#FAF8F4] flex flex-col justify-between gap-4"
                      >
                        <div>
                          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#8A6724] mb-1">
                            {tpl.category} · {tpl.placement}
                          </p>
                          <h4 className="font-display text-lg font-semibold text-[#0D1E10] mb-1">
                            {tpl.name}
                          </h4>
                          <p className="text-xs text-[#54524C] leading-relaxed">
                            {tpl.description}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            commitCms(
                              (prev) => ({
                                ...prev,
                                plugins: addCustomPluginToList(prev.plugins, {
                                  name: tpl.name,
                                  category: tpl.category,
                                  description: tpl.description,
                                  kicker: tpl.kicker,
                                  heading: tpl.heading,
                                  body: tpl.body,
                                  ctaLabel: tpl.ctaLabel,
                                  targetSection: tpl.targetSection,
                                  placement: tpl.placement,
                                }),
                              }),
                              `Installed "${tpl.name}".`
                            );
                            setShowPluginLibrary(false);
                          }}
                          className="w-full py-2 px-3 bg-[#0B1E0A] hover:bg-[#173615] text-[#DFC07C] text-[11px] font-semibold uppercase tracking-[0.12em] cursor-pointer"
                        >
                          Install &amp; Activate
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Add Custom Plugin Form */}
              {showAddPluginForm && (
                <form
                  onSubmit={handleAddCustomPlugin}
                  className="bg-white border-2 border-[#0B1E0A] p-6 space-y-4"
                >
                  <div className="flex items-center justify-between gap-4 pb-3 border-b border-[#EFECE4]">
                    <h3 className="font-display text-xl font-semibold text-[#0D1E10]">
                      Create &amp; Install Custom Feature Plugin
                    </h3>
                    <button
                      type="button"
                      onClick={() => setShowAddPluginForm(false)}
                      className="p-1.5 border border-[#CFC5B1] cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div>
                      <label htmlFor="new-plugin-name" className={LABEL_CLASS}>
                        Plugin Name
                      </label>
                      <input
                        id="new-plugin-name"
                        type="text"
                        required
                        placeholder="e.g. Monsoon Weekend Retreat Promo"
                        value={newPluginDraft.name}
                        onChange={(e) =>
                          setNewPluginDraft({ ...newPluginDraft, name: e.target.value })
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label htmlFor="new-plugin-category" className={LABEL_CLASS}>
                        Category
                      </label>
                      <select
                        id="new-plugin-category"
                        value={newPluginDraft.category}
                        onChange={(e) =>
                          setNewPluginDraft({
                            ...newPluginDraft,
                            category: e.target.value as PluginCategory,
                          })
                        }
                        className={INPUT_CLASS}
                      >
                        <option value="Custom Block">Custom Block</option>
                        <option value="Marketing">Marketing</option>
                        <option value="Concierge">Concierge</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="new-plugin-placement" className={LABEL_CLASS}>
                        Page Placement
                      </label>
                      <select
                        id="new-plugin-placement"
                        value={newPluginDraft.placement}
                        onChange={(e) =>
                          setNewPluginDraft({ ...newPluginDraft, placement: e.target.value })
                        }
                        className={INPUT_CLASS}
                      >
                        <option value="above-footer">Above Footer</option>
                        <option value="below-hero">Below Hero Section</option>
                        <option value="below-flagships">Below Flagship Houses</option>
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="new-plugin-kicker" className={LABEL_CLASS}>
                        Section Kicker
                      </label>
                      <input
                        id="new-plugin-kicker"
                        type="text"
                        placeholder="e.g. Limited Bengaluru Offer"
                        value={newPluginDraft.kicker}
                        onChange={(e) =>
                          setNewPluginDraft({ ...newPluginDraft, kicker: e.target.value })
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label htmlFor="new-plugin-heading" className={LABEL_CLASS}>
                        Live Section Heading
                      </label>
                      <input
                        id="new-plugin-heading"
                        type="text"
                        placeholder="e.g. Complimentary Orchard Dinner for Direct Bookings"
                        value={newPluginDraft.heading}
                        onChange={(e) =>
                          setNewPluginDraft({ ...newPluginDraft, heading: e.target.value })
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                  </div>
                  <div>
                    <label htmlFor="new-plugin-body" className={LABEL_CLASS}>
                      Live Content Body
                    </label>
                    <textarea
                      id="new-plugin-body"
                      rows={2}
                      placeholder="Describe the offer or section rendered on the storefront..."
                      value={newPluginDraft.body}
                      onChange={(e) =>
                        setNewPluginDraft({ ...newPluginDraft, body: e.target.value })
                      }
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="new-plugin-cta" className={LABEL_CLASS}>
                        Button Label
                      </label>
                      <input
                        id="new-plugin-cta"
                        type="text"
                        value={newPluginDraft.ctaLabel}
                        onChange={(e) =>
                          setNewPluginDraft({ ...newPluginDraft, ctaLabel: e.target.value })
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label htmlFor="new-plugin-desc" className={LABEL_CLASS}>
                        Admin Directory Notes
                      </label>
                      <input
                        id="new-plugin-desc"
                        type="text"
                        value={newPluginDraft.description}
                        onChange={(e) =>
                          setNewPluginDraft({ ...newPluginDraft, description: e.target.value })
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      type="submit"
                      className="px-5 py-2.5 bg-[#0B1E0A] text-[#DFC07C] text-xs font-semibold uppercase tracking-[0.14em] cursor-pointer"
                    >
                      Install &amp; Activate Plugin
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowAddPluginForm(false)}
                      className="px-4 py-2.5 border border-[#CFC5B1] text-xs font-semibold uppercase tracking-[0.12em] cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}

              {/* Search & Category Filter Strip */}
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="flex flex-wrap gap-2">
                  {PLUGIN_CATEGORIES.map((cat) => {
                    const selected = pluginFilter === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setPluginFilter(cat)}
                        className={`px-3.5 py-2 text-xs font-semibold uppercase tracking-[0.11em] border cursor-pointer transition-colors ${
                          selected
                            ? 'bg-[#0B1E0A] text-[#DFC07C] border-[#0B1E0A]'
                            : 'bg-white text-[#4B4943] border-[#CFC5B1] hover:border-[#0B1E0A]'
                        }`}
                      >
                        {cat}
                      </button>
                    );
                  })}
                </div>
                <div className="relative w-full md:w-64">
                  <Search className="w-3.5 h-3.5 text-[#66635C] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={pluginSearch}
                    onChange={(e) => setPluginSearch(e.target.value)}
                    placeholder="Search plugins..."
                    aria-label="Search installed plugins"
                    className="w-full pl-8 pr-3 py-2 text-xs border border-[#CFC5B1] bg-white text-[#0D1E10] focus:outline-none focus:border-[#0B1E0A]"
                  />
                </div>
              </div>

              {/* Plugin Directory Cards */}
              <div className="space-y-4">
                {filteredPlugins.map((plugin: CmsPlugin) => {
                  const expanded = expandedPluginId === plugin.id;
                  const settingEntries = Object.entries(plugin.settings);
                  return (
                    <div
                      key={plugin.id}
                      className={`bg-white border p-5 transition-colors ${
                        plugin.enabled ? 'border-[#0B1E0A]' : 'border-[#CFC5B1]'
                      }`}
                    >
                      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2.5">
                            <h3 className="font-display text-xl font-semibold text-[#0D1E10]">
                              {plugin.name}
                            </h3>
                            <span className="px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] bg-[#FAF8F4] border border-[#DCD4C2] text-[#5C5850]">
                              {plugin.category}
                            </span>
                            <span className="text-[11px] text-[#66635C] tabular-nums">
                              v{plugin.version} · {plugin.author}
                            </span>
                          </div>
                          <p className="text-sm text-[#54524C] max-w-2xl">{plugin.description}</p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              commitCms(
                                (prev) => ({
                                  ...prev,
                                  plugins: togglePluginInList(prev.plugins, plugin.id),
                                }),
                                `${plugin.name} ${plugin.enabled ? 'deactivated' : 'activated'}.`
                              )
                            }
                            className={`px-4 py-2 text-xs font-semibold uppercase tracking-[0.12em] border cursor-pointer transition-colors ${
                              plugin.enabled
                                ? 'bg-[#0B1E0A] text-[#DFC07C] border-[#0B1E0A]'
                                : 'bg-[#FAF8F4] text-[#0D1E10] border-[#0B1E0A] hover:bg-[#0B1E0A] hover:text-[#DFC07C]'
                            }`}
                          >
                            {plugin.enabled ? 'Deactivate' : 'Activate'}
                          </button>

                          {settingEntries.length > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedPluginId(expanded ? null : plugin.id)
                              }
                              className="px-3.5 py-2 border border-[#CFC5B1] hover:border-[#0B1E0A] text-xs font-semibold uppercase tracking-[0.12em] cursor-pointer"
                            >
                              {expanded ? 'Hide Settings' : 'Configure'}
                            </button>
                          )}

                          {plugin.isCustom && (
                            <button
                              type="button"
                              onClick={() =>
                                commitCms(
                                  (prev) => ({
                                    ...prev,
                                    plugins: removeCustomPluginFromList(prev.plugins, plugin.id),
                                  }),
                                  `Deleted custom plugin "${plugin.name}".`
                                )
                              }
                              aria-label={`Delete custom plugin ${plugin.name}`}
                              className="p-2 border border-[#CFC5B1] hover:border-[#B91C1C] hover:text-[#B91C1C] cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>

                      {expanded && settingEntries.length > 0 && (
                        <div className="mt-5 pt-5 border-t border-[#EFECE4] grid grid-cols-1 md:grid-cols-2 gap-4">
                          {settingEntries.map(([key, value]) => {
                            const handleSettingChange = (nextVal: string) =>
                              commitCms((prev) => ({
                                ...prev,
                                plugins: updatePluginSettingsInList(prev.plugins, plugin.id, {
                                  [key]: nextVal,
                                }),
                              }));

                            return (
                              <div
                                key={key}
                                className={
                                  key === 'customCss' || key === 'body' || key === 'message'
                                    ? 'md:col-span-2'
                                    : ''
                                }
                              >
                                <label className={LABEL_CLASS}>
                                  {key.replace(/([A-Z])/g, ' $1').trim()}
                                </label>
                                {key === 'placement' ? (
                                  <select
                                    value={value}
                                    onChange={(e) => handleSettingChange(e.target.value)}
                                    className={INPUT_CLASS}
                                  >
                                    <option value="above-footer">Above Footer</option>
                                    <option value="below-hero">Below Hero Section</option>
                                    <option value="below-flagships">Below Flagship Houses</option>
                                  </select>
                                ) : key === 'tone' ? (
                                  <select
                                    value={value}
                                    onChange={(e) => handleSettingChange(e.target.value)}
                                    className={INPUT_CLASS}
                                  >
                                    <option value="gold">Gold Editorial</option>
                                    <option value="emerald">Emerald Dark</option>
                                  </select>
                                ) : key === 'targetSection' ? (
                                  <select
                                    value={value}
                                    onChange={(e) => handleSettingChange(e.target.value)}
                                    className={INPUT_CLASS}
                                  >
                                    <option value="collections">Residences (Chapter 04)</option>
                                    <option value="flagships">Our Houses (Chapter 03)</option>
                                    <option value="gallery">Gallery (Chapter 05)</option>
                                    <option value="about">About (Chapter 06)</option>
                                    <option value="reviews">Reviews (Chapter 07)</option>
                                  </select>
                                ) : key === 'customCss' || key === 'body' || key === 'message' ? (
                                  <textarea
                                    rows={key === 'customCss' ? 4 : 2}
                                    value={value}
                                    onChange={(e) => handleSettingChange(e.target.value)}
                                    className={INPUT_CLASS}
                                  />
                                ) : (
                                  <input
                                    type="text"
                                    value={value}
                                    onChange={(e) => handleSettingChange(e.target.value)}
                                    className={INPUT_CLASS}
                                  />
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 10. SETTINGS & JSON BACKUP */}
          {activeTab === 'settings' && (
            <div className="space-y-6">
              <div className="bg-white border border-[#CFC5B1] p-6 space-y-4">
                <h2 className="font-display text-2xl font-semibold text-[#0D1E10]">
                  Brand, Footer &amp; Access Settings
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className={LABEL_CLASS}>Site Title</label>
                    <input
                      type="text"
                      value={cms.brand.siteTitle}
                      onChange={(e) =>
                        commitCms((prev) => ({
                          ...prev,
                          brand: { ...prev.brand, siteTitle: e.target.value },
                        }))
                      }
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Bookings &amp; Confirmations Email (SMTP)</label>
                    <input
                      type="email"
                      value={cms.brand.bookingsEmail || cms.brand.contactEmail}
                      onChange={(e) =>
                        commitCms((prev) => ({
                          ...prev,
                          brand: {
                            ...prev.brand,
                            contactEmail: e.target.value,
                            bookingsEmail: e.target.value,
                          },
                        }))
                      }
                      placeholder="bookings@raasastays.com"
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Guest Support &amp; Cancellations Email</label>
                    <input
                      type="email"
                      value={cms.brand.supportEmail || 'support@raasastays.com'}
                      onChange={(e) =>
                        commitCms((prev) => ({
                          ...prev,
                          brand: { ...prev.brand, supportEmail: e.target.value },
                        }))
                      }
                      placeholder="support@raasastays.com"
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Admin &amp; Partnerships Email</label>
                    <input
                      type="email"
                      value={cms.brand.adminEmail || 'admin@raasastays.com'}
                      onChange={(e) =>
                        commitCms((prev) => ({
                          ...prev,
                          brand: { ...prev.brand, adminEmail: e.target.value },
                        }))
                      }
                      placeholder="admin@raasastays.com"
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Website Domain</label>
                    <input
                      type="text"
                      value={cms.brand.websiteUrl}
                      onChange={(e) =>
                        commitCms((prev) => ({
                          ...prev,
                          brand: { ...prev.brand, websiteUrl: e.target.value },
                        }))
                      }
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label htmlFor="cms-new-passcode" className={LABEL_CLASS}>
                      Administrator Passcode (Server-Verified)
                    </label>
                    {authMode === 'env' ? (
                      <p className="text-xs text-[#54524C] py-2">
                        Managed securely via <code className="font-semibold">ADMIN_PASSCODE</code> in server Secrets.
                      </p>
                    ) : (
                      <div className="flex gap-2">
                        <input
                          id="cms-new-passcode"
                          type="password"
                          value={newAdminPasscode}
                          onChange={(e) => {
                            setNewAdminPasscode(e.target.value);
                            setPasscodeUpdateMsg(null);
                          }}
                          placeholder="New passcode (min 6 chars)"
                          className={INPUT_CLASS}
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            if (newAdminPasscode.trim().length < 6) {
                              setPasscodeUpdateMsg('Passcode must be at least 6 characters.');
                              return;
                            }
                            try {
                              const res = await fetch('/api/admin/change-passcode', {
                                method: 'POST',
                                headers: {
                                  'Content-Type': 'application/json',
                                  ...(adminToken ? { Authorization: `Bearer ${adminToken}` } : {}),
                                },
                                body: JSON.stringify({ passcode: newAdminPasscode.trim() }),
                              });
                              const data = (await res.json().catch(() => null)) as {
                                error?: string;
                              } | null;
                              if (!res.ok) {
                                setPasscodeUpdateMsg(data?.error || 'Could not update passcode.');
                                return;
                              }
                              setNewAdminPasscode('');
                              setPasscodeUpdateMsg(null);
                              notifySaved('Updated server administrator passcode.');
                            } catch {
                              setPasscodeUpdateMsg('Unable to reach server.');
                            }
                          }}
                          className="px-3.5 py-2 border border-[#0B1E0A] text-[#0B1E0A] hover:bg-[#0B1E0A] hover:text-[#DFC07C] text-xs font-semibold uppercase tracking-[0.11em] shrink-0 cursor-pointer transition-colors"
                        >
                          Update
                        </button>
                      </div>
                    )}
                    {passcodeUpdateMsg && (
                      <p className="text-[11px] text-[#B91C1C] mt-1">{passcodeUpdateMsg}</p>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
                  <div className="md:col-span-8">
                    <label className={LABEL_CLASS}>Brand Logo URL</label>
                    <input
                      type="text"
                      value={cms.brand.logoUrl}
                      onChange={(e) =>
                        commitCms((prev) => ({
                          ...prev,
                          brand: { ...prev.brand, logoUrl: e.target.value },
                        }))
                      }
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div className="md:col-span-4">
                    <input
                      ref={brandLogoFileRef}
                      type="file"
                      accept="image/*"
                      onChange={(e) => void handleBrandLogoUpload(e)}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={uploadingSlot === 'brand-logo'}
                      onClick={() => brandLogoFileRef.current?.click()}
                      className="w-full py-2.5 px-4 border border-[#0B1E0A] text-[#0B1E0A] hover:bg-[#0B1E0A] hover:text-[#DFC07C] disabled:opacity-50 text-xs font-semibold uppercase tracking-[0.12em] inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>
                        {uploadingSlot === 'brand-logo'
                          ? 'Uploading...'
                          : cloudinaryReady
                          ? 'Upload to Cloudinary'
                          : 'Upload Brand Logo'}
                      </span>
                    </button>
                  </div>
                </div>
                <div>
                  <label className={LABEL_CLASS}>Footer Description</label>
                  <textarea
                    rows={2}
                    value={cms.brand.footerDescription}
                    onChange={(e) =>
                      commitCms((prev) => ({
                        ...prev,
                        brand: { ...prev.brand, footerDescription: e.target.value },
                      }))
                    }
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={LABEL_CLASS}>Copyright Entity</label>
                  <input
                    type="text"
                    value={cms.brand.copyrightText}
                    onChange={(e) =>
                      commitCms((prev) => ({
                        ...prev,
                        brand: { ...prev.brand, copyrightText: e.target.value },
                      }))
                    }
                    className={INPUT_CLASS}
                  />
                </div>
              </div>

              {/* Cloudinary Media CDN Configuration */}
              <div className="bg-white border border-[#CFC5B1] p-6 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <Cloud className="w-5 h-5 text-[#0B1E0A]" />
                      <h2 className="font-display text-2xl font-semibold text-[#0D1E10]">
                        Cloudinary Media CDN (Fast Photo &amp; Video Uploads)
                      </h2>
                    </div>
                    <p className="text-xs text-[#66635C] mt-1">
                      Routes all gallery, hero, residence, flagship, logo, and Open Graph uploads to Cloudinary CDN with automatic WebP/AVIF compression instead of saving heavy base64 images in the browser.
                    </p>
                  </div>
                  <span
                    className={`px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.11em] border shrink-0 ${
                      cloudinaryReady
                        ? 'bg-[#0B1E0A] text-[#DFC07C] border-[#0B1E0A]'
                        : 'bg-[#FEF3C7] text-[#92400E] border-[#F59E0B]'
                    }`}
                  >
                    {signedUploadActive
                      ? `Signed Upload Active (${serverCloudinary?.cloudName || effectiveMedia.cloudName})`
                      : unsignedUploadActive
                      ? 'Unsigned Preset Connected'
                      : 'Setup Needed'}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label htmlFor="cms-cloudinary-cloud" className={LABEL_CLASS}>
                      Cloudinary Cloud Name
                    </label>
                    <input
                      id="cms-cloudinary-cloud"
                      type="text"
                      value={cms.media.cloudName}
                      placeholder="bixpkcvs"
                      onChange={(e) => {
                        setCloudinaryTestStatus({ testing: false });
                        commitCms((prev) => ({
                          ...prev,
                          media: { ...prev.media, cloudName: e.target.value },
                        }));
                      }}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label htmlFor="cms-cloudinary-preset" className={LABEL_CLASS}>
                      Optional Unsigned Upload Preset
                    </label>
                    <input
                      id="cms-cloudinary-preset"
                      type="text"
                      value={cms.media.uploadPreset}
                      placeholder={
                        signedUploadActive
                          ? 'Not required (Server Signed Active)'
                          : 'e.g. raasa_unsigned'
                      }
                      onChange={(e) => {
                        setCloudinaryTestStatus({ testing: false });
                        commitCms((prev) => ({
                          ...prev,
                          media: { ...prev.media, uploadPreset: e.target.value },
                        }));
                      }}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label htmlFor="cms-cloudinary-folder" className={LABEL_CLASS}>
                      Cloudinary Asset Folder
                    </label>
                    <input
                      id="cms-cloudinary-folder"
                      type="text"
                      value={cms.media.folder}
                      placeholder="raasa-stays"
                      onChange={(e) =>
                        commitCms((prev) => ({
                          ...prev,
                          media: { ...prev.media, folder: e.target.value },
                        }))
                      }
                      className={INPUT_CLASS}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
                  <label className="inline-flex items-center gap-2.5 text-xs text-[#0D1E10] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={cms.media.autoOptimize}
                      onChange={(e) =>
                        commitCms(
                          (prev) => ({
                            ...prev,
                            media: { ...prev.media, autoOptimize: e.target.checked },
                          }),
                          e.target.checked
                            ? 'Enabled automatic Cloudinary f_auto/q_auto optimization.'
                            : 'Disabled automatic Cloudinary transformations.'
                        )
                      }
                      className="w-4 h-4 accent-[#0B1E0A] cursor-pointer"
                    />
                    <span>
                      Deliver fast <code className="font-semibold">f_auto,q_auto</code> WebP/AVIF CDN URLs automatically
                    </span>
                  </label>

                  <button
                    type="button"
                    disabled={cloudinaryTestStatus.testing}
                    onClick={async () => {
                      setCloudinaryTestStatus({ testing: true });
                      const res = await testCloudinaryConnection(cms.media, adminToken);
                      setCloudinaryTestStatus({
                        testing: false,
                        ok: res.ok,
                        message: res.ok
                          ? `Verified (${res.mode} upload)! Cloudinary returned CDN URL: ${res.url}`
                          : res.error,
                      });
                    }}
                    className="px-4 py-2 border border-[#0B1E0A] text-[#0B1E0A] hover:bg-[#0B1E0A] hover:text-[#DFC07C] disabled:opacity-50 text-xs font-semibold uppercase tracking-[0.12em] cursor-pointer transition-colors"
                  >
                    {cloudinaryTestStatus.testing
                      ? 'Testing Cloudinary...'
                      : 'Test Cloudinary Upload'}
                  </button>
                </div>

                {cloudinaryTestStatus.message && (
                  <p
                    role="status"
                    className={`text-xs px-3.5 py-2.5 border ${
                      cloudinaryTestStatus.ok
                        ? 'bg-[#ECFDF5] border-[#10B981] text-[#065F46]'
                        : 'bg-[#FEF2F2] border-[#EF4444] text-[#991B1B]'
                    }`}
                  >
                    {cloudinaryTestStatus.message}
                  </p>
                )}

                <p className="text-[11px] text-[#66635C] leading-relaxed">
                  {signedUploadActive
                    ? `Server-signed uploads are active for cloud "${serverCloudinary?.cloudName}" — API keys & secrets remain strictly on the server.`
                    : 'Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET in server Secrets for signed uploads without needing an unsigned preset (or add an Unsigned Upload Preset for static-only CDN builds).'}
                </p>
              </div>

              {/* Supabase PostgreSQL Database Sync */}
              <div className="bg-white border border-[#CFC5B1] p-6 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <Database className="w-5 h-5 text-[#0B1E0A]" />
                      <h2 className="font-display text-2xl font-semibold text-[#0D1E10]">
                        Supabase PostgreSQL Sync
                      </h2>
                    </div>
                    <p className="text-xs text-[#66635C] mt-1">
                      Sync all CMS copy, residences, SEO metadata, plugins, Cloudinary gallery URLs, and guest reservations with your Supabase PostgreSQL database through secure server routes.
                    </p>
                  </div>
                  <span
                    className={`px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.11em] border shrink-0 ${
                      serverSupabase?.configured
                        ? 'bg-[#0B1E0A] text-[#DFC07C] border-[#0B1E0A]'
                        : 'bg-[#FEF3C7] text-[#92400E] border-[#F59E0B]'
                    }`}
                  >
                    {serverSupabase?.configured
                      ? serverSupabase.canWrite
                        ? `Connected (${serverSupabase.hostLabel || 'Supabase'})`
                        : 'Read-Only Connected'
                      : 'Add Secrets to Activate'}
                  </span>
                </div>

                <div className="bg-[#FAF8F4] border border-[#E5DEC9] p-4 text-xs text-[#363430] space-y-1.5">
                  <p className="font-semibold text-[#0D1E10] uppercase tracking-[0.1em] text-[11px]">
                    2-Step Supabase Setup (Zero Keys in Browser)
                  </p>
                  <ol className="list-decimal list-inside space-y-1 text-[#54524C]">
                    <li>
                      Open <strong>Settings &rarr; Secrets</strong> and add{' '}
                      <code className="font-semibold text-[#0D1E10]">SUPABASE_URL</code>,{' '}
                      <code className="font-semibold text-[#0D1E10]">SUPABASE_SERVICE_ROLE_KEY</code>, and{' '}
                      <code className="font-semibold text-[#0D1E10]">SUPABASE_ANON_KEY</code> from your Supabase Project Settings &rarr; API.
                    </li>
                    <li>
                      Copy the SQL schema below and run it once inside your Supabase <strong>SQL Editor</strong> to create the tables with Row Level Security.
                    </li>
                  </ol>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={supabaseActionStatus.busy}
                    onClick={async () => {
                      setSupabaseActionStatus({ busy: true });
                      const result = await testSupabaseConnection(adminToken);
                      setSupabaseActionStatus({
                        busy: false,
                        ok: result.ok,
                        message: result.message,
                      });
                    }}
                    className="px-4 py-2 bg-[#0B1E0A] hover:bg-[#173615] disabled:opacity-50 text-[#DFC07C] text-xs font-semibold uppercase tracking-[0.12em] cursor-pointer transition-colors"
                  >
                    {supabaseActionStatus.busy ? 'Checking...' : 'Test Supabase Connection'}
                  </button>

                  {onPushToSupabase && (
                    <button
                      type="button"
                      disabled={supabaseActionStatus.busy || !serverSupabase?.canWrite}
                      onClick={async () => {
                        setSupabaseActionStatus({ busy: true });
                        const res = await onPushToSupabase();
                        setSupabaseActionStatus({
                          busy: false,
                          ok: res.ok,
                          message: res.message,
                        });
                        if (res.ok) notifySaved('Synced site data to Supabase.');
                      }}
                      className="px-4 py-2 border border-[#0B1E0A] text-[#0B1E0A] hover:bg-[#0B1E0A] hover:text-[#DFC07C] disabled:opacity-40 text-xs font-semibold uppercase tracking-[0.12em] cursor-pointer transition-colors"
                    >
                      Push Site to Supabase
                    </button>
                  )}

                  {onPullFromSupabase && (
                    <button
                      type="button"
                      disabled={supabaseActionStatus.busy || !serverSupabase?.configured}
                      onClick={async () => {
                        setSupabaseActionStatus({ busy: true });
                        const res = await onPullFromSupabase();
                        setSupabaseActionStatus({
                          busy: false,
                          ok: res.ok,
                          message: res.message,
                        });
                        if (res.ok) notifySaved('Pulled latest site data from Supabase.');
                      }}
                      className="px-4 py-2 border border-[#CFC5B1] hover:border-[#0B1E0A] text-[#0D1E10] disabled:opacity-40 text-xs font-semibold uppercase tracking-[0.12em] cursor-pointer transition-colors"
                    >
                      Pull from Supabase
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(supabaseSchemaSql);
                        setCopiedSql(true);
                        window.setTimeout(() => setCopiedSql(false), 2400);
                      } catch {
                        setShowSupabaseSql(true);
                      }
                    }}
                    className="px-3.5 py-2 border border-[#CFC5B1] hover:border-[#0B1E0A] text-[#0D1E10] text-xs font-semibold uppercase tracking-[0.12em] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    {copiedSql ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedSql ? 'Copied SQL' : 'Copy SQL Schema'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowSupabaseSql((prev) => !prev)}
                    className="px-3 py-2 text-xs font-semibold uppercase tracking-[0.12em] text-[#66635C] hover:text-[#0B1E0A] cursor-pointer"
                  >
                    {showSupabaseSql ? 'Hide SQL' : 'View SQL'}
                  </button>
                </div>

                {supabaseActionStatus.message && (
                  <p
                    role="status"
                    className={`text-xs px-3.5 py-2.5 border ${
                      supabaseActionStatus.ok
                        ? 'bg-[#ECFDF5] border-[#10B981] text-[#065F46]'
                        : 'bg-[#FEF2F2] border-[#EF4444] text-[#991B1B]'
                    }`}
                  >
                    {supabaseActionStatus.message}
                  </p>
                )}

                {showSupabaseSql && (
                  <pre className="p-4 bg-[#071508] text-[#FAF8F4] text-[11px] leading-relaxed overflow-x-auto max-h-72 border border-[#0B1E0A]">
                    <code>{supabaseSchemaSql}</code>
                  </pre>
                )}
              </div>

              <div className="bg-white border border-[#CFC5B1] p-6 space-y-4">
                <h2 className="font-display text-2xl font-semibold text-[#0D1E10]">
                  Full Site Backup &amp; Restore (JSON)
                </h2>
                <p className="text-sm text-[#54524C]">
                  Export all edited copy, stays, pricing, reviews, plugins, and custom gallery photos
                  as a single JSON archive for Cloudflare Pages / Netlify deployments or another browser.
                </p>

                {backupError && (
                  <p role="alert" className="text-xs font-medium text-[#B91C1C]">
                    {backupError}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={handleExportBackup}
                    className="px-4 py-2.5 bg-[#0B1E0A] hover:bg-[#173615] text-[#DFC07C] text-xs font-semibold uppercase tracking-[0.13em] inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    <span>Export Full JSON Backup</span>
                  </button>

                  <input
                    ref={backupFileRef}
                    type="file"
                    accept="application/json,.json"
                    onChange={(e) => void handleImportBackup(e)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => backupFileRef.current?.click()}
                    className="px-4 py-2.5 border border-[#0B1E0A] text-[#0D1E10] hover:bg-[#FAF8F4] text-xs font-semibold uppercase tracking-[0.13em] inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Upload className="w-4 h-4" />
                    <span>Import Backup JSON</span>
                  </button>

                  {!confirmResetAll ? (
                    <button
                      type="button"
                      onClick={() => setConfirmResetAll(true)}
                      className="px-4 py-2.5 border border-[#CFC5B1] hover:border-[#B91C1C] hover:text-[#B91C1C] text-xs font-semibold uppercase tracking-[0.12em] inline-flex items-center gap-2 cursor-pointer"
                    >
                      <RotateCcw className="w-4 h-4" />
                      <span>Reset Site to Defaults</span>
                    </button>
                  ) : (
                    <div className="inline-flex items-center gap-2 border border-[#B91C1C] px-3 py-1.5 bg-[#FEF2F2]">
                      <span className="text-xs font-semibold text-[#B91C1C]">Confirm reset?</span>
                      <button
                        type="button"
                        onClick={() => {
                          onResetCms();
                          setConfirmResetAll(false);
                          notifySaved('All CMS content restored to defaults.');
                        }}
                        className="px-2.5 py-1 bg-[#B91C1C] text-white text-[11px] font-semibold uppercase tracking-[0.1em] cursor-pointer"
                      >
                        Yes, Reset
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmResetAll(false)}
                        className="px-2.5 py-1 border border-[#CFC5B1] bg-white text-[11px] font-semibold uppercase tracking-[0.1em] cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
