import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import { createClient } from '@supabase/supabase-js';
import type { SupabaseClient } from '@supabase/supabase-js';
import { INITIAL_CMS_STATE } from './src/data/cmsDefaults.ts';
import type { AddOnOption, Stay } from './src/types/stay.ts';
import {
  generateBookingVoucherPdf,
  getSafeVoucherFilename,
  getSmtpStatus,
  sendBookingConfirmationEmail,
  type BookingEmailDispatchResult,
  type BookingVoucherInput,
} from './server/bookingConfirmation.ts';
import {
  generateServerConfirmationCode,
  generateServerReservationId,
  sanitizeServerPhone,
  validateAndPriceBooking,
  type PricingCatalog,
} from './server/bookingPricing.ts';

const PORT = Number(process.env.PORT || 3000);
const IS_PRODUCTION = process.env.NODE_ENV === 'production';
const DATA_DIR = path.resolve(import.meta.dirname, '.data');
const AUTH_FILE = path.resolve(DATA_DIR, 'admin-auth.json');
const GUESTS_FILE = path.resolve(DATA_DIR, 'guests.json');
const RESERVATIONS_FILE = path.resolve(DATA_DIR, 'reservations.json');
const CMS_FILE = path.resolve(DATA_DIR, 'cms-state.json');

const SESSION_SECRET =
  process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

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
  idempotencyKey?: string;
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

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function createRateLimiter(options: { windowMs: number; max: number; message: string }) {
  const buckets = new Map<string, { count: number; resetAt: number }>();

  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    if (buckets.size > 2000) {
      for (const [k, v] of buckets.entries()) {
        if (v.resetAt <= now) buckets.delete(k);
      }
    }

    const ip = getClientIp(req);
    const current = buckets.get(ip);
    if (!current || current.resetAt <= now) {
      buckets.set(ip, { count: 1, resetAt: now + options.windowMs });
      next();
      return;
    }

    if (current.count >= options.max) {
      const retryAfterSec = Math.max(1, Math.ceil((current.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({ error: options.message });
      return;
    }

    current.count += 1;
    next();
  };
}

async function verifyTurnstileIfConfigured(
  token: unknown,
  remoteIp: string
): Promise<{ ok: boolean; error?: string }> {
  const secretKey = (process.env.TURNSTILE_SECRET_KEY || '').trim();
  if (!secretKey) {
    return { ok: true };
  }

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
    if (remoteIp && remoteIp !== 'unknown') {
      body.set('remoteip', remoteIp);
    }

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
      return {
        ok: false,
        error: 'Security verification expired or failed. Please try again.',
      };
    }
    return { ok: true };
  } catch (err) {
    console.error('[Raasa Security] Turnstile verification error:', err);
    return {
      ok: false,
      error: 'Unable to verify security challenge right now. Please try again.',
    };
  }
}

function hashPasscode(passcode: string, saltHex?: string): { salt: string; hash: string } {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(passcode, salt, 64).toString('hex');
  return { salt, hash };
}

function verifyScryptPasscode(passcode: string, salt: string, expectedHashHex: string): boolean {
  try {
    const derived = crypto.scryptSync(passcode, salt, 64);
    const expected = Buffer.from(expectedHashHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function timingSafeTextEqual(a: string, b: string): boolean {
  const digestA = crypto.createHash('sha256').update(a).digest();
  const digestB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

function readStoredAdminCredential(): StoredAdminCredential | null {
  try {
    if (!fs.existsSync(AUTH_FILE)) return null;
    const raw = fs.readFileSync(AUTH_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoredAdminCredential>;
    if (typeof parsed.salt === 'string' && typeof parsed.hash === 'string') {
      return {
        salt: parsed.salt,
        hash: parsed.hash,
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
      };
    }
    return null;
  } catch {
    return null;
  }
}

function getAdminAuthMode(): 'env' | 'claimed' | 'unclaimed' {
  if (process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0) {
    return 'env';
  }
  if (readStoredAdminCredential()) {
    return 'claimed';
  }
  return 'unclaimed';
}

function createSessionToken(): string {
  const payload = {
    sub: 'raasa-admin',
    iat: Date.now(),
    exp: Date.now() + SESSION_TTL_MS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${signature}`;
}

function verifySessionToken(token: string): boolean {
  if (!token || typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [encodedPayload, signature] = parts;
  if (!encodedPayload || !signature) return false;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encodedPayload)
    .digest('base64url');

  const sigBuf = Buffer.from(signature);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return false;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8')) as {
      sub?: string;
      exp?: number;
    };
    return parsed.sub === 'raasa-admin' && typeof parsed.exp === 'number' && parsed.exp > Date.now();
  } catch {
    return false;
  }
}

function extractBearerToken(req: Request): string {
  const auth = req.headers.authorization;
  if (!auth || typeof auth !== 'string') return '';
  if (!auth.startsWith('Bearer ')) return '';
  return auth.slice(7).trim();
}

function requireAdminAuth(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!verifySessionToken(token)) {
    res.status(401).json({ error: 'Administrator sign-in required.' });
    return;
  }
  next();
}

function createGuestSessionToken(guestId: string, email: string): string {
  const payload = {
    sub: 'raasa-guest',
    gid: guestId,
    email: email.toLowerCase(),
    iat: Date.now(),
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${signature}`;
}

function verifyGuestSessionToken(token: string): { gid: string; email: string } | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, signature] = parts;
  if (!encodedPayload || !signature) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encodedPayload)
    .digest('base64url');

  const sigBuf = Buffer.from(signature);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8')) as {
      sub?: string;
      gid?: string;
      email?: string;
      exp?: number;
    };
    if (
      parsed.sub === 'raasa-guest' &&
      typeof parsed.gid === 'string' &&
      typeof parsed.email === 'string' &&
      typeof parsed.exp === 'number' &&
      parsed.exp > Date.now()
    ) {
      return { gid: parsed.gid, email: parsed.email };
    }
    return null;
  } catch {
    return null;
  }
}

function readLocalJsonArray<T>(filePath: string): T[] {
  try {
    if (!fs.existsSync(filePath)) return [];
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function writeLocalJsonArray<T>(filePath: string, data: T[]): void {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), { mode: 0o600 });
  } catch {
    // Ignore local write errors on read-only disks
  }
}

function readLocalCmsCatalog(): PricingCatalog | null {
  try {
    if (!fs.existsSync(CMS_FILE)) return null;
    const parsed = JSON.parse(fs.readFileSync(CMS_FILE, 'utf8')) as {
      stays?: Stay[];
      addOns?: AddOnOption[];
    };
    if (Array.isArray(parsed.stays) && parsed.stays.length > 0) {
      return {
        stays: parsed.stays,
        addOns: Array.isArray(parsed.addOns) ? parsed.addOns : INITIAL_CMS_STATE.addOns,
      };
    }
    return null;
  } catch {
    return null;
  }
}

