import crypto from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { INITIAL_CMS_STATE } from '../src/data/cmsDefaults.ts';
import type { AddOnOption, Stay } from '../src/types/stay.ts';
import {
  generateServerConfirmationCode,
  generateServerReservationId,
  sanitizeServerPhone,
  validateAndPriceBooking,
  type PricingCatalog,
} from '../server/bookingPricing.ts';
import {
  generateWorkerVoucherPdf,
  getSafeWorkerVoucherFilename,
  type WorkerVoucherBooking,
} from './voucherPdf.ts';
import {
  dispatchWorkerBookingEmail,
  getWorkerSmtpStatus,
  type WorkerEmailEnv,
} from './smtpMailer.ts';

type RuntimeBindings = Env &
  WorkerEmailEnv & {
    SESSION_SECRET?: string;
    ADMIN_PASSCODE?: string;
    CLOUDINARY_API_KEY?: string;
    CLOUDINARY_API_SECRET?: string;
    SUPABASE_URL?: string;
    SUPABASE_SERVICE_ROLE_KEY?: string;
    SUPABASE_ANON_KEY?: string;
    TURNSTILE_SECRET_KEY?: string;
  };

interface StoredAdminCredential {
  salt: string;
  hash: string;
  updatedAt: string;
}

interface StoredGuestRecord {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  whatsappNumber?: string;
  avatarUrl?: string;
  role?: 'guest' | 'host' | 'admin';
  govIdStatus?: 'unverified' | 'pending' | 'verified';
  wishlistStayIds?: string[];
  authProvider: 'google' | 'email';
  passwordSalt?: string;
  passwordHash?: string;
  createdAt: string;
  lastLoginAt: string;
}

interface StoredReservationRecord {
  id: string;
  confirmationCode: string;
  stayId: string;
  stayTitle: string;
  stayLocation: string;
  stayImage: string;
  checkIn: string;
  checkOut: string;
  guests: number;
  guestName: string;
  guestEmail: string;
  guestPhone: string;
  authProvider: 'google' | 'email';
  paymentTxnId?: string;
  selectedAddOns: string[];
  quote: {
    nights: number;
    baseAmount: number;
    addOnsAmount: number;
    serviceAndGstAmount: number;
    totalAmount: number;
  };
  status: 'confirmed' | 'completed' | 'cancelled';
  createdAt: string;
}

