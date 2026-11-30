import { GuestAccount, Reservation } from '../types/stay';
import {
  isStaticFallbackResponse,
  localLoginGuest,
  localRegisterGuest,
  localSyncGoogleGuest,
  localUpdateGuestProfile,
} from './localGuestFallback';

export interface GuestAuthResponse {
  ok: boolean;
  token?: string;
  guest?: GuestAccount;
  error?: string;
  alreadyExists?: boolean;
}

export async function registerGuestAccount(input: {
  fullName: string;
  email: string;
  phone?: string;
  password: string;
}): Promise<GuestAuthResponse> {
  try {
    const res = await fetch('/api/guest/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    if (isStaticFallbackResponse(res)) {
      return localRegisterGuest(input);
    }
    const data = (await res.json().catch(() => null)) as {
      token?: string;
      guest?: GuestAccount;
      error?: string;
    } | null;

    if ((res.status === 400 || res.status === 409) && data?.error) {
      return {
        ok: false,
        alreadyExists: res.status === 409,
        error: data.error,
      };
    }

    if (res.ok && data?.token && data.guest) {
      return { ok: true, token: data.token, guest: data.guest };
    }

    // Any unexpected proxy/5xx/403/empty response falls back cleanly to browser-local guest account
    return localRegisterGuest(input);
  } catch {
    return localRegisterGuest(input);
  }
}

export async function loginGuestAccount(input: {
  email: string;
  password: string;
}): Promise<GuestAuthResponse> {
  try {
    const res = await fetch('/api/guest/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    if (isStaticFallbackResponse(res)) {
      return localLoginGuest(input);
    }
    const data = (await res.json().catch(() => null)) as {
      token?: string;
      guest?: GuestAccount;
      error?: string;
    } | null;

    if (res.ok && data?.token && data.guest) {
      return { ok: true, token: data.token, guest: data.guest };
    }

    if ((res.status === 400 || res.status === 401) && data?.error) {
      // If user previously registered via static/local fallback, allow local sign-in seamlessly
      if (res.status === 401) {
        const localAttempt = await localLoginGuest(input);
        if (localAttempt.ok) {
          return localAttempt;
        }
      }
      return { ok: false, error: data.error };
    }

    return localLoginGuest(input);
  } catch {
    return localLoginGuest(input);
  }
}

