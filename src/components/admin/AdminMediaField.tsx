import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Pause,
  Play,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { resolveAssetUrl } from '../../lib/assetUrl.ts';
import {
  checkRecommendedDimensions,
  createResumableMediaUpload,
  deleteFirebaseStorageMediaByUrl,
  formatFileSize,
  inspectImageFile,
  inspectVideoFile,
  isFirebaseStorageUrl,
  validateImageFileBeforeUpload,
  validateVideoFileBeforeUpload,
  type ImagePresetKey,
  type ManagedMediaUpload,
  type MediaFolder,
  type MediaUploadResult,
  type UploadProgressInfo,
} from '../../lib/media-upload.ts';

export function useDeferredMediaCleanup() {
  const persistedUrlsRef = useRef<Set<string>>(new Set());
  const sessionUrlsRef = useRef<Set<string>>(new Set());

  const initPersisted = useCallback((urls: Array<string | undefined | null>) => {
    persistedUrlsRef.current = new Set(
      urls.map((u) => (u || '').trim()).filter((u) => isFirebaseStorageUrl(u))
    );
    sessionUrlsRef.current.clear();
  }, []);

  const trackSessionUpload = useCallback((url?: string | null) => {
    const clean = (url || '').trim();
    if (isFirebaseStorageUrl(clean)) {
      sessionUrlsRef.current.add(clean);
    }
  }, []);

  const handleReplacedUrl = useCallback(async (oldUrl?: string | null) => {
    const clean = (oldUrl || '').trim();
    if (!clean || !isFirebaseStorageUrl(clean)) return;
    // Never delete previously saved Firestore Storage assets before Save succeeds
    if (persistedUrlsRef.current.has(clean)) return;
    if (sessionUrlsRef.current.has(clean)) {
      sessionUrlsRef.current.delete(clean);
      await deleteFirebaseStorageMediaByUrl(clean);
    }
  }, []);

  const commitSavedUrls = useCallback(async (finalKeptUrls: Array<string | undefined | null>) => {
    const kept = new Set(
      finalKeptUrls.map((u) => (u || '').trim()).filter((u) => isFirebaseStorageUrl(u))
    );
    const obsolete: string[] = [];
    persistedUrlsRef.current.forEach((url) => {
      if (!kept.has(url)) obsolete.push(url);
    });
    sessionUrlsRef.current.forEach((url) => {
      if (!kept.has(url)) obsolete.push(url);
    });
    if (obsolete.length > 0) {
      await Promise.allSettled(obsolete.map((url) => deleteFirebaseStorageMediaByUrl(url)));
    }
    persistedUrlsRef.current = kept;
    sessionUrlsRef.current.clear();
  }, []);

  const discardSessionUploads = useCallback(async () => {
    const unsaved: string[] = [];
    sessionUrlsRef.current.forEach((url) => {
      if (!persistedUrlsRef.current.has(url)) unsaved.push(url);
    });
    sessionUrlsRef.current.clear();
    if (unsaved.length > 0) {
      await Promise.allSettled(unsaved.map((url) => deleteFirebaseStorageMediaByUrl(url)));
    }
  }, []);

  return {
    initPersisted,
    trackSessionUpload,
    handleReplacedUrl,
    commitSavedUrls,
    discardSessionUploads,
  };
}

interface AdminMediaFieldProps {
  label: string;
  badge?: string;
  kind: 'image' | 'video';
  folder: MediaFolder;
  optimizePreset?: ImagePresetKey | false;
  allowSvg?: boolean;
  value: string;
  onChange: (nextUrl: string) => void;
  onUploaded?: (result: MediaUploadResult, previousUrl: string) => void | Promise<void>;
  onCleared?: (previousUrl: string) => void | Promise<void>;
  onUploadingChange?: (isUploading: boolean) => void;
  specTarget?: { width: number; height: number; label: string };
  placeholder?: string;
  allowClear?: boolean;
  defaultResetValue?: string;
  showLocalPreview?: boolean;
  compact?: boolean;
}

