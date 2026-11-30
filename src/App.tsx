import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { AnimatePresence, LayoutGroup, motion, MotionConfig } from 'motion/react';
import { INITIAL_CMS_STATE } from './data/cmsDefaults';
import { GALLERY_ITEMS, INITIAL_SAMPLE_RESERVATIONS } from './data/stays';
import { auth } from './lib/firebase';
import {
  cancelReservationInFirestore,
  clearGalleryItemsFromFirestore,
  completeGoogleRedirectIfPending,
  createReservationInFirestore,
  saveSiteCmsToFirestore,
  signInWithGoogleAccount,
  signOutFirebaseAccount,
  subscribeAllUsersForAdmin,
  subscribePublicGallery,
  subscribeSiteCms,
  subscribeUserReservations,
  syncGalleryItemsToFirestore,
  syncUserProfileAndCheckAdmin,
} from './lib/firestoreCms';
import { isBootstrapAdminEmail } from './lib/authErrors';
import { loadLocalGuestDirectory } from './lib/localGuestFallback';
import {
  BookingEmailStatus,
  cancelReservationOnServer,
  fetchAdminGuestsDirectory,
  fetchAdminReservationsDirectory,
  fetchGuestReservationsFromServer,
  saveReservationToServer,
  syncGoogleGuestToServer,
  updateAdminGuestRecord,
  updateAdminReservationRecord,
  updateGuestProfileOnServer,
} from './lib/guestApi';
import {
  cancelReservationInSupabase,
  clearGalleryInSupabase,
  fetchCmsFromSupabase,
  fetchGalleryFromSupabase,
  fetchReservationsFromSupabase,
  fetchServerSupabaseStatus,
  saveCmsToSupabase,
  ServerSupabaseStatus,
  syncGalleryToSupabase,
} from './lib/supabaseApi';
import { AdminTabId, SiteCmsState } from './types/cms';
import {
  GalleryItem,
  GovIdStatus,
  GuestAccount,
  GuestRole,
  Reservation,
  ReservationStatus,
  SortOption,
  Stay,
  StayCategory,
  ViewMode,
} from './types/stay';
import {
  addDaysToIsoDate,
  applyGalleryUploads,
  filterAndSortStays,
  getTodayIsoIST,
  removeGalleryItem,
} from './utils/booking';
import { clearCmsState, loadCmsState, saveCmsState } from './utils/cmsStore';
import {
  clearPersistedGallery,
  loadPersistedGallery,
  savePersistedGallery,
} from './utils/galleryStorage';
import {
  fetchServerCloudinaryStatus,
  ServerCloudinaryStatus,
} from './utils/cloudinary';
import { Navbar, NavSectionId } from './components/Navbar';
import { HeroSection } from './components/HeroSection';
import { CinemaVideoSection } from './components/CinemaVideoSection';
import { FlagshipShowcase } from './components/FlagshipShowcase';
import { FilterBar } from './components/FilterBar';
import { StayCard } from './components/StayCard';
import { InteractiveMapExplorer } from './components/InteractiveMapExplorer';
import { GallerySection } from './components/GallerySection';
import { CraftSection } from './components/CraftSection';
import { ReviewsSection } from './components/ReviewsSection';
import { ConfirmReservationOutcome, StayDetailModal } from './components/StayDetailModal';
import { TripsDrawer } from './components/TripsDrawer';
import { Footer } from './components/Footer';
import { GuestAuthModal } from './components/GuestAuthModal';

const AdminPanel = lazy(() =>
  import('./components/AdminPanel').then((m) => ({ default: m.AdminPanel }))
);
import { AdminSectionEditTrigger, RevealBlock } from './components/MotionPrimitives';
import {
  AnnouncementRibbon,
  CustomPluginBands,
  InstagramShowcaseBand,
  MaintenanceShieldScreen,
  useCmsHeadPlugins,
  WhatsAppConciergeWidget,
  WordPressAdminBar,
} from './components/PluginRenderer';

const STORAGE_SAVED_KEY = 'raasa_saved_v2';
const STORAGE_TRIPS_KEY = 'raasa_reservations_v2';
const CUSTOM_GALLERY_MODE_KEY = 'raasa-gallery-custom-active';

const OBSERVED_SECTIONS: NavSectionId[] = [
  'top',
  'cinema',
  'flagships',
  'collections',
  'gallery',
  'about',
  'reviews',
];

