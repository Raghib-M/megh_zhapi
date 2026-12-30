import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  b2PresignPartUpload,
  buildB2CorsRules,
  type B2Config,
} from '../../shared/b2Storage';
import {
  buildZipArchive,
  computeCrc32,
  deduplicateZipEntryName,
} from './zipBuilder';
import { parseRelativeFolderPath } from './shareTarget';

describe('Phase 5 helpers', () => {
  it('generates SigV4 presigned B2 part URL without leaking secret key', async () => {
    const cfg: B2Config = {
      keyId: '004publicKeyId123',
      applicationKey: 'K004superSecretDoNotLeak',
      bucket: 'my-vault-bucket',
      host: 's3.us-west-004.backblazeb2.com',
      region: 'us-west-004',
    };
    const fixedNow = new Date('2026-12-30T08:00:00.000Z');
    const url = await b2PresignPartUpload(
      cfg,
      'vault/files/fil_123/rain.mp4',
      'up_abc_999',
      2,
      900,
      fixedNow
    );
    assert.ok(url.startsWith('https://s3.us-west-004.backblazeb2.com/my-vault-bucket/vault/files/fil_123/rain.mp4?'));
    assert.ok(url.includes('X-Amz-Algorithm=AWS4-HMAC-SHA256'));
    assert.ok(url.includes('partNumber=2'));
    assert.ok(url.includes('uploadId=up_abc_999'));
    assert.ok(url.includes('X-Amz-Expires=900'));
    assert.ok(url.includes('X-Amz-Signature='));
    assert.ok(!url.includes(cfg.applicationKey), 'Secret applicationKey must never appear in presigned URL');
  });

  it('builds valid S3-compatible B2 CORS rules with ETag exposed', () => {
    const rules = buildB2CorsRules(['https://megh-zhapi.pages.dev/', 'http://localhost:3000', 'javascript:alert(1)']);
    assert.equal(rules.length, 1);
    const origins = rules[0].allowedOrigins as string[];
    assert.deepEqual(origins, ['https://megh-zhapi.pages.dev', 'http://localhost:3000']);
    assert.ok((rules[0].exposeHeaders as string[]).includes('ETag'));
    assert.ok((rules[0].allowedOperations as string[]).includes('s3_put'));
  });

  it('builds a valid UTF-8 ZIP archive preserving Bengali filenames and CRC32', () => {
    const encoder = new TextEncoder();
    const content = encoder.encode('বর্ষার গান — মেঘঝাঁপি');
    const zip = buildZipArchive([
      { name: 'বর্ষার_কবিতা.txt', data: content, lastModified: new Date('2026-07-10T10:00:00Z') },
    ]);
    const dv = new DataView(zip.buffer);
    assert.equal(dv.getUint32(0, true), 0x04034b50); // Local header signature
    assert.equal(dv.getUint16(6, true), 0x0800); // UTF-8 flag
    assert.equal(dv.getUint32(14, true), computeCrc32(content));
    assert.equal(dv.getUint32(18, true), content.byteLength);
    // EOCD at end (22 bytes)
    assert.equal(dv.getUint32(zip.byteLength - 22, true), 0x06054b50);
    assert.equal(dv.getUint16(zip.byteLength - 12, true), 1); // 1 entry
  });

  it('deduplicates colliding ZIP filenames cleanly', () => {
    const used = new Set<string>();
    assert.equal(deduplicateZipEntryName('ছবি/বৃষ্টি.png', used), 'ছবি/বৃষ্টি.png');
    assert.equal(deduplicateZipEntryName('ছবি/বৃষ্টি.png', used), 'ছবি/বৃষ্টি (1).png');
    assert.equal(deduplicateZipEntryName('../hack.txt', used), 'hack.txt');
  });

  it('parses relative folder upload paths safely', () => {
    assert.deepEqual(parseRelativeFolderPath('ভ্রমণ/কক্সবাজার/সকাল.jpg'), ['ভ্রমণ', 'কক্সবাজার']);
    assert.deepEqual(parseRelativeFolderPath('single.png'), []);
    assert.deepEqual(parseRelativeFolderPath(''), []);
  });
});
