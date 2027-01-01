import test from 'node:test';
import assert from 'node:assert/strict';
import { bytesEqual, mapMegaErrorBn } from './megaBrowserClient.ts';
import { STORAGE_PROVIDERS } from './storageHubHelpers.ts';

test('bytesEqual verifies exact downloaded round-trip content', () => {
  assert.equal(bytesEqual(new Uint8Array([1, 2, 3]), new Uint8Array([1, 2, 3])), true);
  assert.equal(bytesEqual(new Uint8Array([1, 2, 3]), new Uint8Array([1, 2, 4])), false);
  assert.equal(bytesEqual(new Uint8Array([1, 2]), new Uint8Array([1, 2, 3])), false);
});

test('mapMegaErrorBn maps auth, 2FA, CORS, quota, and rate-limit errors cleanly in Bengali', () => {
  assert.match(mapMegaErrorBn(new Error('ENOENT: bad login')), /ইমেইল বা পাসওয়ার্ড/);
  assert.match(mapMegaErrorBn(new Error('EMFAREQUIRED')), /2FA/);
  assert.match(mapMegaErrorBn(new TypeError('Failed to fetch (CORS)')), /সেভড লিংক/);
  assert.match(mapMegaErrorBn(new Error('EOVERQUOTA')), /পূর্ণ/);
  assert.match(mapMegaErrorBn(new Error('EAGAIN rate limit')), /সীমিত/);
});

test('Proton Drive stays strictly link-only with no S3 or fake API flag', () => {
  const proton = STORAGE_PROVIDERS.find((p) => p.id === 'proton_drive');
  assert.ok(proton);
  assert.equal(proton.s3Compatible, false);
  assert.match(proton.label, /শুধু লিংক/);
  assert.match(proton.description, /লিংক/);
});

test('megajs module loads and exposes Storage constructor for experimental browser use', async () => {
  const mega = (await import('megajs')) as unknown as { Storage?: unknown };
  assert.equal(typeof mega.Storage, 'function');
});