function loadStoredArray<T>(key: string, fallback: T[]): T[] {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function detectsAdminUrlIntent(): boolean {
  if (typeof window === 'undefined') return false;
  const params = new URLSearchParams(window.location.search);
  return params.get('admin') === '1' || window.location.hash === '#admin';
}

function getInitialBookingDates(): { checkIn: string; checkOut: string } {
  const todayIso = getTodayIsoIST();
  const preferredIn = '2026-12-12';
  const checkIn = preferredIn >= todayIso ? preferredIn : addDaysToIsoDate(todayIso, 2);
  const checkOut = addDaysToIsoDate(checkIn, 3);
  return { checkIn, checkOut };
}

export type AdminAuthMode = 'env' | 'claimed' | 'unclaimed';

export default function App() {
  const [cms, setCms] = useState<SiteCmsState>(() => loadCmsState());
  const [adminOpen, setAdminOpen] = useState<boolean>(() => detectsAdminUrlIntent());
  const [adminRequestedTab, setAdminRequestedTab] = useState<AdminTabId>('dashboard');
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [authMode, setAuthMode] = useState<AdminAuthMode>('claimed');
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [firebaseAuthReady, setFirebaseAuthReady] = useState(false);
  const [isFirebaseAdmin, setIsFirebaseAdmin] = useState(false);
  const [serverCloudinary, setServerCloudinary] = useState<ServerCloudinaryStatus>({
    cloudName: INITIAL_CMS_STATE.media.cloudName,
    signedReady: false,
  });
  const [serverSupabase, setServerSupabase] = useState<ServerSupabaseStatus>({
    configured: false,
    canWrite: false,
    hostLabel: null,
  });
  const cmsWriteTimerRef = useRef<number | null>(null);
  const adminAuthenticated = Boolean(adminToken || isFirebaseAdmin);

  const hasGalleryHint =
    typeof window !== 'undefined' &&
    window.localStorage.getItem(CUSTOM_GALLERY_MODE_KEY) === '1';

  const [galleryItems, setGalleryItems] = useState<GalleryItem[]>(
    hasGalleryHint ? [] : GALLERY_ITEMS
  );
  const [hasCustomGallery, setHasCustomGallery] = useState(hasGalleryHint);
  const [isGalleryHydrating, setIsGalleryHydrating] = useState(hasGalleryHint);

  const initialDates = useMemo(() => getInitialBookingDates(), []);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<StayCategory>('All');
  const [guests, setGuests] = useState(2);
  const [checkIn, setCheckIn] = useState(initialDates.checkIn);
  const [checkOut, setCheckOut] = useState(initialDates.checkOut);
  const [savedOnly, setSavedOnly] = useState(false);
  const [sortBy, setSortBy] = useState<SortOption>('curated');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');

  const [savedIds, setSavedIds] = useState<string[]>(() =>
    loadStoredArray<string>(STORAGE_SAVED_KEY, ['hasiru-timber-pavilion'])
  );
  const [reservations, setReservations] = useState<Reservation[]>(() =>
    loadStoredArray<Reservation>(STORAGE_TRIPS_KEY, INITIAL_SAMPLE_RESERVATIONS)
  );

  const [selectedStay, setSelectedStay] = useState<Stay | null>(null);
  const [tripsDrawerOpen, setTripsDrawerOpen] = useState(false);
  const [activeSection, setActiveSection] = useState<NavSectionId>('top');
  const [isTransitioningPage, setIsTransitioningPage] = useState(false);

  // Unified Guest Authentication & Admin CRM Directory State
  const [emailGuest, setEmailGuest] = useState<GuestAccount | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      const raw = window.sessionStorage.getItem('raasa-stays-guest-session-v1');
      if (!raw) return null;
      const parsed = JSON.parse(raw) as { guest?: GuestAccount };
      return parsed?.guest ?? null;
    } catch {
      return null;
    }
  });
  const [guestToken, setGuestToken] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      const raw = window.sessionStorage.getItem('raasa-stays-guest-session-v1');
      if (!raw) return null;
      const parsed = JSON.parse(raw) as { token?: string };
      return typeof parsed?.token === 'string' ? parsed.token : null;
    } catch {
      return null;
    }
  });
  const [guestAuthOpen, setGuestAuthOpen] = useState(false);
  const [guestAuthContext, setGuestAuthContext] = useState('');
  const [serverAdminGuests, setServerAdminGuests] = useState<GuestAccount[]>([]);
  const [firestoreAdminGuests, setFirestoreAdminGuests] = useState<GuestAccount[]>([]);
  const [serverAdminReservations, setServerAdminReservations] = useState<Reservation[]>([]);

  const currentGuest = useMemo<GuestAccount | null>(() => {
    if (firebaseUser) {
      const fbEmail = firebaseUser.email || '';
      const matchedServer = serverAdminGuests.find(
        (g) => g.email.toLowerCase() === fbEmail.toLowerCase()
      );
      return {
        id: firebaseUser.uid,
        fullName:
          firebaseUser.displayName ||
          (fbEmail ? fbEmail.split('@')[0] : 'Raasa Guest'),
        email: fbEmail,
        phone:
          (emailGuest?.email.toLowerCase() === fbEmail.toLowerCase()
            ? emailGuest.phone
            : undefined) ||
          matchedServer?.phone ||
          '',
        whatsappNumber: matchedServer?.whatsappNumber || matchedServer?.phone || '',
        avatarUrl: firebaseUser.photoURL || matchedServer?.avatarUrl || '',
        role: matchedServer?.role || (isFirebaseAdmin ? 'admin' : 'guest'),
        govIdStatus: matchedServer?.govIdStatus || 'unverified',
        wishlistStayIds: savedIds,
        authProvider: 'google',
        createdAt: firebaseUser.metadata.creationTime || new Date().toISOString(),
        lastLoginAt: firebaseUser.metadata.lastSignInTime || new Date().toISOString(),
      };
    }
    return emailGuest ? { ...emailGuest, wishlistStayIds: savedIds } : null;
  }, [firebaseUser, emailGuest, serverAdminGuests, isFirebaseAdmin, savedIds]);

  // Sync SEO & Analytics head tags from CMS SEO state and active plugins
  useCmsHeadPlugins(cms.plugins, cms.brand.siteTitle, cms.seo);

  useEffect(() => {
    saveCmsState(cms);
  }, [cms]);

  useEffect(() => {
    let mounted = true;
    void loadPersistedGallery().then((stored) => {
      if (!mounted) return;
      if (stored !== null) {
        setGalleryItems(stored);
        setHasCustomGallery(true);
      } else {
        setGalleryItems(GALLERY_ITEMS);
        setHasCustomGallery(false);
        if (typeof window !== 'undefined') {
          window.localStorage.removeItem(CUSTOM_GALLERY_MODE_KEY);
        }
      }
      setIsGalleryHydrating(false);
    });
    return () => {
      mounted = false;
    };
  }, []);

  // Firebase Auth listener + user profile / admin verification + central guest directory sync
  useEffect(() => {
    void completeGoogleRedirectIfPending();
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setFirebaseAuthReady(true);
      if (!user) {
        setIsFirebaseAdmin(false);
        return;
      }
      void syncUserProfileAndCheckAdmin(user)
        .then((adminFlag) => {
          setIsFirebaseAdmin(adminFlag);
        })
        .catch(() => {
          setIsFirebaseAdmin(isBootstrapAdminEmail(user.email, user.emailVerified));
        });
      if (user.email) {
        void syncGoogleGuestToServer({
          uid: user.uid,
          fullName: user.displayName || user.email.split('@')[0] || 'Raasa Guest',
          email: user.email,
          avatarUrl: user.photoURL || '',
        }).then((syncRes) => {
          if (syncRes.ok && syncRes.token) {
            setGuestToken(syncRes.token);
            if (syncRes.guest?.wishlistStayIds && syncRes.guest.wishlistStayIds.length > 0) {
              setSavedIds(syncRes.guest.wishlistStayIds);
            }
            void fetchGuestReservationsFromServer(syncRes.token).then((srvList) => {
              if (srvList && srvList.length > 0) {
                setReservations((prev) => {
                  const byId = new Map<string, Reservation>();
                  [...srvList, ...prev].forEach((r) => byId.set(r.id, r));
                  return Array.from(byId.values());
                });
              }
            });
          }
        });
      }
    });
    return () => unsubscribe();
  }, []);

  // Real-time public storefront CMS & gallery sync from Firestore
  useEffect(() => {
    const unsubCms = subscribeSiteCms((remoteCms) => {
      setCms(remoteCms);
    });
    const unsubGallery = subscribePublicGallery((remoteItems) => {
      if (remoteItems && remoteItems.length > 0) {
        setGalleryItems(remoteItems);
        setHasCustomGallery(true);
        setIsGalleryHydrating(false);
      }
    });
    return () => {
      unsubCms();
      unsubGallery();
    };
  }, []);

  // Real-time reservations listener (attached strictly after auth is ready & signed in)
  useEffect(() => {
    if (!firebaseAuthReady || !firebaseUser) return;
    const unsubReservations = subscribeUserReservations(
      firebaseUser.uid,
      isFirebaseAdmin,
      (remoteReservations) => {
        setReservations(remoteReservations);
      }
    );
    return () => unsubReservations();
  }, [firebaseAuthReady, firebaseUser, isFirebaseAdmin]);

  // Real-time Firestore /users directory for Firebase Admins
  useEffect(() => {
    if (!firebaseAuthReady || !isFirebaseAdmin) {
      setFirestoreAdminGuests([]);
      return;
    }
    const unsubUsers = subscribeAllUsersForAdmin((users) => {
      setFirestoreAdminGuests(users);
    });
    return () => unsubUsers();
  }, [firebaseAuthReady, isFirebaseAdmin]);

  const refreshAdminDirectories = useCallback(async () => {
    if (!adminToken) return;
    const [srvGuests, srvReservations] = await Promise.all([
      fetchAdminGuestsDirectory(adminToken),
      fetchAdminReservationsDirectory(adminToken),
    ]);
    if (srvGuests) setServerAdminGuests(srvGuests);
    if (srvReservations) setServerAdminReservations(srvReservations);
  }, [adminToken]);

  useEffect(() => {
    if (!adminToken) return;
    void refreshAdminDirectories();
  }, [adminToken, adminOpen, refreshAdminDirectories]);

  useEffect(() => {
    let active = true;
    const refreshServerStatus = async () => {
      try {
        const [authRes, cloudStatus, supabaseStatus] = await Promise.all([
          fetch('/api/admin/auth-status', {
            headers: adminToken ? { Authorization: `Bearer ${adminToken}` } : undefined,
          }),
          fetchServerCloudinaryStatus(),
          fetchServerSupabaseStatus(),
        ]);
        if (!active) return;
        if (authRes.ok) {
          const authData = (await authRes.json()) as {
            authenticated?: boolean;
            mode?: AdminAuthMode;
          };
          if (authData.mode) setAuthMode(authData.mode);
          if (adminToken && authData.authenticated === false) {
            setAdminToken(null);
          }
        }
        setServerCloudinary(cloudStatus);
        setServerSupabase(supabaseStatus);

        if (supabaseStatus.configured) {
          const [sbCms, sbGallery] = await Promise.all([
            fetchCmsFromSupabase(),
            fetchGalleryFromSupabase(),
          ]);
          if (!active) return;
          if (sbCms) setCms(sbCms);
          if (sbGallery && sbGallery.length > 0) {
            setGalleryItems(sbGallery);
            setHasCustomGallery(true);
            setIsGalleryHydrating(false);
          }
          if (adminToken && supabaseStatus.canWrite) {
            const sbReservations = await fetchReservationsFromSupabase(adminToken);
            if (active && sbReservations && sbReservations.length > 0) {
              setReservations(sbReservations);
            }
          }
        }
      } catch {
        // Ignore network errors when running pure static preview
      }
    };
    void refreshServerStatus();
    return () => {
      active = false;
    };
  }, [adminToken, adminOpen]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_SAVED_KEY, JSON.stringify(savedIds));
    } catch {
      // Ignore storage quota issues
    }
  }, [savedIds]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_TRIPS_KEY, JSON.stringify(reservations));
    } catch {
      // Ignore storage quota issues
    }
  }, [reservations]);

  useEffect(() => {
    if (adminOpen) return;
    const elements = OBSERVED_SECTIONS.map((id) => document.getElementById(id)).filter(
      (el): el is HTMLElement => el !== null
    );
    if (elements.length === 0 || typeof IntersectionObserver === 'undefined') {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
        if (visible[0]?.target?.id) {
          setActiveSection(visible[0].target.id as NavSectionId);
        }
      },
      { rootMargin: '-15% 0px -65% 0px', threshold: [0.05, 0.25, 0.5] }
    );

    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [adminOpen]);

  const filteredStays = useMemo(
    () =>
      filterAndSortStays(
        cms.stays,
        { query, category, guests, savedOnly, sortBy },
        savedIds
      ),
    [cms.stays, query, category, guests, savedOnly, sortBy, savedIds]
  );

  const hasActiveFilters =
    query.trim().length > 0 || category !== 'All' || guests > 2 || savedOnly;

  const handleToggleSave = (stayId: string) => {
    setSavedIds((prev) => {
      const next = prev.includes(stayId)
        ? prev.filter((id) => id !== stayId)
        : [...prev, stayId];
      if (guestToken) {
        void updateGuestProfileOnServer(guestToken, { wishlistStayIds: next });
      }
      return next;
    });
  };

  const handleResetFilters = () => {
    setQuery('');
    setCategory('All');
    setGuests(2);
    setSavedOnly(false);
    setSortBy('curated');
  };

  const handleNavigateSection = (sectionId: NavSectionId) => {
    setActiveSection(sectionId);
    setIsTransitioningPage(true);

    const target = document.getElementById(sectionId);
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    window.setTimeout(() => {
      setIsTransitioningPage(false);
    }, 340);
  };

  const scheduleCloudCmsSave = useCallback(
    (nextCms: SiteCmsState) => {
      const canSaveFirebase = Boolean(firebaseUser && isFirebaseAdmin);
      const canSaveSupabase = Boolean(serverSupabase.canWrite && adminToken);
      if (!canSaveFirebase && !canSaveSupabase) return;

      if (cmsWriteTimerRef.current !== null) {
        window.clearTimeout(cmsWriteTimerRef.current);
      }
      const uid = firebaseUser?.uid;
      const token = adminToken;
      cmsWriteTimerRef.current = window.setTimeout(() => {
        if (canSaveFirebase && uid) {
          void saveSiteCmsToFirestore(nextCms, uid);
        }
        if (canSaveSupabase && token) {
          void saveCmsToSupabase(nextCms, token);
        }
      }, 350);
    },
    [firebaseUser, isFirebaseAdmin, serverSupabase.canWrite, adminToken]
  );

  const handleUpdateCmsAndSync = useCallback(
    (updater: SiteCmsState | ((prev: SiteCmsState) => SiteCmsState)) => {
      setCms((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        scheduleCloudCmsSave(next);
        return next;
      });
    },
    [scheduleCloudCmsSave]
  );

  const handleConfirmReservation = async (
    draftReservation: Reservation,
    options?: { idempotencyKey?: string; turnstileToken?: string }
  ): Promise<ConfirmReservationOutcome> => {
    const serverResult = await saveReservationToServer(draftReservation, options);
    if (!serverResult.ok) {
      return {
        ok: false,
        error: serverResult.error || 'Reservation could not be verified by the server.',
        code: serverResult.code,
        authoritativeQuote: serverResult.authoritativeQuote,
      };
    }

    const authoritativeReservation = serverResult.reservation ?? draftReservation;

    setReservations((prev) => [
      authoritativeReservation,
      ...prev.filter((r) => r.id !== authoritativeReservation.id),
    ]);

    if (emailGuest && authoritativeReservation.guestPhone && !emailGuest.phone) {
      setEmailGuest({ ...emailGuest, phone: authoritativeReservation.guestPhone });
    }

    if (firebaseUser && !serverResult.deduplicated) {
      void createReservationInFirestore(authoritativeReservation, firebaseUser.uid);
    }

    if (adminToken) {
      void refreshAdminDirectories();
    }

    return {
      ok: true,
      reservation: authoritativeReservation,
      emailStatus: (serverResult.emailStatus as BookingEmailStatus | undefined) ?? null,
      deduplicated: serverResult.deduplicated,
    };
  };

  const handleCancelReservation = (reservationId: string) => {
    setReservations((prev) => prev.filter((r) => r.id !== reservationId));
    setServerAdminReservations((prev) => prev.filter((r) => r.id !== reservationId));
    const bearer = adminToken || guestToken;
    if (bearer) {
      void cancelReservationOnServer(reservationId, bearer);
    }
    if (firebaseUser) {
      void cancelReservationInFirestore(reservationId);
    }
    if (serverSupabase.canWrite && adminToken) {
      void cancelReservationInSupabase(reservationId, adminToken);
    }
  };

  const handleEmailGuestAuthSuccess = (guest: GuestAccount, token: string) => {
    setEmailGuest(guest);
    setGuestToken(token);
    try {
      window.sessionStorage.setItem(
        'raasa-stays-guest-session-v1',
        JSON.stringify({ guest, token })
      );
    } catch {
      // Ignore storage errors
    }
    if (guest.wishlistStayIds && guest.wishlistStayIds.length > 0) {
      setSavedIds(guest.wishlistStayIds);
    }
    void fetchGuestReservationsFromServer(token).then((srvList) => {
      if (srvList && srvList.length > 0) {
        setReservations((prev) => {
          const byId = new Map<string, Reservation>();
          [...srvList, ...prev].forEach((r) => byId.set(r.id, r));
          return Array.from(byId.values());
        });
      }
    });
  };

  const handleUpdateAdminGuest = async (
    guestId: string,
    patch: { role?: GuestRole; govIdStatus?: GovIdStatus; whatsappNumber?: string }
  ): Promise<boolean> => {
    setServerAdminGuests((prev) =>
      prev.map((g) => (g.id === guestId ? { ...g, ...patch } : g))
    );
    if (!adminToken) return true;
    const updated = await updateAdminGuestRecord(guestId, patch, adminToken);
    if (updated) {
      setServerAdminGuests((prev) =>
        prev.map((g) => (g.id === guestId ? { ...g, ...updated } : g))
      );
      return true;
    }
    return false;
  };

  const handleUpdateAdminReservation = async (
    reservationId: string,
    patch: { status?: ReservationStatus; paymentTxnId?: string }
  ): Promise<boolean> => {
    setReservations((prev) =>
      prev.map((r) => (r.id === reservationId ? { ...r, ...patch } : r))
    );
    setServerAdminReservations((prev) =>
      prev.map((r) => (r.id === reservationId ? { ...r, ...patch } : r))
    );
    if (!adminToken) return true;
    return updateAdminReservationRecord(reservationId, patch, adminToken);
  };

  const handleGuestSignOut = async () => {
    setEmailGuest(null);
    setGuestToken(null);
    try {
      window.sessionStorage.removeItem('raasa-stays-guest-session-v1');
    } catch {
      // Ignore storage errors
    }
    if (firebaseUser) {
      await signOutFirebaseAccount();
      setIsFirebaseAdmin(false);
    }
  };

  const mergedAdminReservations = useMemo<Reservation[]>(() => {
    const byId = new Map<string, Reservation>();
    [...serverAdminReservations, ...reservations].forEach((res) => {
      if (!byId.has(res.id)) {
        byId.set(res.id, res);
      }
    });
    return Array.from(byId.values()).sort((a, b) =>
      (b.createdAt || '').localeCompare(a.createdAt || '')
    );
  }, [serverAdminReservations, reservations]);

  const mergedGuestsDirectory = useMemo<GuestAccount[]>(() => {
    const byEmail = new Map<string, GuestAccount>();
    const addOrMerge = (guest: GuestAccount) => {
      const key = guest.email.trim().toLowerCase();
      if (!key) return;
      const existing = byEmail.get(key);
      if (!existing) {
        byEmail.set(key, { ...guest });
      } else {
        byEmail.set(key, {
          ...existing,
          fullName: guest.fullName || existing.fullName,
          phone: guest.phone || existing.phone,
          whatsappNumber: guest.whatsappNumber || existing.whatsappNumber,
          avatarUrl: guest.avatarUrl || existing.avatarUrl,
          role: existing.role || guest.role || 'guest',
          govIdStatus: existing.govIdStatus || guest.govIdStatus || 'unverified',
          wishlistStayIds:
            (existing.wishlistStayIds && existing.wishlistStayIds.length > 0
              ? existing.wishlistStayIds
              : guest.wishlistStayIds) || [],
          authProvider:
            existing.authProvider === 'google' || guest.authProvider === 'google'
              ? 'google'
              : 'email',
          lastLoginAt:
            (guest.lastLoginAt || '') > (existing.lastLoginAt || '')
              ? guest.lastLoginAt
              : existing.lastLoginAt,
        });
      }
    };

    serverAdminGuests.forEach(addOrMerge);
    firestoreAdminGuests.forEach(addOrMerge);
    loadLocalGuestDirectory().forEach(addOrMerge);
    if (currentGuest) addOrMerge(currentGuest);

    const bookingCounts = new Map<string, number>();
    mergedAdminReservations.forEach((res) => {
      const key = res.guestEmail.trim().toLowerCase();
      bookingCounts.set(key, (bookingCounts.get(key) || 0) + 1);
      if (key && !byEmail.has(key)) {
        addOrMerge({
          id: `guest-${res.id}`,
          fullName: res.guestName,
          email: res.guestEmail,
          phone: res.guestPhone || '',
          authProvider: res.authProvider || 'email',
          createdAt: res.createdAt,
          lastLoginAt: res.createdAt,
        });
      } else if (key && res.guestPhone) {
        const existing = byEmail.get(key);
        if (existing && !existing.phone) {
          byEmail.set(key, { ...existing, phone: res.guestPhone });
        }
      }
    });

    return Array.from(byEmail.values())
      .map((g) => ({
        ...g,
        totalBookings: bookingCounts.get(g.email.trim().toLowerCase()) || g.totalBookings || 0,
      }))
      .sort((a, b) => (b.lastLoginAt || '').localeCompare(a.lastLoginAt || ''));
  }, [serverAdminGuests, firestoreAdminGuests, currentGuest, mergedAdminReservations]);

  const persistGalleryToCloudBackends = (nextItems: GalleryItem[]) => {
    if (firebaseUser && isFirebaseAdmin) {
      void syncGalleryItemsToFirestore(nextItems, firebaseUser.uid);
    }
    if (serverSupabase.canWrite && adminToken) {
      void syncGalleryToSupabase(nextItems, adminToken);
    }
  };

  const handleSaveGalleryUploads = (
    uploads: GalleryItem[],
    options: { replaceStock: boolean; replaceTargetId?: string | null }
  ) => {
    const nextItems = applyGalleryUploads(galleryItems, uploads, options);
    setGalleryItems(nextItems);
    setHasCustomGallery(true);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(CUSTOM_GALLERY_MODE_KEY, '1');
    }
    void savePersistedGallery(nextItems);
    persistGalleryToCloudBackends(nextItems);
  };

  const handleAdminAddGalleryItems = (items: GalleryItem[]) => {
    const existingCustomOnly = items.every((item) => !item.isCustom);
    const nextItems = existingCustomOnly ? items : [...items, ...galleryItems];
    setGalleryItems(nextItems);
    setHasCustomGallery(true);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(CUSTOM_GALLERY_MODE_KEY, '1');
    }
    void savePersistedGallery(nextItems);
    persistGalleryToCloudBackends(nextItems);
  };

  const handleUpdateGalleryItem = (updatedItem: GalleryItem) => {
    const nextItems = galleryItems.map((item) =>
      item.id === updatedItem.id ? updatedItem : item
    );
    setGalleryItems(nextItems);
    setHasCustomGallery(true);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(CUSTOM_GALLERY_MODE_KEY, '1');
    }
    void savePersistedGallery(nextItems);
    persistGalleryToCloudBackends(nextItems);
  };

  const handleRemoveGalleryItem = (itemId: string) => {
    const nextItems = removeGalleryItem(galleryItems, itemId);
    setGalleryItems(nextItems);
    setHasCustomGallery(true);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(CUSTOM_GALLERY_MODE_KEY, '1');
    }
    void savePersistedGallery(nextItems);
    persistGalleryToCloudBackends(nextItems);
  };

  const handleRestoreGalleryDefaults = () => {
    setGalleryItems(GALLERY_ITEMS);
    setHasCustomGallery(false);
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(CUSTOM_GALLERY_MODE_KEY);
    }
    void clearPersistedGallery();
    if (firebaseUser && isFirebaseAdmin) {
      void clearGalleryItemsFromFirestore();
    }
    if (serverSupabase.canWrite && adminToken) {
      void clearGalleryInSupabase(adminToken);
    }
  };

  const handleResetAllCms = () => {
    clearCmsState();
    const resetState = { ...INITIAL_CMS_STATE, updatedAt: new Date().toISOString() };
    setCms(resetState);
    if (firebaseUser && isFirebaseAdmin) {
      void saveSiteCmsToFirestore(resetState, firebaseUser.uid);
    }
    if (serverSupabase.canWrite && adminToken) {
      void saveCmsToSupabase(resetState, adminToken);
    }
    handleRestoreGalleryDefaults();
  };

  const handlePushAllToSupabase = async (): Promise<{ ok: boolean; message: string }> => {
    if (!adminToken) {
      return {
        ok: false,
        message: 'Sign in with your server administrator passcode to push data to Supabase.',
      };
    }
    const cmsRes = await saveCmsToSupabase(cms, adminToken);
    if (!cmsRes.ok) {
      return { ok: false, message: cmsRes.error || 'Could not push CMS to Supabase.' };
    }
    const galleryRes = await syncGalleryToSupabase(galleryItems, adminToken);
    if (!galleryRes.ok) {
      return { ok: false, message: galleryRes.error || 'Could not push gallery to Supabase.' };
    }
    return {
      ok: true,
      message: `Synced full CMS state and ${galleryItems.length} gallery items to Supabase.`,
    };
  };

  const handlePullAllFromSupabase = async (): Promise<{ ok: boolean; message: string }> => {
    const [sbCms, sbGallery] = await Promise.all([
      fetchCmsFromSupabase(),
      fetchGalleryFromSupabase(),
    ]);
    let updatedParts = 0;
    if (sbCms) {
      setCms(sbCms);
      updatedParts += 1;
    }
    if (sbGallery && sbGallery.length > 0) {
      setGalleryItems(sbGallery);
      setHasCustomGallery(true);
      void savePersistedGallery(sbGallery);
      updatedParts += 1;
    }
    if (adminToken && serverSupabase.canWrite) {
      const sbReservations = await fetchReservationsFromSupabase(adminToken);
      if (sbReservations && sbReservations.length > 0) {
        setReservations(sbReservations);
        updatedParts += 1;
      }
    }
    if (updatedParts === 0) {
      return {
        ok: false,
        message: 'No saved records found in Supabase yet. Click "Push Current Site to Supabase" first.',
      };
    }
    return { ok: true, message: 'Pulled latest storefront data from Supabase.' };
  };

  const openAdminConsole = (tab: AdminTabId = 'dashboard') => {
    setAdminRequestedTab(tab);
    setAdminOpen(true);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const lockAdminSession = () => {
    setAdminToken(null);
    setAdminOpen(false);
    if (firebaseUser && isFirebaseAdmin) {
      void signOutFirebaseAccount();
    }
  };

  const handleGoogleSignIn = async () => {
    const user = await signInWithGoogleAccount();
    setFirebaseUser(user);
    try {
      const adminFlag = await syncUserProfileAndCheckAdmin(user);
      setIsFirebaseAdmin(adminFlag);
    } catch {
      setIsFirebaseAdmin(isBootstrapAdminEmail(user.email, user.emailVerified));
    }
  };

  const handleGoogleSignOut = async () => {
    await signOutFirebaseAccount();
    setIsFirebaseAdmin(false);
  };

  if (adminOpen) {
    return (
      <Suspense
        fallback={
          <div className="min-h-screen bg-[#0B0D0C] text-[#F4F0E8] flex items-center justify-center p-6">
            <div className="w-full max-w-md p-6 bg-[#121614] border border-[#C6A156]/30 space-y-3">
              <div className="h-3 w-28 raasa-skeleton" />
              <div className="h-6 w-48 raasa-skeleton" />
              <div className="h-24 w-full raasa-skeleton" />
            </div>
          </div>
        }
      >
        <AdminPanel
        cms={cms}
        initialTab={adminRequestedTab}
        galleryItems={galleryItems}
        reservations={mergedAdminReservations}
        guestsDirectory={mergedGuestsDirectory}
        isAuthenticated={adminAuthenticated}
        adminToken={adminToken}
        authMode={authMode}
        googleUserEmail={firebaseUser?.email ?? null}
        isFirebaseAdmin={isFirebaseAdmin}
        serverCloudinary={serverCloudinary}
        serverSupabase={serverSupabase}
        onAuthenticate={(token, nextMode) => {
          setAdminToken(token);
          if (nextMode) setAuthMode(nextMode);
        }}
        onGoogleSignIn={handleGoogleSignIn}
        onGoogleSignOut={handleGoogleSignOut}
        onPushToSupabase={handlePushAllToSupabase}
        onPullFromSupabase={handlePullAllFromSupabase}
        onRefreshDirectory={refreshAdminDirectories}
        onUpdateGuestRecord={handleUpdateAdminGuest}
        onUpdateReservationRecord={handleUpdateAdminReservation}
        onLockSession={lockAdminSession}
        onUpdateCms={handleUpdateCmsAndSync}
        onResetCms={handleResetAllCms}
        onAddGalleryItems={handleAdminAddGalleryItems}
        onUpdateGalleryItem={handleUpdateGalleryItem}
        onRemoveGalleryItem={handleRemoveGalleryItem}
        onRestoreGalleryDefaults={handleRestoreGalleryDefaults}
        onCancelReservation={handleCancelReservation}
        onExitToSite={() => {
          setAdminOpen(false);
          if (window.location.hash === '#admin') {
            window.history.replaceState(null, '', window.location.pathname + window.location.search);
          }
          window.scrollTo({ top: 0, behavior: 'auto' });
        }}
      />
      </Suspense>
    );
  }

  const maintenancePlugin = cms.plugins.find(
    (p) => p.id === 'maintenance-shield' && p.enabled
  );
  if (maintenancePlugin) {
    return (
      <MaintenanceShieldScreen
        brand={cms.brand}
        plugin={maintenancePlugin}
        onOpenAdmin={openAdminConsole}
      />
    );
  }

  const activePluginsCount = cms.plugins.filter((p) => p.enabled).length;
  const activeBearerToken = adminToken || guestToken;

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen flex flex-col bg-[#0B0D0C] text-[#F4F0E8]">
        {adminAuthenticated && (
          <WordPressAdminBar
            siteTitle={cms.brand.siteTitle}
            activePluginsCount={activePluginsCount}
            onOpenAdmin={(tab) => openAdminConsole(tab)}
            onLogOut={lockAdminSession}
          />
        )}

        <AnnouncementRibbon
          plugins={cms.plugins}
          onNavigateSection={handleNavigateSection}
        />

        <Navbar
          siteTitle={cms.brand.siteTitle}
          activeSection={activeSection}
          reservationsCount={reservations.length}
          currentGuest={currentGuest}
          onOpenGuestAuth={() => {
            setGuestAuthContext(
              'Sign in with your Google ID or create a Raasa guest account so your bookings and concierge details stay synced.'
            );
            setGuestAuthOpen(true);
          }}
          onSignOutGuest={() => void handleGuestSignOut()}
          onOpenTrips={() => setTripsDrawerOpen(true)}
          onNavigateSection={handleNavigateSection}
          onOpenAdmin={() => openAdminConsole('dashboard')}
        />

        <AnimatePresence>
          {isTransitioningPage && (
            <motion.div
              aria-hidden="true"
              initial={{ scaleX: 0, opacity: 0.9 }}
              animate={{ scaleX: 1, opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
              className="fixed top-16 left-0 right-0 h-[2px] bg-[#DFC07C] origin-left z-50 pointer-events-none"
            />
          )}
        </AnimatePresence>

        <main className="flex-1">
          <HeroSection
            content={cms.hero}
            logoUrl={cms.brand.logoUrl}
            query={query}
            checkIn={checkIn}
            checkOut={checkOut}
            guests={guests}
            adminAuthenticated={adminAuthenticated}
            onEditInAdmin={(tab) => openAdminConsole(tab)}
            onQueryChange={setQuery}
            onDatesChange={(nextIn, nextOut) => {
              setCheckIn(nextIn);
              setCheckOut(nextOut);
            }}
            onGuestsChange={setGuests}
            onSubmitSearch={() => handleNavigateSection('collections')}
          />

          <CustomPluginBands
            plugins={cms.plugins}
            placement="below-hero"
            onNavigateSection={handleNavigateSection}
          />

          <CinemaVideoSection
            content={cms.cinema}
            adminAuthenticated={adminAuthenticated}
            onEditInAdmin={(tab) => openAdminConsole(tab)}
            onContinueToHouses={() => handleNavigateSection('flagships')}
          />

          <FlagshipShowcase
            chapterLabel={cms.sections.flagshipsChapter}
            heading={cms.sections.flagshipsHeading}
            flagships={cms.flagships}
            stays={cms.stays}
            adminAuthenticated={adminAuthenticated}
            onEditInAdmin={(tab) => openAdminConsole(tab)}
            onFilterBrand={(brand) => {
              setCategory(brand);
              setSavedOnly(false);
              setQuery('');
              handleNavigateSection('collections');
            }}
            onOpenStay={(stay) => setSelectedStay(stay)}
          />

          <CustomPluginBands
            plugins={cms.plugins}
            placement="below-flagships"
            onNavigateSection={handleNavigateSection}
          />

          {/* Page 4: Bookable Residences & Suites Collection */}
          <section
            id="collections"
            className="raasa-section scroll-mt-16 max-w-[1360px] 2xl:max-w-[1520px] mx-auto px-4 sm:px-6 lg:px-8 py-20 sm:py-28"
          >
            <RevealBlock className="flex flex-col sm:flex-row sm:items-end justify-between gap-5 mb-10">
              <div>
                <div className="flex flex-wrap items-center gap-3 mb-3">
                  <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#DFC07C]">
                    {savedOnly ? 'Chapter 04 · Saved Shortlist' : cms.sections.collectionsChapter}
                  </p>
                  <AdminSectionEditTrigger
                    visible={adminAuthenticated}
                    label="Edit Residences"
                    tab="stays"
                    tone="dark"
                    onEdit={(tab) => openAdminConsole(tab)}
                  />
                </div>
                <h2 className="font-display text-3xl sm:text-5xl font-semibold text-[#F4F0E8] leading-[1.08] tracking-tight">
                  {savedOnly ? 'Your Shortlisted Stays' : cms.sections.collectionsHeading}
                </h2>
              </div>

              {query.trim() && (
                <p className="text-sm text-[#A8A296]">
                  Showing results for <strong className="text-[#DFC07C]">“{query}”</strong>
                </p>
              )}
            </RevealBlock>

            <FilterBar
              activeCategory={category}
              sortBy={sortBy}
              viewMode={viewMode}
              totalResults={filteredStays.length}
              savedCount={savedIds.length}
              savedOnly={savedOnly}
              hasActiveFilters={hasActiveFilters}
              onCategoryChange={(nextCat) => {
                setCategory(nextCat);
                setSavedOnly(false);
              }}
              onToggleSavedOnly={() => setSavedOnly((prev) => !prev)}
              onSortChange={setSortBy}
              onViewModeChange={setViewMode}
              onResetFilters={handleResetFilters}
            />

            {filteredStays.length === 0 ? (
              <div className="py-16 px-6 text-center rounded-none border border-[#C6A156]/25 bg-[#121614]">
                <h3 className="font-display text-2xl sm:text-3xl font-semibold text-[#F4F0E8] mb-2.5">
                  No residences match those criteria
                </h3>
                <p className="text-sm text-[#A8A296] mb-7 max-w-md mx-auto leading-relaxed">
                  Try adjusting your neighbourhood, guest count, or brand filter to explore
                  available Hasiru Farm Stay and Zest 43 suites.
                </p>
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="px-5 py-3 rounded-none bg-[#DFC07C] hover:bg-[#EAD092] text-[#0B0D0C] text-xs uppercase tracking-[0.14em] font-semibold transition-colors cursor-pointer"
                >
                  Reset all filters
                </button>
              </div>
            ) : viewMode === 'map' ? (
              <InteractiveMapExplorer
                stays={filteredStays}
                onSelectStay={(stay) => setSelectedStay(stay)}
              />
            ) : (
              <LayoutGroup>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-7 lg:gap-8">
                  {filteredStays.map((stay, idx) => (
                    <StayCard
                      key={stay.id}
                      stay={stay}
                      index={idx}
                      isSaved={savedIds.includes(stay.id)}
                      onToggleSave={handleToggleSave}
                      onSelectStay={(s) => setSelectedStay(s)}
                    />
                  ))}
                </div>
              </LayoutGroup>
            )}
          </section>

          <GallerySection
            chapterLabel={cms.sections.galleryChapter}
            heading={cms.sections.galleryHeading}
            items={galleryItems}
            hasCustomGallery={hasCustomGallery}
            isHydrating={isGalleryHydrating}
            mediaSettings={cms.media}
            adminAuthenticated={adminAuthenticated}
            onEditInAdmin={(tab) => openAdminConsole(tab)}
            adminToken={adminToken}
            authMode={authMode}
            serverCloudinary={serverCloudinary}
            onAuthenticateAdmin={(token, nextMode) => {
              setAdminToken(token);
              if (nextMode) setAuthMode(nextMode);
            }}
            onUpdateMediaSettings={(nextMedia) =>
              handleUpdateCmsAndSync((prev) => ({
                ...prev,
                media: nextMedia,
                updatedAt: new Date().toISOString(),
              }))
            }
            onSaveUploads={handleSaveGalleryUploads}
            onRemoveItem={handleRemoveGalleryItem}
            onRestoreDefaults={handleRestoreGalleryDefaults}
          />

          <CraftSection
            content={cms.about}
            logoUrl={cms.brand.logoUrl}
            adminAuthenticated={adminAuthenticated}
            onEditInAdmin={(tab) => openAdminConsole(tab)}
          />

          <ReviewsSection
            chapterLabel={cms.sections.reviewsChapter}
            heading={cms.sections.reviewsHeading}
            testimonials={cms.testimonials}
            adminAuthenticated={adminAuthenticated}
            onEditInAdmin={(tab) => openAdminConsole(tab)}
          />

          <CustomPluginBands
            plugins={cms.plugins}
            placement="above-footer"
            onNavigateSection={handleNavigateSection}
          />

          <InstagramShowcaseBand plugins={cms.plugins} />
        </main>

        <Footer
          brand={cms.brand}
          quickDestinations={cms.hero.quickDestinations}
          onSelectDestination={(city) => {
            setQuery(city);
            setSavedOnly(false);
            setCategory('All');
            handleNavigateSection('collections');
          }}
          onNavigateSection={handleNavigateSection}
          onOpenAdmin={() => openAdminConsole('dashboard')}
        />

        <WhatsAppConciergeWidget plugins={cms.plugins} />

        <StayDetailModal
          stay={selectedStay}
          addOns={cms.addOns}
          initialCheckIn={checkIn}
          initialCheckOut={checkOut}
          initialGuests={guests}
          currentGuest={currentGuest}
          bearerToken={activeBearerToken}
          onRequestGuestAuth={(msg) => {
            setGuestAuthContext(msg);
            setGuestAuthOpen(true);
          }}
          onClose={() => setSelectedStay(null)}
          onConfirmReservation={handleConfirmReservation}
          onViewTrips={() => setTripsDrawerOpen(true)}
        />

        <GuestAuthModal
          isOpen={guestAuthOpen}
          contextMessage={guestAuthContext}
          onClose={() => setGuestAuthOpen(false)}
          onEmailAuthSuccess={handleEmailGuestAuthSuccess}
          onGoogleSignIn={handleGoogleSignIn}
        />

        <TripsDrawer
          isOpen={tripsDrawerOpen}
          reservations={reservations}
          bearerToken={activeBearerToken}
          googleUserEmail={currentGuest ? `${currentGuest.fullName} (${currentGuest.email})` : null}
          onSignInGoogle={() => {
            setTripsDrawerOpen(false);
            setGuestAuthContext(
              'Sign in with your Google ID or Guest Account to sync and manage your reservations.'
            );
            setGuestAuthOpen(true);
          }}
          onSignOutGoogle={() => void handleGuestSignOut()}
          onClose={() => setTripsDrawerOpen(false)}
          onCancelReservation={handleCancelReservation}
          onBrowseStays={() => handleNavigateSection('collections')}
        />
      </div>
    </MotionConfig>
  );
}
