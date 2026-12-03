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

  const [isPlaying, setIsPlaying] = useState(autoplay);
  const [hasStarted, setHasStarted] = useState(autoplay);
  const [videoReady, setVideoReady] = useState(false);
  const [isMuted, setIsMuted] = useState(muted);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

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
  }, [resolvedPosterUrl]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el || !activeVideoUrl || videoFailed) return;
    el.defaultMuted = isMuted;
    el.muted = isMuted;
    if (autoplay) {
      const p = el.play();
      if (p && typeof p.catch === 'function') {
        p.then(() => {
          setIsPlaying(true);
          setHasStarted(true);
        }).catch(() => setIsPlaying(false));
      }
    }
  }, [activeVideoUrl, autoplay, isMuted, videoFailed]);

  useEffect(() => {
    const onFsChange = () => {
      const container = containerRef.current;
      setIsFullscreen(Boolean(container && document.fullscreenElement === container));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const togglePlay = () => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      setHasStarted(true);
      el.play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    } else {
      el.pause();
      setIsPlaying(false);
    }
  };

  const toggleMute = () => {
    const el = videoRef.current;
    if (!el) return;
    el.muted = !isMuted;
    setIsMuted(!isMuted);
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

  if (!activeVideoUrl || videoFailed) {
    return (
      <div
        className={`relative overflow-hidden bg-slate-100 dark:bg-slate-900 ${className}`}
      >
        {!imgFailed && resolvedPosterUrl ? (
          <img
            src={resolvedPosterUrl}
            alt={alt}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="h-full w-full object-cover"
          />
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

  return (
    <div
      ref={containerRef}
      className={`group relative overflow-hidden bg-slate-950 ${
        usingPortraitMobileVideo ? 'aspect-[9/16] max-h-[540px] mx-auto' : ''
      } ${className}`}
    >
      {/* Keep poster image stably mounted behind video while buffering */}
      {resolvedPosterUrl && !imgFailed && !videoReady && (
        <img
          src={resolvedPosterUrl}
          alt={alt}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="absolute inset-0 h-full w-full object-cover"
        />
      )}

      <video
        ref={videoRef}
        src={activeVideoUrl}
        poster={resolvedPosterUrl || undefined}
        autoPlay={autoplay}
        loop={loop}
        muted={isMuted}
        preload={lazy && !autoplay ? 'none' : 'auto'}
        playsInline
        onLoadedData={() => setVideoReady(true)}
        onCanPlay={() => setVideoReady(true)}
        onPlay={() => {
          setHasStarted(true);
          setIsPlaying(true);
        }}
        onPause={() => setIsPlaying(false)}
        onError={() => setVideoFailed(true)}
        className={`relative z-[1] h-full w-full object-cover transition-opacity duration-300 ${
          videoReady ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* Thumbnail + Center Play Button when non-autoplay video hasn't started yet */}
      {!autoplay && !hasStarted && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-slate-950/35 transition-opacity">
          {resolvedPosterUrl && !imgFailed && (
            <img
              src={resolvedPosterUrl}
              alt={`${alt} preview thumbnail`}
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="absolute inset-0 h-full w-full object-cover"
            />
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
