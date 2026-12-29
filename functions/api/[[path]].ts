/**
 * Cloudflare Pages Function handling all /api/* routes on the free Edge runtime.
 * Stores vault metadata in Backblaze B2 (_meghjhanpi/vault-db.json) and real
 * uploaded files in Backblaze B2 (files/<id>/<safeName>) via AWS SigV4.
 */

import {
  b2DeleteObject,
  b2GetObject,
  b2PutObject,
  b2ReadJson,
  b2WriteJson,
  getMissingB2Vars,
  readB2Config,
  type B2Config,
  type EnvLike,
} from '../../shared/b2Storage';
import {
  ACTIVE_UNSAFE_EXTENSIONS,
  ALLOWED_FOLDER_COLORS,
  ALLOWED_FOLDER_ICONS,
  ALLOWED_NOTE_COLORS,
  ALLOWED_POOL_PROVIDERS,
  ALLOWED_ROUTING_RULES,
  appendActivityToDb,
  B2_DB_KEY,
  B2_FILES_PREFIX,
  classifyExt,
  computeSha256Hex,
  DEFAULT_QUOTA_BYTES,
  deriveSigningSecretHex,
  detectConfiguredEnvPools,
  generateId,
  getExt,
  hashPinWeb,
  MAX_PIN_FAILS,
  MAX_UPLOAD_BYTES_EDGE,
  normalizeVaultDb,
  PIN_LOCK_DURATION_MS,
  randomHex,
  safeFileName,
  sanitizeExternalUrl,
  sanitizeId,
  SESSION_TTL_MS,
  signTokenWeb,
  STARTER_FOLDER_DEFS,
  timingSafeEqualPin,
  verifyPinWeb,
  verifyTokenWeb,
  type StoredFileItem,
  type StoredFolder,
  type StoredQuickNote,
  type StoredStoragePool,
  type TokenPayload,
  type VaultDb,
} from '../../shared/vaultCore';

