import {
  deleteObject,
  getDownloadURL,
  ref,
  uploadBytesResumable,
  type UploadTask,
} from 'firebase/storage';
import { auth, firebaseStorage } from './firebase.ts';

export type MediaFolder =
  | 'products'
  | 'products/thumbnails'
  | 'products/videos'
  | 'banners'
  | 'categories'
  | 'promotions'
  | 'site';

export type ImagePresetKey =
  | 'product'
  | 'thumbnail'
  | 'bannerDesktop'
  | 'bannerTablet'
  | 'bannerMobile'
  | 'promotion'
  | 'category'
  | 'poster'
  | 'logo';

export interface MediaUploadResult {
  url: string;
  storagePath: string;
  filename: string;
  originalName: string;
  mimetype: string;
  size: number;
  originalSize: number;
  width?: number;
  height?: number;
  wasCompressed?: boolean;
  storageProvider: 'firebase';
}

export interface UploadProgressInfo {
  percent: number;
  bytesTransferred: number;
  totalBytes: number;
  state: 'running' | 'paused' | 'success' | 'canceled' | 'error';
  stalled?: boolean;
}

export interface ManagedMediaUpload {
  promise: Promise<MediaUploadResult>;
  pause: () => boolean;
  resume: () => boolean;
  cancel: () => boolean;
  getTask: () => UploadTask | null;
}

export interface InspectedVideo {
  width: number;
  height: number;
  duration: number;
}

export interface InspectedImage {
  width: number;
  height: number;
}

export interface OptimizedImageResult {
  file: File;
  width: number;
  height: number;
  originalWidth: number;
  originalHeight: number;
  originalSize: number;
  optimizedSize: number;
  wasCompressed: boolean;
  format: string;
}

export const MAX_VIDEO_BYTES = 100 * 1024 * 1024;
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

export const IMAGE_OPTIMIZATION_PRESETS: Record<
  ImagePresetKey,
  { maxWidth: number; maxHeight: number; quality: number; label: string }
> = {
  product: { maxWidth: 1200, maxHeight: 1200, quality: 0.84, label: 'Product Image (1200×1200)' },
  thumbnail: { maxWidth: 400, maxHeight: 400, quality: 0.82, label: 'Product Thumbnail (400×400)' },
  bannerDesktop: { maxWidth: 1920, maxHeight: 1080, quality: 0.85, label: 'Desktop Banner (1920×1080)' },
  bannerTablet: { maxWidth: 1024, maxHeight: 600, quality: 0.84, label: 'Tablet Banner (1024×600)' },
  bannerMobile: { maxWidth: 1080, maxHeight: 1350, quality: 0.84, label: 'Mobile Banner (1080×1350)' },
  promotion: { maxWidth: 1920, maxHeight: 1080, quality: 0.85, label: 'Promotional Banner' },
  category: { maxWidth: 800, maxHeight: 800, quality: 0.84, label: 'Category Image (800×800)' },
  poster: { maxWidth: 1280, maxHeight: 720, quality: 0.84, label: 'Video Poster (1280×720)' },
  logo: { maxWidth: 800, maxHeight: 800, quality: 0.88, label: 'Brand Logo' },
};

export const BANNER_SPECS = {
  hero: {
    key: 'hero',
    label: 'Desktop Hero Banner',
    width: 1920,
    height: 700,
    dimensions: '1920 × 700 px',
  },
  desktop_full: {
    key: 'desktop_full',
    label: 'Desktop Full Banner',
    width: 1920,
    height: 800,
    dimensions: '1920 × 800 px',
  },
  tablet: {
    key: 'tablet',
    label: 'Tablet Banner',
    width: 1024,
    height: 600,
    dimensions: '1024 × 600 px',
  },
  mobile: {
    key: 'mobile',
    label: 'Mobile Banner',
    width: 750,
    height: 1000,
    dimensions: '750 × 1000 px',
  },
  mobile_full: {
    key: 'mobile_full',
    label: 'Mobile Full Banner',
    width: 1080,
    height: 1350,
    dimensions: '1080 × 1350 px',
  },
  promotional: {
    key: 'promotional',
    label: 'Promotional Banner',
    width: 1200,
    height: 400,
    dimensions: '1200 × 400 px',
  },
} as const;

