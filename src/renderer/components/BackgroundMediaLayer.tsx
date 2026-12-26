import React, { useEffect, useRef, useState } from 'react';
import type { MediaBackgroundState } from '@shared/media';
import {
  DEFAULT_MEDIA_TRANSITION,
  transitionToCssEasing,
  type TransitionSettings,
} from '@shared/transitions';
import { applyMediaSinkId } from '../audio/audioEngine';

interface BackgroundMediaLayerProps {
  media: MediaBackgroundState | null | undefined;
  transition?: TransitionSettings;
  /** When true, always mutes video audio (used in mini preview & preview windows) */
  forceMute?: boolean;
  /** Optional audio output sink deviceId from Settings -> Audio (applied when unmuted) */
  audioDeviceId?: string;
  className?: string;
  /** Fired once per revision when a video with playback === 'next' finishes or reaches trimEndSec */
  onMediaEnded?: (media: MediaBackgroundState) => void;
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return reduced;
}

function mediaKey(media: MediaBackgroundState | null | undefined): string {
  if (!media) return 'none';
  return `${media.itemId}:${media.revision}`;
}

interface SingleMediaSurfaceProps {
  media: MediaBackgroundState;
  forceMute: boolean;
  audioDeviceId?: string;
  onMediaEnded?: (media: MediaBackgroundState) => void;
}

