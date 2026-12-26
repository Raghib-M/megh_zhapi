import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeS3Key, getMissingB2Vars, parseB2Endpoint, readB2Config } from '../../shared/b2Storage';
import {
  classifyExt,
  hashPinWeb,
  safeFileName,
  signTokenWeb,
  timingSafeEqualPin,
  verifyPinWeb,
  verifyTokenWeb,
} from '../../shared/vaultCore';

test('parseB2Endpoint normalizes URLs and extracts Backblaze region', () => {
  assert.deepEqual(parseB2Endpoint('https://s3.us-west-004.backblazeb2.com/'), {
    host: 's3.us-west-004.backblazeb2.com',
    region: 'us-west-004',
  });
  assert.deepEqual(parseB2Endpoint('s3.eu-central-003.backblazeb2.com'), {
    host: 's3.eu-central-003.backblazeb2.com',
    region: 'eu-central-003',
  });
  assert.equal(readB2Config({ B2_KEY_ID: 'only-one' }), null);
  assert.deepEqual(getMissingB2Vars({ B2_KEY_ID: 'only-one' }), [
    'B2_APPLICATION_KEY',
    'B2_BUCKET_NAME',
    'B2_ENDPOINT',
  ]);
  const quotedCfg = readB2Config({
    B2_KEY_ID: '"k1"',
    B2_APPLICATION_KEY: "'s1'",
    B2_BUCKET_NAME: 'my-vault',
    B2_ENDPOINT: 's3.us-west-004.backblazeb2.com',
  });
  assert.equal(quotedCfg?.keyId, 'k1');
  assert.equal(quotedCfg?.applicationKey, 's1');
  assert.deepEqual(
    getMissingB2Vars({
      B2_KEY_ID: 'k1',
      B2_APPLICATION_KEY: 's1',
      B2_BUCKET_NAME: 'my-vault',
      B2_ENDPOINT: 's3.us-west-004.backblazeb2.com',
    }),
    []
  );
});

test('encodeS3Key encodes Bengali filenames and spaces while keeping slashes', () => {
  const encoded = encodeS3Key('files/fil_123/আমার ছবি (1).jpg');
  assert.ok(encoded.startsWith('files/fil_123/'));
  assert.ok(!encoded.includes(' '));
  assert.ok(!encoded.includes('('));
  assert.equal(safeFileName('../../etc/passwd'), '._._etc_passwd');
  assert.equal(classifyExt('image/png', 'png'), 'image');
});

test('Web Crypto PBKDF2 PIN hashing, fast compare, and HMAC token verification work', async () => {
  assert.equal(await timingSafeEqualPin('1234', '1234'), true);
  assert.equal(await timingSafeEqualPin('1234', '9999'), false);

  const hash = await hashPinWeb('1234');
  assert.ok(hash.startsWith('pbkdf2$25000$'));
  assert.equal(await verifyPinWeb('1234', hash), true);
  assert.equal(await verifyPinWeb('9999', hash), false);

  const secret = 'test-signing-secret-0123456789abcdef';
  const token = await signTokenWeb(
    { sub: 'owner', devId: 'dev_1', exp: Date.now() + 60_000, nonce: 'n1' },
    secret
  );
  const valid = await verifyTokenWeb(token, secret);
  assert.equal(valid?.sub, 'owner');
  assert.equal(await verifyTokenWeb(token, 'wrong-secret'), null);
  assert.equal(await verifyTokenWeb(`${token}x`, secret), null);
});