function writeLocalCmsState(cms: Record<string, unknown>): void {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(CMS_FILE, JSON.stringify(cms, null, 2), { mode: 0o600 });
  } catch {
    // Ignore local write errors on read-only disks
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

function getServerCloudinaryConfig() {
  const cloudName = (process.env.CLOUDINARY_CLOUD_NAME || 'bixpkcvs').trim();
  const apiKey = (process.env.CLOUDINARY_API_KEY || '').trim();
  const apiSecret = (process.env.CLOUDINARY_API_SECRET || '').trim();
  return {
    cloudName,
    apiKey,
    apiSecret,
    signedReady: Boolean(cloudName && apiKey && apiSecret),
  };
}

function normalizeFolder(input: unknown): string | null {
  if (input === undefined || input === null || input === '') {
    return 'raasa-stays';
  }
  if (typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (trimmed.length === 0) return 'raasa-stays';
  if (trimmed.length > 80) return null;
  if (!/^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*$/.test(trimmed)) {
    return null;
  }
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
      host === '169.254.169.254' ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function getServerSupabaseState(): {
  configured: boolean;
  canWrite: boolean;
  hostLabel: string | null;
  readClient: SupabaseClient | null;
  writeClient: SupabaseClient | null;
} {
  const rawUrl = (process.env.SUPABASE_URL || '').trim();
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const anonKey = (process.env.SUPABASE_ANON_KEY || '').trim();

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

let cachedCatalog: { catalog: PricingCatalog; expiresAt: number } | null = null;

async function resolveAuthoritativePricingCatalog(): Promise<PricingCatalog> {
  const now = Date.now();
  if (cachedCatalog && cachedCatalog.expiresAt > now) {
    return cachedCatalog.catalog;
  }

  const sb = getServerSupabaseState();
  if (sb.configured && sb.readClient) {
    try {
      const { data } = await sb.readClient
        .from('raasa_site_config')
        .select('data')
        .eq('id', 'main')
        .maybeSingle();

      const cmsData = data?.data as { stays?: Stay[]; addOns?: AddOnOption[] } | undefined;
      if (cmsData && Array.isArray(cmsData.stays) && cmsData.stays.length > 0) {
        const resolved: PricingCatalog = {
          stays: cmsData.stays,
          addOns:
            Array.isArray(cmsData.addOns) && cmsData.addOns.length > 0
              ? cmsData.addOns
              : INITIAL_CMS_STATE.addOns,
        };
        cachedCatalog = { catalog: resolved, expiresAt: now + 15_000 };
        return resolved;
      }
    } catch {
      // Fall through to local / default catalog
    }
  }

  const localCatalog = readLocalCmsCatalog();
  if (localCatalog) {
    cachedCatalog = { catalog: localCatalog, expiresAt: now + 10_000 };
    return localCatalog;
  }

  return {
    stays: INITIAL_CMS_STATE.stays,
    addOns: INITIAL_CMS_STATE.addOns,
  };
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });
  app.use(express.json({ limit: '1mb' }));

  const authRateLimiter = createRateLimiter({
    windowMs: 10 * 60 * 1000,
    max: 25,
    message: 'Too many authentication attempts. Please wait a few minutes and try again.',
  });

  const bookingRateLimiter = createRateLimiter({
    windowMs: 5 * 60 * 1000,
    max: 15,
    message: 'Too many booking requests from this connection. Please wait briefly and try again.',
  });

  const emailResendRateLimiter = createRateLimiter({
    windowMs: 5 * 60 * 1000,
    max: 8,
    message: 'Too many confirmation email requests. Please wait a few minutes before retrying.',
  });

  // Public security configuration (exposes ONLY whether Turnstile is active and public site key)
  app.get('/api/security/public-config', (_req: Request, res: Response) => {
    const hasTurnstileSecret = Boolean((process.env.TURNSTILE_SECRET_KEY || '').trim());
    const turnstileSiteKey = (process.env.VITE_TURNSTILE_SITE_KEY || '').trim();
    res.json({
      turnstileRequired: hasTurnstileSecret && Boolean(turnstileSiteKey),
      turnstileSiteKey: turnstileSiteKey || null,
    });
  });

  // Admin auth status & bootstrap/login routes
  app.get('/api/admin/auth-status', (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    res.json({
      authenticated: verifySessionToken(token),
      mode: getAdminAuthMode(),
    });
  });

  app.post('/api/admin/claim', authRateLimiter, (req: Request, res: Response) => {
    const mode = getAdminAuthMode();
    if (mode !== 'unclaimed') {
      res.status(409).json({
        error: 'Administrator passcode is already configured. Please sign in instead.',
      });
      return;
    }

    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    if (passcode.length < 6 || passcode.length > 128) {
      res.status(400).json({
        error: 'Passcode must be between 6 and 128 characters.',
      });
      return;
    }

    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const { salt, hash } = hashPasscode(passcode);
      const record: StoredAdminCredential = {
        salt,
        hash,
        updatedAt: new Date().toISOString(),
      };
      fs.writeFileSync(AUTH_FILE, JSON.stringify(record, null, 2), { flag: 'wx', mode: 0o600 });
      res.json({
        token: createSessionToken(),
        mode: 'claimed',
      });
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code === 'EEXIST') {
        res.status(409).json({
          error: 'Administrator passcode was already claimed. Please sign in.',
        });
        return;
      }
      res.status(500).json({ error: 'Could not store initial administrator passcode.' });
    }
  });

  app.post('/api/admin/login', authRateLimiter, (req: Request, res: Response) => {
    const mode = getAdminAuthMode();
    if (mode === 'unclaimed') {
      res.status(409).json({
        error: 'No administrator passcode has been set yet. Create one first.',
      });
      return;
    }

    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    if (!passcode) {
      res.status(400).json({ error: 'Please enter the administrator passcode.' });
      return;
    }

    let valid = false;
    if (mode === 'env') {
      const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
      valid = timingSafeTextEqual(passcode, envPasscode);
    } else {
      const stored = readStoredAdminCredential();
      if (stored) {
        valid = verifyScryptPasscode(passcode, stored.salt, stored.hash);
      }
    }

    if (!valid) {
      res.status(401).json({ error: 'Incorrect passcode. Please check your Raasa Admin passcode.' });
      return;
    }

    res.json({
      token: createSessionToken(),
      mode,
    });
  });

  app.post('/api/admin/change-passcode', requireAdminAuth, (req: Request, res: Response) => {
    if (process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0) {
      res.status(400).json({
        error: 'Passcode is managed via ADMIN_PASSCODE in server Secrets.',
      });
      return;
    }

    const nextPasscode =
      typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    if (nextPasscode.length < 6 || nextPasscode.length > 128) {
      res.status(400).json({
        error: 'New passcode must be between 6 and 128 characters.',
      });
      return;
    }

    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const { salt, hash } = hashPasscode(nextPasscode);
      const record: StoredAdminCredential = {
        salt,
        hash,
        updatedAt: new Date().toISOString(),
      };
      fs.writeFileSync(AUTH_FILE, JSON.stringify(record, null, 2), { mode: 0o600 });
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Could not update administrator passcode.' });
    }
  });

  // Cloudinary status & signed upload signature routes
  app.get('/api/cloudinary/status', (_req: Request, res: Response) => {
    const cfg = getServerCloudinaryConfig();
    res.json({
      cloudName: cfg.cloudName,
      signedReady: cfg.signedReady,
    });
  });

  app.post('/api/cloudinary/sign', requireAdminAuth, (req: Request, res: Response) => {
    const cfg = getServerCloudinaryConfig();
    if (!cfg.signedReady) {
      res.status(503).json({
        error:
          'CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET are not configured on the server yet.',
      });
      return;
    }

    const folder = normalizeFolder(req.body?.folder);
    if (!folder) {
      res.status(400).json({ error: 'Invalid Cloudinary folder name.' });
      return;
    }

    const resourceType = req.body?.resourceType === 'video' ? 'video' : 'image';
    const timestamp = Math.floor(Date.now() / 1000);

    const paramsToSign = `folder=${folder}&timestamp=${timestamp}`;
    const signature = crypto
      .createHash('sha1')
      .update(`${paramsToSign}${cfg.apiSecret}`)
      .digest('hex');

    res.json({
      cloudName: cfg.cloudName,
      apiKey: cfg.apiKey,
      timestamp,
      signature,
      folder,
      resourceType,
    });
  });

  // -------------------------------------------------------------------------
  // Supabase PostgreSQL Proxy Routes (secrets stay strictly on the server)
  // -------------------------------------------------------------------------
  app.get('/api/supabase/status', (_req: Request, res: Response) => {
    const sb = getServerSupabaseState();
    res.json({
      configured: sb.configured,
      canWrite: sb.canWrite,
      hostLabel: sb.hostLabel,
    });
  });

  app.post('/api/supabase/test', requireAdminAuth, async (_req: Request, res: Response) => {
    const sb = getServerSupabaseState();
    const probeClient = sb.writeClient || sb.readClient;
    if (!sb.configured || !probeClient) {
      res.status(503).json({
        ok: false,
        error:
          'SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are not set yet. Add them in Settings → Secrets.',
      });
      return;
    }

    const tables = [
      'raasa_site_config',
      'raasa_gallery_items',
      'raasa_guests',
      'raasa_reservations',
    ];
    const missingTables: string[] = [];

    for (const table of tables) {
      const { error } = await probeClient.from(table).select('id').limit(1);
      if (error) {
        if (
          error.code === '42P01' ||
          error.code === 'PGRST205' ||
          /relation .* does not exist|could not find the table/i.test(error.message)
        ) {
          missingTables.push(table);
        } else if (error.code === '42501') {
          // Table exists and is strictly locked down against anon key (expected when service_role is absent)
          continue;
        } else {
          res.status(502).json({
            ok: false,
            error: `Supabase connection error (${error.code || 'check credentials'}): ${error.message}`,
          });
          return;
        }
      }
    }

    if (missingTables.length > 0) {
      res.json({
        ok: false,
        missingTables,
        message: `Connected to ${sb.hostLabel}, but missing table(s): ${missingTables.join(', ')}. Run supabase/schema.sql in your Supabase SQL Editor.`,
      });
      return;
    }

    res.json({
      ok: true,
      message: sb.canWrite
        ? `Connected to ${sb.hostLabel} with full read & write sync and RLS hardening active.`
        : `Connected to ${sb.hostLabel} (read-only). Add SUPABASE_SERVICE_ROLE_KEY in Secrets to enable Admin writes.`,
    });
  });

  app.get('/api/supabase/cms', async (_req: Request, res: Response) => {
    const sb = getServerSupabaseState();
    if (!sb.configured || !sb.readClient) {
      res.json({ cms: null });
      return;
    }
    const { data, error } = await sb.readClient
      .from('raasa_site_config')
      .select('data, updated_at')
      .eq('id', 'main')
      .maybeSingle();

    if (error || !data?.data || typeof data.data !== 'object') {
      res.json({ cms: null });
      return;
    }
    res.json({
      cms: {
        ...(data.data as Record<string, unknown>),
        updatedAt: typeof data.updated_at === 'string' ? data.updated_at : new Date().toISOString(),
      },
    });
  });

  app.put('/api/supabase/cms', requireAdminAuth, async (req: Request, res: Response) => {
    const incomingCms = req.body?.cms;
    if (!incomingCms || typeof incomingCms !== 'object' || !incomingCms.brand) {
      res.status(400).json({ error: 'Invalid CMS payload.' });
      return;
    }

    const sanitizedCms = { ...(incomingCms as Record<string, unknown>) };
    if (sanitizedCms.brand && typeof sanitizedCms.brand === 'object') {
      const sanitizedBrand = { ...(sanitizedCms.brand as Record<string, unknown>) };
      delete sanitizedBrand.adminPasscode;
      sanitizedCms.brand = sanitizedBrand;
    }

    writeLocalCmsState(sanitizedCms);
    cachedCatalog = null;

    const sb = getServerSupabaseState();
    if (!sb.writeClient) {
      res.status(503).json({
        error:
          'Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in Secrets to save CMS changes to Supabase.',
      });
      return;
    }

    const { error } = await sb.writeClient.from('raasa_site_config').upsert(
      {
        id: 'main',
        data: sanitizedCms,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' }
    );

    if (error) {
      res.status(500).json({ error: `Could not save CMS to Supabase: ${error.message}` });
      return;
    }

    // Also mirror authoritative pricing tables if present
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
        await sb.writeClient.from('raasa_stays_pricing').upsert(stayRows, { onConflict: 'stay_id' });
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
      // Optional pricing catalog mirror; primary CMS table already succeeded
    }

    res.json({ ok: true });
  });

  app.get('/api/supabase/gallery', async (_req: Request, res: Response) => {
    const sb = getServerSupabaseState();
    if (!sb.configured || !sb.readClient) {
      res.json({ items: [] });
      return;
    }
    const { data, error } = await sb.readClient
      .from('raasa_gallery_items')
      .select('id, title, caption, house, location, category, image_url, span, is_custom, sort_order')
      .eq('visibility', 'public')
      .order('sort_order', { ascending: true });

    if (error || !Array.isArray(data)) {
      res.json({ items: [] });
      return;
    }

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

    res.json({ items });
  });

  app.put('/api/supabase/gallery', requireAdminAuth, async (req: Request, res: Response) => {
    const sb = getServerSupabaseState();
    if (!sb.writeClient) {
      res.status(503).json({
        error: 'Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in Secrets to sync gallery to Supabase.',
      });
      return;
    }

    const rawItems = req.body?.items;
    if (!Array.isArray(rawItems) || rawItems.length > 100) {
      res.status(400).json({ error: 'Gallery items must be an array (max 100 items).' });
      return;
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

    const { data: existingRows } = await sb.writeClient
      .from('raasa_gallery_items')
      .select('id');
    const keepIds = new Set(rows.map((r) => r.id));
    const deleteIds = (existingRows || [])
      .map((r) => String(r.id))
      .filter((id) => !keepIds.has(id));

    if (rows.length > 0) {
      const { error: upsertErr } = await sb.writeClient
        .from('raasa_gallery_items')
        .upsert(rows, { onConflict: 'id' });
      if (upsertErr) {
        res.status(500).json({ error: `Could not sync gallery to Supabase: ${upsertErr.message}` });
        return;
      }
    }

    if (deleteIds.length > 0) {
      await sb.writeClient.from('raasa_gallery_items').delete().in('id', deleteIds);
    }

    res.json({ ok: true, count: rows.length });
  });

  app.delete('/api/supabase/gallery', requireAdminAuth, async (_req: Request, res: Response) => {
    const sb = getServerSupabaseState();
    if (!sb.writeClient) {
      res.status(503).json({ error: 'Supabase write credentials are not configured.' });
      return;
    }
    const { error } = await sb.writeClient
      .from('raasa_gallery_items')
      .delete()
      .eq('visibility', 'public');
    if (error) {
      res.status(500).json({ error: `Could not clear gallery in Supabase: ${error.message}` });
      return;
    }
    res.json({ ok: true });
  });

  app.get('/api/supabase/reservations', requireAdminAuth, async (_req: Request, res: Response) => {
    const sb = getServerSupabaseState();
    if (!sb.writeClient) {
      res.json({ reservations: [] });
      return;
    }
    const { data, error } = await sb.writeClient
      .from('raasa_reservations')
      .select('*')
      .in('status', ['confirmed', 'completed'])
      .order('created_at', { ascending: false })
      .limit(200);

    if (error || !Array.isArray(data)) {
      res.json({ reservations: [] });
      return;
    }

    const reservations = data.map((row) => ({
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

    res.json({ reservations });
  });

  app.post('/api/supabase/reservations', bookingRateLimiter, async (req: Request, res: Response) => {
    try {
      const token = extractBearerToken(req);
      const isAdminSession = verifySessionToken(token);
      const guestSession = verifyGuestSessionToken(token);
      if (!isAdminSession && !guestSession) {
        res.status(401).json({ error: 'Authentication required to sync reservations.' });
        return;
      }

      const sb = getServerSupabaseState();
      if (!sb.writeClient) {
        res.json({ ok: false, skipped: true });
        return;
      }

      const r = req.body?.reservation as Record<string, unknown> | undefined;
      if (!r || typeof r !== 'object') {
        res.status(400).json({ error: 'Invalid reservation payload.' });
        return;
      }

      const catalog = await resolveAuthoritativePricingCatalog();
      const priced = validateAndPriceBooking(
        {
          stayId: r.stayId,
          checkIn: r.checkIn,
          checkOut: r.checkOut,
          guests: r.guests,
          guestName: r.guestName,
          guestEmail: isAdminSession ? r.guestEmail : guestSession?.email,
          guestPhone: r.guestPhone,
          authProvider: r.authProvider,
          selectedAddOns: r.selectedAddOns,
          paymentTxnId: r.paymentTxnId,
          clientQuote: r.quote,
        },
        catalog
      );

      if (!priced.ok) {
        res.status(400).json({
          error: priced.error,
          code: priced.code,
          authoritativeQuote: priced.authoritativeQuote,
        });
        return;
      }

      const id = generateServerReservationId();
      const confirmationCode = generateServerConfirmationCode();
      const stayImage = priced.stay.images[0]?.url || '/src/assets/images/villa_coorg_mist_1795799948284.jpg';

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
        res.status(500).json({ error: `Could not save reservation to Supabase: ${error.message}` });
        return;
      }
      res.json({ ok: true, id, confirmationCode, quote: priced.quote });
    } catch (err) {
      console.error('[Raasa Supabase] Reservation insert error:', err);
      res.status(500).json({ error: 'Unable to save reservation right now.' });
    }
  });

  app.delete('/api/supabase/reservations/:id', requireAdminAuth, async (req: Request, res: Response) => {
    const sb = getServerSupabaseState();
    if (!sb.writeClient) {
      res.status(503).json({ error: 'Supabase write credentials are not configured.' });
      return;
    }

    const reservationId = req.params.id;
    if (!isSafeEntityId(reservationId)) {
      res.status(400).json({ error: 'Invalid reservation ID.' });
      return;
    }

    const { error } = await sb.writeClient
      .from('raasa_reservations')
      .update({ status: 'cancelled', updated_at: new Date().toISOString() })
      .eq('id', reservationId);

    if (error) {
      res.status(500).json({ error: `Could not cancel reservation in Supabase: ${error.message}` });
      return;
    }
    res.json({ ok: true });
  });

  // -------------------------------------------------------------------------
  // Guest Accounts (Email+Password & Google Sync) + Central Bookings Directory
  // Persists automatically to Supabase (when configured) and server .data/
  // -------------------------------------------------------------------------
  async function loadAllGuestsMerged(): Promise<StoredGuestRecord[]> {
    const byEmail = new Map<string, StoredGuestRecord>();
    for (const local of readLocalJsonArray<StoredGuestRecord>(GUESTS_FILE)) {
      if (local.email) byEmail.set(local.email.toLowerCase(), local);
    }
    const sb = getServerSupabaseState();
    if (sb.writeClient) {
      try {
        const { data } = await sb.writeClient
          .from('raasa_guests')
          .select('*')
          .order('last_login_at', { ascending: false })
          .limit(500);
        if (Array.isArray(data)) {
          for (const row of data) {
            const email = String(row.email || '').toLowerCase();
            if (!email) continue;
            const rawRole = String(row.role || 'guest');
            const rawGov = String(row.gov_id_status || 'unverified');
            byEmail.set(email, {
              id: String(row.id),
              fullName: String(row.full_name || 'Guest'),
              email,
              phone: String(row.phone || ''),
              whatsappNumber: String(row.whatsapp_number || row.phone || ''),
              avatarUrl: String(row.avatar_url || ''),
              role: rawRole === 'admin' || rawRole === 'host' ? rawRole : 'guest',
              govIdStatus:
                rawGov === 'verified' || rawGov === 'pending' ? rawGov : 'unverified',
              wishlistStayIds: Array.isArray(row.wishlist_stay_ids)
                ? row.wishlist_stay_ids.map((id: unknown) => String(id))
                : [],
              authProvider: row.auth_provider === 'google' ? 'google' : 'email',
              passwordSalt: typeof row.password_salt === 'string' ? row.password_salt : undefined,
              passwordHash: typeof row.password_hash === 'string' ? row.password_hash : undefined,
              createdAt: typeof row.created_at === 'string' ? row.created_at : new Date().toISOString(),
              lastLoginAt:
                typeof row.last_login_at === 'string' ? row.last_login_at : new Date().toISOString(),
            });
          }
        }
      } catch (err) {
        console.warn('Supabase guest read skipped (falling back to local store):', err);
      }
    }
    return Array.from(byEmail.values()).sort((a, b) => b.lastLoginAt.localeCompare(a.lastLoginAt));
  }

  async function persistGuestRecord(record: StoredGuestRecord): Promise<void> {
    const existing = readLocalJsonArray<StoredGuestRecord>(GUESTS_FILE);
    const idx = existing.findIndex(
      (g) => g.email.toLowerCase() === record.email.toLowerCase()
    );
    if (idx === -1) {
      existing.unshift(record);
    } else {
      existing[idx] = record;
    }
    writeLocalJsonArray(GUESTS_FILE, existing);

    const sb = getServerSupabaseState();
    if (sb.writeClient) {
      try {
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
      } catch (err) {
        console.warn('Supabase guest upsert skipped (saved locally):', err);
      }
    }
  }

  async function loadAllReservationsMerged(): Promise<StoredReservationRecord[]> {
    const byId = new Map<string, StoredReservationRecord>();
    for (const local of readLocalJsonArray<StoredReservationRecord>(RESERVATIONS_FILE)) {
      if (local.id && local.status !== 'cancelled') {
        byId.set(local.id, local);
      }
    }
    const sb = getServerSupabaseState();
    if (sb.writeClient) {
      try {
        const { data } = await sb.writeClient
          .from('raasa_reservations')
          .select('*')
          .in('status', ['confirmed', 'completed'])
          .order('created_at', { ascending: false })
          .limit(300);
        if (Array.isArray(data)) {
          for (const row of data) {
            const rawStatus = String(row.status || 'confirmed');
            const prevLocal = byId.get(String(row.id));
            byId.set(String(row.id), {
              id: String(row.id),
              idempotencyKey: prevLocal?.idempotencyKey,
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
              status: rawStatus === 'completed' ? 'completed' : 'confirmed',
              createdAt: typeof row.created_at === 'string' ? row.created_at : new Date().toISOString(),
            });
          }
        }
      } catch (err) {
        console.warn('Supabase reservation read skipped (falling back to local store):', err);
      }
    }
    return Array.from(byId.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  app.post('/api/guest/register', authRateLimiter, async (req: Request, res: Response) => {
    try {
      const fullName = typeof req.body?.fullName === 'string' ? req.body.fullName.trim().slice(0, 120) : '';
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase().slice(0, 160) : '';
      const phone = sanitizeServerPhone(req.body?.phone);
      const password = typeof req.body?.password === 'string' ? req.body.password : '';

      if (fullName.length < 2) {
        res.status(400).json({ error: 'Please enter your full name (at least 2 characters).' });
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }
      if (password.length < 6 || password.length > 128) {
        res.status(400).json({ error: 'Password must be between 6 and 128 characters.' });
        return;
      }

      const existingGuests = await loadAllGuestsMerged();
      const existing = existingGuests.find((g) => g.email.toLowerCase() === email);
      if (existing && existing.passwordHash) {
        res.status(409).json({
          error: 'An account with this email already exists. Please switch to Sign In.',
        });
        return;
      }

      const { salt, hash } = hashPasscode(password);
      const now = new Date().toISOString();
      const resolvedPhone = phone || existing?.phone || '';
      const record: StoredGuestRecord = {
        id: existing?.id || `guest-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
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

      await persistGuestRecord(record);
      res.json({
        token: createGuestSessionToken(record.id, record.email),
        guest: toPublicGuest(record),
      });
    } catch (err) {
      console.error('Guest registration error:', err);
      res.status(500).json({ error: 'Unable to complete registration right now. Please try again.' });
    }
  });

  app.post('/api/guest/login', authRateLimiter, async (req: Request, res: Response) => {
    try {
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase().slice(0, 160) : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';

      if (!email || !password) {
        res.status(400).json({ error: 'Enter both your email and password.' });
        return;
      }

      const existingGuests = await loadAllGuestsMerged();
      const match = existingGuests.find((g) => g.email.toLowerCase() === email);
      if (!match) {
        res.status(401).json({ error: 'No account found with this email. Please register as a New Guest.' });
        return;
      }
      if (!match.passwordHash || !match.passwordSalt) {
        res.status(401).json({
          error: 'This email is registered with Google Sign-In. Please click "Sign in with Google".',
        });
        return;
      }
      if (!verifyScryptPasscode(password, match.passwordSalt, match.passwordHash)) {
        res.status(401).json({ error: 'Incorrect password. Please check your password and try again.' });
        return;
      }

      const updated: StoredGuestRecord = {
        ...match,
        lastLoginAt: new Date().toISOString(),
      };
      await persistGuestRecord(updated);
      res.json({
        token: createGuestSessionToken(updated.id, updated.email),
        guest: toPublicGuest(updated),
      });
    } catch (err) {
      console.error('Guest login error:', err);
      res.status(500).json({ error: 'Unable to sign in right now. Please try again.' });
    }
  });

  app.post('/api/guest/sync-google', authRateLimiter, async (req: Request, res: Response) => {
    try {
      const uid = typeof req.body?.uid === 'string' ? req.body.uid.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128) : '';
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase().slice(0, 160) : '';
      const fullName = typeof req.body?.fullName === 'string' ? req.body.fullName.trim().slice(0, 120) : '';
      const phone = sanitizeServerPhone(req.body?.phone);

      if (!uid || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        res.status(400).json({ error: 'Valid Google account details are required.' });
        return;
      }

      const existingGuests = await loadAllGuestsMerged();
      const prev = existingGuests.find((g) => g.email.toLowerCase() === email);
      const now = new Date().toISOString();
      const record: StoredGuestRecord = {
        id: prev?.id || `google-${uid}`,
        fullName: fullName || prev?.fullName || email.split('@')[0],
        email,
        phone: phone || prev?.phone || '',
        whatsappNumber: phone || prev?.whatsappNumber || prev?.phone || '',
        avatarUrl:
          typeof req.body?.avatarUrl === 'string' && isSafeAssetUrl(req.body.avatarUrl)
            ? req.body.avatarUrl.trim().slice(0, 1024)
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

      await persistGuestRecord(record);
      res.json({
        token: createGuestSessionToken(record.id, record.email),
        guest: toPublicGuest(record),
      });
    } catch (err) {
      console.error('Google guest sync error:', err);
      res.status(500).json({ error: 'Could not sync Google guest profile right now.' });
    }
  });

  app.patch('/api/guest/profile', async (req: Request, res: Response) => {
    try {
      const guestSession = verifyGuestSessionToken(extractBearerToken(req));
      if (!guestSession) {
        res.status(401).json({ error: 'Guest sign-in required.' });
        return;
      }

      const allGuests = await loadAllGuestsMerged();
      const match = allGuests.find(
        (g) => g.email.toLowerCase() === guestSession.email.toLowerCase()
      );
      if (!match) {
        res.status(404).json({ error: 'Guest profile not found.' });
        return;
      }

      const nextWishlist = Array.isArray(req.body?.wishlistStayIds)
        ? req.body.wishlistStayIds
            .filter((id: unknown): id is string => typeof id === 'string' && isSafeEntityId(id))
            .slice(0, 50)
        : match.wishlistStayIds || [];

      const nextPhone =
        typeof req.body?.phone === 'string' ? sanitizeServerPhone(req.body.phone) : match.phone;
      const nextWhatsapp =
        typeof req.body?.whatsappNumber === 'string'
          ? sanitizeServerPhone(req.body.whatsappNumber)
          : match.whatsappNumber || nextPhone;

      // Security: Guests can never self-escalate role or govIdStatus via this route
      const updated: StoredGuestRecord = {
        ...match,
        phone: nextPhone,
        whatsappNumber: nextWhatsapp,
        wishlistStayIds: nextWishlist,
        lastLoginAt: new Date().toISOString(),
      };
      await persistGuestRecord(updated);
      res.json({ guest: toPublicGuest(updated) });
    } catch (err) {
      console.error('Guest profile update error:', err);
      res.status(500).json({ error: 'Could not update guest profile.' });
    }
  });

  app.get('/api/guest/reservations', async (req: Request, res: Response) => {
    try {
      const guestSession = verifyGuestSessionToken(extractBearerToken(req));
      if (!guestSession) {
        res.status(401).json({ error: 'Guest sign-in required.' });
        return;
      }
      const all = await loadAllReservationsMerged();
      const mine = all.filter(
        (r) => r.guestEmail.toLowerCase() === guestSession.email.toLowerCase()
      );
      res.json({ reservations: mine });
    } catch (err) {
      console.error('Guest reservations read error:', err);
      res.status(500).json({ error: 'Could not load reservations.' });
    }
  });

  // In-flight single-flight deduplication map to block rapid double-click / concurrent retries
  const inFlightBookings = new Map<
    string,
    Promise<{
      record: StoredReservationRecord;
      emailStatus: BookingEmailDispatchResult;
      deduplicated?: boolean;
    }>
  >();

  const recentIdempotencyCache = new Map<
    string,
    {
      record: StoredReservationRecord;
      emailStatus: BookingEmailDispatchResult;
      expiresAt: number;
    }
  >();

  app.post('/api/reservations', bookingRateLimiter, async (req: Request, res: Response) => {
    try {
      const r = req.body?.reservation as Record<string, unknown> | undefined;
      if (!r || typeof r !== 'object') {
        res.status(400).json({ error: 'Invalid reservation payload.' });
        return;
      }

      // 1. Optional Cloudflare Turnstile anti-bot check (strictly server-side SECRET_KEY)
      const turnstileCheck = await verifyTurnstileIfConfigured(
        req.body?.turnstileToken,
        getClientIp(req)
      );
      if (!turnstileCheck.ok) {
        res.status(403).json({ error: turnstileCheck.error, code: 'TURNSTILE_FAILED' });
        return;
      }

      // 2. Strictly recalculate & validate pricing, nights, dates, occupancy, and add-ons on server
      const catalog = await resolveAuthoritativePricingCatalog();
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
            `[Raasa Security] Rejected mismatched/tampered quote for stay="${String(r.stayId)}" from IP=${getClientIp(req)}`
          );
        }
        res.status(400).json({
          error: priced.error,
          code: priced.code,
          authoritativeQuote: priced.authoritativeQuote,
        });
        return;
      }

      // 3. Build idempotency & duplicate-submission keys
      const rawIdempotencyHeader = req.headers['x-idempotency-key'];
      const rawIdempotencyKey =
        typeof rawIdempotencyHeader === 'string' && rawIdempotencyHeader.trim()
          ? rawIdempotencyHeader.trim()
          : typeof req.body?.idempotencyKey === 'string'
          ? req.body.idempotencyKey.trim()
          : '';
      const cleanIdempotencyKey = rawIdempotencyKey
        .replace(/[^a-zA-Z0-9_:-]/g, '')
        .slice(0, 128);

      const naturalFingerprint = [
        priced.guestEmail,
        priced.stay.id,
        priced.checkIn,
        priced.checkOut,
        String(priced.guests),
        [...priced.selectedAddOns].sort().join(','),
      ].join('|');

      const lockKey = cleanIdempotencyKey || naturalFingerprint;

      // Return cached idempotent response if double-submitted recently
      const now = Date.now();
      for (const [k, cached] of recentIdempotencyCache.entries()) {
        if (cached.expiresAt <= now) recentIdempotencyCache.delete(k);
      }

      const hitCache =
        (cleanIdempotencyKey && recentIdempotencyCache.get(cleanIdempotencyKey)) ||
        recentIdempotencyCache.get(naturalFingerprint);
      if (hitCache && hitCache.expiresAt > now) {
        res.json({
          ok: true,
          deduplicated: true,
          id: hitCache.record.id,
          confirmationCode: hitCache.record.confirmationCode,
          reservation: hitCache.record,
          emailStatus: hitCache.emailStatus,
        });
        return;
      }

      // Coalesce simultaneous double-clicks arriving in the same millisecond
      const existingInFlight =
        inFlightBookings.get(lockKey) || inFlightBookings.get(naturalFingerprint);
      if (existingInFlight) {
        const result = await existingInFlight;
        res.json({
          ok: true,
          deduplicated: true,
          id: result.record.id,
          confirmationCode: result.record.confirmationCode,
          reservation: result.record,
          emailStatus: result.emailStatus,
        });
        return;
      }

      const executionTask = (async () => {
        const existingReservations = await loadAllReservationsMerged();

        // Check if this exact booking was already confirmed recently (e.g. page refresh / retry)
        const duplicateExisting = existingReservations.find(
          (item) =>
            item.status === 'confirmed' &&
            ((cleanIdempotencyKey && item.idempotencyKey === cleanIdempotencyKey) ||
              (item.guestEmail.toLowerCase() === priced.guestEmail &&
                item.stayId === priced.stay.id &&
                item.checkIn === priced.checkIn &&
                item.checkOut === priced.checkOut &&
                now - new Date(item.createdAt).getTime() < 15 * 60 * 1000))
        );

        if (duplicateExisting) {
          const dedupEmailStatus: BookingEmailDispatchResult = {
            sent: false,
            configured: getSmtpStatus().configured,
            recipient: duplicateExisting.guestEmail,
            filename: getSafeVoucherFilename(duplicateExisting.confirmationCode),
            message: `Reservation ${duplicateExisting.confirmationCode} is already confirmed.`,
          };
          return {
            record: duplicateExisting,
            emailStatus: dedupEmailStatus,
            deduplicated: true,
          };
        }

        const existingCodes = new Set(existingReservations.map((item) => item.confirmationCode));
        const serverId = generateServerReservationId();
        const confirmationCode = generateServerConfirmationCode(existingCodes);
        const stayImage =
          priced.stay.images[0]?.url || '/src/assets/images/villa_coorg_mist_1795799948284.jpg';

        const record: StoredReservationRecord = {
          id: serverId,
          idempotencyKey: cleanIdempotencyKey || undefined,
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

        // Persist locally on server (insert-only; never overwrite another reservation)
        const existingLocal = readLocalJsonArray<StoredReservationRecord>(RESERVATIONS_FILE);
        existingLocal.unshift(record);
        writeLocalJsonArray(RESERVATIONS_FILE, existingLocal);

        // Update guest phone in directory if newly supplied
        const allGuests = await loadAllGuestsMerged();
        const matchedGuest = allGuests.find((g) => g.email.toLowerCase() === priced.guestEmail);
        if (matchedGuest && priced.guestPhone && matchedGuest.phone !== priced.guestPhone) {
          await persistGuestRecord({
            ...matchedGuest,
            phone: priced.guestPhone,
            lastLoginAt: new Date().toISOString(),
          });
        }

        // Persist to Supabase using INSERT (never upsert-overwrite arbitrary IDs)
        const sb = getServerSupabaseState();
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
            console.error('[Raasa Supabase] Could not insert reservation:', sbErr.message);
          }
        }

        const emailStatus = await sendBookingConfirmationEmail(record);

        const cacheEntry = {
          record,
          emailStatus,
          expiresAt: Date.now() + 10 * 60 * 1000,
        };
        if (cleanIdempotencyKey) {
          recentIdempotencyCache.set(cleanIdempotencyKey, cacheEntry);
        }
        recentIdempotencyCache.set(naturalFingerprint, cacheEntry);

        return { record, emailStatus };
      })();

      inFlightBookings.set(lockKey, executionTask);
      inFlightBookings.set(naturalFingerprint, executionTask);

      try {
        const result = await executionTask;
        res.json({
          ok: true,
          deduplicated: Boolean(result.deduplicated),
          id: result.record.id,
          confirmationCode: result.record.confirmationCode,
          reservation: result.record,
          emailStatus: result.emailStatus,
        });
      } finally {
        inFlightBookings.delete(lockKey);
        inFlightBookings.delete(naturalFingerprint);
      }
    } catch (err) {
      console.error('[Raasa Reservations] Unexpected booking error:', err);
      res.status(500).json({
        error: 'Unable to confirm reservation right now. Please try again in a moment.',
      });
    }
  });

  app.get('/api/email/status', (_req: Request, res: Response) => {
    res.json(getSmtpStatus());
  });

  app.post('/api/reservations/voucher-pdf', async (req: Request, res: Response) => {
    try {
      const r = req.body?.reservation as Record<string, unknown> | undefined;
      if (!r || typeof r !== 'object') {
        res.status(400).json({ error: 'Invalid reservation payload for PDF voucher.' });
        return;
      }

      const requestedId = typeof r.id === 'string' ? r.id.trim() : '';
      const requestedCode = String(r.confirmationCode || '')
        .replace(/[^a-zA-Z0-9_-]/g, '')
        .slice(0, 32);
      const requestedEmail =
        typeof r.guestEmail === 'string' ? r.guestEmail.trim().toLowerCase() : '';

      // 1. Prefer authoritative stored reservation record on the server
      const storedList = await loadAllReservationsMerged();
      const storedMatch = storedList.find(
        (item) =>
          (requestedId && item.id === requestedId) ||
          (requestedCode &&
            item.confirmationCode === requestedCode &&
            item.guestEmail.toLowerCase() === requestedEmail)
      );

      let voucherInput: BookingVoucherInput;

      if (storedMatch && (!requestedEmail || storedMatch.guestEmail.toLowerCase() === requestedEmail)) {
        voucherInput = {
          id: storedMatch.id,
          confirmationCode: storedMatch.confirmationCode,
          stayId: storedMatch.stayId,
          stayTitle: storedMatch.stayTitle,
          stayLocation: storedMatch.stayLocation,
          checkIn: storedMatch.checkIn,
          checkOut: storedMatch.checkOut,
          guests: storedMatch.guests,
          guestName: storedMatch.guestName,
          guestEmail: storedMatch.guestEmail,
          guestPhone: storedMatch.guestPhone || undefined,
          authProvider: storedMatch.authProvider,
          selectedAddOns: storedMatch.selectedAddOns,
          paymentTxnId: storedMatch.paymentTxnId || undefined,
          status: storedMatch.status,
          quote: storedMatch.quote,
          createdAt: storedMatch.createdAt,
        };
      } else {
        // 2. Fallback (e.g. sample reservation or ephemeral container restart):
        // Strictly recalculate quote from authoritative server catalog — NEVER trust client quote!
        const catalog = await resolveAuthoritativePricingCatalog();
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
          res.status(400).json({ error: priced.error, code: priced.code });
          return;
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

      const pdfBuffer = await generateBookingVoucherPdf(voucherInput);
      const filename = getSafeVoucherFilename(voucherInput.confirmationCode);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('Cache-Control', 'no-store');
      res.send(pdfBuffer);
    } catch (err) {
      console.error('[Raasa PDF] Generation error:', err);
      res.status(500).json({ error: 'Could not generate booking PDF voucher.' });
    }
  });

  app.post(
    '/api/reservations/:id/resend-email',
    emailResendRateLimiter,
    async (req: Request, res: Response) => {
      try {
        const token = extractBearerToken(req);
        const isAdminSession = verifySessionToken(token);
        const guestSession = verifyGuestSessionToken(token);
        if (!isAdminSession && !guestSession) {
          res.status(401).json({ error: 'Sign-in required to resend confirmation email.' });
          return;
        }

        const reservationId = req.params.id;
        if (!isSafeEntityId(reservationId)) {
          res.status(400).json({ error: 'Invalid reservation ID.' });
          return;
        }

        const all = await loadAllReservationsMerged();
        const target = all.find((item) => item.id === reservationId);
        if (!target) {
          res.status(404).json({ error: 'Reservation not found.' });
          return;
        }

        if (
          !isAdminSession &&
          guestSession &&
          target.guestEmail.toLowerCase() !== guestSession.email.toLowerCase()
        ) {
          res.status(403).json({
            error: 'You can only resend confirmation for your own reservation.',
          });
          return;
        }

        const emailStatus = await sendBookingConfirmationEmail(target);
        res.json({ ok: true, emailStatus });
      } catch (err) {
        console.error('[Raasa Email] Resend route error:', err);
        res.status(500).json({ error: 'Could not resend confirmation email right now.' });
      }
    }
  );

  app.delete('/api/reservations/:id', async (req: Request, res: Response) => {
    try {
      const token = extractBearerToken(req);
      const isAdminSession = verifySessionToken(token);
      const guestSession = verifyGuestSessionToken(token);
      if (!isAdminSession && !guestSession) {
        res.status(401).json({ error: 'Sign-in required to cancel a reservation.' });
        return;
      }

      const reservationId = req.params.id;
      if (!isSafeEntityId(reservationId)) {
        res.status(400).json({ error: 'Invalid reservation ID.' });
        return;
      }

      const allMerged = await loadAllReservationsMerged();
      const target = allMerged.find((r) => r.id === reservationId);
      if (
        !isAdminSession &&
        target &&
        guestSession &&
        target.guestEmail.toLowerCase() !== guestSession.email.toLowerCase()
      ) {
        res.status(403).json({ error: 'You can only cancel your own reservation.' });
        return;
      }

      const localList = readLocalJsonArray<StoredReservationRecord>(RESERVATIONS_FILE);
      const nextLocal = localList.map((r) =>
        r.id === reservationId ? { ...r, status: 'cancelled' as const } : r
      );
      writeLocalJsonArray(RESERVATIONS_FILE, nextLocal);

      const sb = getServerSupabaseState();
      if (sb.writeClient) {
        const updateQuery = sb.writeClient
          .from('raasa_reservations')
          .update({ status: 'cancelled', updated_at: new Date().toISOString() })
          .eq('id', reservationId);
        if (!isAdminSession && guestSession) {
          await updateQuery.eq('guest_email', guestSession.email.toLowerCase());
        } else {
          await updateQuery;
        }
      }

      res.json({ ok: true });
    } catch (err) {
      console.error('[Raasa Reservations] Cancel error:', err);
      res.status(500).json({ error: 'Could not cancel reservation right now.' });
    }
  });

  app.get('/api/admin/guests', requireAdminAuth, async (_req: Request, res: Response) => {
    const [guests, reservations] = await Promise.all([
      loadAllGuestsMerged(),
      loadAllReservationsMerged(),
    ]);
    const countByEmail = new Map<string, number>();
    for (const r of reservations) {
      const key = r.guestEmail.toLowerCase();
      countByEmail.set(key, (countByEmail.get(key) || 0) + 1);
    }

    res.json({
      guests: guests.map((g) => ({
        ...toPublicGuest(g),
        totalBookings: countByEmail.get(g.email.toLowerCase()) || 0,
      })),
    });
  });

  app.patch('/api/admin/guests/:id', requireAdminAuth, async (req: Request, res: Response) => {
    const guestId = req.params.id;
    if (!isSafeEntityId(guestId)) {
      res.status(400).json({ error: 'Invalid guest ID.' });
      return;
    }

    const allGuests = await loadAllGuestsMerged();
    const match = allGuests.find((g) => g.id === guestId);
    if (!match) {
      res.status(404).json({ error: 'Guest record not found.' });
      return;
    }

    const rawRole = req.body?.role;
    const nextRole =
      rawRole === 'guest' || rawRole === 'host' || rawRole === 'admin'
        ? rawRole
        : match.role || 'guest';

    const rawGov = req.body?.govIdStatus;
    const nextGov =
      rawGov === 'unverified' || rawGov === 'pending' || rawGov === 'verified'
        ? rawGov
        : match.govIdStatus || 'unverified';

    const nextWhatsapp =
      typeof req.body?.whatsappNumber === 'string'
        ? sanitizeServerPhone(req.body.whatsappNumber)
        : match.whatsappNumber || match.phone;

    const updated: StoredGuestRecord = {
      ...match,
      role: nextRole,
      govIdStatus: nextGov,
      whatsappNumber: nextWhatsapp,
    };
    await persistGuestRecord(updated);
    res.json({ guest: toPublicGuest(updated) });
  });

  app.get('/api/admin/reservations', requireAdminAuth, async (_req: Request, res: Response) => {
    const reservations = await loadAllReservationsMerged();
    res.json({ reservations });
  });

  app.patch('/api/admin/reservations/:id', requireAdminAuth, async (req: Request, res: Response) => {
    const reservationId = req.params.id;
    if (!isSafeEntityId(reservationId)) {
      res.status(400).json({ error: 'Invalid reservation ID.' });
      return;
    }

    const rawStatus = req.body?.status;
    const nextStatus: 'confirmed' | 'completed' | 'cancelled' | undefined =
      rawStatus === 'confirmed' || rawStatus === 'completed' || rawStatus === 'cancelled'
        ? rawStatus
        : undefined;

    const nextPaymentTxnId =
      typeof req.body?.paymentTxnId === 'string'
        ? req.body.paymentTxnId.replace(/[^a-zA-Z0-9_:@.-]/g, '').trim().slice(0, 64)
        : undefined;

    const localList = readLocalJsonArray<StoredReservationRecord>(RESERVATIONS_FILE);
    const idx = localList.findIndex((r) => r.id === reservationId);
    if (idx !== -1) {
      localList[idx] = {
        ...localList[idx],
        ...(nextStatus ? { status: nextStatus } : {}),
        ...(nextPaymentTxnId !== undefined ? { paymentTxnId: nextPaymentTxnId } : {}),
      };
      writeLocalJsonArray(RESERVATIONS_FILE, localList);
    }

    const sb = getServerSupabaseState();
    if (sb.writeClient) {
      const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (nextStatus) patch.status = nextStatus;
      if (nextPaymentTxnId !== undefined) patch.payment_txn_id = nextPaymentTxnId;
      await sb.writeClient.from('raasa_reservations').update(patch).eq('id', reservationId);
    }

    res.json({ ok: true });
  });

  if (!IS_PRODUCTION) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(import.meta.dirname, 'dist');
    app.use(express.static(distDir, { index: false }));
    app.get(/^(?!\/api\/).*/, (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Raasa Stays server running on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