const SingleMediaSurface: React.FC<SingleMediaSurfaceProps> = ({
  media,
  forceMute,
  audioDeviceId,
  onMediaEnded,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const bgVideoRef = useRef<HTMLVideoElement | null>(null);
  const endedFiredForRef = useRef<string>('');
  const onMediaEndedRef = useRef(onMediaEnded);
  onMediaEndedRef.current = onMediaEnded;

  const fireEndedOnce = () => {
    const key = `${media.itemId}:${media.revision}`;
    if (endedFiredForRef.current === key) return;
    endedFiredForRef.current = key;
    onMediaEndedRef.current?.(media);
  };

  useEffect(() => {
    if (media.kind !== 'video') return;
    const v = videoRef.current;
    if (!v) return;
    const rate = Math.max(0.5, Math.min(2.0, media.playbackRate || 1));
    v.playbackRate = rate;
    v.muted = forceMute || media.muted;
    v.volume = forceMute || media.muted ? 0 : Math.max(0, Math.min(1, media.volume ?? 0.5));
    if (!forceMute && !media.muted) {
      void applyMediaSinkId(v, audioDeviceId);
    }

    const start = Math.max(0, media.trimStartSec || 0);
    const handleLoaded = () => {
      if (start > 0 && v.currentTime < start) {
        try {
          v.currentTime = start;
        } catch {
          // Ignore seek errors before metadata is fully ready
        }
      }
      void v.play().catch(() => {
        // Autoplay fallback (keep muted visual running if browser blocks audio)
        v.muted = true;
        void v.play().catch(() => {});
      });
    };

    const handleTimeUpdate = () => {
      const end = media.trimEndSec;
      if (end !== null && end > start && v.currentTime >= end) {
        if (media.playback === 'loop') {
          v.currentTime = start;
          void v.play().catch(() => {});
        } else {
          v.pause();
          v.currentTime = end;
          if (bgVideoRef.current) {
            bgVideoRef.current.pause();
            try {
              bgVideoRef.current.currentTime = end;
            } catch {
              // Ignore sync error
            }
          }
          if (media.playback === 'next') {
            fireEndedOnce();
          }
        }
      }
    };

    const handleEnded = () => {
      if (media.playback === 'loop') {
        v.currentTime = start;
        void v.play().catch(() => {});
      } else if (media.playback === 'next') {
        fireEndedOnce();
      } else if (bgVideoRef.current) {
        bgVideoRef.current.pause();
      }
    };

    v.addEventListener('loadedmetadata', handleLoaded);
    v.addEventListener('timeupdate', handleTimeUpdate);
    v.addEventListener('ended', handleEnded);

    if (v.readyState >= 1) {
      handleLoaded();
    }

    return () => {
      v.removeEventListener('loadedmetadata', handleLoaded);
      v.removeEventListener('timeupdate', handleTimeUpdate);
      v.removeEventListener('ended', handleEnded);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    audioDeviceId,
    forceMute,
    media.kind,
    media.muted,
    media.playback,
    media.playbackRate,
    media.revision,
    media.trimEndSec,
    media.trimStartSec,
    media.url,
    media.volume,
  ]);

  useEffect(() => {
    if (media.kind !== 'video' || media.scaling !== 'blur') return;
    const bv = bgVideoRef.current;
    if (!bv) return;
    bv.playbackRate = Math.max(0.5, Math.min(2.0, media.playbackRate || 1));
    bv.muted = true;
    const start = Math.max(0, media.trimStartSec || 0);
    const syncTime = () => {
      const mainV = videoRef.current;
      if (mainV && mainV.paused) {
        bv.pause();
        if (Math.abs(bv.currentTime - mainV.currentTime) > 0.1) {
          try {
            bv.currentTime = mainV.currentTime;
          } catch {
            // Ignore sync error
          }
        }
        return;
      }
      if (bv.paused && mainV && !mainV.paused) {
        void bv.play().catch(() => {});
      }
      if (mainV && Math.abs(bv.currentTime - mainV.currentTime) > 0.35) {
        try {
          bv.currentTime = mainV.currentTime;
        } catch {
          // Ignore sync error
        }
      }
      if (media.trimEndSec !== null && media.trimEndSec > start && bv.currentTime >= media.trimEndSec) {
        if (media.playback === 'loop') {
          bv.currentTime = start;
        } else {
          bv.pause();
          bv.currentTime = media.trimEndSec;
        }
      }
    };
    const id = window.setInterval(syncTime, 500);
    void bv.play().catch(() => {});
    return () => window.clearInterval(id);
  }, [media.kind, media.playback, media.playbackRate, media.scaling, media.trimEndSec, media.trimStartSec]);

  if (media.kind === 'gradient') {
    return (
      <div
        className="bg-surface-fill"
        style={{ backgroundImage: media.gradientCss || undefined }}
      />
    );
  }

  if (media.kind === 'image' && media.url) {
    if (media.scaling === 'blur') {
      return (
        <div className="bg-surface-fill bg-blur-wrap">
          <img src={media.url} alt="" aria-hidden="true" className="bg-blur-backdrop" />
          <img src={media.url} alt={media.name} className="bg-blur-foreground" />
        </div>
      );
    }
    return (
      <img
        src={media.url}
        alt={media.name}
        className="bg-surface-media"
        style={{ objectFit: media.scaling }}
        draggable={false}
      />
    );
  }

  if (media.kind === 'video' && media.url) {
    const canNativeLoop =
      media.playback === 'loop' &&
      media.trimEndSec === null &&
      !(media.trimStartSec > 0);
    if (media.scaling === 'blur') {
      return (
        <div className="bg-surface-fill bg-blur-wrap">
          <video
            ref={bgVideoRef}
            src={media.url}
            className="bg-blur-backdrop"
            muted
            loop={canNativeLoop}
            playsInline
            autoPlay
          />
          <video
            ref={videoRef}
            src={media.url}
            className="bg-blur-foreground"
            muted={forceMute || media.muted}
            loop={canNativeLoop}
            playsInline
            autoPlay
          />
        </div>
      );
    }
    return (
      <video
        ref={videoRef}
        src={media.url}
        className="bg-surface-media"
        style={{ objectFit: media.scaling }}
        muted={forceMute || media.muted}
        loop={canNativeLoop}
        playsInline
        autoPlay
      />
    );
  }

  return null;
};

/**
 * Dual-buffer animated background layer supporting pure-CSS gradients, local images, and videos.
 * Respects `prefers-reduced-motion`.
 */
export const BackgroundMediaLayer: React.FC<BackgroundMediaLayerProps> = ({
  media,
  transition = DEFAULT_MEDIA_TRANSITION,
  forceMute = false,
  audioDeviceId,
  className = '',
  onMediaEnded,
}) => {
  const reducedMotion = usePrefersReducedMotion();
  const [active, setActive] = useState<MediaBackgroundState | null>(media ?? null);
  const [leaving, setLeaving] = useState<MediaBackgroundState | null>(null);
  const [animSeq, setAnimSeq] = useState(0);
  const timerRef = useRef<number | null>(null);
  const prevKeyRef = useRef<string>(mediaKey(media));

  useEffect(() => {
    const nextKey = mediaKey(media);
    if (nextKey === prevKeyRef.current) {
      // Update non-identity fields (volume/mute/trim/scaling) in place without restarting transition
      setActive(media ?? null);
      return;
    }

    const prev = active;
    prevKeyRef.current = nextKey;

    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    const isCut = reducedMotion || transition.preset === 'cut';
    if (isCut) {
      setLeaving(null);
      setActive(media ?? null);
      return;
    }

    setLeaving(prev);
    setActive(media ?? null);
    setAnimSeq((s) => s + 1);
    const ms = Math.max(100, Math.min(2000, transition.durationMs || 400));
    timerRef.current = window.setTimeout(() => {
      setLeaving(null);
      timerRef.current = null;
    }, ms + 60);
  }, [active, media, reducedMotion, transition.durationMs, transition.preset]);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  const isCut = reducedMotion || transition.preset === 'cut';
  const cssVars: React.CSSProperties = {
    ['--cd-tr-duration' as string]: isCut ? '0ms' : `${Math.max(100, Math.min(2000, transition.durationMs))}ms`,
    ['--cd-tr-easing' as string]: transitionToCssEasing(transition.easing),
  };

  return (
    <div className={`cd-bg-layer ${className}`} style={cssVars} aria-hidden="true">
      {leaving && !isCut && (
        <div
          key={`leave-${mediaKey(leaving)}-${animSeq}`}
          className={`cd-tr-slot cd-tr-leave cd-tr-${transition.preset}`}
        >
          <SingleMediaSurface media={leaving} forceMute={true} />
        </div>
      )}
      {active && (
        <div
          key={`enter-${mediaKey(active)}-${animSeq}`}
          className={`cd-tr-slot ${!isCut && animSeq > 0 ? `cd-tr-enter cd-tr-${transition.preset}` : ''}`}
        >
          <SingleMediaSurface
            media={active}
            forceMute={forceMute}
            audioDeviceId={audioDeviceId}
            onMediaEnded={onMediaEnded}
          />
        </div>
      )}
    </div>
  );
};