export const VIDEO_SPECS = {
  homepage_video: {
    label: 'Homepage Banner Video',
    width: 1920,
    height: 1080,
    dimensions: '1920 × 1080 px',
  },
  product_video: {
    label: 'Product Video',
    width: 1920,
    height: 1080,
    dimensions: '1920 × 1080 px',
  },
  poster: {
    label: 'Video Thumbnail / Poster',
    width: 1280,
    height: 720,
    dimensions: '1280 × 720 px',
  },
  mobile_video: {
    label: 'Mobile Video',
    width: 1080,
    height: 1920,
    dimensions: '1080 × 1920 px',
  },
} as const;

const ACTIVE_UPLOAD_SIGNATURES = new Set<string>();

export function formatFileSize(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function sanitizeMediaFilename(rawName: string): string {
  const cleaned = rawName
    .toLowerCase()
    .replace(/[^a-z0-9.\-_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(-80);
  return cleaned || 'media';
}

export function buildStorageObjectPath(
  folder: MediaFolder,
  kind: 'image' | 'video',
  fileName: string,
  uniquePrefix?: string
): { storagePath: string; filename: string } {
  const prefix = uniquePrefix || `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const filename = `${prefix}-${sanitizeMediaFilename(fileName)}`;

  let targetDir: MediaFolder = folder;
  if (folder === 'products' && kind === 'video') {
    targetDir = 'products/videos';
  }

  return {
    storagePath: `${targetDir}/${filename}`,
    filename,
  };
}

export function isFirebaseStorageUrl(url?: string | null): boolean {
  if (!url) return false;
  return (
    url.includes('firebasestorage.googleapis.com') ||
    url.includes('.firebasestorage.app') ||
    url.startsWith('gs://')
  );
}

export function validateVideoFileBeforeUpload(file: File): string | null {
  const lower = file.name.toLowerCase();
  if (!lower.endsWith('.mp4') || (file.type && file.type !== 'video/mp4')) {
    return 'Invalid format. Please select an MP4 (.mp4) video file only.';
  }
  if (file.size <= 0) {
    return 'Selected video file appears empty.';
  }
  if (file.size > MAX_VIDEO_BYTES) {
    return `Video exceeds the 100 MB upload limit (${formatFileSize(file.size)} selected).`;
  }
  return null;
}

export function validateImageFileBeforeUpload(file: File, allowSvg = false): string | null {
  const lower = file.name.toLowerCase();
  const validExts = allowSvg
    ? ['.webp', '.avif', '.jpg', '.jpeg', '.png', '.svg']
    : ['.webp', '.avif', '.jpg', '.jpeg', '.png'];
  const validMimes = allowSvg
    ? ['image/webp', 'image/avif', 'image/jpeg', 'image/png', 'image/svg+xml']
    : ['image/webp', 'image/avif', 'image/jpeg', 'image/png'];

  const extOk = validExts.some((ext) => lower.endsWith(ext));
  const mimeOk = !file.type || validMimes.includes(file.type);
  if (!extOk || !mimeOk) {
    return allowSvg
      ? 'Unsupported format. Please upload JPG, JPEG, PNG, WebP, AVIF, or SVG.'
      : 'Unsupported image format. Please upload JPG, JPEG, PNG, WebP, or AVIF.';
  }
  if (file.size <= 0) {
    return 'Selected image file appears empty.';
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return `Image exceeds the 10 MB upload limit (${formatFileSize(file.size)} selected).`;
  }
  return null;
}

export function inspectVideoFile(file: File): Promise<InspectedVideo> {
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata';
    const done = (result: InspectedVideo) => {
      URL.revokeObjectURL(objectUrl);
      resolve(result);
    };
    video.onloadedmetadata = () => {
      done({
        width: video.videoWidth || 0,
        height: video.videoHeight || 0,
        duration: Number.isFinite(video.duration) ? video.duration : 0,
      });
    };
    video.onerror = () => done({ width: 0, height: 0, duration: 0 });
    video.src = objectUrl;
  });
}

export function inspectImageFile(file: File): Promise<InspectedImage> {
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    const done = (result: InspectedImage) => {
      URL.revokeObjectURL(objectUrl);
      resolve(result);
    };
    img.onload = () => {
      done({
        width: img.naturalWidth || 0,
        height: img.naturalHeight || 0,
      });
    };
    img.onerror = () => done({ width: 0, height: 0 });
    img.src = objectUrl;
  });
}

export function checkRecommendedDimensions(
  actualWidth: number,
  actualHeight: number,
  targetWidth: number,
  targetHeight: number,
  label: string
): string | null {
  if (!actualWidth || !actualHeight) return null;
  if (actualWidth === targetWidth && actualHeight === targetHeight) return null;
  return `${label}: selected file is ${actualWidth} × ${actualHeight} px; target spec is ${targetWidth} × ${targetHeight} px.`;
}

export function computeTargetDimensions(
  srcWidth: number,
  srcHeight: number,
  maxWidth: number,
  maxHeight: number
): { width: number; height: number } {
  if (srcWidth <= 0 || srcHeight <= 0) {
    return { width: maxWidth, height: maxHeight };
  }
  const scale = Math.min(1, maxWidth / srcWidth, maxHeight / srcHeight);
  return {
    width: Math.max(1, Math.round(srcWidth * scale)),
    height: Math.max(1, Math.round(srcHeight * scale)),
  };
}

function loadImageElementFromFile(file: File): Promise<{
  image: HTMLImageElement;
  width: number;
  height: number;
  cleanup: () => void;
}> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    const timer = window.setTimeout(() => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Image decoding timed out.'));
    }, 15000);

    img.onload = () => {
      window.clearTimeout(timer);
      resolve({
        image: img,
        width: img.naturalWidth || 0,
        height: img.naturalHeight || 0,
        cleanup: () => URL.revokeObjectURL(objectUrl),
      });
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Selected file could not be decoded as a valid image.'));
    };
    img.src = objectUrl;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

export async function optimizeImageForUpload(
  file: File,
  presetKey: ImagePresetKey = 'product'
): Promise<OptimizedImageResult> {
  const lowerName = file.name.toLowerCase();
  if (file.type === 'image/svg+xml' || lowerName.endsWith('.svg')) {
    return {
      file,
      width: 0,
      height: 0,
      originalWidth: 0,
      originalHeight: 0,
      originalSize: file.size,
      optimizedSize: file.size,
      wasCompressed: false,
      format: 'image/svg+xml',
    };
  }

  if (typeof document === 'undefined') {
    return {
      file,
      width: 0,
      height: 0,
      originalWidth: 0,
      originalHeight: 0,
      originalSize: file.size,
      optimizedSize: file.size,
      wasCompressed: false,
      format: file.type || 'image/jpeg',
    };
  }

  const preset = IMAGE_OPTIMIZATION_PRESETS[presetKey];
  const loaded = await loadImageElementFromFile(file);

  try {
    const originalWidth = loaded.width;
    const originalHeight = loaded.height;
    const { width: targetWidth, height: targetHeight } = computeTargetDimensions(
      originalWidth,
      originalHeight,
      preset.maxWidth,
      preset.maxHeight
    );

    const needsResize = targetWidth < originalWidth || targetHeight < originalHeight;
    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return {
        file,
        width: originalWidth,
        height: originalHeight,
        originalWidth,
        originalHeight,
        originalSize: file.size,
        optimizedSize: file.size,
        wasCompressed: false,
        format: file.type || 'image/jpeg',
      };
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(loaded.image, 0, 0, targetWidth, targetHeight);

    let outputMime = 'image/webp';
    let blob = await canvasToBlob(canvas, 'image/webp', preset.quality);
    if (!blob || (blob.type && blob.type !== 'image/webp')) {
      outputMime = 'image/jpeg';
      blob = await canvasToBlob(canvas, 'image/jpeg', preset.quality);
    }

    if (!blob) {
      return {
        file,
        width: originalWidth,
        height: originalHeight,
        originalWidth,
        originalHeight,
        originalSize: file.size,
        optimizedSize: file.size,
        wasCompressed: false,
        format: file.type || 'image/jpeg',
      };
    }

    // If original is already compact and didn't require resizing and output isn't smaller, keep original
    if (!needsResize && blob.size >= file.size && file.size <= 160 * 1024) {
      return {
        file,
        width: originalWidth,
        height: originalHeight,
        originalWidth,
        originalHeight,
        originalSize: file.size,
        optimizedSize: file.size,
        wasCompressed: false,
        format: file.type || outputMime,
      };
    }

    const baseWithoutExt = file.name.replace(/\.[^.]+$/, '') || 'image';
    const ext = outputMime === 'image/webp' ? 'webp' : 'jpg';
    const optimizedFile = new File([blob], `${baseWithoutExt}.${ext}`, {
      type: outputMime,
      lastModified: Date.now(),
    });

    return {
      file: optimizedFile,
      width: targetWidth,
      height: targetHeight,
      originalWidth,
      originalHeight,
      originalSize: file.size,
      optimizedSize: optimizedFile.size,
      wasCompressed: true,
      format: outputMime,
    };
  } finally {
    loaded.cleanup();
  }
}

export async function generateProductThumbnailFile(sourceFile: File): Promise<OptimizedImageResult> {
  const result = await optimizeImageForUpload(sourceFile, 'thumbnail');
  const baseWithoutExt = result.file.name.replace(/\.[^.]+$/, '') || 'product';
  const ext = result.format === 'image/jpeg' ? 'jpg' : 'webp';
  const thumbFile = new File([result.file], `thumb-${baseWithoutExt}.${ext}`, {
    type: result.file.type || 'image/webp',
    lastModified: Date.now(),
  });
  return {
    ...result,
    file: thumbFile,
  };
}

function defaultPresetForFolder(folder: MediaFolder): ImagePresetKey {
  switch (folder) {
    case 'products/thumbnails':
      return 'thumbnail';
    case 'banners':
      return 'bannerDesktop';
    case 'promotions':
      return 'promotion';
    case 'categories':
      return 'category';
    case 'site':
      return 'poster';
    default:
      return 'product';
  }
}

export function mapFirebaseStorageError(error: unknown): Error {
  const errCode = (error as { code?: string })?.code || '';
  if (errCode === 'storage/canceled') {
    const cancelErr = new Error('Upload canceled.');
    (cancelErr as Error & { code?: string }).code = 'storage/canceled';
    return cancelErr;
  }
  if (errCode === 'storage/unauthorized') {
    return new Error(
      'Firebase Storage upload denied. Verify Storage Rules allow verified admin writes to this folder and sign in with your verified admin Google account.'
    );
  }
  if (errCode === 'storage/retry-limit-exceeded') {
    return new Error('Network connection timed out while uploading. Click Retry to upload again.');
  }
  if (errCode === 'storage/quota-exceeded') {
    return new Error('Firebase Storage quota exceeded.');
  }
  return error instanceof Error ? error : new Error('Media upload failed.');
}

export function createResumableMediaUpload(params: {
  file: File;
  kind: 'video' | 'image';
  folder?: MediaFolder;
  optimizePreset?: ImagePresetKey | false;
  uploadKey?: string;
  onProgress?: (info: UploadProgressInfo) => void;
}): ManagedMediaUpload {
  const folder = params.folder || (params.kind === 'video' ? 'products/videos' : 'products');
  const dedupeKey =
    params.uploadKey ||
    `${folder}:${params.kind}:${params.file.name}:${params.file.size}:${params.file.lastModified}`;

  let currentTask: UploadTask | null = null;
  let canceledBeforeTask = false;
  let isPaused = false;
  let stallTimer: number | null = null;

  const clearStallTimer = () => {
    if (stallTimer !== null) {
      window.clearInterval(stallTimer);
      stallTimer = null;
    }
  };

  const promise = (async (): Promise<MediaUploadResult> => {
    if (!firebaseStorage) {
      throw new Error('Firebase Storage is not initialized.');
    }
    if (!auth?.currentUser || !auth.currentUser.emailVerified) {
      throw new Error('Sign in with your verified Google Admin account before uploading media.');
    }
    if (ACTIVE_UPLOAD_SIGNATURES.has(dedupeKey)) {
      throw new Error('This exact file is already uploading. Wait for it to finish or cancel it first.');
    }

    ACTIVE_UPLOAD_SIGNATURES.add(dedupeKey);
    try {
      let uploadFile = params.file;
      let width: number | undefined;
      let height: number | undefined;
      let wasCompressed = false;
      const originalSize = params.file.size;

      if (params.kind === 'image' && params.optimizePreset !== false) {
        const preset = params.optimizePreset || defaultPresetForFolder(folder);
        const optimized = await optimizeImageForUpload(params.file, preset);
        uploadFile = optimized.file;
        width = optimized.width || undefined;
        height = optimized.height || undefined;
        wasCompressed = optimized.wasCompressed;
      }

      if (canceledBeforeTask) {
        throw mapFirebaseStorageError({ code: 'storage/canceled' });
      }

      const { storagePath, filename } = buildStorageObjectPath(folder, params.kind, uploadFile.name);
      const storageRef = ref(firebaseStorage, storagePath);
      const contentType =
        uploadFile.type || (params.kind === 'video' ? 'video/mp4' : 'image/webp');

      return await new Promise<MediaUploadResult>((resolve, reject) => {
        const uploadTask = uploadBytesResumable(storageRef, uploadFile, {
          contentType,
          cacheControl: 'public, max-age=31536000',
        });
        currentTask = uploadTask;

        let lastBytes = -1;
        let lastProgressAt = Date.now();

        stallTimer = window.setInterval(() => {
          if (isPaused || !currentTask) return;
          if (Date.now() - lastProgressAt > 25000) {
            const snap = currentTask.snapshot;
            const total = snap.totalBytes || uploadFile.size;
            const pct = total > 0 ? Math.min(99, Math.round((snap.bytesTransferred / total) * 100)) : 0;
            params.onProgress?.({
              percent: pct,
              bytesTransferred: snap.bytesTransferred,
              totalBytes: total,
              state: 'running',
              stalled: true,
            });
          }
        }, 5000);

        uploadTask.on(
          'state_changed',
          (snapshot) => {
            if (snapshot.bytesTransferred !== lastBytes) {
              lastBytes = snapshot.bytesTransferred;
              lastProgressAt = Date.now();
            }
            const total = snapshot.totalBytes || uploadFile.size;
            const pct = total > 0 ? Math.min(99, Math.round((snapshot.bytesTransferred / total) * 100)) : 0;
            const uiState = snapshot.state === 'paused' ? 'paused' : 'running';
            isPaused = uiState === 'paused';
            params.onProgress?.({
              percent: pct,
              bytesTransferred: snapshot.bytesTransferred,
              totalBytes: total,
              state: uiState,
              stalled: false,
            });
          },
          (error) => {
            clearStallTimer();
            const mapped = mapFirebaseStorageError(error);
            const errCode = (error as { code?: string })?.code;
            params.onProgress?.({
              percent: 0,
              bytesTransferred: 0,
              totalBytes: uploadFile.size,
              state: errCode === 'storage/canceled' ? 'canceled' : 'error',
              stalled: false,
            });
            reject(mapped);
          },
          async () => {
            clearStallTimer();
            try {
              const downloadUrl = await getDownloadURL(uploadTask.snapshot.ref);
              params.onProgress?.({
                percent: 100,
                bytesTransferred: uploadFile.size,
                totalBytes: uploadFile.size,
                state: 'success',
                stalled: false,
              });
              resolve({
                url: downloadUrl,
                storagePath,
                filename,
                originalName: params.file.name || filename,
                mimetype: contentType,
                size: uploadFile.size,
                originalSize,
                width,
                height,
                wasCompressed,
                storageProvider: 'firebase',
              });
            } catch (err) {
              reject(mapFirebaseStorageError(err));
            }
          }
        );
      });
    } finally {
      clearStallTimer();
      ACTIVE_UPLOAD_SIGNATURES.delete(dedupeKey);
    }
  })();

  return {
    promise,
    pause: () => {
      if (!currentTask) return false;
      isPaused = true;
      return currentTask.pause();
    },
    resume: () => {
      if (!currentTask) return false;
      isPaused = false;
      return currentTask.resume();
    },
    cancel: () => {
      canceledBeforeTask = true;
      clearStallTimer();
      if (!currentTask) return true;
      return currentTask.cancel();
    },
    getTask: () => currentTask,
  };
}

export async function deleteFirebaseStorageMediaByUrl(url: string): Promise<void> {
  if (!firebaseStorage || !isFirebaseStorageUrl(url)) return;
  try {
    const fileRef = ref(firebaseStorage, url);
    await deleteObject(fileRef);
  } catch {
    // Ignore already-deleted or permission-restricted objects during deferred cleanup
  }
}

export async function uploadMediaWithProgress(params: {
  file: File;
  kind: 'video' | 'image';
  folder?: MediaFolder;
  optimizePreset?: ImagePresetKey | false;
  onProgress?: (percent: number) => void;
}): Promise<MediaUploadResult> {
  const managed = createResumableMediaUpload({
    file: params.file,
    kind: params.kind,
    folder: params.folder,
    optimizePreset: params.optimizePreset,
    onProgress: params.onProgress
      ? (info) => {
          params.onProgress?.(info.percent);
        }
      : undefined,
  });
  return await managed.promise;
}
