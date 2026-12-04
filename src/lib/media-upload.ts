import {
  deleteObject,
  getDownloadURL,
  ref,
  uploadBytesResumable,
} from 'firebase/storage';
import { resolveApiUrl } from './assetUrl.ts';
import { auth, firebaseStorage } from './firebase.ts';

export interface MediaUploadResult {
  url: string;
  filename: string;
  originalName: string;
  mimetype: string;
  size: number;
  storageProvider?: 'firebase' | 'server';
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

export const MAX_VIDEO_BYTES = 100 * 1024 * 1024;
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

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

export function formatFileSize(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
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
      ? 'Unsupported format. Please upload WebP, AVIF, JPEG, PNG, or SVG.'
      : 'Unsupported image format. Please upload WebP, AVIF, JPEG, or PNG.';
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
  return `${label}: uploaded file is ${actualWidth} × ${actualHeight} px; recommended size is ${targetWidth} × ${targetHeight} px.`;
}

function uploadToFirebaseStorage(params: {
  file: File;
  kind: 'video' | 'image';
  onProgress?: (percent: number) => void;
}): Promise<MediaUploadResult> {
  return new Promise((resolve, reject) => {
    if (!firebaseStorage) {
      reject(new Error('Firebase Storage is not configured.'));
      return;
    }
    const cleanBase = params.file.name
      .toLowerCase()
      .replace(/[^a-z0-9.\-_]+/g, '-')
      .slice(-80);
    const filename = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${cleanBase || 'media'}`;
    const folder = params.kind === 'video' ? 'products/videos' : 'products/images';
    const storageRef = ref(firebaseStorage, `${folder}/${filename}`);
    const uploadTask = uploadBytesResumable(storageRef, params.file, {
      contentType: params.file.type || (params.kind === 'video' ? 'video/mp4' : 'image/jpeg'),
    });

    uploadTask.on(
      'state_changed',
      (snapshot) => {
        if (snapshot.totalBytes > 0 && params.onProgress) {
          const pct = Math.min(99, Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100));
          params.onProgress(pct);
        }
      },
      (error) => {
        reject(error);
      },
      async () => {
        try {
          const downloadUrl = await getDownloadURL(uploadTask.snapshot.ref);
          if (params.onProgress) params.onProgress(100);
          resolve({
            url: downloadUrl,
            filename,
            originalName: params.file.name || filename,
            mimetype: params.file.type || (params.kind === 'video' ? 'video/mp4' : 'image/jpeg'),
            size: params.file.size,
            storageProvider: 'firebase',
          });
        } catch (err) {
          reject(err);
        }
      }
    );
  });
}

export async function deleteFirebaseStorageMediaByUrl(url: string): Promise<void> {
  if (!firebaseStorage || !url) return;
  if (!url.includes('firebasestorage.googleapis.com')) return;
  try {
    const fileRef = ref(firebaseStorage, url);
    await deleteObject(fileRef);
  } catch {
    // Ignore already-deleted or permission-restricted objects during cleanup
  }
}

function uploadViaBackendEndpoint(params: {
  file: File;
  kind: 'video' | 'image';
  token?: string | null;
  onProgress?: (percent: number) => void;
}): Promise<MediaUploadResult> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', resolveApiUrl(`/api/admin/upload?kind=${encodeURIComponent(params.kind)}`));
    xhr.withCredentials = true;
    xhr.setRequestHeader('X-Requested-With', 'XMLHttpRequest');
    if (params.token) {
      xhr.setRequestHeader('Authorization', `Bearer ${params.token}`);
    }

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && params.onProgress) {
        const pct = Math.min(100, Math.round((event.loaded / event.total) * 100));
        params.onProgress(pct);
      }
    };

    xhr.onload = () => {
      try {
        const payload = JSON.parse(xhr.responseText || '{}');
        if (xhr.status >= 200 && xhr.status < 300 && payload.url) {
          if (params.onProgress) params.onProgress(100);
          resolve({ ...(payload as MediaUploadResult), storageProvider: 'server' });
        } else {
          reject(new Error(payload.error || `Upload failed (HTTP ${xhr.status}).`));
        }
      } catch {
        reject(new Error('Invalid server response during upload.'));
      }
    };

    xhr.onerror = () => {
      reject(new Error('Network error during file upload. Incomplete file discarded.'));
    };

    xhr.onabort = () => {
      reject(new Error('Upload cancelled before completion.'));
    };

    const formData = new FormData();
    formData.append('file', params.file);
    xhr.send(formData);
  });
}

export async function uploadMediaWithProgress(params: {
  file: File;
  kind: 'video' | 'image';
  token?: string | null;
  onProgress?: (percent: number) => void;
}): Promise<MediaUploadResult> {
  if (firebaseStorage && auth?.currentUser) {
    try {
      return await uploadToFirebaseStorage(params);
    } catch (firebaseErr) {
      if (params.token) {
        return await uploadViaBackendEndpoint(params);
      }
      throw firebaseErr;
    }
  }
  return await uploadViaBackendEndpoint(params);
}
