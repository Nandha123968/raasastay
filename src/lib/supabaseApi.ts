import { SiteCmsState } from '../types/cms';
import { GalleryItem, Reservation } from '../types/stay';
import { mergeCmsWithDefaults } from '../utils/cmsStore';

export interface ServerSupabaseStatus {
  configured: boolean;
  canWrite: boolean;
  hostLabel: string | null;
}

export interface SupabaseTestResult {
  ok: boolean;
  message: string;
  missingTables?: string[];
}

export async function fetchServerSupabaseStatus(): Promise<ServerSupabaseStatus> {
  try {
    const res = await fetch('/api/supabase/status');
    if (!res.ok) {
      return { configured: false, canWrite: false, hostLabel: null };
    }
    const data = (await res.json()) as Partial<ServerSupabaseStatus>;
    return {
      configured: Boolean(data.configured),
      canWrite: Boolean(data.canWrite),
      hostLabel: typeof data.hostLabel === 'string' ? data.hostLabel : null,
    };
  } catch {
    return { configured: false, canWrite: false, hostLabel: null };
  }
}

export async function fetchCmsFromSupabase(): Promise<SiteCmsState | null> {
  try {
    const res = await fetch('/api/supabase/cms');
    if (!res.ok) return null;
    const data = (await res.json()) as { cms?: Partial<SiteCmsState> | null };
    if (!data.cms) return null;
    return mergeCmsWithDefaults(data.cms);
  } catch {
    return null;
  }
}

export async function saveCmsToSupabase(
  cms: SiteCmsState,
  authToken?: string | null
): Promise<{ ok: boolean; error?: string }> {
  if (!authToken) {
    return { ok: false, error: 'Sign in with your server admin passcode to sync to Supabase.' };
  }
  try {
    const res = await fetch('/api/supabase/cms', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({ cms }),
    });
    const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
    if (!res.ok) {
      return { ok: false, error: data?.error || `Supabase sync failed (HTTP ${res.status})` };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Unable to reach server Supabase endpoint.' };
  }
}

export async function fetchGalleryFromSupabase(): Promise<GalleryItem[] | null> {
  try {
    const res = await fetch('/api/supabase/gallery');
    if (!res.ok) return null;
    const data = (await res.json()) as { items?: GalleryItem[] | null };
    if (!Array.isArray(data.items) || data.items.length === 0) return null;
    return data.items;
  } catch {
    return null;
  }
}

export async function syncGalleryToSupabase(
  items: GalleryItem[],
  authToken?: string | null
): Promise<{ ok: boolean; error?: string }> {
  if (!authToken) {
    return { ok: false, error: 'Administrator session required.' };
  }
  try {
    const res = await fetch('/api/supabase/gallery', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({ items }),
    });
    const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
    if (!res.ok) {
      return { ok: false, error: data?.error || `Gallery sync failed (HTTP ${res.status})` };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Unable to reach server Supabase endpoint.' };
  }
}

export async function clearGalleryInSupabase(
  authToken?: string | null
): Promise<boolean> {
  if (!authToken) return false;
  try {
    const res = await fetch('/api/supabase/gallery', {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${authToken}` },
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function fetchReservationsFromSupabase(
  authToken?: string | null
): Promise<Reservation[] | null> {
  if (!authToken) return null;
  try {
    const res = await fetch('/api/supabase/reservations', {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { reservations?: Reservation[] };
    return Array.isArray(data.reservations) ? data.reservations : null;
  } catch {
    return null;
  }
}

export async function createReservationInSupabase(
  reservation: Reservation,
  authToken?: string | null
): Promise<boolean> {
  if (!authToken) return false;
  try {
    const res = await fetch('/api/supabase/reservations', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({ reservation }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function cancelReservationInSupabase(
  reservationId: string,
  authToken?: string | null
): Promise<boolean> {
  if (!authToken) return false;
  try {
    const res = await fetch(`/api/supabase/reservations/${encodeURIComponent(reservationId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${authToken}` },
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function testSupabaseConnection(
  authToken?: string | null
): Promise<SupabaseTestResult> {
  if (!authToken) {
    return {
      ok: false,
      message: 'Unlock Admin Panel with your server passcode to run the Supabase connection test.',
    };
  }
  try {
    const res = await fetch('/api/supabase/test', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
    });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      message?: string;
      error?: string;
      missingTables?: string[];
    } | null;
    if (!res.ok) {
      return {
        ok: false,
        message: data?.error || data?.message || `Supabase test failed (HTTP ${res.status})`,
        missingTables: data?.missingTables,
      };
    }
    return {
      ok: Boolean(data?.ok),
      message: data?.message || 'Supabase connection verified.',
      missingTables: data?.missingTables,
    };
  } catch {
    return {
      ok: false,
      message: 'Unable to reach server Supabase endpoint.',
    };
  }
}