export function AdminMediaField({
  label,
  badge,
  kind,
  folder,
  optimizePreset,
  allowSvg = false,
  value,
  onChange,
  onUploaded,
  onCleared,
  onUploadingChange,
  specTarget,
  placeholder,
  allowClear = true,
  defaultResetValue = '',
  showLocalPreview = true,
  compact = false,
}: AdminMediaFieldProps) {
  const uploadRef = useRef<ManagedMediaUpload | null>(null);
  const lastFileRef = useRef<File | null>(null);
  const valueRef = useRef(value);
  valueRef.current = value;

  const [progress, setProgress] = useState<UploadProgressInfo | null>(null);
  const [localPreviewUrl, setLocalPreviewUrl] = useState<string | null>(null);
  const [localFileMeta, setLocalFileMeta] = useState<string | null>(null);
  const [compressionNote, setCompressionNote] = useState<string | null>(null);
  const [warningMsg, setWarningMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const notifyUploading = useCallback(
    (active: boolean) => {
      setUploading(active);
      onUploadingChange?.(active);
    },
    [onUploadingChange]
  );

  useEffect(() => {
    return () => {
      if (localPreviewUrl) URL.revokeObjectURL(localPreviewUrl);
    };
  }, [localPreviewUrl]);

  useEffect(() => {
    return () => {
      uploadRef.current?.cancel();
    };
  }, []);

  const startUpload = async (file: File) => {
    setErrorMsg(null);
    setCompressionNote(null);

    const validationError =
      kind === 'video'
        ? validateVideoFileBeforeUpload(file)
        : validateImageFileBeforeUpload(file, allowSvg);

    if (validationError) {
      setErrorMsg(validationError);
      return;
    }

    lastFileRef.current = file;
    const previewObjUrl = URL.createObjectURL(file);
    setLocalPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return previewObjUrl;
    });

    if (kind === 'video') {
      const inspected = await inspectVideoFile(file);
      const dims =
        inspected.width && inspected.height ? `${inspected.width}×${inspected.height}` : '';
      const dur = inspected.duration ? ` · ${Math.round(inspected.duration)}s` : '';
      setLocalFileMeta(`${file.name} (${formatFileSize(file.size)}${dims ? ` · ${dims}` : ''}${dur})`);
      if (specTarget) {
        setWarningMsg(
          checkRecommendedDimensions(
            inspected.width,
            inspected.height,
            specTarget.width,
            specTarget.height,
            specTarget.label
          )
        );
      } else {
        setWarningMsg(null);
      }
    } else {
      const inspected = await inspectImageFile(file);
      const dims =
        inspected.width && inspected.height ? `${inspected.width}×${inspected.height}` : '';
      setLocalFileMeta(`${file.name} (${formatFileSize(file.size)}${dims ? ` · ${dims}` : ''})`);
      if (specTarget) {
        setWarningMsg(
          checkRecommendedDimensions(
            inspected.width,
            inspected.height,
            specTarget.width,
            specTarget.height,
            specTarget.label
          )
        );
      } else {
        setWarningMsg(null);
      }
    }

    notifyUploading(true);
    setProgress({
      percent: 0,
      bytesTransferred: 0,
      totalBytes: file.size,
      state: 'running',
      stalled: false,
    });

    const managed = createResumableMediaUpload({
      file,
      kind,
      folder,
      optimizePreset,
      onProgress: (info) => setProgress(info),
    });
    uploadRef.current = managed;

    try {
      const result = await managed.promise;
      const previousUrl = valueRef.current;
      onChange(result.url);
      if (onUploaded) {
        await onUploaded(result, previousUrl);
      }
      if (result.wasCompressed) {
        setCompressionNote(
          `Optimized ${formatFileSize(result.originalSize)} -> ${formatFileSize(result.size)}${
            result.width && result.height ? ` (${result.width}×${result.height})` : ''
          }`
        );
      } else {
        setCompressionNote(
          `Uploaded ${formatFileSize(result.size)}${
            result.width && result.height ? ` (${result.width}×${result.height})` : ''
          }`
        );
      }
      setProgress(null);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (code === 'storage/canceled') {
        setErrorMsg('Upload canceled. Previous media remains unchanged.');
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Upload failed.');
      }
      setProgress(null);
    } finally {
      uploadRef.current = null;
      notifyUploading(false);
    }
  };

  const handlePauseResume = () => {
    if (!uploadRef.current || !progress) return;
    if (progress.state === 'paused') {
      uploadRef.current.resume();
    } else {
      uploadRef.current.pause();
    }
  };

  const handleCancel = () => {
    uploadRef.current?.cancel();
  };

  const handleRetry = () => {
    if (lastFileRef.current && !uploading) {
      void startUpload(lastFileRef.current);
    }
  };

  const handleClear = async () => {
    const prev = value;
    onChange(defaultResetValue);
    setLocalFileMeta(null);
    setCompressionNote(null);
    setWarningMsg(null);
    setErrorMsg(null);
    setLocalPreviewUrl((old) => {
      if (old) URL.revokeObjectURL(old);
      return null;
    });
    if (onCleared) {
      await onCleared(prev);
    }
  };

  const acceptAttr =
    kind === 'video'
      ? 'video/mp4,.mp4'
      : allowSvg
        ? 'image/webp,image/avif,image/jpeg,image/png,image/svg+xml,.webp,.avif,.jpg,.jpeg,.png,.svg'
        : 'image/webp,image/avif,image/jpeg,image/png,.webp,.avif,.jpg,.jpeg,.png';

  const activePreview = localPreviewUrl || (value ? resolveAssetUrl(value) : '');

  return (
    <div className="space-y-2 rounded-lg border border-slate-200 bg-[#F4F7FF]/60 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="text-xs font-semibold text-[#172554] dark:text-slate-100">{label}</label>
        {badge && (
          <span className="rounded bg-blue-100/90 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#1E40AF] dark:bg-blue-950 dark:text-blue-300">
            {badge}
          </span>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder || (kind === 'video' ? 'https://.../video.mp4' : 'https://...')}
          className="min-w-[160px] flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-[#172554] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
        />
        <label
          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-[#172554] hover:border-[#2563EB] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 ${
            uploading ? 'pointer-events-none opacity-60' : ''
          }`}
        >
          <Upload className="h-3.5 w-3.5" />
          <span>
            {uploading && progress
              ? `${progress.percent}%`
              : value && value !== defaultResetValue
                ? kind === 'video'
                  ? 'Replace MP4'
                  : 'Replace'
                : kind === 'video'
                  ? 'Upload MP4'
                  : 'Upload'}
          </span>
          <input
            type="file"
            accept={acceptAttr}
            disabled={uploading}
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void startUpload(f);
            }}
          />
        </label>

        {allowClear && value && value !== defaultResetValue && !uploading && (
          <button
            type="button"
            onClick={handleClear}
            title="Remove media"
            className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 dark:border-red-900/50 dark:bg-red-950/60 dark:text-red-300"
          >
            <Trash2 className="h-3.5 w-3.5" />
            {!compact && <span>Remove</span>}
          </button>
        )}
      </div>

      {/* Live Progress Bar + Pause/Resume/Cancel Controls */}
      {uploading && progress && (
        <div className="space-y-1.5 rounded-lg border border-blue-200 bg-white p-2.5 dark:border-blue-900/50 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="font-semibold text-[#2563EB] dark:text-blue-400">
              {progress.state === 'paused'
                ? 'Paused'
                : progress.stalled
                  ? 'Upload slowed — still retrying...'
                  : kind === 'video'
                    ? 'Uploading MP4 video...'
                    : 'Optimizing & uploading image...'}
            </span>
            <span className="font-mono text-slate-600 dark:text-slate-300">
              {progress.percent}% · {formatFileSize(progress.bytesTransferred)} /{' '}
              {formatFileSize(progress.totalBytes)}
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
            <div
              className={`h-full transition-all duration-150 ${
                progress.state === 'paused'
                  ? 'bg-amber-500'
                  : progress.stalled
                    ? 'bg-amber-600'
                    : 'bg-[#2563EB]'
              }`}
              style={{ width: `${progress.percent}%` }}
            />
          </div>
          <div className="flex items-center justify-end gap-2 pt-0.5">
            <button
              type="button"
              onClick={handlePauseResume}
              className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-[#172554] hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              {progress.state === 'paused' ? (
                <>
                  <Play className="h-3 w-3" />
                  <span>Resume</span>
                </>
              ) : (
                <>
                  <Pause className="h-3 w-3" />
                  <span>Pause</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handleCancel}
              className="inline-flex items-center gap-1 rounded border border-red-200 bg-red-50 px-2 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-100 dark:border-red-900/50 dark:bg-red-950/60 dark:text-red-300"
            >
              <X className="h-3 w-3" />
              <span>Cancel</span>
            </button>
          </div>
        </div>
      )}

      {/* Pre-upload / Post-upload Preview Strip */}
      {showLocalPreview && activePreview && (
        <div className="flex items-center gap-3 rounded-lg border border-slate-200/80 bg-white p-2 dark:border-slate-800 dark:bg-slate-900">
          {kind === 'video' ? (
            <video
              src={activePreview}
              muted
              playsInline
              controls={!uploading}
              preload="metadata"
              className="h-14 w-24 shrink-0 rounded border border-slate-200 bg-slate-950 object-cover dark:border-slate-700"
            />
          ) : (
            <img
              src={activePreview}
              alt={`${label} preview`}
              referrerPolicy="no-referrer"
              className="h-12 w-16 shrink-0 rounded border border-slate-200 object-cover dark:border-slate-700"
            />
          )}
          <div className="min-w-0 flex-1 space-y-0.5 text-[11px]">
            {localFileMeta && (
              <div className="truncate font-medium text-[#172554] dark:text-slate-200">
                {localFileMeta}
              </div>
            )}
            {compressionNote && (
              <div className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="h-3 w-3 shrink-0" />
                <span>{compressionNote}</span>
              </div>
            )}
            {!localFileMeta && !compressionNote && value && (
              <div className="truncate font-mono text-slate-500 dark:text-slate-400">{value}</div>
            )}
          </div>
        </div>
      )}

      {warningMsg && (
        <div className="flex items-start gap-1.5 rounded border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/50 dark:text-amber-300">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{warningMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-red-200 bg-red-50 px-2.5 py-1.5 text-[11px] text-red-800 dark:border-red-900/50 dark:bg-red-950/50 dark:text-red-200">
          <span className="flex items-center gap-1.5">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            <span>{errorMsg}</span>
          </span>
          {lastFileRef.current && !uploading && (
            <button
              type="button"
              onClick={handleRetry}
              className="inline-flex items-center gap-1 rounded bg-white px-2 py-0.5 font-semibold text-red-700 shadow-sm hover:bg-red-100 dark:bg-red-900/50 dark:text-red-100"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Retry</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
