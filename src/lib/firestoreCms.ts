import {
  getRedirectResult,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { SiteCmsState } from '../types/cms';
import { GalleryItem, GuestAccount, Reservation } from '../types/stay';
import { mergeCmsWithDefaults } from '../utils/cmsStore';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  createKeyedSingleFlight,
  formatFirebaseAuthError,
  isBootstrapAdminEmail,
  isPopupBlockedError,
} from './authErrors';
import {
  auth,
  db,
  googleAuthProvider,
  handleFirestoreError,
  OperationType,
} from './firebase';

export { BOOTSTRAP_ADMIN_EMAIL };

const runSingleFlightProfileSync = createKeyedSingleFlight<boolean>();
let inFlightGoogleSignIn: Promise<User> | null = null;

function isRunningInIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((entry) => stripUndefined(entry)) as unknown as T;
  }
  if (value && typeof value === 'object' && !(value instanceof Date) && !(value instanceof Timestamp)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

function toSafeDocId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
  return cleaned || `item-${Date.now()}`;
}

function formatFirestoreDate(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string' && val.trim()) {
    return val;
  }
  return new Date().toISOString();
}

export async function completeGoogleRedirectIfPending(): Promise<User | null> {
  try {
    const result = await getRedirectResult(auth);
    return result?.user ?? null;
  } catch (error) {
    console.warn('Google redirect sign-in check:', formatFirebaseAuthError(error));
    return null;
  }
}

export async function signInWithGoogleAccount(): Promise<User> {
  if (inFlightGoogleSignIn) {
    return inFlightGoogleSignIn;
  }

  const hostname = typeof window !== 'undefined' ? window.location.hostname : '';
  const inIframe = isRunningInIframe();

  const task = (async () => {
    try {
      const result = await signInWithPopup(auth, googleAuthProvider);
      return result.user;
    } catch (error) {
      if (isPopupBlockedError(error) && !inIframe) {
        await signInWithRedirect(auth, googleAuthProvider);
        throw new Error('Redirecting to Google Sign-In...');
      }
      throw new Error(formatFirebaseAuthError(error, { hostname, inIframe }));
    }
  })().finally(() => {
    inFlightGoogleSignIn = null;
  });

  inFlightGoogleSignIn = task;
  return task;
}

export async function signOutFirebaseAccount(): Promise<void> {
  await signOut(auth);
}