export async function syncGoogleGuestToServer(input: {
  uid: string;
  fullName: string;
  email: string;
  phone?: string;
  avatarUrl?: string;
}): Promise<GuestAuthResponse> {
  try {
    const res = await fetch('/api/guest/sync-google', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    if (isStaticFallbackResponse(res)) {
      return localSyncGoogleGuest(input);
    }
    const data = (await res.json().catch(() => null)) as {
      token?: string;
      guest?: GuestAccount;
      error?: string;
    } | null;
    if (!res.ok || !data?.token || !data.guest) {
      return { ok: false, error: data?.error || 'Could not sync Google profile.' };
    }
    return { ok: true, token: data.token, guest: data.guest };
  } catch {
    return localSyncGoogleGuest(input);
  }
}

export async function updateGuestProfileOnServer(
  guestToken: string,
  patch: { phone?: string; whatsappNumber?: string; wishlistStayIds?: string[] }
): Promise<GuestAccount | null> {
  if (guestToken.startsWith('local-guest:')) {
    return localUpdateGuestProfile(guestToken, patch);
  }
  try {
    const res = await fetch('/api/guest/profile', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${guestToken}`,
      },
      body: JSON.stringify(patch),
    });
    if (isStaticFallbackResponse(res)) {
      return localUpdateGuestProfile(guestToken, patch);
    }
    if (!res.ok) return null;
    const data = (await res.json()) as { guest?: GuestAccount };
    return data.guest ?? null;
  } catch {
    return localUpdateGuestProfile(guestToken, patch);
  }
}

export async function fetchGuestReservationsFromServer(
  guestToken: string
): Promise<Reservation[] | null> {
  if (guestToken.startsWith('local-guest:')) return null;
  try {
    const res = await fetch('/api/guest/reservations', {
      headers: { Authorization: `Bearer ${guestToken}` },
    });
    if (!res.ok || isStaticFallbackResponse(res)) return null;
    const data = (await res.json()) as { reservations?: Reservation[] };
    return Array.isArray(data.reservations) ? data.reservations : null;
  } catch {
    return null;
  }
}

export interface BookingEmailStatus {
  sent: boolean;
  configured: boolean;
  recipient: string;
  filename?: string;
  errorCode?: string;
  message: string;
}

export interface SaveReservationResponse {
  ok: boolean;
  staticFallback?: boolean;
  deduplicated?: boolean;
  reservation?: Reservation;
  emailStatus?: BookingEmailStatus;
  error?: string;
  code?: string;
  authoritativeQuote?: Reservation['quote'];
}

export async function fetchPublicSecurityConfig(): Promise<{
  turnstileRequired: boolean;
  turnstileSiteKey: string | null;
}> {
  try {
    const res = await fetch('/api/security/public-config');
    if (!res.ok || isStaticFallbackResponse(res)) {
      return { turnstileRequired: false, turnstileSiteKey: null };
    }
    const data = (await res.json()) as {
      turnstileRequired?: boolean;
      turnstileSiteKey?: string | null;
    };
    return {
      turnstileRequired: Boolean(data.turnstileRequired),
      turnstileSiteKey: typeof data.turnstileSiteKey === 'string' ? data.turnstileSiteKey : null,
    };
  } catch {
    return { turnstileRequired: false, turnstileSiteKey: null };
  }
}

export async function saveReservationToServer(
  reservation: Reservation,
  options?: { idempotencyKey?: string; turnstileToken?: string }
): Promise<SaveReservationResponse> {
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (options?.idempotencyKey) {
      headers['X-Idempotency-Key'] = options.idempotencyKey;
    }

    const res = await fetch('/api/reservations', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        reservation,
        idempotencyKey: options?.idempotencyKey,
        turnstileToken: options?.turnstileToken,
      }),
    });

    if (isStaticFallbackResponse(res)) {
      return {
        ok: true,
        staticFallback: true,
        reservation,
      };
    }

    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      deduplicated?: boolean;
      reservation?: Reservation;
      emailStatus?: BookingEmailStatus;
      error?: string;
      code?: string;
      authoritativeQuote?: Reservation['quote'];
    } | null;

    if (!res.ok) {
      return {
        ok: false,
        error: data?.error || `Booking request could not be verified (HTTP ${res.status}).`,
        code: data?.code,
        authoritativeQuote: data?.authoritativeQuote,
      };
    }

    return {
      ok: true,
      deduplicated: Boolean(data?.deduplicated),
      reservation: data?.reservation || reservation,
      emailStatus: data?.emailStatus,
    };
  } catch {
    // Offline / static preview fallback without Node API server
    return {
      ok: true,
      staticFallback: true,
      reservation,
    };
  }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function downloadStaticVoucherFallback(reservation: Reservation): boolean {
  try {
    const cleanCode = (reservation.confirmationCode || 'CONFIRMED').replace(/[^a-zA-Z0-9_-]/g, '');
    const formatCurrency = (amount: number) =>
      `INR ${Math.round(amount).toLocaleString('en-IN')}`;
    const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Raasa Stays Booking Confirmation — ${escapeHtml(cleanCode)}</title>
<style>
  body { font-family: Georgia, serif; background: #FAF8F4; color: #0D1E10; margin: 0; padding: 32px; }
  .card { max-width: 720px; margin: 0 auto; background: #fff; border: 1px solid #C6A156; }
  .head { background: #0A1D0A; color: #FAF8F4; padding: 28px 32px; border-bottom: 3px solid #DFC07C; }
  .head small { letter-spacing: 0.2em; text-transform: uppercase; color: #DFC07C; font-family: sans-serif; font-size: 11px; }
  .head h1 { margin: 8px 0 0; font-size: 28px; }
  .body { padding: 28px 32px; font-family: -apple-system, BlinkMacSystemFont, sans-serif; font-size: 14px; line-height: 1.6; }
  .row { display: flex; justify-content: space-between; padding: 10px 0; border-bottom: 1px solid #EFECE4; }
  .label { color: #66635C; }
  .val { font-weight: 600; color: #0D1E10; }
  .total { font-size: 17px; padding-top: 14px; border-top: 2px solid #0A1D0A; border-bottom: none; }
  .foot { background: #F4F1EA; padding: 18px 32px; font-family: sans-serif; font-size: 12px; color: #54524C; }
</style>
</head>
<body>
  <div class="card">
    <div class="head">
      <small>RAASA STAYS · OFFICIAL BOOKING CONFIRMATION</small>
      <h1>Booking ID ${escapeHtml(cleanCode)}</h1>
    </div>
    <div class="body">
      <div class="row"><span class="label">Residence</span><span class="val">${escapeHtml(reservation.stayTitle)}</span></div>
      <div class="row"><span class="label">Location</span><span class="val">${escapeHtml(reservation.stayLocation)}</span></div>
      <div class="row"><span class="label">Guest Name</span><span class="val">${escapeHtml(reservation.guestName)}</span></div>
      <div class="row"><span class="label">Email</span><span class="val">${escapeHtml(reservation.guestEmail)}</span></div>
      ${reservation.guestPhone ? `<div class="row"><span class="label">Phone / WhatsApp</span><span class="val">${escapeHtml(reservation.guestPhone)}</span></div>` : ''}
      <div class="row"><span class="label">Check-In</span><span class="val">${escapeHtml(reservation.checkIn)} · 2:00 PM IST</span></div>
      <div class="row"><span class="label">Check-Out</span><span class="val">${escapeHtml(reservation.checkOut)} · 11:00 AM IST</span></div>
      <div class="row"><span class="label">Guests &amp; Duration</span><span class="val">${reservation.guests} Guests · ${reservation.quote.nights} Nights</span></div>
      <div class="row total"><span class="label">Total Reserved (incl. GST)</span><span class="val">${formatCurrency(reservation.quote.totalAmount)}</span></div>
    </div>
    <div class="foot">
      Raasa Stays · www.raasastays.com · Reservations: reservations@raasastays.com · Support: contact@raasastays.com · Automated Receipts: bookings@raasastays.com<br />
      Tip: Open this file and press Ctrl+P / Cmd+P &rarr; Save as PDF to print or share.
    </div>
  </div>
</body>
</html>`;
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Raasa-Stays-Booking-${cleanCode}.html`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    return true;
  } catch {
    return false;
  }
}

export async function downloadReservationVoucherPdf(reservation: Reservation): Promise<boolean> {
  try {
    const res = await fetch('/api/reservations/voucher-pdf', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reservation }),
    });
    const contentType = res.headers.get('content-type') || '';
    if (!res.ok || !contentType.includes('application/pdf')) {
      return downloadStaticVoucherFallback(reservation);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const cleanCode = (reservation.confirmationCode || 'CONFIRMED').replace(/[^a-zA-Z0-9_-]/g, '');
    link.href = url;
    link.download = `Raasa-Stays-Booking-${cleanCode}.pdf`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    return true;
  } catch {
    return downloadStaticVoucherFallback(reservation);
  }
}

export async function resendReservationEmailOnServer(
  reservationId: string,
  bearerToken?: string | null,
  confirmationCode?: string,
  guestEmail?: string
): Promise<{ ok: boolean; emailStatus?: BookingEmailStatus; error?: string }> {
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (bearerToken) {
      headers.Authorization = `Bearer ${bearerToken}`;
    }
    const res = await fetch(`/api/reservations/${encodeURIComponent(reservationId)}/resend-email`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        confirmationCode: confirmationCode || '',
        guestEmail: guestEmail || '',
      }),
    });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      emailStatus?: BookingEmailStatus;
      error?: string;
    } | null;
    if (!res.ok) {
      return { ok: false, error: data?.error || 'Could not send confirmation email.' };
    }
    return { ok: true, emailStatus: data?.emailStatus };
  } catch {
    return { ok: false, error: 'Unable to reach confirmation email service.' };
  }
}

export async function cancelReservationOnServer(
  reservationId: string,
  bearerToken?: string | null
): Promise<boolean> {
  if (!bearerToken) return false;
  try {
    const res = await fetch(`/api/reservations/${encodeURIComponent(reservationId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${bearerToken}` },
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function fetchAdminGuestsDirectory(
  adminToken?: string | null
): Promise<GuestAccount[] | null> {
  if (!adminToken) return null;
  try {
    const res = await fetch('/api/admin/guests', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { guests?: GuestAccount[] };
    return Array.isArray(data.guests) ? data.guests : null;
  } catch {
    return null;
  }
}

export async function updateAdminGuestRecord(
  guestId: string,
  patch: {
    role?: 'guest' | 'host' | 'admin';
    govIdStatus?: 'unverified' | 'pending' | 'verified';
    whatsappNumber?: string;
  },
  adminToken?: string | null
): Promise<GuestAccount | null> {
  if (!adminToken) return null;
  try {
    const res = await fetch(`/api/admin/guests/${encodeURIComponent(guestId)}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify(patch),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { guest?: GuestAccount };
    return data.guest ?? null;
  } catch {
    return null;
  }
}

export async function fetchAdminReservationsDirectory(
  adminToken?: string | null
): Promise<Reservation[] | null> {
  if (!adminToken) return null;
  try {
    const res = await fetch('/api/admin/reservations', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { reservations?: Reservation[] };
    return Array.isArray(data.reservations) ? data.reservations : null;
  } catch {
    return null;
  }
}

export async function updateAdminReservationRecord(
  reservationId: string,
  patch: {
    status?: 'confirmed' | 'completed' | 'cancelled';
    paymentTxnId?: string;
  },
  adminToken?: string | null
): Promise<boolean> {
  if (!adminToken) return false;
  try {
    const res = await fetch(`/api/admin/reservations/${encodeURIComponent(reservationId)}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify(patch),
    });
    return res.ok;
  } catch {
    return false;
  }
}
