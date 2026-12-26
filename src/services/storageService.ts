import {
  deleteObject,
  getDownloadURL,
  ref,
  uploadBytesResumable,
  type UploadTask as FirebaseUploadTask,
} from 'firebase/storage';
import { storage } from '../lib/firebase';
import {
  classifyFile,
  computeSha256Hex,
  generateEntityId,
  getFileExtension,
  isSafeDownloadUrl,
  sanitizeStorageFileName,
  validateUploadFile,
} from '../utils/fileHelpers';
import { createFileMetadata } from './firestoreService';

export interface UploadProgressPayload {
  progress: number;
  bytesTransferred: number;
  totalBytes: number;
}

export interface RemoteUploadHandle {
  promise: Promise<{ fileId: string; downloadUrl: string; storagePath: string }>;
  cancel: () => void;
}

async function readImageDimensions(file: File): Promise<{ width?: number; height?: number }> {
  if (!file.type.startsWith('image/') || file.type === 'image/svg+xml') return {};
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const result = { width: img.naturalWidth, height: img.naturalHeight };
      URL.revokeObjectURL(url);
      resolve(result);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve({});
    };
    img.src = url;
  });
}

export function mapStorageErrorToBn(error: unknown): { code: string; messageBn: string } {
  const errObj = error as { code?: string; message?: string };
  const code = errObj?.code || 'unknown';
  const msg = errObj?.message || String(error);

  if (code === 'storage/canceled') {
    return { code, messageBn: 'আপলোড বাতিল করা হয়েছে।' };
  }
  if (code === 'storage/unauthorized' || msg.includes('403')) {
    return {
      code,
      messageBn:
        'Firebase Storage অনুমতি পাওয়া যায়নি। Firebase কনসোলে Storage চালু করে storage.rules প্রয়োগ করুন।',
    };
  }
  if (code === 'storage/bucket-not-found' || code === 'storage/unknown' || msg.includes('not found') || msg.includes('404')) {
    return {
      code,
      messageBn:
        'Firebase Storage বাকেট এখনও সক্রিয় নয়। Firebase কনসোল → Storage → Get Started থেকে বাকেট চালু করুন।',
    };
  }
  if (code === 'storage/quota-exceeded') {
    return { code, messageBn: 'ক্লাউড স্টোরেজের নির্ধারিত কোটা শেষ হয়ে গেছে।' };
  }
  if (code === 'storage/retry-limit-exceeded') {
    return { code, messageBn: 'ইন্টারনেট সংযোগ দুর্বল থাকায় আপলোড সম্পন্ন হয়নি। আবার চেষ্টা করুন।' };
  }
  return {
    code,
    messageBn: 'ফাইল ক্লাউডে আপলোড করা যায়নি। সংযোগ ও Storage কনফিগারেশন যাচাই করে আবার চেষ্টা করুন।',
  };
}

/**
 * Uploads the real file binary directly to Firebase Storage using resumable upload,
 * then writes verified metadata to Cloud Firestore only AFTER remote confirmation.
 */
export function startRemoteFileUpload(
  ownerId: string,
  file: File,
  resolvedName: string,
  targetFolderId: string,
  onProgress: (info: UploadProgressPayload) => void
): RemoteUploadHandle {
  const validation = validateUploadFile(file);
  if (!validation.valid) {
    return {
      promise: Promise.reject(new Error(validation.reasonBn || 'অবৈধ ফাইল।')),
      cancel: () => {},
    };
  }

  let firebaseTask: FirebaseUploadTask | null = null;
  let cancelled = false;

  const fileId = generateEntityId('fil');
  const safeName = sanitizeStorageFileName(resolvedName);
  const storagePath = `users/${ownerId}/files/${fileId}/${safeName}`;
  const storageRef = ref(storage, storagePath);

  const promise = new Promise<{ fileId: string; downloadUrl: string; storagePath: string }>(
    (resolve, reject) => {
      if (cancelled) {
        reject({ code: 'storage/canceled', message: 'আপলোড বাতিল করা হয়েছে।' });
        return;
      }

      const contentType = file.type || 'application/octet-stream';
      firebaseTask = uploadBytesResumable(storageRef, file, {
        contentType,
        customMetadata: {
          ownerId,
          originalName: file.name,
        },
      });

      firebaseTask.on(
        'state_changed',
        (snapshot) => {
          const total = snapshot.totalBytes || file.size || 1;
          const pct = Math.min(100, Math.round((snapshot.bytesTransferred / total) * 100));
          onProgress({
            progress: pct,
            bytesTransferred: snapshot.bytesTransferred,
            totalBytes: total,
          });
        },
        (error) => {
          const mapped = mapStorageErrorToBn(error);
          reject(Object.assign(new Error(mapped.messageBn), { code: mapped.code }));
        },
        async () => {
          try {
            const downloadUrl = await getDownloadURL(firebaseTask!.snapshot.ref);
            const extension = getFileExtension(resolvedName);
            const category = classifyFile(contentType, extension);
            const [checksum, dimensions] = await Promise.all([
              computeSha256Hex(file),
              readImageDimensions(file),
            ]);

            await createFileMetadata(ownerId, fileId, {
              name: resolvedName,
              originalName: file.name,
              storagePath,
              downloadUrl,
              mimeType: contentType,
              extension,
              category,
              size: file.size,
              folderId: targetFolderId,
              checksum,
              width: dimensions.width,
              height: dimensions.height,
            });

            resolve({ fileId, downloadUrl, storagePath });
          } catch (err) {
            reject(err instanceof Error ? err : new Error('ফাইলের তথ্য সংরক্ষণ করা যায়নি।'));
          }
        }
      );
    }
  );

  return {
    promise,
    cancel: () => {
      cancelled = true;
      if (firebaseTask) {
        firebaseTask.cancel();
      }
    },
  };
}

export async function getFreshFileDownloadUrl(storagePath: string, fallbackUrl?: string): Promise<string> {
  try {
    const url = await getDownloadURL(ref(storage, storagePath));
    return url;
  } catch (err) {
    if (fallbackUrl && isSafeDownloadUrl(fallbackUrl)) return fallbackUrl;
    const mapped = mapStorageErrorToBn(err);
    throw new Error(mapped.messageBn);
  }
}

export async function deleteRemoteBinary(storagePath: string): Promise<void> {
  if (!storagePath) return;
  try {
    await deleteObject(ref(storage, storagePath));
  } catch (error) {
    const code = (error as { code?: string })?.code;
    // Ignore already-deleted object when cleaning up trash metadata
    if (code === 'storage/object-not-found') return;
    const mapped = mapStorageErrorToBn(error);
    throw new Error(mapped.messageBn);
  }
}

export async function triggerBrowserDownload(url: string, filename: string): Promise<void> {
  if (!isSafeDownloadUrl(url)) {
    throw new Error('ডাউনলোড লিংকটি নিরাপদ নয়।');
  }
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.target = '_blank';
  anchor.rel = 'noopener noreferrer';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
}
