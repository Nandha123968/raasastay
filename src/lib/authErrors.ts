export const BOOTSTRAP_ADMIN_EMAIL = 'raasastays@gmail.com';

interface FirebaseLikeError {
  code?: unknown;
  message?: unknown;
}

function extractFirebaseAuthCode(error: unknown): string {
  if (error && typeof error === 'object') {
    const candidate = (error as FirebaseLikeError).code;
    if (typeof candidate === 'string' && candidate.trim()) {
      return candidate.trim();
    }
  }
  const msg = error instanceof Error ? error.message : String(error ?? '');
  const match = msg.match(/\((auth\/[a-z0-9-]+)\)/i);
  return match ? match[1].toLowerCase() : '';
}

export function isBootstrapAdminEmail(email: string | null | undefined, emailVerified?: boolean): boolean {
  if (!email) return false;
  if (emailVerified === false) return false;
  return email.trim().toLowerCase() === BOOTSTRAP_ADMIN_EMAIL;
}

export function isPopupBlockedError(error: unknown): boolean {
  return extractFirebaseAuthCode(error) === 'auth/popup-blocked';
}

export function formatFirebaseAuthError(
  error: unknown,
  options?: { hostname?: string; inIframe?: boolean }
): string {
  const code = extractFirebaseAuthCode(error);
  const hostname = options?.hostname?.trim() || '';
  const inIframe = Boolean(options?.inIframe);

  switch (code) {
    case 'auth/popup-blocked':
      return inIframe
        ? 'Your browser blocked the Google sign-in pop-up inside this preview. Please allow pop-ups for this site, open the app in a new tab, or sign in with your email and password.'
        : 'Your browser blocked the Google sign-in pop-up. Please allow pop-ups for this site and try again.';

    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Google sign-in window was closed before completing. Please click "Sign in with Google" to try again.';

    case 'auth/unauthorized-domain':
      return hostname
        ? `Google Sign-In is not yet authorized for "${hostname}". Add "${hostname}" under Firebase Console → Authentication → Settings → Authorized domains, or sign in with email & password.`
        : 'This website domain is not yet authorized for Google Sign-In in Firebase Authentication settings. Add the domain under Authorized domains in Firebase Console, or sign in with email & password.';

    case 'auth/operation-not-allowed':
      return 'Google Sign-In is currently disabled in Firebase Authentication. Enable the Google provider in Firebase Console or use email & password.';

    case 'auth/network-request-failed':
      return 'Network error while connecting to Google Sign-In. Please check your internet connection and try again.';

    case 'auth/account-exists-with-different-credential':
      return 'An account already exists with this email using another sign-in method. Please sign in with your original method.';

    case 'auth/web-storage-unsupported':
    case 'auth/missing-initial-state':
      return 'Third-party cookies or browser storage are blocked in this window. Please enable cookies, exit private mode, or open the site in a new tab.';

    case 'auth/too-many-requests':
      return 'Too many sign-in attempts in a short time. Please wait a moment and try again.';

    case 'auth/user-disabled':
      return 'This Google account has been disabled for this application. Please contact contact@raasastays.com.';

    case 'auth/internal-error':
      return 'Google Sign-In encountered a temporary issue. Please refresh the page or try signing in with email and password.';

    default:
      return sanitizeUiAuthError(error);
  }
}

export function sanitizeUiAuthError(error: unknown): string {
  const raw = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  const trimmed = raw.trim();

  if (!trimmed) {
    return 'Google Sign-In did not complete. Please try again.';
  }

  // Never leak raw FirestoreErrorInfo JSON blobs or Firebase internal stack strings to end users
  if (trimmed.startsWith('{') && trimmed.includes('"operationType"')) {
    return 'Signed in with Google, but profile sync could not complete right now. Please try again.';
  }

  if (/^Firebase:\s*Error\s*\(/i.test(trimmed)) {
    return 'Google Sign-In could not be completed. Please try again or use email & password.';
  }

  return trimmed;
}

/**
 * Deduplicates concurrent async operations keyed by an identifier (e.g. Firebase UID)
 * so overlapping auth listeners and click handlers never race duplicate Firestore writes.
 */
export function createKeyedSingleFlight<T>() {
  const inFlight = new Map<string, Promise<T>>();

  return function run(key: string, task: () => Promise<T>): Promise<T> {
    const existing = inFlight.get(key);
    if (existing) {
      return existing;
    }

    const promise = Promise.resolve()
      .then(task)
      .finally(() => {
        if (inFlight.get(key) === promise) {
          inFlight.delete(key);
        }
      });

    inFlight.set(key, promise);
    return promise;
  };
}