export async function syncUserProfileAndCheckAdmin(user: User): Promise<boolean> {
  return runSingleFlightProfileSync(user.uid, async () => {
    const userPath = `users/${user.uid}`;
    const rawName = (user.displayName || user.email?.split('@')[0] || 'Guest').trim();
    const displayName = (rawName || 'Guest').slice(0, 120);
    const rawEmail = (user.email || 'guest@raasastays.com').trim();
    const email = (rawEmail.length >= 5 ? rawEmail : 'guest@raasastays.com').slice(0, 160);

    try {
      const userRef = doc(db, 'users', user.uid);
      const existing = await getDoc(userRef);

      if (!existing.exists()) {
        await setDoc(userRef, {
          uid: user.uid,
          email,
          displayName,
          role: 'guest',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(userRef, {
          displayName,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, userPath);
    }

    if (isBootstrapAdminEmail(user.email, user.emailVerified)) {
      return true;
    }

    try {
      const adminSnap = await getDoc(doc(db, 'admins', user.uid));
      return adminSnap.exists() && Boolean(user.emailVerified);
    } catch {
      return false;
    }
  });
}

export function subscribeSiteCms(
  onData: (cms: SiteCmsState) => void
): () => void {
  const ref = doc(db, 'siteConfig', 'main');
  return onSnapshot(
    ref,
    (snapshot) => {
      if (!snapshot.exists()) return;
      const raw = snapshot.data() as Partial<SiteCmsState> & { updatedAt?: unknown };
      const merged = mergeCmsWithDefaults({
        ...raw,
        updatedAt: formatFirestoreDate(raw.updatedAt),
      });
      onData(merged);
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, 'siteConfig/main');
    }
  );
}

export async function saveSiteCmsToFirestore(
  cms: SiteCmsState,
  uid: string
): Promise<void> {
  const path = 'siteConfig/main';
  try {
    const payload = stripUndefined({
      brand: cms.brand,
      hero: cms.hero,
      cinema: cms.cinema,
      sections: cms.sections,
      seo: cms.seo,
      media: cms.media,
      flagships: cms.flagships,
      stays: cms.stays,
      addOns: cms.addOns,
      about: cms.about,
      testimonials: cms.testimonials,
      plugins: cms.plugins,
      updatedBy: uid,
    });

    await setDoc(doc(db, 'siteConfig', 'main'), {
      ...payload,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribePublicGallery(
  onData: (items: GalleryItem[] | null) => void
): () => void {
  const galleryQuery = query(
    collection(db, 'galleryItems'),
    where('visibility', '==', 'public')
  );

  return onSnapshot(
    galleryQuery,
    (snapshot) => {
      if (snapshot.empty) {
        onData(null);
        return;
      }
      const docs = snapshot.docs
        .map((d) => {
          const data = d.data() as GalleryItem & { sortOrder?: number };
          return {
            item: {
              id: data.id || d.id,
              title: data.title,
              caption: data.caption,
              house: data.house,
              location: data.location,
              category: data.category,
              imageUrl: data.imageUrl,
              span: data.span,
              isCustom: Boolean(data.isCustom),
            } satisfies GalleryItem,
            sortOrder: typeof data.sortOrder === 'number' ? data.sortOrder : 0,
          };
        })
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((entry) => entry.item);

      onData(docs);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'galleryItems');
    }
  );
}

export async function syncGalleryItemsToFirestore(
  items: GalleryItem[],
  uid: string
): Promise<void> {
  const path = 'galleryItems';
  try {
    const existingSnap = await getDocs(
      query(collection(db, 'galleryItems'), where('visibility', '==', 'public'))
    );
    const existingById = new Map<string, { createdBy?: string; createdAt?: unknown }>();
    existingSnap.forEach((docSnap) => {
      const data = docSnap.data();
      existingById.set(docSnap.id, {
        createdBy: typeof data.createdBy === 'string' ? data.createdBy : undefined,
        createdAt: data.createdAt,
      });
    });

    const batch = writeBatch(db);
    const nextIds = new Set<string>();

    items.forEach((item, index) => {
      const safeId = toSafeDocId(item.id);
      nextIds.add(safeId);
      const prev = existingById.get(safeId);
      const docRef = doc(db, 'galleryItems', safeId);

      if (prev && prev.createdBy && prev.createdAt) {
        batch.update(docRef, {
          title: item.title.slice(0, 140),
          caption: (item.caption || item.title).slice(0, 400),
          house: item.house,
          location: item.location.slice(0, 120),
          category: item.category,
          imageUrl: item.imageUrl.slice(0, 2048),
          span: item.span,
          isCustom: Boolean(item.isCustom),
          visibility: 'public',
          sortOrder: index,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(docRef, {
          id: safeId,
          title: item.title.slice(0, 140),
          caption: (item.caption || item.title).slice(0, 400),
          house: item.house,
          location: item.location.slice(0, 120),
          category: item.category,
          imageUrl: item.imageUrl.slice(0, 2048),
          span: item.span,
          isCustom: Boolean(item.isCustom),
          visibility: 'public',
          sortOrder: index,
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    });

    existingById.forEach((_val, existingId) => {
      if (!nextIds.has(existingId)) {
        batch.delete(doc(db, 'galleryItems', existingId));
      }
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function clearGalleryItemsFromFirestore(): Promise<void> {
  const path = 'galleryItems';
  try {
    const existingSnap = await getDocs(
      query(collection(db, 'galleryItems'), where('visibility', '==', 'public'))
    );
    if (existingSnap.empty) return;
    const batch = writeBatch(db);
    existingSnap.forEach((docSnap) => {
      batch.delete(docSnap.ref);
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeUserReservations(
  uid: string,
  isAdminUser: boolean,
  onData: (reservations: Reservation[]) => void
): () => void {
  const reservationsQuery = isAdminUser
    ? query(collection(db, 'reservations'))
    : query(collection(db, 'reservations'), where('userId', '==', uid));

  return onSnapshot(
    reservationsQuery,
    (snapshot) => {
      const items = snapshot.docs
        .map((docSnap) => {
          const data = docSnap.data() as Record<string, unknown>;
          return {
            id: (typeof data.id === 'string' && data.id) || docSnap.id,
            confirmationCode: String(data.confirmationCode || ''),
            stayId: String(data.stayId || ''),
            stayTitle: String(data.stayTitle || ''),
            stayLocation: String(data.stayLocation || ''),
            stayImage: String(data.stayImage || ''),
            checkIn: String(data.checkIn || ''),
            checkOut: String(data.checkOut || ''),
            guests: Number(data.guests || 1),
            guestName: String(data.guestName || ''),
            guestEmail: String(data.guestEmail || ''),
            guestPhone: typeof data.guestPhone === 'string' ? data.guestPhone : '',
            authProvider: 'google' as const,
            selectedAddOns: Array.isArray(data.selectedAddOns)
              ? (data.selectedAddOns as string[])
              : [],
            quote: data.quote as Reservation['quote'],
            createdAt: formatFirestoreDate(data.createdAt),
            status: data.status === 'cancelled' ? 'cancelled' : 'confirmed',
          };
        })
        .filter((r) => r.status !== 'cancelled')
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map(({ status: _status, ...rest }) => rest);

      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'reservations');
    }
  );
}

export function subscribeAllUsersForAdmin(
  onData: (guests: GuestAccount[]) => void
): () => void {
  return onSnapshot(
    collection(db, 'users'),
    (snapshot) => {
      const usersList: GuestAccount[] = snapshot.docs.map((docSnap) => {
        const data = docSnap.data() as Record<string, unknown>;
        return {
          id: String(data.uid || docSnap.id),
          fullName: String(data.displayName || 'Raasa Guest'),
          email: String(data.email || ''),
          phone: '',
          authProvider: 'google',
          createdAt: formatFirestoreDate(data.createdAt),
          lastLoginAt: formatFirestoreDate(data.updatedAt || data.createdAt),
        };
      });
      onData(usersList);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'users');
    }
  );
}

export async function createReservationInFirestore(
  reservation: Reservation,
  uid: string
): Promise<void> {
  const safeId = toSafeDocId(reservation.id);
  const path = `reservations/${safeId}`;
  try {
    await setDoc(doc(db, 'reservations', safeId), {
      id: safeId,
      userId: uid,
      confirmationCode: reservation.confirmationCode.slice(0, 32),
      stayId: reservation.stayId.slice(0, 128),
      stayTitle: reservation.stayTitle.slice(0, 160),
      stayLocation: reservation.stayLocation.slice(0, 160),
      stayImage: reservation.stayImage.slice(0, 2048),
      checkIn: reservation.checkIn.slice(0, 32),
      checkOut: reservation.checkOut.slice(0, 32),
      guests: Math.max(1, Math.min(30, reservation.guests)),
      guestName: reservation.guestName.slice(0, 120),
      guestEmail: reservation.guestEmail.slice(0, 160),
      guestPhone: (reservation.guestPhone || '').slice(0, 32),
      selectedAddOns: reservation.selectedAddOns.slice(0, 20),
      quote: {
        nights: reservation.quote.nights,
        baseAmount: reservation.quote.baseAmount,
        addOnsAmount: reservation.quote.addOnsAmount,
        serviceAndGstAmount: reservation.quote.serviceAndGstAmount,
        totalAmount: reservation.quote.totalAmount,
      },
      status: 'confirmed',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function cancelReservationInFirestore(
  reservationId: string
): Promise<void> {
  const safeId = toSafeDocId(reservationId);
  const path = `reservations/${safeId}`;
  try {
    await updateDoc(doc(db, 'reservations', safeId), {
      status: 'cancelled',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