const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const GUEST_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(key: string, maxPerMinute: number): boolean {
  const now = Date.now();
  const existing = rateBuckets.get(key);
  if (!existing || now > existing.resetAt) {
    if (rateBuckets.size > 2000) rateBuckets.clear();
    rateBuckets.set(key, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (existing.count >= maxPerMinute) return false;
  existing.count += 1;
  return true;
}

const SECURITY_HEADERS: Record<string, string> = {
  'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'SAMEORIGIN',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
};

function jsonResponse(body: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return Response.json(body, {
    status,
    headers: {
      ...SECURITY_HEADERS,
      'Cache-Control': 'no-store',
      ...(extraHeaders || {}),
    },
  });
}

function applySecurityHeaders(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) {
    if (!headers.has(k)) {
      headers.set(k, v);
    }
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function resolveSessionSecret(env: RuntimeBindings): string {
  const explicit = (env.SESSION_SECRET || '').trim();
  if (explicit.length >= 16) return explicit;
  const seed =
    (env.SUPABASE_SERVICE_ROLE_KEY || '').trim() ||
    (env.ADMIN_PASSCODE || '').trim() ||
    (env.CLOUDINARY_API_SECRET || '').trim() ||
    'raasa-stays-default-worker-hmac-seed-v1';
  return crypto.createHash('sha256').update(`raasa-session:${seed}`).digest('hex');
}

function constantTimeStringEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function hashPasscodeScrypt(passcode: string, saltHex?: string): { salt: string; hash: string } {
  const saltBytes = new Uint8Array(16);
  crypto.getRandomValues(saltBytes);
  const defaultSalt = Array.from(saltBytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  const salt = saltHex || defaultSalt;
  const hash = crypto.scryptSync(passcode, salt, 64).toString('hex');
  return { salt, hash };
}

function verifyPasscodeScrypt(passcode: string, salt: string, expectedHashHex: string): boolean {
  try {
    const derived = crypto.scryptSync(passcode, salt, 64);
    const expected = Buffer.from(expectedHashHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function createSignedToken(payload: Record<string, unknown>, secret: string): string {
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(encodedPayload).digest('base64url');
  return `${encodedPayload}.${sig}`;
}

function verifySignedToken(token: string, secret: string): Record<string, unknown> | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, signature] = parts;
  if (!encodedPayload || !signature) return null;

  const expectedSig = crypto.createHmac('sha256', secret).update(encodedPayload).digest('base64url');
  const sigHash = crypto.createHash('sha256').update(signature).digest();
  const expHash = crypto.createHash('sha256').update(expectedSig).digest();
  if (!crypto.timingSafeEqual(sigHash, expHash)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8')) as Record<
      string,
      unknown
    >;
    if (typeof parsed.exp !== 'number' || parsed.exp <= Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function extractBearerToken(request: Request): string {
  const auth = request.headers.get('authorization') || '';
  if (!auth.startsWith('Bearer ')) return '';
  return auth.slice(7).trim();
}

function isAdminAuthenticated(request: Request, env: RuntimeBindings): boolean {
  const token = extractBearerToken(request);
  const parsed = verifySignedToken(token, resolveSessionSecret(env));
  return parsed?.sub === 'raasa-admin';
}

function getGuestSession(
  request: Request,
  env: RuntimeBindings
): { gid: string; email: string } | null {
  const token = extractBearerToken(request);
  const parsed = verifySignedToken(token, resolveSessionSecret(env));
  if (
    parsed?.sub === 'raasa-guest' &&
    typeof parsed.gid === 'string' &&
    typeof parsed.email === 'string'
  ) {
    return { gid: parsed.gid, email: parsed.email };
  }
  return null;
}

function isSafeEntityId(val: unknown): val is string {
  return typeof val === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(val);
}

function isSafeAssetUrl(val: unknown): val is string {
  if (typeof val !== 'string') return false;
  const trimmed = val.trim();
  return (
    trimmed.length >= 5 &&
    trimmed.length <= 2048 &&
    (trimmed.startsWith('https://') || trimmed.startsWith('/'))
  );
}

function normalizeFolder(input: unknown): string | null {
  if (input === undefined || input === null || input === '') return 'raasa-stays';
  if (typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (!trimmed) return 'raasa-stays';
  if (trimmed.length > 80) return null;
  if (!/^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*$/.test(trimmed)) return null;
  return trimmed;
}

function parseValidSupabaseUrl(raw: string): URL | null {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '169.254.169.254'
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function getSupabaseClients(env: RuntimeBindings): {
  configured: boolean;
  canWrite: boolean;
  hostLabel: string | null;
  readClient: SupabaseClient | null;
  writeClient: SupabaseClient | null;
} {
  const rawUrl = (env.SUPABASE_URL || '').trim();
  const serviceKey = (env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const anonKey = (env.SUPABASE_ANON_KEY || '').trim();
  const parsedUrl = rawUrl ? parseValidSupabaseUrl(rawUrl) : null;
  const readKey = serviceKey || anonKey;

  if (!parsedUrl || !readKey) {
    return {
      configured: false,
      canWrite: false,
      hostLabel: null,
      readClient: null,
      writeClient: null,
    };
  }

  const baseUrl = parsedUrl.origin;
  const readClient = createClient(baseUrl, readKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const writeClient = serviceKey
    ? createClient(baseUrl, serviceKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      })
    : null;

  return {
    configured: true,
    canWrite: Boolean(writeClient),
    hostLabel: parsedUrl.hostname,
    readClient,
    writeClient,
  };
}

async function readClaimedAdminCredential(
  sb: ReturnType<typeof getSupabaseClients>
): Promise<StoredAdminCredential | null> {
  if (!sb.writeClient) return null;
  try {
    const { data } = await sb.writeClient
      .from('raasa_site_config')
      .select('data')
      .eq('id', 'admin_credential')
      .maybeSingle();
    const cred = data?.data as Partial<StoredAdminCredential> | undefined;
    if (cred && typeof cred.salt === 'string' && typeof cred.hash === 'string') {
      return {
        salt: cred.salt,
        hash: cred.hash,
        updatedAt: typeof cred.updatedAt === 'string' ? cred.updatedAt : '',
      };
    }
    return null;
  } catch {
    return null;
  }
}

async function resolveAdminMode(
  env: RuntimeBindings,
  sb: ReturnType<typeof getSupabaseClients>
): Promise<'env' | 'claimed' | 'unclaimed'> {
  if ((env.ADMIN_PASSCODE || '').trim().length > 0) return 'env';
  const claimed = await readClaimedAdminCredential(sb);
  return claimed ? 'claimed' : 'unclaimed';
}

async function resolvePricingCatalog(
  sb: ReturnType<typeof getSupabaseClients>
): Promise<PricingCatalog> {
  if (sb.configured && sb.readClient) {
    try {
      const { data } = await sb.readClient
        .from('raasa_site_config')
        .select('data')
        .eq('id', 'main')
        .maybeSingle();
      const cmsData = data?.data as { stays?: Stay[]; addOns?: AddOnOption[] } | undefined;
      if (cmsData && Array.isArray(cmsData.stays) && cmsData.stays.length > 0) {
        return {
          stays: cmsData.stays,
          addOns:
            Array.isArray(cmsData.addOns) && cmsData.addOns.length > 0
              ? cmsData.addOns
              : INITIAL_CMS_STATE.addOns,
        };
      }
    } catch {
      // Fallback to bundled catalog
    }
  }
  return {
    stays: INITIAL_CMS_STATE.stays,
    addOns: INITIAL_CMS_STATE.addOns,
  };
}

async function verifyTurnstileIfConfigured(
  token: unknown,
  remoteIp: string,
  env: RuntimeBindings
): Promise<{ ok: boolean; error?: string }> {
  const secretKey = (env.TURNSTILE_SECRET_KEY || '').trim();
  if (!secretKey) return { ok: true };

  const responseToken = typeof token === 'string' ? token.trim() : '';
  if (!responseToken) {
    return {
      ok: false,
      error: 'Please complete the security verification before confirming your booking.',
    };
  }

  try {
    const body = new URLSearchParams();
    body.set('secret', secretKey);
    body.set('response', responseToken);
    if (remoteIp) body.set('remoteip', remoteIp);

    const verifyRes = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
      signal: AbortSignal.timeout(6000),
    });

    if (!verifyRes.ok) {
      return {
        ok: false,
        error: 'Security verification service did not respond cleanly. Please retry.',
      };
    }

    const payload = (await verifyRes.json()) as { success?: boolean };
    if (!payload.success) {
      return { ok: false, error: 'Security verification expired or failed. Please try again.' };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Unable to verify security challenge right now. Please try again.' };
  }
}

function toPublicGuest(g: StoredGuestRecord) {
  return {
    id: g.id,
    fullName: g.fullName,
    email: g.email,
    phone: g.phone || '',
    whatsappNumber: g.whatsappNumber || g.phone || '',
    avatarUrl: g.avatarUrl || '',
    role: g.role || 'guest',
    govIdStatus: g.govIdStatus || 'unverified',
    wishlistStayIds: Array.isArray(g.wishlistStayIds) ? g.wishlistStayIds : [],
    authProvider: g.authProvider,
    createdAt: g.createdAt,
    lastLoginAt: g.lastLoginAt,
  };
}

async function loadGuestsFromSupabase(
  sb: ReturnType<typeof getSupabaseClients>
): Promise<StoredGuestRecord[]> {
  if (!sb.writeClient) return [];
  const { data } = await sb.writeClient
    .from('raasa_guests')
    .select('*')
    .order('last_login_at', { ascending: false })
    .limit(500);
  if (!Array.isArray(data)) return [];

  return data.map((row) => {
    const rawRole = String(row.role || 'guest');
    const rawGov = String(row.gov_id_status || 'unverified');
    return {
      id: String(row.id),
      fullName: String(row.full_name || 'Guest'),
      email: String(row.email || '').toLowerCase(),
      phone: String(row.phone || ''),
      whatsappNumber: String(row.whatsapp_number || row.phone || ''),
      avatarUrl: String(row.avatar_url || ''),
      role: rawRole === 'admin' || rawRole === 'host' ? rawRole : 'guest',
      govIdStatus: rawGov === 'verified' || rawGov === 'pending' ? rawGov : 'unverified',
      wishlistStayIds: Array.isArray(row.wishlist_stay_ids)
        ? row.wishlist_stay_ids.map((id: unknown) => String(id))
        : [],
      authProvider: row.auth_provider === 'google' ? 'google' : 'email',
      passwordSalt: typeof row.password_salt === 'string' ? row.password_salt : undefined,
      passwordHash: typeof row.password_hash === 'string' ? row.password_hash : undefined,
      createdAt: typeof row.created_at === 'string' ? row.created_at : new Date().toISOString(),
      lastLoginAt:
        typeof row.last_login_at === 'string' ? row.last_login_at : new Date().toISOString(),
    };
  });
}

async function upsertGuestToSupabase(
  sb: ReturnType<typeof getSupabaseClients>,
  record: StoredGuestRecord
): Promise<void> {
  if (!sb.writeClient) return;
  await sb.writeClient.from('raasa_guests').upsert(
    {
      id: record.id,
      full_name: record.fullName,
      email: record.email.toLowerCase(),
      phone: record.phone || '',
      whatsapp_number: record.whatsappNumber || record.phone || '',
      avatar_url: record.avatarUrl || '',
      role: record.role || 'guest',
      gov_id_status: record.govIdStatus || 'unverified',
      wishlist_stay_ids: Array.isArray(record.wishlistStayIds) ? record.wishlistStayIds : [],
      auth_provider: record.authProvider,
      password_salt: record.passwordSalt ?? null,
      password_hash: record.passwordHash ?? null,
      created_at: record.createdAt,
      last_login_at: record.lastLoginAt,
    },
    { onConflict: 'email' }
  );
}

async function loadReservationsFromSupabase(
  sb: ReturnType<typeof getSupabaseClients>
): Promise<StoredReservationRecord[]> {
  if (!sb.writeClient) return [];
  const { data } = await sb.writeClient
    .from('raasa_reservations')
    .select('*')
    .in('status', ['confirmed', 'completed'])
    .order('created_at', { ascending: false })
    .limit(300);
  if (!Array.isArray(data)) return [];

  return data.map((row) => ({
    id: String(row.id),
    confirmationCode: String(row.confirmation_code),
    stayId: String(row.stay_id),
    stayTitle: String(row.stay_title),
    stayLocation: String(row.stay_location),
    stayImage: String(row.stay_image),
    checkIn: String(row.check_in),
    checkOut: String(row.check_out),
    guests: Number(row.guests || 1),
    guestName: String(row.guest_name),
    guestEmail: String(row.guest_email),
    guestPhone: String(row.guest_phone || ''),
    authProvider: row.auth_provider === 'google' ? 'google' : 'email',
    paymentTxnId: String(row.payment_txn_id || ''),
    selectedAddOns: Array.isArray(row.selected_add_ons) ? row.selected_add_ons : [],
    quote: row.quote,
    status: row.status === 'completed' ? 'completed' : 'confirmed',
    createdAt: typeof row.created_at === 'string' ? row.created_at : new Date().toISOString(),
  }));
}

async function readJsonBody(request: Request): Promise<Record<string, unknown>> {
  const contentLength = Number(request.headers.get('content-length') || '0');
  if (contentLength > 1_048_576) {
    throw new Error('PAYLOAD_TOO_LARGE');
  }
  const parsed = await request.json().catch(() => null);
  return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
}

async function handleApiRequest(
  request: Request,
  env: RuntimeBindings,
  ctx: ExecutionContext
): Promise<Response> {
  const url = new URL(request.url);
  const pathname = url.pathname;
  const method = request.method.toUpperCase();
  const sb = getSupabaseClients(env);
  const sessionSecret = resolveSessionSecret(env);
  const clientIp = request.headers.get('CF-Connecting-IP') || '';

  // 1. Public Security Config
  if (method === 'GET' && pathname === '/api/security/public-config') {
    const hasSecret = Boolean((env.TURNSTILE_SECRET_KEY || '').trim());
    const siteKey = (env.VITE_TURNSTILE_SITE_KEY || '').trim();
    return jsonResponse({
      turnstileRequired: hasSecret && Boolean(siteKey),
      turnstileSiteKey: siteKey || null,
    });
  }

  // 2. Admin Auth Routes
  if (method === 'GET' && pathname === '/api/admin/auth-status') {
    return jsonResponse({
      authenticated: isAdminAuthenticated(request, env),
      mode: await resolveAdminMode(env, sb),
    });
  }

  if (method === 'POST' && pathname === '/api/admin/claim') {
    const mode = await resolveAdminMode(env, sb);
    if (mode !== 'unclaimed') {
      return jsonResponse(
        { error: 'Administrator passcode is already configured. Please sign in instead.' },
        409
      );
    }
    if (!sb.writeClient) {
      return jsonResponse(
        {
          error:
            'Configure ADMIN_PASSCODE (or SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY) in Cloudflare Worker Secrets.',
        },
        503
      );
    }

    const body = await readJsonBody(request);
    const passcode = typeof body.passcode === 'string' ? body.passcode.trim() : '';
    if (passcode.length < 6 || passcode.length > 128) {
      return jsonResponse({ error: 'Passcode must be between 6 and 128 characters.' }, 400);
    }

    const { salt, hash } = hashPasscodeScrypt(passcode);
    const credential: StoredAdminCredential = {
      salt,
      hash,
      updatedAt: new Date().toISOString(),
    };
    const { error } = await sb.writeClient.from('raasa_site_config').upsert(
      { id: 'admin_credential', data: credential, updated_at: credential.updatedAt },
      { onConflict: 'id' }
    );
    if (error) {
      return jsonResponse({ error: 'Could not store initial administrator passcode.' }, 500);
    }

    const token = createSignedToken(
      { sub: 'raasa-admin', iat: Date.now(), exp: Date.now() + SESSION_TTL_MS },
      sessionSecret
    );
    return jsonResponse({ token, mode: 'claimed' });
  }

  if (method === 'POST' && pathname === '/api/admin/login') {
    const mode = await resolveAdminMode(env, sb);
    if (mode === 'unclaimed') {
      return jsonResponse(
        { error: 'No administrator passcode has been set yet. Create one first.' },
        409
      );
    }

    const body = await readJsonBody(request);
    const passcode = typeof body.passcode === 'string' ? body.passcode.trim() : '';
    if (!passcode) {
      return jsonResponse({ error: 'Please enter the administrator passcode.' }, 400);
    }

    let valid = false;
    if (mode === 'env') {
      valid = constantTimeStringEqual(passcode, (env.ADMIN_PASSCODE || '').trim());
    } else {
      const stored = await readClaimedAdminCredential(sb);
      if (stored) {
        valid = verifyPasscodeScrypt(passcode, stored.salt, stored.hash);
      }
    }

    if (!valid) {
      return jsonResponse(
        { error: 'Incorrect passcode. Please check your Raasa Admin passcode.' },
        401
      );
    }

    const token = createSignedToken(
      { sub: 'raasa-admin', iat: Date.now(), exp: Date.now() + SESSION_TTL_MS },
      sessionSecret
    );
    return jsonResponse({ token, mode });
  }

  if (method === 'POST' && pathname === '/api/admin/change-passcode') {
    if (!isAdminAuthenticated(request, env)) {
      return jsonResponse({ error: 'Administrator sign-in required.' }, 401);
    }
    if ((env.ADMIN_PASSCODE || '').trim()) {
      return jsonResponse(
        { error: 'Passcode is managed via ADMIN_PASSCODE in Cloudflare Worker Secrets.' },
        400
      );
    }
    if (!sb.writeClient) {
      return jsonResponse({ error: 'Supabase write credentials are required.' }, 503);
    }

    const body = await readJsonBody(request);
    const nextPasscode = typeof body.passcode === 'string' ? body.passcode.trim() : '';
    if (nextPasscode.length < 6 || nextPasscode.length > 128) {
      return jsonResponse({ error: 'New passcode must be between 6 and 128 characters.' }, 400);
    }

    const { salt, hash } = hashPasscodeScrypt(nextPasscode);
    const updatedAt = new Date().toISOString();
    const { error } = await sb.writeClient.from('raasa_site_config').upsert(
      { id: 'admin_credential', data: { salt, hash, updatedAt }, updated_at: updatedAt },
      { onConflict: 'id' }
    );
    if (error) {
      return jsonResponse({ error: 'Could not update administrator passcode.' }, 500);
    }
    return jsonResponse({ ok: true });
  }

  // 3. Cloudinary Routes
  if (method === 'GET' && pathname === '/api/cloudinary/status') {
    const cloudName = (env.CLOUDINARY_CLOUD_NAME || 'bixpkcvs').trim();
    const apiKey = (env.CLOUDINARY_API_KEY || '').trim();
    const apiSecret = (env.CLOUDINARY_API_SECRET || '').trim();
    return jsonResponse({
      cloudName,
      signedReady: Boolean(cloudName && apiKey && apiSecret),
    });
  }

  if (method === 'POST' && pathname === '/api/cloudinary/sign') {
    if (!isAdminAuthenticated(request, env)) {
      return jsonResponse({ error: 'Administrator sign-in required.' }, 401);
    }
    const cloudName = (env.CLOUDINARY_CLOUD_NAME || 'bixpkcvs').trim();
    const apiKey = (env.CLOUDINARY_API_KEY || '').trim();
    const apiSecret = (env.CLOUDINARY_API_SECRET || '').trim();
    if (!cloudName || !apiKey || !apiSecret) {
      return jsonResponse(
        { error: 'CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET are not configured yet.' },
        503
      );
    }

    const body = await readJsonBody(request);
    const folder = normalizeFolder(body.folder);
    if (!folder) {
      return jsonResponse({ error: 'Invalid Cloudinary folder name.' }, 400);
    }
    const resourceType = body.resourceType === 'video' ? 'video' : 'image';
    const timestamp = Math.floor(Date.now() / 1000);
    const signature = crypto
      .createHash('sha1')
      .update(`folder=${folder}&timestamp=${timestamp}${apiSecret}`)
      .digest('hex');

    return jsonResponse({ cloudName, apiKey, timestamp, signature, folder, resourceType });
  }

  // 4. Supabase Proxy Routes
  if (method === 'GET' && pathname === '/api/supabase/status') {
    return jsonResponse({
      configured: sb.configured,
      canWrite: sb.canWrite,
      hostLabel: sb.hostLabel,
    });
  }

  if (method === 'POST' && pathname === '/api/supabase/test') {
    if (!isAdminAuthenticated(request, env)) {
      return jsonResponse({ error: 'Administrator sign-in required.' }, 401);
    }
    const probe = sb.writeClient || sb.readClient;
    if (!sb.configured || !probe) {
      return jsonResponse(
        {
          ok: false,
          error:
            'SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are not set yet. Add them in Cloudflare Worker Secrets.',
        },
        503
      );
    }

    const tables = [
      'raasa_site_config',
      'raasa_gallery_items',
      'raasa_guests',
      'raasa_reservations',
    ];
    const missingTables: string[] = [];

    for (const table of tables) {
      const { error } = await probe.from(table).select('id').limit(1);
      if (error) {
        if (
          error.code === '42P01' ||
          error.code === 'PGRST205' ||
          /relation .* does not exist|could not find the table/i.test(error.message)
        ) {
          missingTables.push(table);
        } else if (error.code !== '42501') {
          return jsonResponse(
            {
              ok: false,
              error: `Supabase connection error (${error.code || 'check credentials'}): ${error.message}`,
            },
            502
          );
        }
      }
    }

    if (missingTables.length > 0) {
      return jsonResponse({
        ok: false,
        missingTables,
        message: `Connected to ${sb.hostLabel}, but missing table(s): ${missingTables.join(', ')}. Run supabase/schema.sql in your Supabase SQL Editor.`,
      });
    }

    return jsonResponse({
      ok: true,
      message: sb.canWrite
        ? `Connected to ${sb.hostLabel} with full read & write sync and RLS hardening active.`
        : `Connected to ${sb.hostLabel} (read-only). Add SUPABASE_SERVICE_ROLE_KEY to enable writes.`,
    });
  }

  if (method === 'GET' && pathname === '/api/supabase/cms') {
    if (!sb.configured || !sb.readClient) return jsonResponse({ cms: null });
    const { data, error } = await sb.readClient
      .from('raasa_site_config')
      .select('data, updated_at')
      .eq('id', 'main')
      .maybeSingle();

    if (error || !data?.data || typeof data.data !== 'object') {
      return jsonResponse({ cms: null });
    }
    return jsonResponse({
      cms: {
        ...(data.data as Record<string, unknown>),
        updatedAt:
          typeof data.updated_at === 'string' ? data.updated_at : new Date().toISOString(),
      },
    });
  }

  if (method === 'PUT' && pathname === '/api/supabase/cms') {
    if (!isAdminAuthenticated(request, env)) {
      return jsonResponse({ error: 'Administrator sign-in required.' }, 401);
    }
    if (!sb.writeClient) {
      return jsonResponse(
        { error: 'Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in Worker Secrets.' },
        503
      );
    }

    const body = await readJsonBody(request);
    const incomingCms = body.cms as Record<string, unknown> | undefined;
    if (!incomingCms || typeof incomingCms !== 'object' || !incomingCms.brand) {
      return jsonResponse({ error: 'Invalid CMS payload.' }, 400);
    }

    const sanitizedCms = { ...incomingCms };
    if (sanitizedCms.brand && typeof sanitizedCms.brand === 'object') {
      const sanitizedBrand = { ...(sanitizedCms.brand as Record<string, unknown>) };
      delete sanitizedBrand.adminPasscode;
      sanitizedCms.brand = sanitizedBrand;
    }

    const { error } = await sb.writeClient.from('raasa_site_config').upsert(
      { id: 'main', data: sanitizedCms, updated_at: new Date().toISOString() },
      { onConflict: 'id' }
    );
    if (error) {
      return jsonResponse({ error: `Could not save CMS to Supabase: ${error.message}` }, 500);
    }

    // Mirror authoritative pricing tables in the background
    ctx.waitUntil(
      (async () => {
        if (!sb.writeClient) return;
        try {
          if (Array.isArray(sanitizedCms.stays) && sanitizedCms.stays.length > 0) {
            const stayRows = (sanitizedCms.stays as Stay[]).map((s) => ({
              stay_id: String(s.id).slice(0, 128),
              stay_title: String(s.title).slice(0, 160),
              nightly_rate_inr: Math.max(1, Math.round(Number(s.nightlyRateINR))),
              max_guests: Math.max(1, Math.min(30, Math.round(Number(s.maxGuests)))),
              active: true,
              updated_at: new Date().toISOString(),
            }));
            await sb.writeClient
              .from('raasa_stays_pricing')
              .upsert(stayRows, { onConflict: 'stay_id' });
          }
          if (Array.isArray(sanitizedCms.addOns) && sanitizedCms.addOns.length > 0) {
            const addonRows = (sanitizedCms.addOns as AddOnOption[]).map((a) => ({
              addon_id: String(a.id).slice(0, 128),
              title: String(a.title).slice(0, 160),
              price_inr: Math.max(0, Math.round(Number(a.priceINR))),
              billing: a.billing === 'per-night' ? 'per-night' : 'per-stay',
              active: true,
              updated_at: new Date().toISOString(),
            }));
            await sb.writeClient
              .from('raasa_addons_pricing')
              .upsert(addonRows, { onConflict: 'addon_id' });
          }
        } catch {
          // Optional pricing mirror
        }
      })()
    );

    return jsonResponse({ ok: true });
  }

  if (method === 'GET' && pathname === '/api/supabase/gallery') {
    if (!sb.configured || !sb.readClient) return jsonResponse({ items: [] });
    const { data, error } = await sb.readClient
      .from('raasa_gallery_items')
      .select('id, title, caption, house, location, category, image_url, span, is_custom, sort_order')
      .eq('visibility', 'public')
      .order('sort_order', { ascending: true });

    if (error || !Array.isArray(data)) return jsonResponse({ items: [] });
    const items = data.map((row) => ({
      id: String(row.id),
      title: String(row.title),
      caption: String(row.caption ?? ''),
      house: row.house === 'Zest 43' ? 'Zest 43' : 'Hasiru Farm Stay',
      location: String(row.location ?? 'Bengaluru'),
      category:
        row.category === 'Zest 43' || row.category === 'Architecture & Pools'
          ? row.category
          : 'Hasiru Farm Stay',
      imageUrl: String(row.image_url),
      span: row.span === 'wide' || row.span === 'tall' ? row.span : 'standard',
      isCustom: Boolean(row.is_custom),
    }));
    return jsonResponse({ items });
  }

  if (method === 'PUT' && pathname === '/api/supabase/gallery') {
    if (!isAdminAuthenticated(request, env)) {
      return jsonResponse({ error: 'Administrator sign-in required.' }, 401);
    }
    if (!sb.writeClient) {
      return jsonResponse(
        { error: 'Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in Worker Secrets.' },
        503
      );
    }

    const body = await readJsonBody(request);
    const rawItems = body.items;
    if (!Array.isArray(rawItems) || rawItems.length > 100) {
      return jsonResponse({ error: 'Gallery items must be an array (max 100 items).' }, 400);
    }

    const rows = rawItems
      .map((entry: Record<string, unknown>, idx: number) => {
        const safeId =
          typeof entry?.id === 'string'
            ? entry.id.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128)
            : `gallery-${idx}`;
        if (!safeId || !isSafeAssetUrl(entry?.imageUrl)) return null;
        return {
          id: safeId,
          title: String(entry.title || 'Raasa Photograph').trim().slice(0, 140),
          caption: String(entry.caption || '').trim().slice(0, 400),
          house: entry.house === 'Zest 43' ? 'Zest 43' : 'Hasiru Farm Stay',
          location: String(entry.location || 'Bengaluru').trim().slice(0, 120),
          category:
            entry.category === 'Zest 43' || entry.category === 'Architecture & Pools'
              ? entry.category
              : 'Hasiru Farm Stay',
          image_url: entry.imageUrl.trim().slice(0, 2048),
          span: entry.span === 'wide' || entry.span === 'tall' ? entry.span : 'standard',
          is_custom: Boolean(entry.isCustom),
          visibility: 'public',
          sort_order: idx,
          updated_at: new Date().toISOString(),
        };
      })
      .filter((row): row is NonNullable<typeof row> => row !== null);

    const { data: existingRows } = await sb.writeClient.from('raasa_gallery_items').select('id');
    const keepIds = new Set(rows.map((r) => r.id));
    const deleteIds = (existingRows || [])
      .map((r) => String(r.id))
      .filter((id) => !keepIds.has(id));

    if (rows.length > 0) {
      const { error: upsertErr } = await sb.writeClient
        .from('raasa_gallery_items')
        .upsert(rows, { onConflict: 'id' });
      if (upsertErr) {
        return jsonResponse({ error: `Could not sync gallery: ${upsertErr.message}` }, 500);
      }
    }
    if (deleteIds.length > 0) {
      await sb.writeClient.from('raasa_gallery_items').delete().in('id', deleteIds);
    }
    return jsonResponse({ ok: true, count: rows.length });
  }

  if (method === 'DELETE' && pathname === '/api/supabase/gallery') {
    if (!isAdminAuthenticated(request, env)) {
      return jsonResponse({ error: 'Administrator sign-in required.' }, 401);
    }
    if (!sb.writeClient) {
      return jsonResponse({ error: 'Supabase write credentials are not configured.' }, 503);
    }
    const { error } = await sb.writeClient
      .from('raasa_gallery_items')
      .delete()
      .eq('visibility', 'public');
    if (error) {
      return jsonResponse({ error: `Could not clear gallery: ${error.message}` }, 500);
    }
    return jsonResponse({ ok: true });
  }

  if (method === 'GET' && pathname === '/api/supabase/reservations') {
    if (!isAdminAuthenticated(request, env)) {
      return jsonResponse({ error: 'Administrator sign-in required.' }, 401);
    }
    const reservations = await loadReservationsFromSupabase(sb);
    return jsonResponse({ reservations });
  }

  if (method === 'POST' && pathname === '/api/supabase/reservations') {
    const isAdmin = isAdminAuthenticated(request, env);
    const guestSession = getGuestSession(request, env);
    if (!isAdmin && !guestSession) {
      return jsonResponse({ error: 'Authentication required to sync reservations.' }, 401);
    }
    if (!sb.writeClient) {
      return jsonResponse({ ok: false, skipped: true });
    }

    const body = await readJsonBody(request);
    const r = body.reservation as Record<string, unknown> | undefined;
    if (!r || typeof r !== 'object') {
      return jsonResponse({ error: 'Invalid reservation payload.' }, 400);
    }

    const catalog = await resolvePricingCatalog(sb);
    const priced = validateAndPriceBooking(
      {
        stayId: r.stayId,
        checkIn: r.checkIn,
        checkOut: r.checkOut,
        guests: r.guests,
        guestName: r.guestName,
        guestEmail: isAdmin ? r.guestEmail : guestSession?.email,
        guestPhone: r.guestPhone,
        authProvider: r.authProvider,
        selectedAddOns: r.selectedAddOns,
        paymentTxnId: r.paymentTxnId,
        clientQuote: r.quote,
      },
      catalog
    );

    if (!priced.ok) {
      return jsonResponse(
        {
          error: priced.error,
          code: priced.code,
          authoritativeQuote: priced.authoritativeQuote,
        },
        400
      );
    }

    const id = generateServerReservationId();
    const confirmationCode = generateServerConfirmationCode();
    const stayImage =
      priced.stay.images[0]?.url || '/src/assets/images/villa_coorg_mist_1795799948284.jpg';

    const { error } = await sb.writeClient.from('raasa_reservations').insert({
      id,
      confirmation_code: confirmationCode,
      stay_id: priced.stay.id,
      stay_title: priced.stay.title,
      stay_location: priced.stay.location,
      stay_image: stayImage,
      check_in: priced.checkIn,
      check_out: priced.checkOut,
      guests: priced.guests,
      guest_name: priced.guestName,
      guest_email: priced.guestEmail,
      guest_phone: priced.guestPhone,
      auth_provider: priced.authProvider,
      selected_add_ons: priced.selectedAddOns,
      quote: priced.quote,
      status: 'confirmed',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });

    if (error) {
      return jsonResponse({ error: `Could not save reservation: ${error.message}` }, 500);
    }
    return jsonResponse({ ok: true, id, confirmationCode, quote: priced.quote });
  }

  const supabaseResCancelMatch = pathname.match(/^\/api\/supabase\/reservations\/([^/]+)$/);
  if (method === 'DELETE' && supabaseResCancelMatch) {
    if (!isAdminAuthenticated(request, env)) {
      return jsonResponse({ error: 'Administrator sign-in required.' }, 401);
    }
    if (!sb.writeClient) {
      return jsonResponse({ error: 'Supabase write credentials are not configured.' }, 503);
    }
    const reservationId = decodeURIComponent(supabaseResCancelMatch[1]);
    if (!isSafeEntityId(reservationId)) {
      return jsonResponse({ error: 'Invalid reservation ID.' }, 400);
    }
    const { error } = await sb.writeClient
      .from('raasa_reservations')
      .update({ status: 'cancelled', updated_at: new Date().toISOString() })
      .eq('id', reservationId);
    if (error) {
      return jsonResponse({ error: `Could not cancel reservation: ${error.message}` }, 500);
    }
    return jsonResponse({ ok: true });
  }

  // 5. Guest Account & Profile Routes
  if (method === 'POST' && pathname === '/api/guest/register') {
    const body = await readJsonBody(request);
    const fullName = typeof body.fullName === 'string' ? body.fullName.trim().slice(0, 120) : '';
    const email =
      typeof body.email === 'string' ? body.email.trim().toLowerCase().slice(0, 160) : '';
    const phone = sanitizeServerPhone(body.phone);
    const password = typeof body.password === 'string' ? body.password : '';

    if (fullName.length < 2) {
      return jsonResponse({ error: 'Please enter your full name (at least 2 characters).' }, 400);
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return jsonResponse({ error: 'Please enter a valid email address.' }, 400);
    }
    if (password.length < 6 || password.length > 128) {
      return jsonResponse({ error: 'Password must be between 6 and 128 characters.' }, 400);
    }

    const existingGuests = await loadGuestsFromSupabase(sb);
    const existing = existingGuests.find((g) => g.email.toLowerCase() === email);
    if (existing && existing.passwordHash) {
      return jsonResponse(
        { error: 'An account with this email already exists. Please switch to Sign In.' },
        409
      );
    }

    const { salt, hash } = hashPasscodeScrypt(password);
    const now = new Date().toISOString();
    const resolvedPhone = phone || existing?.phone || '';
    const record: StoredGuestRecord = {
      id: existing?.id || `guest-${crypto.randomUUID()}`,
      fullName,
      email,
      phone: resolvedPhone,
      whatsappNumber: resolvedPhone || existing?.whatsappNumber || '',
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

    await upsertGuestToSupabase(sb, record);
    const token = createSignedToken(
      {
        sub: 'raasa-guest',
        gid: record.id,
        email: record.email,
        iat: Date.now(),
        exp: Date.now() + GUEST_SESSION_TTL_MS,
      },
      sessionSecret
    );
    return jsonResponse({ token, guest: toPublicGuest(record) });
  }

  if (method === 'POST' && pathname === '/api/guest/login') {
    const body = await readJsonBody(request);
    const email =
      typeof body.email === 'string' ? body.email.trim().toLowerCase().slice(0, 160) : '';
    const password = typeof body.password === 'string' ? body.password : '';
    if (!email || !password) {
      return jsonResponse({ error: 'Enter both your email and password.' }, 400);
    }

    if (!sb.writeClient) {
      // Allow client localGuestFallback when Supabase hasn't been linked yet
      return jsonResponse({ error: 'Cloud guest store not yet configured.' }, 503);
    }

    const existingGuests = await loadGuestsFromSupabase(sb);
    const match = existingGuests.find((g) => g.email.toLowerCase() === email);
    if (!match) {
      return jsonResponse(
        { error: 'No account found with this email. Please register as a New Guest.' },
        401
      );
    }
    if (!match.passwordHash || !match.passwordSalt) {
      return jsonResponse(
        {
          error:
            'This email is registered with Google Sign-In. Please click "Sign in with Google".',
        },
        401
      );
    }
    if (!verifyPasscodeScrypt(password, match.passwordSalt, match.passwordHash)) {
      return jsonResponse(
        { error: 'Incorrect password. Please check your password and try again.' },
        401
      );
    }

    const updated: StoredGuestRecord = { ...match, lastLoginAt: new Date().toISOString() };
    await upsertGuestToSupabase(sb, updated);
    const token = createSignedToken(
      {
        sub: 'raasa-guest',
        gid: updated.id,
        email: updated.email,
        iat: Date.now(),
        exp: Date.now() + GUEST_SESSION_TTL_MS,
      },
      sessionSecret
    );
    return jsonResponse({ token, guest: toPublicGuest(updated) });
  }

  if (method === 'POST' && pathname === '/api/guest/sync-google') {
    const body = await readJsonBody(request);
    const uid =
      typeof body.uid === 'string' ? body.uid.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128) : '';
    const email =
      typeof body.email === 'string' ? body.email.trim().toLowerCase().slice(0, 160) : '';
    const fullName =
      typeof body.fullName === 'string' ? body.fullName.trim().slice(0, 120) : '';
    const phone = sanitizeServerPhone(body.phone);

    if (!uid || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return jsonResponse({ error: 'Valid Google account details are required.' }, 400);
    }

    const existingGuests = await loadGuestsFromSupabase(sb);
    const prev = existingGuests.find((g) => g.email.toLowerCase() === email);
    const now = new Date().toISOString();
    const record: StoredGuestRecord = {
      id: prev?.id || `google-${uid}`,
      fullName: fullName || prev?.fullName || email.split('@')[0],
      email,
      phone: phone || prev?.phone || '',
      whatsappNumber: phone || prev?.whatsappNumber || prev?.phone || '',
      avatarUrl:
        typeof body.avatarUrl === 'string' && isSafeAssetUrl(body.avatarUrl)
          ? body.avatarUrl.trim().slice(0, 1024)
          : prev?.avatarUrl || '',
      role: prev?.role || 'guest',
      govIdStatus: prev?.govIdStatus || 'unverified',
      wishlistStayIds: Array.isArray(prev?.wishlistStayIds) ? prev.wishlistStayIds : [],
      authProvider: 'google',
      passwordSalt: prev?.passwordSalt,
      passwordHash: prev?.passwordHash,
      createdAt: prev?.createdAt || now,
      lastLoginAt: now,
    };

    await upsertGuestToSupabase(sb, record);
    const token = createSignedToken(
      {
        sub: 'raasa-guest',
        gid: record.id,
        email: record.email,
        iat: Date.now(),
        exp: Date.now() + GUEST_SESSION_TTL_MS,
      },
      sessionSecret
    );
    return jsonResponse({ token, guest: toPublicGuest(record) });
  }

  if (method === 'PATCH' && pathname === '/api/guest/profile') {
    const guestSession = getGuestSession(request, env);
    if (!guestSession) {
      return jsonResponse({ error: 'Guest sign-in required.' }, 401);
    }
    const allGuests = await loadGuestsFromSupabase(sb);
    const match = allGuests.find(
      (g) => g.email.toLowerCase() === guestSession.email.toLowerCase()
    );
    if (!match) {
      return jsonResponse({ error: 'Guest profile not found.' }, 404);
    }

    const body = await readJsonBody(request);
    const nextWishlist = Array.isArray(body.wishlistStayIds)
      ? body.wishlistStayIds
          .filter((id: unknown): id is string => typeof id === 'string' && isSafeEntityId(id))
          .slice(0, 50)
      : match.wishlistStayIds || [];
    const nextPhone =
      typeof body.phone === 'string' ? sanitizeServerPhone(body.phone) : match.phone;
    const nextWhatsapp =
      typeof body.whatsappNumber === 'string'
        ? sanitizeServerPhone(body.whatsappNumber)
        : match.whatsappNumber || nextPhone;

    const updated: StoredGuestRecord = {
      ...match,
      phone: nextPhone,
      whatsappNumber: nextWhatsapp,
      wishlistStayIds: nextWishlist,
      lastLoginAt: new Date().toISOString(),
    };
    await upsertGuestToSupabase(sb, updated);
    return jsonResponse({ guest: toPublicGuest(updated) });
  }

  if (method === 'GET' && pathname === '/api/guest/reservations') {
    const guestSession = getGuestSession(request, env);
    if (!guestSession) {
      return jsonResponse({ error: 'Guest sign-in required.' }, 401);
    }
    const all = await loadReservationsFromSupabase(sb);
    const mine = all.filter(
      (r) => r.guestEmail.toLowerCase() === guestSession.email.toLowerCase()
    );
    return jsonResponse({ reservations: mine });
  }

  // 6. Authoritative Booking Creation, Email Status & PDF Voucher Routes
  if (method === 'GET' && pathname === '/api/email/status') {
    return jsonResponse(getWorkerSmtpStatus(env));
  }

  if (method === 'POST' && pathname === '/api/reservations') {
    const body = await readJsonBody(request);
    const r = body.reservation as Record<string, unknown> | undefined;
    if (!r || typeof r !== 'object') {
      return jsonResponse({ error: 'Invalid reservation payload.' }, 400);
    }

    const turnstileCheck = await verifyTurnstileIfConfigured(
      body.turnstileToken,
      clientIp,
      env
    );
    if (!turnstileCheck.ok) {
      return jsonResponse({ error: turnstileCheck.error, code: 'TURNSTILE_FAILED' }, 403);
    }

    const catalog = await resolvePricingCatalog(sb);
    const priced = validateAndPriceBooking(
      {
        stayId: r.stayId,
        checkIn: r.checkIn,
        checkOut: r.checkOut,
        guests: r.guests,
        guestName: r.guestName,
        guestEmail: r.guestEmail,
        guestPhone: r.guestPhone,
        authProvider: r.authProvider,
        selectedAddOns: r.selectedAddOns,
        paymentTxnId: r.paymentTxnId,
        clientQuote: r.quote,
      },
      catalog
    );

    if (!priced.ok) {
      if (priced.code === 'PRICE_TAMPERED') {
        console.warn(
          JSON.stringify({
            level: 'warn',
            service: 'raasa-booking-security',
            event: 'PRICE_TAMPERED',
            stayId: String(r.stayId || ''),
            ip: clientIp,
          })
        );
      }
      return jsonResponse(
        {
          error: priced.error,
          code: priced.code,
          authoritativeQuote: priced.authoritativeQuote,
        },
        400
      );
    }

    // Deduplicate double-click / rapid retry submissions against Supabase
    const existingReservations = await loadReservationsFromSupabase(sb);
    const now = Date.now();
    const duplicateExisting = existingReservations.find(
      (item) =>
        item.status === 'confirmed' &&
        item.guestEmail.toLowerCase() === priced.guestEmail &&
        item.stayId === priced.stay.id &&
        item.checkIn === priced.checkIn &&
        item.checkOut === priced.checkOut &&
        now - new Date(item.createdAt).getTime() < 15 * 60 * 1000
    );

    if (duplicateExisting) {
      const smtpStatus = getWorkerSmtpStatus(env);
      return jsonResponse({
        ok: true,
        deduplicated: true,
        id: duplicateExisting.id,
        confirmationCode: duplicateExisting.confirmationCode,
        reservation: duplicateExisting,
        emailStatus: {
          sent: false,
          configured: smtpStatus.configured,
          recipient: duplicateExisting.guestEmail,
          filename: getSafeWorkerVoucherFilename(duplicateExisting.confirmationCode),
          message: `Reservation ${duplicateExisting.confirmationCode} is already confirmed.`,
        },
      });
    }

    const existingCodes = new Set(existingReservations.map((item) => item.confirmationCode));
    const serverId = generateServerReservationId();
    const confirmationCode = generateServerConfirmationCode(existingCodes);
    const stayImage =
      priced.stay.images[0]?.url || '/src/assets/images/villa_coorg_mist_1795799948284.jpg';

    const record: StoredReservationRecord = {
      id: serverId,
      confirmationCode,
      stayId: priced.stay.id,
      stayTitle: priced.stay.title,
      stayLocation: priced.stay.location,
      stayImage,
      checkIn: priced.checkIn,
      checkOut: priced.checkOut,
      guests: priced.guests,
      guestName: priced.guestName,
      guestEmail: priced.guestEmail,
      guestPhone: priced.guestPhone,
      authProvider: priced.authProvider,
      paymentTxnId: priced.paymentTxnId || undefined,
      selectedAddOns: priced.selectedAddOns,
      quote: priced.quote,
      status: 'confirmed',
      createdAt: new Date().toISOString(),
    };

    if (sb.writeClient) {
      const { error: sbErr } = await sb.writeClient.from('raasa_reservations').insert({
        id: record.id,
        confirmation_code: record.confirmationCode,
        stay_id: record.stayId,
        stay_title: record.stayTitle,
        stay_location: record.stayLocation,
        stay_image: record.stayImage,
        check_in: record.checkIn,
        check_out: record.checkOut,
        guests: record.guests,
        guest_name: record.guestName,
        guest_email: record.guestEmail,
        guest_phone: record.guestPhone,
        auth_provider: record.authProvider,
        payment_txn_id: record.paymentTxnId || '',
        selected_add_ons: record.selectedAddOns,
        quote: record.quote,
        status: 'confirmed',
        created_at: record.createdAt,
        updated_at: record.createdAt,
      });

      if (sbErr) {
        console.error(
          JSON.stringify({
            level: 'error',
            service: 'raasa-supabase-insert',
            message: sbErr.message,
          })
        );
      }

      if (priced.guestPhone) {
        ctx.waitUntil(
          (async () => {
            const guests = await loadGuestsFromSupabase(sb);
            const matched = guests.find((g) => g.email.toLowerCase() === priced.guestEmail);
            if (matched && matched.phone !== priced.guestPhone) {
              await upsertGuestToSupabase(sb, {
                ...matched,
                phone: priced.guestPhone,
                lastLoginAt: new Date().toISOString(),
              });
            }
          })()
        );
      }
    }

    const emailStatus = await dispatchWorkerBookingEmail(record, env);
    console.log(
      JSON.stringify({
        level: 'info',
        service: 'raasa-booking',
        event: 'RESERVATION_CONFIRMED',
        confirmationCode: record.confirmationCode,
        stayId: record.stayId,
        emailSent: emailStatus.sent,
      })
    );

    return jsonResponse({
      ok: true,
      id: record.id,
      confirmationCode: record.confirmationCode,
      reservation: record,
      emailStatus,
    });
  }

  if (method === 'POST' && pathname === '/api/reservations/voucher-pdf') {
    const body = await readJsonBody(request);
    const r = body.reservation as Record<string, unknown> | undefined;
    if (!r || typeof r !== 'object') {
      return jsonResponse({ error: 'Invalid reservation payload for PDF voucher.' }, 400);
    }

    const requestedId = typeof r.id === 'string' ? r.id.trim() : '';
    const requestedCode = String(r.confirmationCode || '')
      .replace(/[^a-zA-Z0-9_-]/g, '')
      .slice(0, 32);
    const requestedEmail =
      typeof r.guestEmail === 'string' ? r.guestEmail.trim().toLowerCase() : '';

    const storedList = await loadReservationsFromSupabase(sb);
    const storedMatch = storedList.find(
      (item) =>
        (requestedId && item.id === requestedId) ||
        (requestedCode &&
          item.confirmationCode === requestedCode &&
          item.guestEmail.toLowerCase() === requestedEmail)
    );

    let voucherInput: WorkerVoucherBooking;
    if (
      storedMatch &&
      (!requestedEmail || storedMatch.guestEmail.toLowerCase() === requestedEmail)
    ) {
      voucherInput = storedMatch;
    } else {
      const catalog = await resolvePricingCatalog(sb);
      const priced = validateAndPriceBooking(
        {
          stayId: r.stayId,
          checkIn: r.checkIn,
          checkOut: r.checkOut,
          guests: r.guests,
          guestName: r.guestName,
          guestEmail: r.guestEmail,
          guestPhone: r.guestPhone,
          authProvider: r.authProvider,
          selectedAddOns: r.selectedAddOns,
          paymentTxnId: r.paymentTxnId,
          clientQuote: undefined,
          enforceFutureCheckIn: false,
        },
        catalog
      );

      if (!priced.ok) {
        return jsonResponse({ error: priced.error, code: priced.code }, 400);
      }

      voucherInput = {
        id: requestedId && isSafeEntityId(requestedId) ? requestedId : generateServerReservationId(),
        confirmationCode: requestedCode || 'RS-CONFIRMED',
        stayId: priced.stay.id,
        stayTitle: priced.stay.title,
        stayLocation: priced.stay.location,
        checkIn: priced.checkIn,
        checkOut: priced.checkOut,
        guests: priced.guests,
        guestName: priced.guestName,
        guestEmail: priced.guestEmail,
        guestPhone: priced.guestPhone || undefined,
        authProvider: priced.authProvider,
        selectedAddOns: priced.selectedAddOns,
        paymentTxnId: priced.paymentTxnId || undefined,
        status:
          r.status === 'confirmed' || r.status === 'completed' || r.status === 'cancelled'
            ? r.status
            : 'confirmed',
        quote: priced.quote,
        createdAt: typeof r.createdAt === 'string' ? r.createdAt : new Date().toISOString(),
      };
    }

    const pdfBytes = generateWorkerVoucherPdf(voucherInput);
    const filename = getSafeWorkerVoucherFilename(voucherInput.confirmationCode);
    return new Response(pdfBytes, {
      status: 200,
      headers: {
        ...SECURITY_HEADERS,
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-store',
      },
    });
  }

  const resendMatch = pathname.match(/^\/api\/reservations\/([^/]+)\/resend-email$/);
  if (method === 'POST' && resendMatch) {
    if (!checkRateLimit(`${clientIp}:resend`, 6)) {
      return jsonResponse({ error: 'Too many email retry attempts. Please wait a minute.' }, 429);
    }

    const isAdmin = isAdminAuthenticated(request, env);
    const guestSession = getGuestSession(request, env);
    const body = await readJsonBody(request);
    const bodyCode = typeof body.confirmationCode === 'string' ? body.confirmationCode.trim() : '';
    const bodyEmail =
      typeof body.guestEmail === 'string' ? body.guestEmail.trim().toLowerCase() : '';

    const reservationId = decodeURIComponent(resendMatch[1]);
    if (!isSafeEntityId(reservationId)) {
      return jsonResponse({ error: 'Invalid reservation ID.' }, 400);
    }

    const all = await loadReservationsFromSupabase(sb);
    const target = all.find((item) => item.id === reservationId);
    if (!target) {
      return jsonResponse({ error: 'Reservation not found.' }, 404);
    }

    const matchesSignedInGuest =
      Boolean(guestSession) &&
      target.guestEmail.toLowerCase() === guestSession!.email.toLowerCase();
    const matchesDirectConfirmation =
      Boolean(bodyCode && bodyEmail) &&
      target.confirmationCode === bodyCode &&
      target.guestEmail.toLowerCase() === bodyEmail;

    if (!isAdmin && !matchesSignedInGuest && !matchesDirectConfirmation) {
      return jsonResponse(
        { error: 'You can only resend confirmation for your own reservation.' },
        403
      );
    }

    const emailStatus = await dispatchWorkerBookingEmail(target, env);
    return jsonResponse({ ok: true, emailStatus });
  }

  const cancelMatch = pathname.match(/^\/api\/reservations\/([^/]+)$/);
  if (method === 'DELETE' && cancelMatch) {
    const isAdmin = isAdminAuthenticated(request, env);
    const guestSession = getGuestSession(request, env);
    if (!isAdmin && !guestSession) {
      return jsonResponse({ error: 'Sign-in required to cancel a reservation.' }, 401);
    }

    const reservationId = decodeURIComponent(cancelMatch[1]);
    if (!isSafeEntityId(reservationId)) {
      return jsonResponse({ error: 'Invalid reservation ID.' }, 400);
    }

    if (sb.writeClient) {
      const all = await loadReservationsFromSupabase(sb);
      const target = all.find((r) => r.id === reservationId);
      if (
        !isAdmin &&
        target &&
        guestSession &&
        target.guestEmail.toLowerCase() !== guestSession.email.toLowerCase()
      ) {
        return jsonResponse({ error: 'You can only cancel your own reservation.' }, 403);
      }

      const updateQuery = sb.writeClient
        .from('raasa_reservations')
        .update({ status: 'cancelled', updated_at: new Date().toISOString() })
        .eq('id', reservationId);
      if (!isAdmin && guestSession) {
        await updateQuery.eq('guest_email', guestSession.email.toLowerCase());
      } else {
        await updateQuery;
      }
    }

    return jsonResponse({ ok: true });
  }

  // 7. Admin Directory & CRM Routes
  if (method === 'GET' && pathname === '/api/admin/guests') {
    if (!isAdminAuthenticated(request, env)) {
      return jsonResponse({ error: 'Administrator sign-in required.' }, 401);
    }
    const [guests, reservations] = await Promise.all([
      loadGuestsFromSupabase(sb),
      loadReservationsFromSupabase(sb),
    ]);
    const countByEmail = new Map<string, number>();
    for (const r of reservations) {
      const key = r.guestEmail.toLowerCase();
      countByEmail.set(key, (countByEmail.get(key) || 0) + 1);
    }
    return jsonResponse({
      guests: guests.map((g) => ({
        ...toPublicGuest(g),
        totalBookings: countByEmail.get(g.email.toLowerCase()) || 0,
      })),
    });
  }

  const adminGuestPatchMatch = pathname.match(/^\/api\/admin\/guests\/([^/]+)$/);
  if (method === 'PATCH' && adminGuestPatchMatch) {
    if (!isAdminAuthenticated(request, env)) {
      return jsonResponse({ error: 'Administrator sign-in required.' }, 401);
    }
    const guestId = decodeURIComponent(adminGuestPatchMatch[1]);
    if (!isSafeEntityId(guestId)) {
      return jsonResponse({ error: 'Invalid guest ID.' }, 400);
    }

    const allGuests = await loadGuestsFromSupabase(sb);
    const match = allGuests.find((g) => g.id === guestId);
    if (!match) {
      return jsonResponse({ error: 'Guest record not found.' }, 404);
    }

    const body = await readJsonBody(request);
    const nextRole =
      body.role === 'guest' || body.role === 'host' || body.role === 'admin'
        ? body.role
        : match.role || 'guest';
    const nextGov =
      body.govIdStatus === 'unverified' ||
      body.govIdStatus === 'pending' ||
      body.govIdStatus === 'verified'
        ? body.govIdStatus
        : match.govIdStatus || 'unverified';
    const nextWhatsapp =
      typeof body.whatsappNumber === 'string'
        ? sanitizeServerPhone(body.whatsappNumber)
        : match.whatsappNumber || match.phone;

    const updated: StoredGuestRecord = {
      ...match,
      role: nextRole,
      govIdStatus: nextGov,
      whatsappNumber: nextWhatsapp,
    };
    await upsertGuestToSupabase(sb, updated);
    return jsonResponse({ guest: toPublicGuest(updated) });
  }

  if (method === 'GET' && pathname === '/api/admin/reservations') {
    if (!isAdminAuthenticated(request, env)) {
      return jsonResponse({ error: 'Administrator sign-in required.' }, 401);
    }
    const reservations = await loadReservationsFromSupabase(sb);
    return jsonResponse({ reservations });
  }

  const adminResPatchMatch = pathname.match(/^\/api\/admin\/reservations\/([^/]+)$/);
  if (method === 'PATCH' && adminResPatchMatch) {
    if (!isAdminAuthenticated(request, env)) {
      return jsonResponse({ error: 'Administrator sign-in required.' }, 401);
    }
    const reservationId = decodeURIComponent(adminResPatchMatch[1]);
    if (!isSafeEntityId(reservationId)) {
      return jsonResponse({ error: 'Invalid reservation ID.' }, 400);
    }

    const body = await readJsonBody(request);
    const nextStatus =
      body.status === 'confirmed' || body.status === 'completed' || body.status === 'cancelled'
        ? body.status
        : undefined;
    const nextPaymentTxnId =
      typeof body.paymentTxnId === 'string'
        ? body.paymentTxnId.replace(/[^a-zA-Z0-9_:@.-]/g, '').trim().slice(0, 64)
        : undefined;

    if (sb.writeClient) {
      const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (nextStatus) patch.status = nextStatus;
      if (nextPaymentTxnId !== undefined) patch.payment_txn_id = nextPaymentTxnId;
      await sb.writeClient.from('raasa_reservations').update(patch).eq('id', reservationId);
    }
    return jsonResponse({ ok: true });
  }

  return jsonResponse({ error: 'API route not found.' }, 404);
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      try {
        return await handleApiRequest(request, env as RuntimeBindings, ctx);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unexpected server error';
        if (msg === 'PAYLOAD_TOO_LARGE') {
          return jsonResponse({ error: 'Request payload exceeds 1 MB limit.' }, 413);
        }
        console.error(
          JSON.stringify({
            level: 'error',
            service: 'raasa-worker',
            path: url.pathname,
            method: request.method,
            error: msg,
          })
        );
        return jsonResponse(
          { error: 'Internal server error while processing request.' },
          500
        );
      }
    }

    const assetResponse = await env.ASSETS.fetch(request);
    return applySecurityHeaders(assetResponse);
  },
} satisfies ExportedHandler<Env>;