interface PagesContext {
  request: Request;
  env: EnvLike;
  params: { path?: string | string[] };
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

function getQuotaBytes(env: EnvLike): number {
  const n = Number(env.STORAGE_QUOTA_BYTES);
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_QUOTA_BYTES;
}

async function loadVaultDb(b2: B2Config, quotaBytes: number): Promise<VaultDb> {
  const raw = await b2ReadJson<Partial<VaultDb>>(b2, B2_DB_KEY);
  return normalizeVaultDb(raw, quotaBytes);
}

async function saveVaultDb(b2: B2Config, db: VaultDb): Promise<void> {
  await b2WriteJson(b2, B2_DB_KEY, db);
}

function getBearerToken(request: Request): string | null {
  const auth = request.headers.get('authorization') || '';
  if (!auth.startsWith('Bearer ')) return null;
  const token = auth.slice(7).trim();
  return token || null;
}

async function requireAuth(
  request: Request,
  secret: string,
  db: VaultDb
): Promise<{ session: TokenPayload; token: string } | Response> {
  const token = getBearerToken(request);
  if (!token) {
    return jsonResponse({ error: 'লগইন সেশন পাওয়া যায়নি। আবার সিকিউরিটি পিন দিয়ে প্রবেশ করুন।' }, 401);
  }
  const session = await verifyTokenWeb(token, secret, db);
  if (!session) {
    return jsonResponse({ error: 'সেশনের মেয়াদ শেষ হয়েছে। অনুগ্রহ করে আবার লগইন করুন।' }, 401);
  }
  return { session, token };
}

async function readJsonBody<T = Record<string, unknown>>(request: Request): Promise<T | null> {
  try {
    return (await request.json()) as T;
  } catch {
    return null;
  }
}

async function verifyCandidatePin(candidate: string, db: VaultDb): Promise<boolean> {
  if (db.pinHash) {
    return verifyPinWeb(candidate, db.pinHash);
  }
  return timingSafeEqualPin(candidate, '8815');
}

export async function onRequest(context: PagesContext): Promise<Response> {
  const { request, env } = context;
  const url = new URL(request.url);
  const method = request.method.toUpperCase();
  if (method === 'OPTIONS') {
    return new Response(null, { status: 204 });
  }
  const segments = Array.isArray(context.params.path)
    ? context.params.path
    : typeof context.params.path === 'string' && context.params.path
    ? context.params.path.split('/')
    : [];
  const apiPath = `/${segments.join('/')}`;
  const quotaBytes = getQuotaBytes(env);
  const b2 = readB2Config(env);
  const aiAvailable = Boolean(env.GEMINI_API_KEY && env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY');

  // Public health & config endpoints (work even before B2 keys are configured)
  if (method === 'GET' && apiPath === '/health') {
    return jsonResponse({ ok: true, service: 'meghjhanpi', runtime: 'cloudflare-pages' });
  }

  const pinLockEnabled = env.PIN_LOCK_ENABLED === 'true';

  if (method === 'GET' && apiPath === '/config/public') {
    const missingB2Vars = b2 ? [] : getMissingB2Vars(env);
    return jsonResponse({
      defaultQuotaBytes: quotaBytes,
      aiSearchAvailable: aiAvailable,
      authMode: pinLockEnabled ? 'pin' : 'open',
      pinLockEnabled,
      storageBackend: b2 ? 'b2' : 'unconfigured',
      ...(missingB2Vars.length > 0 ? { missingB2Vars } : {}),
    });
  }

  if (!b2) {
    const missingVars = getMissingB2Vars(env);
    const errorMsg =
      missingVars.length === 4
        ? 'Cloudflare-এর এই Deployment-এ ৪টি Backblaze B2 ভ্যারিয়েবল (B2_KEY_ID, B2_APPLICATION_KEY, B2_BUCKET_NAME, B2_ENDPOINT) আসেনি। Settings-এ Save করার পর Deployments → Retry deployment দিন এবং Production সিলেক্ট করা আছে কি না দেখুন।'
        : missingVars.length > 0
        ? `নিচের Backblaze B2 ভ্যারিয়েবলগুলো পাওয়া যায়নি বা বানান ভুল আছে: ${missingVars.join(', ')}। নাম ঠিক করে Save ও Retry deployment দিন।`
        : 'B2_ENDPOINT সঠিক নয় (উদাহরণ: s3.us-west-004.backblazeb2.com)।';
    return jsonResponse({ error: errorMsg, missingB2Vars: missingVars }, 503);
  }

  const signingSecret = await deriveSigningSecretHex(env);

  try {
    // ============================================================
    // Authentication Routes
    // ============================================================
    if (method === 'POST' && apiPath === '/auth/auto-session') {
      if (pinLockEnabled) {
        return jsonResponse({ error: 'পিন লক চালু আছে। অনুগ্রহ করে সিকিউরিটি পিন দিয়ে প্রবেশ করুন।' }, 403);
      }

      const body = await readJsonBody<{
        deviceLabel?: unknown;
        deviceType?: unknown;
        browser?: unknown;
        os?: unknown;
        deviceId?: unknown;
      }>(request);

      const db = await loadVaultDb(b2, quotaBytes);
      const nowMs = Date.now();
      const nowIso = new Date().toISOString();
      const safeDevId =
        typeof body?.deviceId === 'string' && sanitizeId(body.deviceId) ? body.deviceId : generateId('dev');
      const devType: 'desktop' | 'mobile' | 'tablet' =
        body?.deviceType === 'mobile' || body?.deviceType === 'tablet' ? body.deviceType : 'desktop';
      const existingDev = db.devices.find((d) => d.id === safeDevId);
      if (existingDev) {
        existingDev.deviceLabel = String(body?.deviceLabel || existingDev.deviceLabel).slice(0, 120);
        existingDev.browser = String(body?.browser || existingDev.browser).slice(0, 80);
        existingDev.os = String(body?.os || existingDev.os).slice(0, 80);
        existingDev.revoked = false;
        existingDev.lastSeenAt = nowIso;
      } else {
        db.devices.unshift({
          id: safeDevId,
          ownerId: 'owner',
          deviceLabel: String(body?.deviceLabel || 'ব্যক্তিগত ডিভাইস').slice(0, 120),
          deviceType: devType,
          browser: String(body?.browser || 'Browser').slice(0, 80),
          os: String(body?.os || 'OS').slice(0, 80),
          revoked: false,
          lastSeenAt: nowIso,
          createdAt: nowIso,
        });
        if (db.devices.length > 30) db.devices = db.devices.slice(0, 30);
      }
      await saveVaultDb(b2, db);

      const expiresAt = nowMs + SESSION_TTL_MS;
      const token = await signTokenWeb(
        { sub: 'owner', devId: safeDevId, exp: expiresAt, nonce: randomHex(12) },
        signingSecret
      );
      return jsonResponse({
        token,
        displayName: db.preferences.ownerDisplayName || 'মালিক',
        deviceId: safeDevId,
        expiresAt,
      });
    }

    if (method === 'POST' && apiPath === '/auth/pin-login') {
      const body = await readJsonBody<{
        pin?: unknown;
        deviceLabel?: unknown;
        deviceType?: unknown;
        browser?: unknown;
        os?: unknown;
        deviceId?: unknown;
      }>(request);

      const pin = typeof body?.pin === 'string' ? body.pin.trim() : '';
      if (!/^\d{4,8}$/.test(pin)) {
        return jsonResponse({ error: 'অনুগ্রহ করে ৪ সংখ্যার সঠিক সিকিউরিটি পিন লিখুন।' }, 400);
      }

      const db = await loadVaultDb(b2, quotaBytes);
      const nowMs = Date.now();
      if (db.lockout && db.lockout.lockedUntil > nowMs) {
        const minutesLeft = Math.ceil((db.lockout.lockedUntil - nowMs) / 60_000);
        return jsonResponse(
          { error: `অনেকবার ভুল পিন দেওয়া হয়েছে। অনুগ্রহ করে ${minutesLeft} মিনিট পর আবার চেষ্টা করুন।` },
          429
        );
      }

      const valid = await verifyCandidatePin(pin, db);
      if (!valid) {
        const prevFails = db.lockout && db.lockout.lockedUntil <= nowMs && db.lockout.lockedUntil > 0
          ? 0
          : db.lockout?.fails || 0;
        const fails = prevFails + 1;
        if (fails >= MAX_PIN_FAILS) {
          db.lockout = { fails, lockedUntil: nowMs + PIN_LOCK_DURATION_MS };
          await saveVaultDb(b2, db);
          return jsonResponse(
            { error: 'অনেকবার ভুল পিন দেওয়া হয়েছে। ১৫ মিনিটের জন্য লগইন বন্ধ করা হলো।' },
            401
          );
        }
        db.lockout = { fails, lockedUntil: 0 };
        await saveVaultDb(b2, db);
        return jsonResponse(
          { error: `সিকিউরিটি পিন মেলেনি। আবার চেষ্টা করুন। (বাকি চেষ্টা: ${MAX_PIN_FAILS - fails} বার)` },
          401
        );
      }

      db.lockout = { fails: 0, lockedUntil: 0 };
      const nowIso = new Date().toISOString();
      const safeDevId =
        typeof body?.deviceId === 'string' && sanitizeId(body.deviceId) ? body.deviceId : generateId('dev');
      const devType: 'desktop' | 'mobile' | 'tablet' =
        body?.deviceType === 'mobile' || body?.deviceType === 'tablet' ? body.deviceType : 'desktop';
      const existingDev = db.devices.find((d) => d.id === safeDevId);
      if (existingDev) {
        existingDev.deviceLabel = String(body?.deviceLabel || existingDev.deviceLabel).slice(0, 120);
        existingDev.browser = String(body?.browser || existingDev.browser).slice(0, 80);
        existingDev.os = String(body?.os || existingDev.os).slice(0, 80);
        existingDev.revoked = false;
        existingDev.lastSeenAt = nowIso;
      } else {
        db.devices.unshift({
          id: safeDevId,
          ownerId: 'owner',
          deviceLabel: String(body?.deviceLabel || 'ব্যক্তিগত ডিভাইস').slice(0, 120),
          deviceType: devType,
          browser: String(body?.browser || 'Browser').slice(0, 80),
          os: String(body?.os || 'OS').slice(0, 80),
          revoked: false,
          lastSeenAt: nowIso,
          createdAt: nowIso,
        });
        if (db.devices.length > 30) db.devices = db.devices.slice(0, 30);
      }

      appendActivityToDb(db, {
        action: 'login',
        targetName: 'সিকিউরিটি পিন',
        targetType: 'security',
        details: String(body?.deviceLabel || 'পিন লগইন'),
      });
      await saveVaultDb(b2, db);

      const expiresAt = nowMs + SESSION_TTL_MS;
      const token = await signTokenWeb(
        { sub: 'owner', devId: safeDevId, exp: expiresAt, nonce: randomHex(12) },
        signingSecret
      );
      return jsonResponse({
        token,
        displayName: db.preferences.ownerDisplayName || 'মালিক',
        deviceId: safeDevId,
        expiresAt,
      });
    }

    // Load DB for all authenticated routes
    const db = await loadVaultDb(b2, quotaBytes);
    const authResult = await requireAuth(request, signingSecret, db);
    if (authResult instanceof Response) return authResult;
    const { session } = authResult;

    if (method === 'POST' && apiPath === '/auth/logout') {
      db.revokedNonces = [...(db.revokedNonces || []).slice(-99), session.nonce];
      await saveVaultDb(b2, db);
      return jsonResponse({ ok: true });
    }

    if (method === 'POST' && apiPath === '/auth/change-pin') {
      const body = await readJsonBody<{ currentPin?: unknown; newPin?: unknown }>(request);
      if (typeof body?.currentPin !== 'string' || typeof body?.newPin !== 'string') {
        return jsonResponse({ error: 'বর্তমান এবং নতুন পিন লিখুন।' }, 400);
      }
      if (!/^\d{4}$/.test(body.newPin.trim())) {
        return jsonResponse({ error: 'নতুন সিকিউরিটি পিন অবশ্যই ৪ সংখ্যার হতে হবে।' }, 400);
      }
      if (!(await verifyCandidatePin(body.currentPin.trim(), db))) {
        return jsonResponse({ error: 'বর্তমান সিকিউরিটি পিনটি সঠিক নয়।' }, 401);
      }
      db.pinHash = await hashPinWeb(body.newPin.trim());
      appendActivityToDb(db, {
        action: 'pin_change',
        targetName: 'সিকিউরিটি পিন',
        targetType: 'security',
        details: 'নতুন ৪ সংখ্যার পিন সংরক্ষিত হয়েছে',
      });
      await saveVaultDb(b2, db);
      return jsonResponse({ ok: true });
    }

    // ============================================================
    // Vault State
    // ============================================================
    if (method === 'GET' && apiPath === '/vault/state') {
      return jsonResponse({
        folders: db.folders,
        files: db.files,
        notes: db.notes,
        activities: db.activities,
        devices: db.devices,
        preferences: db.preferences,
      });
    }

    // ============================================================
    // Folders CRUD
    // ============================================================
    if (method === 'POST' && apiPath === '/vault/folders/starter') {
      const now = new Date().toISOString();
      const created: StoredFolder[] = [];
      for (const def of STARTER_FOLDER_DEFS) {
        if (db.folders.some((f) => !f.trashed && f.name === def.name)) continue;
        const fld: StoredFolder = {
          id: generateId('fld'),
          ownerId: 'owner',
          name: def.name,
          description: def.description,
          color: def.color,
          icon: def.icon,
          parentId: '',
          starred: false,
          trashed: false,
          createdAt: now,
          updatedAt: now,
        };
        db.folders.push(fld);
        created.push(fld);
      }
      if (created.length > 0) {
        appendActivityToDb(db, {
          action: 'folder_create',
          targetName: `${created.length} টি প্রাথমিক খোপ`,
          targetType: 'folder',
          details: created.map((c) => c.name).join(', '),
        });
        await saveVaultDb(b2, db);
      }
      return jsonResponse({ created });
    }

    if (method === 'POST' && apiPath === '/vault/folders') {
      const body = await readJsonBody(request);
      const cleanName = typeof body?.name === 'string' ? body.name.trim().slice(0, 120) : '';
      if (!cleanName) return jsonResponse({ error: 'খোপের একটি নাম লিখুন।' }, 400);
      const now = new Date().toISOString();
      const folder: StoredFolder = {
        id: generateId('fld'),
        ownerId: 'owner',
        name: cleanName,
        description: typeof body?.description === 'string' ? body.description.trim().slice(0, 400) || undefined : undefined,
        color: typeof body?.color === 'string' && ALLOWED_FOLDER_COLORS.includes(body.color) ? body.color : 'indigo',
        icon: typeof body?.icon === 'string' && ALLOWED_FOLDER_ICONS.includes(body.icon) ? body.icon : 'folder',
        parentId: typeof body?.parentId === 'string' ? body.parentId.slice(0, 128) : '',
        starred: false,
        trashed: false,
        createdAt: now,
        updatedAt: now,
      };
      db.folders.push(folder);
      appendActivityToDb(db, { action: 'folder_create', targetName: folder.name, targetId: folder.id, targetType: 'folder' });
      await saveVaultDb(b2, db);
      return jsonResponse({ folder }, 201);
    }

    const folderMatch = apiPath.match(/^\/vault\/folders\/([^/]+)$/);
    if (folderMatch) {
      const id = sanitizeId(decodeURIComponent(folderMatch[1]));
      if (method === 'PATCH') {
        const folder = id ? db.folders.find((f) => f.id === id) : undefined;
        if (!folder) return jsonResponse({ error: 'খোপটি পাওয়া যায়নি।' }, 404);
        const patch = (await readJsonBody(request)) || {};
        const oldName = folder.name;
        if (typeof patch.name === 'string' && patch.name.trim()) folder.name = patch.name.trim().slice(0, 120);
        if (typeof patch.description === 'string') folder.description = patch.description.trim().slice(0, 400);
        if (typeof patch.color === 'string' && ALLOWED_FOLDER_COLORS.includes(patch.color)) folder.color = patch.color;
        if (typeof patch.icon === 'string' && ALLOWED_FOLDER_ICONS.includes(patch.icon)) folder.icon = patch.icon;
        if (typeof patch.parentId === 'string') folder.parentId = patch.parentId.slice(0, 128);
        if (typeof patch.starred === 'boolean') folder.starred = patch.starred;
        if (typeof patch.trashed === 'boolean') folder.trashed = patch.trashed;
        folder.updatedAt = new Date().toISOString();

        if (typeof patch.name === 'string' && folder.name !== oldName) {
          appendActivityToDb(db, { action: 'folder_rename', targetName: folder.name, targetId: folder.id, targetType: 'folder', details: `${oldName} থেকে পরিবর্তন` });
        } else if (typeof patch.starred === 'boolean') {
          appendActivityToDb(db, { action: patch.starred ? 'star' : 'unstar', targetName: folder.name, targetId: folder.id, targetType: 'folder' });
        } else if (typeof patch.trashed === 'boolean') {
          appendActivityToDb(db, { action: patch.trashed ? 'delete' : 'restore', targetName: folder.name, targetId: folder.id, targetType: 'folder' });
        }
        await saveVaultDb(b2, db);
        return jsonResponse({ folder });
      }
      if (method === 'DELETE') {
        const idx = id ? db.folders.findIndex((f) => f.id === id) : -1;
        if (idx === -1) return jsonResponse({ error: 'খোপটি পাওয়া যায়নি।' }, 404);
        const [removed] = db.folders.splice(idx, 1);
        for (const file of db.files) {
          if (file.folderId === removed.id) file.folderId = '';
        }
        appendActivityToDb(db, { action: 'folder_delete', targetName: removed.name, targetId: removed.id, targetType: 'folder' });
        await saveVaultDb(b2, db);
        return jsonResponse({ ok: true });
      }
    }

    // ============================================================
    // Files Upload / Inline Text / Content / CRUD
    // ============================================================
    if (method === 'POST' && apiPath === '/vault/files/upload') {
      const contentLen = Number(request.headers.get('content-length') || 0);
      if (contentLen > MAX_UPLOAD_BYTES_EDGE) {
        return jsonResponse({ error: 'ফাইলের আকার ৯০ এমবি সীমা অতিক্রম করেছে।' }, 413);
      }
      const bytes = new Uint8Array(await request.arrayBuffer());
      if (bytes.byteLength === 0) {
        return jsonResponse({ error: 'ফাঁকা ফাইল আপলোড করা যাবে না।' }, 400);
      }
      if (bytes.byteLength > MAX_UPLOAD_BYTES_EDGE) {
        return jsonResponse({ error: 'ফাইলের আকার ৯০ এমবি সীমা অতিক্রম করেছে।' }, 413);
      }

      const rawName = decodeURIComponent(request.headers.get('x-file-name') || 'file');
      const rawOriginal = decodeURIComponent(request.headers.get('x-original-name') || rawName);
      const folderId = (request.headers.get('x-folder-id') || '').slice(0, 128);
      const mimeType = (request.headers.get('x-mime-type') || 'application/octet-stream').slice(0, 128);
      const widthHdr = Number(request.headers.get('x-image-width') || 0);
      const heightHdr = Number(request.headers.get('x-image-height') || 0);

      const fileId = generateId('fil');
      const safeDiskName = safeFileName(rawName);
      const storagePath = `${B2_FILES_PREFIX}${fileId}/${safeDiskName}`;

      await b2PutObject(b2, storagePath, bytes, mimeType);
      const checksum = await computeSha256Hex(bytes);
      const extension = getExt(rawName);
      const now = new Date().toISOString();

      const item: StoredFileItem = {
        id: fileId,
        ownerId: 'owner',
        name: rawName.trim().slice(0, 255) || safeDiskName,
        originalName: rawOriginal.trim().slice(0, 255) || safeDiskName,
        storagePath,
        mimeType,
        extension,
        category: classifyExt(mimeType, extension),
        size: bytes.byteLength,
        folderId: folderId && db.folders.some((f) => f.id === folderId) ? folderId : '',
        starred: false,
        trashed: false,
        tags: [],
        checksum,
        width: widthHdr > 0 && widthHdr < 50000 ? Math.round(widthHdr) : undefined,
        height: heightHdr > 0 && heightHdr < 50000 ? Math.round(heightHdr) : undefined,
        createdAt: now,
        updatedAt: now,
        trashedAt: null,
      };
      db.files.unshift(item);
      appendActivityToDb(db, { action: 'upload', targetName: item.name, targetId: item.id, targetType: 'file' });
      await saveVaultDb(b2, db);
      return jsonResponse({ file: item }, 201);
    }

    if (method === 'POST' && apiPath === '/vault/files/text') {
      const body = await readJsonBody<{ name?: unknown; content?: unknown; folderId?: unknown }>(request);
      const rawName = typeof body?.name === 'string' ? body.name.trim().slice(0, 200) : '';
      const rawContent = typeof body?.content === 'string' ? body.content : '';
      if (!rawName) return jsonResponse({ error: 'ফাইলের একটি নাম দিন।' }, 400);

      const finalName = rawName.includes('.') ? rawName : `${rawName}.txt`;
      const bytes = new TextEncoder().encode(rawContent);
      const fileId = generateId('fil');
      const safeDiskName = safeFileName(finalName);
      const storagePath = `${B2_FILES_PREFIX}${fileId}/${safeDiskName}`;
      const ext = getExt(finalName);
      const mimeType = ext === 'md' ? 'text/markdown' : 'text/plain';

      await b2PutObject(b2, storagePath, bytes, mimeType);
      const now = new Date().toISOString();
      const item: StoredFileItem = {
        id: fileId,
        ownerId: 'owner',
        name: finalName,
        originalName: finalName,
        storagePath,
        mimeType,
        extension: ext,
        category: 'document',
        size: bytes.byteLength,
        folderId: typeof body?.folderId === 'string' && db.folders.some((f) => f.id === body.folderId) ? body.folderId : '',
        starred: false,
        trashed: false,
        tags: ['নোট'],
        checksum: await computeSha256Hex(bytes),
        createdAt: now,
        updatedAt: now,
        trashedAt: null,
      };
      db.files.unshift(item);
      appendActivityToDb(db, { action: 'upload', targetName: item.name, targetId: item.id, targetType: 'file', details: 'নতুন টেক্সট ফাইল তৈরি' });
      await saveVaultDb(b2, db);
      return jsonResponse({ file: item }, 201);
    }

    const fileContentMatch = apiPath.match(/^\/vault\/files\/([^/]+)\/content$/);
    if (fileContentMatch && method === 'GET') {
      const id = sanitizeId(decodeURIComponent(fileContentMatch[1]));
      const file = id ? db.files.find((f) => f.id === id) : undefined;
      if (!file) return jsonResponse({ error: 'ফাইলটি পাওয়া যায়নি।' }, 404);
      const b2Res = await b2GetObject(b2, file.storagePath);
      if (!b2Res.ok) {
        return jsonResponse({ error: 'Backblaze B2-তে ফাইলটি পাওয়া যায়নি।' }, 404);
      }
      const activeUnsafe = ACTIVE_UNSAFE_EXTENSIONS.includes(file.extension.toLowerCase());
      const download = url.searchParams.get('download') === '1';
      return new Response(b2Res.body, {
        status: 200,
        headers: {
          'Content-Type': activeUnsafe ? 'text/plain; charset=utf-8' : file.mimeType || 'application/octet-stream',
          'X-Content-Type-Options': 'nosniff',
          'Content-Disposition': `${activeUnsafe || download ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(file.name)}`,
          'Cache-Control': 'private, max-age=300',
        },
      });
    }

    if (method === 'POST' && apiPath === '/vault/files/bulk-move') {
      const body = await readJsonBody<{ fileIds?: unknown; targetFolderId?: unknown }>(request);
      if (!Array.isArray(body?.fileIds)) return jsonResponse({ error: 'ফাইলের তালিকা সঠিক নয়।' }, 400);
      const dest = typeof body.targetFolderId === 'string' ? body.targetFolderId.slice(0, 128) : '';
      const now = new Date().toISOString();
      let moved = 0;
      for (const rawId of body.fileIds) {
        const file = db.files.find((f) => f.id === rawId);
        if (file) {
          file.folderId = dest;
          file.updatedAt = now;
          moved += 1;
        }
      }
      if (moved > 0) {
        appendActivityToDb(db, { action: 'move', targetName: `${moved} টি ফাইল`, targetType: 'file' });
        await saveVaultDb(b2, db);
      }
      return jsonResponse({ ok: true, moved });
    }

    if (method === 'POST' && apiPath === '/vault/files/bulk-trash') {
      const body = await readJsonBody<{ fileIds?: unknown }>(request);
      if (!Array.isArray(body?.fileIds)) return jsonResponse({ error: 'ফাইলের তালিকা সঠিক নয়।' }, 400);
      const now = new Date().toISOString();
      let count = 0;
      for (const rawId of body.fileIds) {
        const file = db.files.find((f) => f.id === rawId);
        if (file) {
          file.trashed = true;
          file.trashedAt = now;
          file.updatedAt = now;
          count += 1;
        }
      }
      if (count > 0) {
        appendActivityToDb(db, { action: 'delete', targetName: `${count} টি ফাইল`, targetType: 'file' });
        await saveVaultDb(b2, db);
      }
      return jsonResponse({ ok: true, count });
    }

    const fileMatch = apiPath.match(/^\/vault\/files\/([^/]+)$/);
    if (fileMatch) {
      const id = sanitizeId(decodeURIComponent(fileMatch[1]));
      if (method === 'PATCH') {
        const file = id ? db.files.find((f) => f.id === id) : undefined;
        if (!file) return jsonResponse({ error: 'ফাইলটি পাওয়া যায়নি।' }, 404);
        const patch = (await readJsonBody(request)) || {};
        const oldName = file.name;
        if (typeof patch.name === 'string' && patch.name.trim()) file.name = patch.name.trim().slice(0, 255);
        if (typeof patch.folderId === 'string') file.folderId = patch.folderId.slice(0, 128);
        if (typeof patch.starred === 'boolean') file.starred = patch.starred;
        if (typeof patch.trashed === 'boolean') {
          file.trashed = patch.trashed;
          file.trashedAt = patch.trashed ? new Date().toISOString() : null;
        }
        if (Array.isArray(patch.tags)) {
          file.tags = patch.tags
            .slice(0, 12)
            .map((t) => String(t).trim().slice(0, 40))
            .filter(Boolean);
        }
        if (typeof patch.description === 'string') file.description = patch.description.trim().slice(0, 600);
        file.updatedAt = new Date().toISOString();

        if (typeof patch.name === 'string' && file.name !== oldName) {
          appendActivityToDb(db, { action: 'rename', targetName: file.name, targetId: file.id, targetType: 'file', details: `${oldName} থেকে পরিবর্তন` });
        } else if (typeof patch.starred === 'boolean') {
          appendActivityToDb(db, { action: patch.starred ? 'star' : 'unstar', targetName: file.name, targetId: file.id, targetType: 'file' });
        } else if (typeof patch.trashed === 'boolean') {
          appendActivityToDb(db, { action: patch.trashed ? 'delete' : 'restore', targetName: file.name, targetId: file.id, targetType: 'file' });
        }
        await saveVaultDb(b2, db);
        return jsonResponse({ file });
      }
      if (method === 'DELETE') {
        const idx = id ? db.files.findIndex((f) => f.id === id) : -1;
        if (idx === -1) return jsonResponse({ error: 'ফাইলটি পাওয়া যায়নি।' }, 404);
        const [removed] = db.files.splice(idx, 1);
        await b2DeleteObject(b2, removed.storagePath).catch(() => {});
        appendActivityToDb(db, { action: 'permanent_delete', targetName: removed.name, targetId: removed.id, targetType: 'file' });
        await saveVaultDb(b2, db);
        return jsonResponse({ ok: true });
      }
    }

    if (method === 'POST' && apiPath === '/vault/trash/empty') {
      const trashedFiles = db.files.filter((f) => f.trashed);
      const trashedFolders = db.folders.filter((f) => f.trashed);
      await Promise.all(trashedFiles.map((f) => b2DeleteObject(b2, f.storagePath).catch(() => {})));
      db.files = db.files.filter((f) => !f.trashed);
      db.folders = db.folders.filter((f) => !f.trashed);
      appendActivityToDb(db, {
        action: 'permanent_delete',
        targetName: `${trashedFiles.length + trashedFolders.length} টি আইটেম`,
        targetType: 'file',
        details: 'ফেলে রাখা অংশ খালি করা হয়েছে',
      });
      await saveVaultDb(b2, db);
      return jsonResponse({ ok: true });
    }

    // ============================================================
    // Quick Notes CRUD
    // ============================================================
    if (method === 'POST' && apiPath === '/vault/notes') {
      const body = await readJsonBody(request);
      const cleanTitle = typeof body?.title === 'string' ? body.title.trim().slice(0, 140) : '';
      const cleanContent = typeof body?.content === 'string' ? body.content.trim().slice(0, 4000) : '';
      if (!cleanTitle && !cleanContent) {
        return jsonResponse({ error: 'নোটের শিরোনাম বা লেখা লিখুন।' }, 400);
      }
      const now = new Date().toISOString();
      const note: StoredQuickNote = {
        id: generateId('not'),
        ownerId: 'owner',
        title: cleanTitle || 'শিরোনামহীন নোট',
        content: cleanContent,
        color: typeof body?.color === 'string' && ALLOWED_NOTE_COLORS.includes(body.color) ? body.color : 'indigo',
        pinned: Boolean(body?.pinned),
        createdAt: now,
        updatedAt: now,
      };
      db.notes.unshift(note);
      appendActivityToDb(db, { action: 'note_create', targetName: note.title, targetId: note.id, targetType: 'note' });
      await saveVaultDb(b2, db);
      return jsonResponse({ note }, 201);
    }

    const noteMatch = apiPath.match(/^\/vault\/notes\/([^/]+)$/);
    if (noteMatch) {
      const id = sanitizeId(decodeURIComponent(noteMatch[1]));
      if (method === 'PATCH') {
        const note = id ? db.notes.find((n) => n.id === id) : undefined;
        if (!note) return jsonResponse({ error: 'নোটটি পাওয়া যায়নি।' }, 404);
        const patch = (await readJsonBody(request)) || {};
        if (typeof patch.title === 'string') note.title = patch.title.trim().slice(0, 140) || 'শিরোনামহীন নোট';
        if (typeof patch.content === 'string') note.content = patch.content.trim().slice(0, 4000);
        if (typeof patch.color === 'string' && ALLOWED_NOTE_COLORS.includes(patch.color)) note.color = patch.color;
        if (typeof patch.pinned === 'boolean') note.pinned = patch.pinned;
        note.updatedAt = new Date().toISOString();
        appendActivityToDb(db, { action: 'note_update', targetName: note.title, targetId: note.id, targetType: 'note' });
        await saveVaultDb(b2, db);
        return jsonResponse({ note });
      }
      if (method === 'DELETE') {
        const idx = id ? db.notes.findIndex((n) => n.id === id) : -1;
        if (idx === -1) return jsonResponse({ error: 'নোটটি পাওয়া যায়নি।' }, 404);
        const [removed] = db.notes.splice(idx, 1);
        appendActivityToDb(db, { action: 'note_delete', targetName: removed.title, targetId: removed.id, targetType: 'note' });
        await saveVaultDb(b2, db);
        return jsonResponse({ ok: true });
      }
    }

    // ============================================================
    // Activities / Preferences / Devices
    // ============================================================
    if (method === 'DELETE' && apiPath === '/vault/activities') {
      db.activities = [];
      await saveVaultDb(b2, db);
      return jsonResponse({ ok: true });
    }

    if (method === 'PATCH' && apiPath === '/vault/preferences') {
      const patch = (await readJsonBody(request)) || {};
      if (patch.theme === 'dark' || patch.theme === 'light') db.preferences.theme = patch.theme;
      if (patch.defaultView === 'grid' || patch.defaultView === 'list' || patch.defaultView === 'mosaic') {
        db.preferences.defaultView = patch.defaultView;
      }
      if (typeof patch.aiSearchConsent === 'boolean') db.preferences.aiSearchConsent = patch.aiSearchConsent;
      if (patch.autoLockMinutes === 0 || patch.autoLockMinutes === 5 || patch.autoLockMinutes === 15 || patch.autoLockMinutes === 30) {
        db.preferences.autoLockMinutes = patch.autoLockMinutes;
      }
      if (typeof patch.ownerDisplayName === 'string' && patch.ownerDisplayName.trim()) {
        db.preferences.ownerDisplayName = patch.ownerDisplayName.trim().slice(0, 120);
      }
      db.preferences.updatedAt = new Date().toISOString();
      await saveVaultDb(b2, db);
      return jsonResponse({ preferences: db.preferences });
    }

    const deviceRevokeMatch = apiPath.match(/^\/vault\/devices\/([^/]+)\/revoke$/);
    if (deviceRevokeMatch && method === 'POST') {
      const id = sanitizeId(decodeURIComponent(deviceRevokeMatch[1]));
      const dev = id ? db.devices.find((d) => d.id === id) : undefined;
      if (!dev) return jsonResponse({ error: 'ডিভাইসটি পাওয়া যায়নি।' }, 404);
      dev.revoked = true;
      dev.lastSeenAt = new Date().toISOString();
      await saveVaultDb(b2, db);
      return jsonResponse({ ok: true });
    }

    // ============================================================
    // Multi-Storage Pools (no private secrets accepted or returned)
    // ============================================================
    const MAX_POOL_QUOTA = 100 * 1024 * 1024 * 1024 * 1024;
    const MIN_POOL_QUOTA = 1024 * 1024;
    const cleanPrefix = (raw: unknown): string | undefined => {
      if (typeof raw !== 'string') return undefined;
      const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '').slice(0, 24);
      return cleaned || undefined;
    };
    const clampQuota = (raw: unknown, fallback: number): number => {
      const n = Number(raw);
      if (!Number.isFinite(n)) return fallback;
      return Math.max(MIN_POOL_QUOTA, Math.min(MAX_POOL_QUOTA, Math.round(n)));
    };

    if (method === 'GET' && apiPath === '/storage-pools') {
      return jsonResponse({
        pools: Array.isArray(db.storagePools) ? db.storagePools : [],
        envPools: detectConfiguredEnvPools(env as Record<string, string | undefined>),
        primaryPool: {
          provider: 'backblaze_b2',
          configured: true,
          backend: 'b2',
          bucketName: b2.bucket,
          quotaBytes,
        },
      });
    }

    if (method === 'POST' && apiPath === '/storage-pools') {
      const body = (await readJsonBody<Record<string, unknown>>(request)) || {};
      const name = typeof body.name === 'string' ? body.name.trim().slice(0, 100) : '';
      if (!name) return jsonResponse({ error: 'স্টোরেজ পুলের একটি নাম দিন।' }, 400);
      const provider =
        typeof body.provider === 'string' &&
        (ALLOWED_POOL_PROVIDERS as readonly string[]).includes(body.provider)
          ? (body.provider as StoredStoragePool['provider'])
          : null;
      if (!provider) return jsonResponse({ error: 'সঠিক স্টোরেজ প্রোভাইডার নির্বাচন করুন।' }, 400);
      const routingRule =
        typeof body.routingRule === 'string' &&
        (ALLOWED_ROUTING_RULES as readonly string[]).includes(body.routingRule)
          ? (body.routingRule as StoredStoragePool['routingRule'])
          : 'backup';
      const rawUrl = typeof body.externalUrl === 'string' ? body.externalUrl.trim() : '';
      const externalUrl = rawUrl ? sanitizeExternalUrl(rawUrl) : undefined;
      if (rawUrl && !externalUrl) {
        return jsonResponse({ error: 'শুধুমাত্র নিরাপদ http:// বা https:// লিংক দেওয়া যাবে।' }, 400);
      }
      if (!Array.isArray(db.storagePools)) db.storagePools = [];
      if (db.storagePools.length >= 30) {
        return jsonResponse({ error: 'সর্বোচ্চ ৩০টি স্টোরেজ পুল সংরক্ষণ করা যাবে।' }, 400);
      }
      const now = new Date().toISOString();
      const pool: StoredStoragePool = {
        id: generateId('pool'),
        ownerId: 'owner',
        name,
        provider,
        quotaBytes: clampQuota(body.quotaBytes, quotaBytes),
        envPrefix: cleanPrefix(body.envPrefix),
        bucketName: typeof body.bucketName === 'string' ? body.bucketName.trim().slice(0, 100) || undefined : undefined,
        endpointHost: typeof body.endpointHost === 'string' ? body.endpointHost.trim().slice(0, 180) || undefined : undefined,
        externalUrl,
        routingRule,
        notes: typeof body.notes === 'string' ? body.notes.trim().slice(0, 400) || undefined : undefined,
        enabled: body.enabled !== false,
        createdAt: now,
        updatedAt: now,
      };
      db.storagePools.unshift(pool);
      appendActivityToDb(db, {
        action: 'storage_pool_create',
        targetName: pool.name,
        targetId: pool.id,
        targetType: 'security',
      });
      await saveVaultDb(b2, db);
      return jsonResponse({ pool }, 201);
    }

    const poolMatch = apiPath.match(/^\/storage-pools\/([^/]+)$/);
    if (poolMatch) {
      const id = sanitizeId(decodeURIComponent(poolMatch[1]));
      if (!Array.isArray(db.storagePools)) db.storagePools = [];
      if (method === 'PATCH') {
        const pool = id ? db.storagePools.find((p) => p.id === id) : undefined;
        if (!pool) return jsonResponse({ error: 'স্টোরেজ পুলটি পাওয়া যায়নি।' }, 404);
        const patch = (await readJsonBody<Record<string, unknown>>(request)) || {};
        if (typeof patch.name === 'string') {
          const cleanName = patch.name.trim().slice(0, 100);
          if (cleanName) pool.name = cleanName;
        }
        if (
          typeof patch.provider === 'string' &&
          (ALLOWED_POOL_PROVIDERS as readonly string[]).includes(patch.provider)
        ) {
          pool.provider = patch.provider as StoredStoragePool['provider'];
        }
        if (
          typeof patch.routingRule === 'string' &&
          (ALLOWED_ROUTING_RULES as readonly string[]).includes(patch.routingRule)
        ) {
          pool.routingRule = patch.routingRule as StoredStoragePool['routingRule'];
        }
        if (patch.quotaBytes !== undefined) pool.quotaBytes = clampQuota(patch.quotaBytes, pool.quotaBytes);
        if (patch.envPrefix !== undefined) pool.envPrefix = cleanPrefix(patch.envPrefix);
        if (typeof patch.bucketName === 'string') {
          pool.bucketName = patch.bucketName.trim().slice(0, 100) || undefined;
        }
        if (typeof patch.endpointHost === 'string') {
          pool.endpointHost = patch.endpointHost.trim().slice(0, 180) || undefined;
        }
        if (patch.externalUrl !== undefined) {
          const rawUrl = typeof patch.externalUrl === 'string' ? patch.externalUrl.trim() : '';
          if (rawUrl) {
            const safe = sanitizeExternalUrl(rawUrl);
            if (!safe) return jsonResponse({ error: 'শুধুমাত্র নিরাপদ http:// বা https:// লিংক দেওয়া যাবে।' }, 400);
            pool.externalUrl = safe;
          } else {
            pool.externalUrl = undefined;
          }
        }
        if (typeof patch.notes === 'string') pool.notes = patch.notes.trim().slice(0, 400) || undefined;
        if (typeof patch.enabled === 'boolean') pool.enabled = patch.enabled;
        pool.updatedAt = new Date().toISOString();
        await saveVaultDb(b2, db);
        return jsonResponse({ pool });
      }
      if (method === 'DELETE') {
        const idx = id ? db.storagePools.findIndex((p) => p.id === id) : -1;
        if (idx === -1) return jsonResponse({ error: 'স্টোরেজ পুলটি পাওয়া যায়নি।' }, 404);
        const [removed] = db.storagePools.splice(idx, 1);
        appendActivityToDb(db, {
          action: 'storage_pool_delete',
          targetName: removed.name,
          targetId: removed.id,
          targetType: 'security',
        });
        await saveVaultDb(b2, db);
        return jsonResponse({ ok: true });
      }
    }

    // Optional AI metadata search (REST fetch so zero Node SDK needed on Edge)
    if (method === 'POST' && apiPath === '/ai-search') {
      const body = await readJsonBody<{ query?: unknown; consent?: unknown; files?: unknown }>(request);
      if (body?.consent !== true) {
        return jsonResponse({ error: 'AI খোঁজ ব্যবহারের জন্য আপনার সুস্পষ্ট অনুমতি প্রয়োজন।' }, 400);
      }
      if (!aiAvailable) {
        return jsonResponse({ error: 'AI খোঁজ এই মুহূর্তে সক্রিয় নেই। সাধারণ স্মার্ট খোঁজ ব্যবহার করুন।' }, 503);
      }
      if (typeof body.query !== 'string' || body.query.trim().length < 2 || !Array.isArray(body.files)) {
        return jsonResponse({ error: 'অনুগ্রহ করে একটি সঠিক খোঁজার বাক্য লিখুন।' }, 400);
      }
      const sanitized = body.files.slice(0, 120).map((raw) => {
        const f = raw as Record<string, unknown>;
        return {
          id: String(f.id || '').slice(0, 128),
          name: String(f.name || '').slice(0, 200),
          extension: String(f.extension || '').slice(0, 20),
          category: String(f.category || '').slice(0, 30),
          folderName: String(f.folderName || '').slice(0, 120),
          tags: Array.isArray(f.tags) ? f.tags.slice(0, 8).map((t) => String(t).slice(0, 32)) : [],
          description: String(f.description || '').slice(0, 160),
          starred: Boolean(f.starred),
        };
      });
      const aiRes = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY || '')}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: {
              parts: [
                {
                  text: 'You match Bengali/English file search requests strictly against the provided JSON metadata array. Respond ONLY with JSON: {"matchedIds": string[], "reasonBn": string}. Never invent IDs.',
                },
              ],
            },
            contents: [
              {
                role: 'user',
                parts: [{ text: `Query: "${body.query.trim()}"\nMetadata:\n${JSON.stringify(sanitized)}` }],
              },
            ],
            generationConfig: { responseMimeType: 'application/json' },
          }),
        }
      );
      if (!aiRes.ok) {
        return jsonResponse({ error: 'AI খোঁজ এই মুহূর্তে সাড়া দিচ্ছে না। সাধারণ স্মার্ট খোঁজ ব্যবহার করুন।' }, 502);
      }
      const aiJson = (await aiRes.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const rawText = aiJson.candidates?.[0]?.content?.parts?.[0]?.text || '{"matchedIds":[],"reasonBn":"কোনো মিল পাওয়া যায়নি।"}';
      const parsed = JSON.parse(rawText) as { matchedIds?: string[]; reasonBn?: string };
      const validIds = new Set(sanitized.map((m) => m.id));
      return jsonResponse({
        matchedIds: Array.isArray(parsed.matchedIds) ? parsed.matchedIds.filter((i) => validIds.has(i)) : [],
        reasonBn: typeof parsed.reasonBn === 'string' ? parsed.reasonBn : 'মেটাডেটা থেকে মিল খুঁজে পাওয়া গেছে।',
      });
    }

    return jsonResponse({ error: 'অনুরোধকৃত API পথটি পাওয়া যায়নি।' }, 404);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('Pages Function error:', msg);
    if (/Backblaze B2 .* \(403\)/i.test(msg)) {
      return jsonResponse(
        { error: 'Backblaze B2 অনুমোদন ব্যর্থ হয়েছে (403)। B2_KEY_ID, B2_APPLICATION_KEY ও Read/Write অনুমতি যাচাই করুন।' },
        502
      );
    }
    if (/Backblaze B2 .* \(404\)/i.test(msg)) {
      return jsonResponse(
        { error: 'Backblaze B2 বাকেটটি পাওয়া যায়নি (404)। B2_BUCKET_NAME ও B2_ENDPOINT হুবহু মিলিয়ে নিন।' },
        502
      );
    }
    if (/fetch failed|dns|name not resolved/i.test(msg)) {
      return jsonResponse(
        { error: 'Backblaze B2 সার্ভারে পৌঁছানো যায়নি। B2_ENDPOINT ঠিক আছে কি না দেখুন (যেমন s3.us-west-004.backblazeb2.com)।' },
        502
      );
    }
    return jsonResponse({ error: 'সার্ভারে একটি সাময়িক ত্রুটি হয়েছে। আবার চেষ্টা করুন।' }, 500);
  }
}
