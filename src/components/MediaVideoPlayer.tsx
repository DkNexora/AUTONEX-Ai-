import { useEffect, useRef, useState } from 'react';
import { Maximize2, Minimize2, Pause, Play, Volume2, VolumeX } from 'lucide-react';
import { resolveAssetUrl } from '../lib/assetUrl.ts';

interface MediaVideoPlayerProps {
  videoUrl: string;
  mobileVideoUrl?: string;
  posterUrl: string;
  alt: string;
  autoplay?: boolean;
  loop?: boolean;
  muted?: boolean;
  lazy?: boolean;
  showFullscreen?: boolean;
  className?: string;
}

export function MediaVideoPlayer({
  videoUrl,
  mobileVideoUrl = '',
  posterUrl,
  alt,
  autoplay = true,
  loop = true,
  muted = true,
  lazy = false,
  showFullscreen = true,
  className = '',
}: MediaVideoPlayerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(max-width: 767px)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(max-width: 767px)');
    const onChange = (e: MediaQueryListEvent) => setIsMobileViewport(e.matches);
    setIsMobileViewport(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const rawVideoUrl =
    isMobileViewport && mobileVideoUrl.trim() ? mobileVideoUrl.trim() : videoUrl.trim();
  const activeVideoUrl = resolveAssetUrl(rawVideoUrl);
  const resolvedPosterUrl = resolveAssetUrl(posterUrl);
  const usingPortraitMobileVideo = Boolean(isMobileViewport && mobileVideoUrl.trim());
  const shouldDeferVideoElement = lazy && !autoplay;

  const [isPlaying, setIsPlaying] = useState(autoplay);
  const [hasStarted, setHasStarted] = useState(autoplay);
  const [videoReady, setVideoReady] = useState(false);
  const [isMuted, setIsMuted] = useState(muted);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const [posterLoaded, setPosterLoaded] = useState(false);

  useEffect(() => {
    setIsMuted(muted);
  }, [muted]);

  useEffect(() => {
    setVideoFailed(false);
    setVideoReady(false);
    setHasStarted(autoplay);
    setIsPlaying(autoplay);
  }, [activeVideoUrl, autoplay]);

  useEffect(() => {
    setImgFailed(false);
    setPosterLoaded(false);
  }, [resolvedPosterUrl]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el || !activeVideoUrl || videoFailed) return;
    el.defaultMuted = isMuted;
    el.muted = isMuted;
    if (autoplay || hasStarted) {
      const p = el.play();
      if (p && typeof p.catch === 'function') {
        p.then(() => {
          setIsPlaying(true);
        }).catch(() => setIsPlaying(false));
      }
    }
  }, [activeVideoUrl, autoplay, hasStarted, isMuted, videoFailed]);

  useEffect(() => {
    const onFsChange = () => {
      const container = containerRef.current;
      setIsFullscreen(Boolean(container && document.fullscreenElement === container));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const togglePlay = () => {
    if (!hasStarted) {
      setVideoFailed(false);
      setHasStarted(true);
      setIsPlaying(true);
      return;
    }
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      el.play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    } else {
      el.pause();
      setIsPlaying(false);
    }
  };

  const retryVideo = () => {
    setVideoFailed(false);
    setVideoReady(false);
    setHasStarted(true);
    setIsPlaying(true);
  };

  const toggleMute = () => {
    const el = videoRef.current;
    const nextMuted = !isMuted;
    if (el) {
      el.muted = nextMuted;
    }
    setIsMuted(nextMuted);
  };

  const toggleFullscreen = async () => {
    const container = containerRef.current;
    const videoEl = videoRef.current as (HTMLVideoElement & {
      webkitEnterFullscreen?: () => void;
    }) | null;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (container && container.requestFullscreen) {
        await container.requestFullscreen();
      } else if (videoEl?.webkitEnterFullscreen) {
        videoEl.webkitEnterFullscreen();
      }
    } catch {
      // Ignore fullscreen permission errors
    }
  };

  if (!activeVideoUrl || (videoFailed && autoplay)) {
    return (
      <div
        className={`relative overflow-hidden bg-slate-100 dark:bg-slate-900 ${className}`}
      >
        {!imgFailed && resolvedPosterUrl ? (
          <>
            {!posterLoaded && (
              <div className="absolute inset-0 animate-pulse bg-slate-200 dark:bg-slate-800" />
            )}
            <img
              src={resolvedPosterUrl}
              alt={alt}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              onLoad={() => setPosterLoaded(true)}
              onError={() => setImgFailed(true)}
              className="h-full w-full object-cover"
            />
          </>
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#2563EB]/10 via-[#06B6D4]/10 to-[#7C3AED]/10 p-6 text-center">
            <span className="font-display text-lg font-semibold text-[#172554] dark:text-slate-100">
              {alt}
            </span>
          </div>
        )}
      </div>
    );
  }

  const mountVideoElement = !shouldDeferVideoElement || hasStarted;

  return (
    <div
      ref={containerRef}
      className={`group relative overflow-hidden bg-slate-950 ${
        usingPortraitMobileVideo ? 'aspect-[9/16] max-h-[540px] mx-auto' : ''
      } ${className}`}
    >
      {/* Keep poster image stably mounted behind video while waiting or buffering */}
      {resolvedPosterUrl && !imgFailed && (!videoReady || videoFailed) && (
        <>
          {!posterLoaded && (
            <div className="absolute inset-0 animate-pulse bg-slate-800" />
          )}
          <img
            src={resolvedPosterUrl}
            alt={alt}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onLoad={() => setPosterLoaded(true)}
            onError={() => setImgFailed(true)}
            className="absolute inset-0 h-full w-full object-cover"
          />
        </>
      )}

      {mountVideoElement && !videoFailed && (
        <video
          ref={videoRef}
          src={activeVideoUrl}
          poster={resolvedPosterUrl || undefined}
          autoPlay={autoplay || hasStarted}
          loop={loop}
          muted={isMuted}
          preload={shouldDeferVideoElement ? 'metadata' : 'auto'}
          playsInline
          onLoadedData={() => setVideoReady(true)}
          onCanPlay={() => setVideoReady(true)}
          onPlay={() => {
            setHasStarted(true);
            setIsPlaying(true);
          }}
          onPause={() => setIsPlaying(false)}
          onError={() => {
            setVideoFailed(true);
            setIsPlaying(false);
          }}
          className={`relative z-[1] h-full w-full object-cover transition-opacity duration-300 ${
            videoReady ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}

      {/* Buffering indicator after user clicks Play */}
      {hasStarted && !videoReady && !videoFailed && (
        <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center bg-slate-950/35 text-white">
          <div className="h-9 w-9 animate-spin rounded-full border-2 border-white/80 border-t-transparent" />
          <span className="mt-2 text-xs font-medium">Loading video...</span>
        </div>
      )}

      {/* Explicit playback failure fallback with Retry */}
      {videoFailed && !autoplay && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-slate-950/65 p-4 text-center text-white">
          <p className="text-xs font-medium text-slate-200">
            Unable to play this video right now.
          </p>
          <button
            type="button"
            onClick={retryVideo}
            className="mt-3 rounded-lg bg-white px-3.5 py-1.5 text-xs font-semibold text-[#172554] hover:bg-slate-100"
          >
            Retry Video
          </button>
        </div>
      )}

      {/* Thumbnail + Center Play Button when non-autoplay video hasn't started yet */}
      {!autoplay && !hasStarted && !videoFailed && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-slate-950/35 transition-opacity">
          {resolvedPosterUrl && !imgFailed ? (
            <img
              src={resolvedPosterUrl}
              alt={`${alt} preview thumbnail`}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="absolute inset-0 h-full w-full object-cover"
            />
          ) : (
            <div className="absolute inset-0 bg-gradient-to-br from-[#172554] via-slate-900 to-[#0f172a]" />
          )}
          <div className="absolute inset-0 bg-slate-950/30" />
          <button
            type="button"
            onClick={togglePlay}
            aria-label={`Play ${alt}`}
            className="relative z-10 inline-flex h-14 w-14 items-center justify-center rounded-full bg-white/95 text-[#172554] shadow-lg transition-transform hover:scale-105 focus-visible:outline-2 focus-visible:outline-[#2563EB]"
          >
            <Play className="ml-0.5 h-6 w-6 fill-current" />
          </button>
        </div>
      )}

      {/* Playback Controls */}
      <div className="absolute bottom-3 right-3 z-20 flex items-center gap-2">
        <button
          type="button"
          onClick={togglePlay}
          aria-label={isPlaying ? 'Pause video' : 'Play video'}
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-white/90 text-[#172554] shadow-sm backdrop-blur-sm transition-colors hover:bg-white dark:bg-slate-900/90 dark:text-slate-100 dark:hover:bg-slate-900 focus-visible:outline-2 focus-visible:outline-[#2563EB]"
        >
          {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
        </button>
        <button
          type="button"
          onClick={toggleMute}
          aria-label={isMuted ? 'Unmute video' : 'Mute video'}
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-white/90 text-[#172554] shadow-sm backdrop-blur-sm transition-colors hover:bg-white dark:bg-slate-900/90 dark:text-slate-100 dark:hover:bg-slate-900 focus-visible:outline-2 focus-visible:outline-[#2563EB]"
        >
          {isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
        </button>
        {showFullscreen && (
          <button
            type="button"
            onClick={toggleFullscreen}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-white/90 text-[#172554] shadow-sm backdrop-blur-sm transition-colors hover:bg-white dark:bg-slate-900/90 dark:text-slate-100 dark:hover:bg-slate-900 focus-visible:outline-2 focus-visible:outline-[#2563EB]"
          >
            {isFullscreen ? (
              <Minimize2 className="h-4 w-4" />
            ) : (
              <Maximize2 className="h-4 w-4" />
            )}
          </button>
        )}
      </div>
    </div>
  );
}
