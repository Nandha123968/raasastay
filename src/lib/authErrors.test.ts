import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  createKeyedSingleFlight,
  formatFirebaseAuthError,
  isBootstrapAdminEmail,
  isPopupBlockedError,
  sanitizeUiAuthError,
} from './authErrors';

test('formatFirebaseAuthError maps popup-blocked differently in iframe vs top window', () => {
  const err = { code: 'auth/popup-blocked', message: 'Firebase: Error (auth/popup-blocked).' };
  assert.equal(isPopupBlockedError(err), true);

  const iframeMsg = formatFirebaseAuthError(err, { inIframe: true });
  assert.match(iframeMsg, /new tab/i);
  assert.match(iframeMsg, /pop-up/i);

  const topMsg = formatFirebaseAuthError(err, { inIframe: false });
  assert.match(topMsg, /allow pop-ups/i);
});

test('formatFirebaseAuthError includes exact hostname for unauthorized-domain', () => {
  const err = {
    code: 'auth/unauthorized-domain',
    message: 'Firebase: Error (auth/unauthorized-domain).',
  };
  const msg = formatFirebaseAuthError(err, { hostname: 'raasastays.netlify.app' });
  assert.match(msg, /raasastays\.netlify\.app/);
  assert.match(msg, /Authorized domains/i);
});

test('formatFirebaseAuthError parses auth code from Error.message when code prop is absent', () => {
  const err = new Error('Firebase: Error (auth/popup-closed-by-user).');
  const msg = formatFirebaseAuthError(err);
  assert.match(msg, /closed before completing/i);
});

test('sanitizeUiAuthError masks raw FirestoreErrorInfo JSON blobs and raw Firebase strings', () => {
  const jsonErr = new Error(
    JSON.stringify({
      error: 'Missing or insufficient permissions.',
      operationType: 'write',
      path: 'users/abc123',
      authInfo: { userId: 'abc123' },
    })
  );
  const sanitized = sanitizeUiAuthError(jsonErr);
  assert.equal(sanitized.startsWith('{'), false);
  assert.match(sanitized, /profile sync/i);

  const rawFirebase = new Error('Firebase: Error (auth/unknown-code).');
  assert.doesNotMatch(sanitizeUiAuthError(rawFirebase), /^Firebase:/);
});

test('isBootstrapAdminEmail validates verified bootstrap admin email case-insensitively', () => {
  assert.equal(isBootstrapAdminEmail(BOOTSTRAP_ADMIN_EMAIL.toUpperCase(), true), true);
  assert.equal(isBootstrapAdminEmail(BOOTSTRAP_ADMIN_EMAIL, false), false);
  assert.equal(isBootstrapAdminEmail('guest@example.com', true), false);
  assert.equal(isBootstrapAdminEmail(null, true), false);
});

test('createKeyedSingleFlight deduplicates concurrent calls per key and clears after completion', async () => {
  const run = createKeyedSingleFlight<number>();
  let executions = 0;

  const task = async () => {
    const runId = ++executions;
    await new Promise((resolve) => setTimeout(resolve, 15));
    return runId;
  };

  const [a, b, c] = await Promise.all([
    run('uid-1', task),
    run('uid-1', task),
    run('uid-2', task),
  ]);

  assert.equal(a, b);
  assert.equal(executions, 2);
  assert.notEqual(a, c);

  // Subsequent call after settlement executes fresh
  const d = await run('uid-1', task);
  assert.equal(d, 3);
  assert.equal(executions, 3);
});
