import { GuestAccount } from '../types/stay';

export const LOCAL_GUESTS_STORAGE_KEY = 'raasa-stays-local-guests-v1';

export interface LocalGuestRecord extends GuestAccount {
  passwordSalt?: string;
  passwordHash?: string;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface LocalGuestAuthResult {
  ok: boolean;
  token?: string;
  guest?: GuestAccount;
  error?: string;
  alreadyExists?: boolean;
}

function getDefaultStorage(): StorageLike | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function isStaticFallbackResponse(res: Pick<Response, 'status' | 'headers'>): boolean {
  if (res.status === 404 || res.status === 405) return true;
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  return !contentType.includes('application/json');
}

function sanitizePhone(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[^0-9+\-\s()]/g, '').trim().slice(0, 32);
}

function randomHex(byteLength: number): string {
  const bytes = new Uint8Array(byteLength);
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function hashPasswordWithSalt(password: string, salt: string): Promise<string> {
  const input = `${salt}:${password}`;
  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.subtle) {
    const encoded = new TextEncoder().encode(input);
    const digest = await globalThis.crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  }
  // Deterministic fallback hash only if Web Crypto subtle is unavailable in a non-secure context
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${(h2 >>> 0).toString(16).padStart(8, '0')}${(h1 >>> 0).toString(16).padStart(8, '0')}`;
}

function toPublicGuest(record: LocalGuestRecord): GuestAccount {
  const { passwordHash: _hash, passwordSalt: _salt, ...guest } = record;
  return guest;
}

function readLocalGuestRecords(storage: StorageLike | null): LocalGuestRecord[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(LOCAL_GUESTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as LocalGuestRecord[]) : [];
  } catch {
    return [];
  }
}

function writeLocalGuestRecords(storage: StorageLike | null, records: LocalGuestRecord[]): void {
  if (!storage) return;
  try {
    storage.setItem(LOCAL_GUESTS_STORAGE_KEY, JSON.stringify(records));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadLocalGuestDirectory(storage: StorageLike | null = getDefaultStorage()): GuestAccount[] {
  return readLocalGuestRecords(storage).map(toPublicGuest);
}

export async function localRegisterGuest(
  input: {
    fullName: string;
    email: string;
    phone?: string;
    password: string;
  },
  storage: StorageLike | null = getDefaultStorage()
): Promise<LocalGuestAuthResult> {
  const fullName = input.fullName.trim().slice(0, 120);
  const email = input.email.trim().toLowerCase().slice(0, 160);
  const phone = sanitizePhone(input.phone);
  const password = input.password;

  if (fullName.length < 2) {
    return { ok: false, error: 'Please enter your full name (at least 2 characters).' };
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: 'Please enter a valid email address.' };
  }
  if (password.length < 6 || password.length > 128) {
    return { ok: false, error: 'Password must be between 6 and 128 characters.' };
  }

  const records = readLocalGuestRecords(storage);
  const existing = records.find((g) => g.email.toLowerCase() === email);
  if (existing && existing.passwordHash) {
    return {
      ok: false,
      alreadyExists: true,
      error: 'An account with this email already exists. Please switch to Sign In.',
    };
  }

  const salt = randomHex(16);
  const hash = await hashPasswordWithSalt(password, salt);
  const now = new Date().toISOString();
  const record: LocalGuestRecord = {
    id: existing?.id || `guest-local-${Date.now()}-${randomHex(4)}`,
    fullName,
    email,
    phone: phone || existing?.phone || '',
    whatsappNumber: phone || existing?.whatsappNumber || existing?.phone || '',
    avatarUrl: existing?.avatarUrl || '',
    role: existing?.role || 'guest',
    govIdStatus: existing?.govIdStatus || 'unverified',
    wishlistStayIds: Array.isArray(existing?.wishlistStayIds) ? existing.wishlistStayIds : [],
    authProvider: 'email',
    passwordSalt: salt,
    passwordHash: hash,
    createdAt: existing?.createdAt || now,
    lastLoginAt: now,
  };

  const next = [record, ...records.filter((g) => g.email.toLowerCase() !== email)];
  writeLocalGuestRecords(storage, next);

  return {
    ok: true,
    token: `local-guest:${record.id}`,
    guest: toPublicGuest(record),
  };
}

export async function localLoginGuest(
  input: {
    email: string;
    password: string;
  },
  storage: StorageLike | null = getDefaultStorage()
): Promise<LocalGuestAuthResult> {
  const email = input.email.trim().toLowerCase().slice(0, 160);
  const password = input.password;

  if (!email || !password) {
    return { ok: false, error: 'Enter both your email and password.' };
  }

  const records = readLocalGuestRecords(storage);
  const match = records.find((g) => g.email.toLowerCase() === email);
  if (!match) {
    return { ok: false, error: 'No account found with this email. Please register as a New Guest.' };
  }
  if (!match.passwordHash || !match.passwordSalt) {
    return {
      ok: false,
      error: 'This email is registered with Google Sign-In. Please click "Sign in with Google".',
    };
  }

  const computed = await hashPasswordWithSalt(password, match.passwordSalt);
  if (computed !== match.passwordHash) {
    return { ok: false, error: 'Incorrect password. Please check your password and try again.' };
  }

  const updated: LocalGuestRecord = {
    ...match,
    lastLoginAt: new Date().toISOString(),
  };
  const next = [updated, ...records.filter((g) => g.email.toLowerCase() !== email)];
  writeLocalGuestRecords(storage, next);

  return {
    ok: true,
    token: `local-guest:${updated.id}`,
    guest: toPublicGuest(updated),
  };
}

export function localSyncGoogleGuest(
  input: {
    uid: string;
    fullName: string;
    email: string;
    phone?: string;
    avatarUrl?: string;
  },
  storage: StorageLike | null = getDefaultStorage()
): LocalGuestAuthResult {
  const email = input.email.trim().toLowerCase().slice(0, 160);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: 'Valid Google email is required.' };
  }

  const records = readLocalGuestRecords(storage);
  const prev = records.find((g) => g.email.toLowerCase() === email);
  const now = new Date().toISOString();
  const phone = sanitizePhone(input.phone);

  const record: LocalGuestRecord = {
    id: prev?.id || `google-${input.uid}`,
    fullName: input.fullName.trim().slice(0, 120) || prev?.fullName || email.split('@')[0],
    email,
    phone: phone || prev?.phone || '',
    whatsappNumber: phone || prev?.whatsappNumber || prev?.phone || '',
    avatarUrl: input.avatarUrl || prev?.avatarUrl || '',
    role: prev?.role || 'guest',
    govIdStatus: prev?.govIdStatus || 'unverified',
    wishlistStayIds: Array.isArray(prev?.wishlistStayIds) ? prev.wishlistStayIds : [],
    authProvider: 'google',
    passwordSalt: prev?.passwordSalt,
    passwordHash: prev?.passwordHash,
    createdAt: prev?.createdAt || now,
    lastLoginAt: now,
  };

  const next = [record, ...records.filter((g) => g.email.toLowerCase() !== email)];
  writeLocalGuestRecords(storage, next);

  return {
    ok: true,
    token: `local-guest:${record.id}`,
    guest: toPublicGuest(record),
  };
}

export function localUpdateGuestProfile(
  guestToken: string,
  patch: { phone?: string; whatsappNumber?: string; wishlistStayIds?: string[] },
  storage: StorageLike | null = getDefaultStorage()
): GuestAccount | null {
  if (!guestToken.startsWith('local-guest:')) return null;
  const guestId = guestToken.slice('local-guest:'.length);
  const records = readLocalGuestRecords(storage);
  const idx = records.findIndex((g) => g.id === guestId);
  if (idx === -1) return null;

  const current = records[idx];
  const updated: LocalGuestRecord = {
    ...current,
    phone: typeof patch.phone === 'string' ? sanitizePhone(patch.phone) : current.phone,
    whatsappNumber:
      typeof patch.whatsappNumber === 'string'
        ? sanitizePhone(patch.whatsappNumber)
        : current.whatsappNumber || current.phone,
    wishlistStayIds: Array.isArray(patch.wishlistStayIds)
      ? patch.wishlistStayIds.slice(0, 50)
      : current.wishlistStayIds || [],
    lastLoginAt: new Date().toISOString(),
  };

  records[idx] = updated;
  writeLocalGuestRecords(storage, records);
  return toPublicGuest(updated);
}
