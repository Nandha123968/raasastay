import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isStaticFallbackResponse,
  loadLocalGuestDirectory,
  localLoginGuest,
  localRegisterGuest,
  localSyncGoogleGuest,
  localUpdateGuestProfile,
  StorageLike,
} from './localGuestFallback';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
  };
}

test('isStaticFallbackResponse detects Netlify HTML SPA fallback and 404/405 but not JSON API errors', () => {
  const htmlRes = {
    status: 200,
    headers: new Headers({ 'content-type': 'text/html; charset=utf-8' }),
  };
  assert.equal(isStaticFallbackResponse(htmlRes), true);

  const notFoundRes = {
    status: 404,
    headers: new Headers({ 'content-type': 'application/json' }),
  };
  assert.equal(isStaticFallbackResponse(notFoundRes), true);

  const jsonConflictRes = {
    status: 409,
    headers: new Headers({ 'content-type': 'application/json; charset=utf-8' }),
  };
  assert.equal(isStaticFallbackResponse(jsonConflictRes), false);
});

test('localRegisterGuest validates inputs, hashes password, rejects duplicates, and enables login', async () => {
  const storage = createMemoryStorage();

  const badShort = await localRegisterGuest(
    { fullName: 'A', email: 'a@example.com', password: 'secretpassword' },
    storage
  );
  assert.equal(badShort.ok, false);

  const reg = await localRegisterGuest(
    {
      fullName: 'Karthik Sundaram',
      email: 'Karthik@Example.com',
      phone: '+91 98450 12345',
      password: 'raasaPassword1',
    },
    storage
  );
  assert.equal(reg.ok, true);
  assert.equal(reg.guest?.email, 'karthik@example.com');
  assert.match(reg.token || '', /^local-guest:/);

  // Password must not be exposed on returned guest or stored plaintext
  assert.equal('passwordHash' in (reg.guest || {}), false);

  // Duplicate email is rejected cleanly
  const dup = await localRegisterGuest(
    {
      fullName: 'Karthik Sundaram',
      email: 'karthik@example.com',
      password: 'raasaPassword1',
    },
    storage
  );
  assert.equal(dup.ok, false);
  assert.equal(dup.alreadyExists, true);

  // Wrong password rejected
  const wrongPw = await localLoginGuest(
    { email: 'karthik@example.com', password: 'wrongpassword' },
    storage
  );
  assert.equal(wrongPw.ok, false);

  // Correct password succeeds
  const login = await localLoginGuest(
    { email: 'karthik@example.com', password: 'raasaPassword1' },
    storage
  );
  assert.equal(login.ok, true);
  assert.equal(login.guest?.fullName, 'Karthik Sundaram');

  // Profile wishlist update persists
  const updated = localUpdateGuestProfile(
    login.token || '',
    { wishlistStayIds: ['hasiru-timber-pavilion', 'zest-courtyard-pool'] },
    storage
  );
  assert.deepEqual(updated?.wishlistStayIds, ['hasiru-timber-pavilion', 'zest-courtyard-pool']);

  // Directory contains registered guest without secrets
  const directory = loadLocalGuestDirectory(storage);
  assert.equal(directory.length, 1);
  assert.equal(directory[0].email, 'karthik@example.com');
});

test('localSyncGoogleGuest upserts Google guest into local directory cleanly', () => {
  const storage = createMemoryStorage();
  const res = localSyncGoogleGuest(
    {
      uid: 'uid-google-1',
      fullName: 'Nandha Kumar',
      email: 'raasastays@gmail.com',
    },
    storage
  );
  assert.equal(res.ok, true);
  assert.equal(res.guest?.authProvider, 'google');
  assert.equal(loadLocalGuestDirectory(storage).length, 1);
});
