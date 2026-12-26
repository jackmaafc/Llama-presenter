import {
  buildAudioProtocolUrl,
  computeTrimmedTrackDuration,
  createDefaultAudioRoutingSettings,
  dbToGain,
  pickNextTrackId,
  validateAudioRoutingSettings,
  type AudioRoutingSettings,
  type AudioTrack,
} from '@shared/audio';

export type AudioPlaybackStatus = 'stopped' | 'playing' | 'paused' | 'fading-out';
export type AudioDeckId = 'A' | 'B';

export interface AudioRoutingCapability {
  webAudioSupported: boolean;
  setSinkIdSupported: boolean;
  maxChannelCount: number;
  appliedChannelCount: number;
  activeSinkId: string;
  usingFallback: boolean;
  warning: string | null;
}

export interface AudioEngineSnapshot {
  status: AudioPlaybackStatus;
  currentTrackId: string | null;
  currentTrackName: string | null;
  activeDeck: AudioDeckId;
  currentTimeSec: number;
  durationSec: number;
  effectiveStartSec: number;
  effectiveEndSec: number;
  trimStartSec: number;
  trimEndSec: number | null;
  volume: number;
  playing: boolean;
  routing: AudioRoutingSettings;
  capability: AudioRoutingCapability;
  error: string | null;
}

export interface SinkCapableMediaElement {
  setSinkId?: (sinkId: string) => Promise<void>;
  sinkId?: string;
}

export interface SinkApplyResult {
  supported: boolean;
  applied: boolean;
  deviceId: string;
  warning: string | null;
}

export function isSetSinkIdSupported(): boolean {
  if (typeof document === 'undefined' && typeof HTMLMediaElement === 'undefined') {
    return false;
  }
  if (typeof HTMLMediaElement !== 'undefined' && 'setSinkId' in HTMLMediaElement.prototype) {
    return typeof (HTMLMediaElement.prototype as unknown as SinkCapableMediaElement).setSinkId === 'function';
  }
  if (typeof document !== 'undefined') {
    const probe = document.createElement('audio') as unknown as SinkCapableMediaElement;
    return typeof probe.setSinkId === 'function';
  }
  return false;
}

export async function applyMediaSinkId(
  el: HTMLMediaElement | null | undefined,
  deviceId: string | null | undefined,
): Promise<SinkApplyResult> {
  const targetId = deviceId && deviceId.trim() ? deviceId.trim() : 'default';
  if (!el) {
    return {
      supported: isSetSinkIdSupported(),
      applied: false,
      deviceId: targetId,
      warning: null,
    };
  }
  const sinkEl = el as unknown as SinkCapableMediaElement;
  if (typeof sinkEl.setSinkId !== 'function') {
    return {
      supported: false,
      applied: false,
      deviceId: 'default',
      warning:
        targetId !== 'default'
          ? 'Per-device audio routing (setSinkId) is unavailable on this platform; using system default output.'
          : null,
    };
  }
  try {
    const sinkArg = targetId === 'default' ? '' : targetId;
    const currentSinkId = (sinkEl as { sinkId?: string }).sinkId;
    if (currentSinkId !== undefined && currentSinkId === sinkArg) {
      return {
        supported: true,
        applied: true,
        deviceId: targetId,
        warning: null,
      };
    }
    await sinkEl.setSinkId(sinkArg);
    return {
      supported: true,
      applied: true,
      deviceId: targetId,
      warning: null,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to switch audio output device.';
    return {
      supported: true,
      applied: false,
      deviceId: 'default',
      warning: `Could not route to selected device (${msg}); falling back to system default.`,
    };
  }
}

interface DeckSlot {
  id: AudioDeckId;
  el: HTMLAudioElement;
  sourceNode: MediaElementAudioSourceNode | null;
  gainNode: GainNode | null;
  track: AudioTrack | null;
  generation: number;
  fadeTimer: ReturnType<typeof setTimeout> | null;
  onLoadedHandler: (() => void) | null;
  onTimeUpdateHandler: (() => void) | null;
  onEndedHandler: (() => void) | null;
  onErrorHandler: (() => void) | null;
}

type AudioContextCtor = new () => AudioContext;

function getAudioContextCtor(): AudioContextCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    AudioContext?: AudioContextCtor;
    webkitAudioContext?: AudioContextCtor;
  };
  return win.AudioContext || win.webkitAudioContext || null;
}

export class AudioEngine {
  private routing: AudioRoutingSettings = createDefaultAudioRoutingSettings();
  private queue: AudioTrack[] = [];
  private status: AudioPlaybackStatus = 'stopped';
  private activeDeckId: AudioDeckId = 'A';
  private currentTimeSec = 0;
  private durationSec = 0;
  private error: string | null = null;

  private ctx: AudioContext | null = null;
  private duckGainNode: GainNode | null = null;
  private masterGainNode: GainNode | null = null;
  private delayNode: DelayNode | null = null;
  private streamDestNode: MediaStreamAudioDestinationNode | null = null;
  private routedOutputEl: HTMLAudioElement | null = null;
  private connectedToDestination = false;
  private connectedToStreamDest = false;

  private deckA: DeckSlot | null = null;
  private deckB: DeckSlot | null = null;

  private clearTimer: ReturnType<typeof setTimeout> | null = null;
  private clearGeneration = 0;
  private disposed = false;

  private capability: AudioRoutingCapability = {
    webAudioSupported: typeof window !== 'undefined' && getAudioContextCtor() !== null,
    setSinkIdSupported: isSetSinkIdSupported(),
    maxChannelCount: 2,
    appliedChannelCount: 2,
    activeSinkId: 'default',
    usingFallback: false,
    warning: null,
  };

  private listeners = new Set<(snapshot: AudioEngineSnapshot) => void>();

  constructor(initialRouting?: Partial<AudioRoutingSettings>) {
    if (initialRouting) {
      this.routing = validateAudioRoutingSettings(initialRouting, this.routing);
    }
  }

  subscribe(listener: (snapshot: AudioEngineSnapshot) => void): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    if (this.disposed) return;
    const snap = this.getSnapshot();
    for (const listener of this.listeners) {
      try {
        listener(snap);
      } catch {
        // Isolate subscriber errors
      }
    }
  }

  getSnapshot(): AudioEngineSnapshot {
    const activeDeck = this.getDeck(this.activeDeckId);
    const track = activeDeck?.track ?? null;
    const trimStart = track ? Math.max(0, track.trimStartSec) : 0;
    const trimEnd = track ? track.trimEndSec : null;
    const rawDuration =
      this.durationSec > 0
        ? this.durationSec
        : track?.durationSec ?? (track ? computeTrimmedTrackDuration(track) : 0);
    const effectiveEnd =
      trimEnd !== null && trimEnd > trimStart
        ? rawDuration > 0
          ? Math.min(rawDuration, trimEnd)
          : trimEnd
        : rawDuration;

    return {
      status: this.status,
      currentTrackId: track?.id ?? null,
      currentTrackName: track?.name ?? null,
      activeDeck: this.activeDeckId,
      currentTimeSec: this.currentTimeSec,
      durationSec: rawDuration,
      effectiveStartSec: trimStart,
      effectiveEndSec: Math.max(trimStart, effectiveEnd),
      trimStartSec: trimStart,
      trimEndSec: trimEnd,
      volume: track?.volume ?? 1,
      playing: this.status === 'playing',
      routing: { ...this.routing },
      capability: { ...this.capability },
      error: this.error,
    };
  }

  setQueue(tracks: AudioTrack[]): void {
    this.queue = [...tracks];
    // Refresh active track metadata if present in updated library
    for (const deck of [this.deckA, this.deckB]) {
      if (!deck?.track) continue;
      const updated = tracks.find((t) => t.id === deck.track?.id);
      if (updated) {
        const wasVolume = deck.track.volume;
        deck.track = updated;
        if (deck.id === this.activeDeckId && this.status !== 'fading-out') {
          if (Math.abs(wasVolume - updated.volume) > 0.001) {
            this.applyDeckVolume(deck, updated.volume, 0.05);
          }
        }
      }
    }
    this.emit();
  }

  private getDeck(id: AudioDeckId): DeckSlot | null {
    return id === 'A' ? this.deckA : this.deckB;
  }

  private ensureDecks(): boolean {
    if (typeof document === 'undefined') return false;
    if (!this.deckA) {
      this.deckA = this.createDeck('A');
    }
    if (!this.deckB) {
      this.deckB = this.createDeck('B');
    }
    return true;
  }

  private createDeck(id: AudioDeckId): DeckSlot {
    const el = document.createElement('audio');
    // CRITICAL: Must set crossOrigin BEFORE assigning src so Web Audio MediaElementAudioSourceNode
    // can read cdaudio:// streams without CORS silence.
    el.crossOrigin = 'anonymous';
    el.preload = 'auto';
    return {
      id,
      el,
      sourceNode: null,
      gainNode: null,
      track: null,
      generation: 0,
      fadeTimer: null,
      onLoadedHandler: null,
      onTimeUpdateHandler: null,
      onEndedHandler: null,
      onErrorHandler: null,
    };
  }

  private ensureAudioGraph(): void {
    if (!this.ensureDecks()) return;
    const Ctor = getAudioContextCtor();
    if (!Ctor) {
      this.capability = {
        ...this.capability,
        webAudioSupported: false,
        usingFallback: true,
        warning:
          this.capability.warning ??
          'Web Audio API is unavailable; using direct media element volume scaling without delay.',
      };
      return;
    }

    if (!this.ctx) {
      try {
        this.ctx = new Ctor();
        this.duckGainNode = this.ctx.createGain();
        this.masterGainNode = this.ctx.createGain();
        this.delayNode = this.ctx.createDelay(2.0);

        this.duckGainNode.connect(this.masterGainNode);
        this.masterGainNode.connect(this.delayNode);

        this.attachDeckToGraph(this.deckA!);
        this.attachDeckToGraph(this.deckB!);

        this.configureOutputRoute();
        this.applyGraphParameters();
      } catch (err) {
        this.ctx = null;
        this.duckGainNode = null;
        this.masterGainNode = null;
        this.delayNode = null;
        this.streamDestNode = null;
        this.capability = {
          ...this.capability,
          webAudioSupported: false,
          usingFallback: true,
          warning:
            err instanceof Error
              ? `Web Audio initialization failed (${err.message}); using direct playback fallback.`
              : 'Web Audio initialization failed; using direct playback fallback.',
        };
      }
    }
  }

  private attachDeckToGraph(deck: DeckSlot): void {
    if (!this.ctx || !this.duckGainNode) return;
    if (!deck.sourceNode) {
      deck.sourceNode = this.ctx.createMediaElementSource(deck.el);
    }
    if (!deck.gainNode) {
      deck.gainNode = this.ctx.createGain();
      deck.gainNode.gain.setValueAtTime(1, this.ctx.currentTime);
    }
    deck.sourceNode.connect(deck.gainNode);
    deck.gainNode.connect(this.duckGainNode);
  }

  private configureOutputRoute(): void {
    if (!this.ctx || !this.delayNode) return;

    const maxChannels = Math.max(1, this.ctx.destination.maxChannelCount || 2);
    const clampedChannels = Math.max(1, Math.min(this.routing.channelCount, maxChannels));
    try {
      this.ctx.destination.channelCount = clampedChannels;
    } catch {
      // Ignore platforms where destination.channelCount is read-only
    }

    const sinkSupported = isSetSinkIdSupported();
    const canStreamRoute =
      sinkSupported &&
      typeof this.ctx.createMediaStreamDestination === 'function' &&
      typeof document !== 'undefined';

    if (canStreamRoute) {
      if (!this.streamDestNode) {
        this.streamDestNode = this.ctx.createMediaStreamDestination();
      }
      if (!this.routedOutputEl) {
        const outEl = document.createElement('audio');
        outEl.autoplay = true;
        outEl.srcObject = this.streamDestNode.stream;
        this.routedOutputEl = outEl;
      }
      if (this.connectedToDestination) {
        try {
          this.delayNode.disconnect(this.ctx.destination);
        } catch {
          // Ignore disconnect error
        }
        this.connectedToDestination = false;
      }
      if (!this.connectedToStreamDest) {
        this.delayNode.connect(this.streamDestNode);
        this.connectedToStreamDest = true;
      }
      this.capability = {
        webAudioSupported: true,
        setSinkIdSupported: true,
        maxChannelCount: maxChannels,
        appliedChannelCount: this.ctx.destination.channelCount || clampedChannels,
        activeSinkId: this.routing.musicDeviceId,
        usingFallback: false,
        warning: null,
      };
      void this.applyRoutedOutputSink();
    } else {
      if (this.connectedToStreamDest && this.streamDestNode) {
        try {
          this.delayNode.disconnect(this.streamDestNode);
        } catch {
          // Ignore
        }
        this.connectedToStreamDest = false;
      }
      if (!this.connectedToDestination) {
        this.delayNode.connect(this.ctx.destination);
        this.connectedToDestination = true;
      }
      const needsSinkWarning = this.routing.musicDeviceId !== 'default';
      this.capability = {
        webAudioSupported: true,
        setSinkIdSupported: sinkSupported,
        maxChannelCount: maxChannels,
        appliedChannelCount: this.ctx.destination.channelCount || clampedChannels,
        activeSinkId: 'default',
        usingFallback: needsSinkWarning,
        warning: needsSinkWarning
          ? 'Routed output device selection is unavailable in this environment; playing through default system output.'
          : null,
      };
    }
  }

  private async applyRoutedOutputSink(): Promise<void> {
    if (!this.routedOutputEl) {
      if (!this.ctx && typeof document !== 'undefined') {
        // Direct deck fallback
        await Promise.all([
          applyMediaSinkId(this.deckA?.el, this.routing.musicDeviceId),
          applyMediaSinkId(this.deckB?.el, this.routing.musicDeviceId),
        ]);
      }
      return;
    }

    const res = await applyMediaSinkId(this.routedOutputEl, this.routing.musicDeviceId);
    if (!res.applied && this.ctx && this.delayNode && this.connectedToStreamDest && this.streamDestNode) {
      try {
        this.delayNode.disconnect(this.streamDestNode);
      } catch {
        // Ignore
      }
      this.connectedToStreamDest = false;
      if (!this.connectedToDestination) {
        this.delayNode.connect(this.ctx.destination);
        this.connectedToDestination = true;
      }
    }

    this.capability = {
      ...this.capability,
      setSinkIdSupported: res.supported,
      activeSinkId: res.applied ? res.deviceId : 'default',
      usingFallback: !res.applied && this.routing.musicDeviceId !== 'default',
      warning: res.warning,
    };

    try {
      await this.routedOutputEl.play();
    } catch {
      // Autoplay will resume once user interacts with play controls
    }
    this.emit();
  }

  private applyGraphParameters(): void {
    const duckGain = this.routing.duckingEnabled ? this.routing.duckingLevel : 1.0;
    const masterGain = dbToGain(this.routing.masterLevelDb);
    const delaySec = Math.max(0, Math.min(2.0, this.routing.delayMs / 1000));

    if (this.ctx && this.duckGainNode && this.masterGainNode && this.delayNode) {
      const now = this.ctx.currentTime;
      this.duckGainNode.gain.setTargetAtTime(duckGain, now, 0.06);
      this.masterGainNode.gain.setTargetAtTime(masterGain, now, 0.03);
      this.delayNode.delayTime.setTargetAtTime(delaySec, now, 0.02);

      const maxChannels = Math.max(1, this.ctx.destination.maxChannelCount || 2);
      const clampedChannels = Math.max(1, Math.min(this.routing.channelCount, maxChannels));
      try {
        this.ctx.destination.channelCount = clampedChannels;
      } catch {
        // Ignore
      }
      this.capability = {
        ...this.capability,
        maxChannelCount: maxChannels,
        appliedChannelCount: this.ctx.destination.channelCount || clampedChannels,
      };
    } else {
      // Fallback: direct HTMLAudioElement volume scaling
      const active = this.getDeck(this.activeDeckId);
      if (active?.track) {
        this.applyDeckVolume(active, active.track.volume, 0);
      }
    }
  }

  private applyDeckVolume(deck: DeckSlot, targetTrackVolume: number, rampSec: number): void {
    const clampedTrackVol = Math.max(0, Math.min(1, targetTrackVolume));
    if (this.ctx && deck.gainNode) {
      const now = this.ctx.currentTime;
      const param = deck.gainNode.gain;
      param.cancelScheduledValues(now);
      param.setValueAtTime(param.value, now);
      if (rampSec > 0.005) {
        param.linearRampToValueAtTime(clampedTrackVol, now + rampSec);
      } else {
        param.setValueAtTime(clampedTrackVol, now);
      }
      deck.el.volume = 1;
    } else {
      const duckGain = this.routing.duckingEnabled ? this.routing.duckingLevel : 1.0;
      const masterGain = dbToGain(this.routing.masterLevelDb);
      deck.el.volume = Math.max(0, Math.min(1, clampedTrackVol * duckGain * masterGain));
    }
  }

  private detachDeckListeners(deck: DeckSlot): void {
    if (deck.onLoadedHandler) {
      deck.el.removeEventListener('loadedmetadata', deck.onLoadedHandler);
      deck.onLoadedHandler = null;
    }
    if (deck.onTimeUpdateHandler) {
      deck.el.removeEventListener('timeupdate', deck.onTimeUpdateHandler);
      deck.onTimeUpdateHandler = null;
    }
    if (deck.onEndedHandler) {
      deck.el.removeEventListener('ended', deck.onEndedHandler);
      deck.onEndedHandler = null;
    }
    if (deck.onErrorHandler) {
      deck.el.removeEventListener('error', deck.onErrorHandler);
      deck.onErrorHandler = null;
    }
  }

  private stopDeckImmediate(deck: DeckSlot, clearTrack = true): void {
    deck.generation += 1;
    if (deck.fadeTimer) {
      clearTimeout(deck.fadeTimer);
      deck.fadeTimer = null;
    }
    this.detachDeckListeners(deck);
    try {
      deck.el.pause();
    } catch {
      // Ignore
    }
    if (clearTrack) {
      deck.track = null;
      deck.el.removeAttribute('src');
      try {
        deck.el.load();
      } catch {
        // Ignore
      }
    }
  }

  private fadeOutDeck(deck: DeckSlot, fadeMs: number, clearAfter = true): void {
    if (!deck.track) return;
    const gen = ++deck.generation;
    if (deck.fadeTimer) {
      clearTimeout(deck.fadeTimer);
      deck.fadeTimer = null;
    }
    this.detachDeckListeners(deck);

    if (fadeMs <= 10) {
      this.stopDeckImmediate(deck, clearAfter);
      return;
    }

    const fadeSec = fadeMs / 1000;
    this.applyDeckVolume(deck, 0, fadeSec);
    deck.fadeTimer = setTimeout(() => {
      if (deck.generation !== gen) return;
      deck.fadeTimer = null;
      this.stopDeckImmediate(deck, clearAfter);
    }, fadeMs + 30);
  }

  private cancelClearTimer(): void {
    this.clearGeneration += 1;
    if (this.clearTimer) {
      clearTimeout(this.clearTimer);
      this.clearTimer = null;
    }
  }

  updateRouting(nextSettings: Partial<AudioRoutingSettings>): void {
    const prevDevice = this.routing.musicDeviceId;
    this.routing = validateAudioRoutingSettings(
      { ...this.routing, ...nextSettings },
      this.routing,
    );
    this.applyGraphParameters();
    if (nextSettings.musicDeviceId !== undefined && this.routing.musicDeviceId !== prevDevice) {
      if (this.ctx) {
        this.configureOutputRoute();
      } else {
        void this.applyRoutedOutputSink();
      }
    }
    this.emit();
  }

  async playTrack(track: AudioTrack, queue?: AudioTrack[]): Promise<void> {
    if (queue) {
      this.queue = [...queue];
    }
    this.cancelClearTimer();
    this.error = null;

    if (!this.ensureDecks()) {
      this.error = 'Audio playback requires a browser DOM environment.';
      this.emit();
      return;
    }
    this.ensureAudioGraph();

    if (this.ctx && this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
      } catch {
        // Ignore resume failure
      }
    }
    if (this.routedOutputEl && this.routedOutputEl.paused) {
      try {
        await this.routedOutputEl.play();
      } catch {
        // Ignore autoplay warning
      }
    }

    const prevDeck = this.getDeck(this.activeDeckId);
    const nextDeckId: AudioDeckId = this.activeDeckId === 'A' ? 'B' : 'A';
    const nextDeck = this.getDeck(nextDeckId)!;

    const fadeMs = Math.max(0, Math.min(5000, this.routing.fadeDurationMs));
    if (prevDeck && prevDeck.track && this.status === 'playing') {
      this.fadeOutDeck(prevDeck, fadeMs, true);
    } else if (prevDeck) {
      this.stopDeckImmediate(prevDeck, true);
    }

    this.stopDeckImmediate(nextDeck, false);
    const gen = ++nextDeck.generation;
    nextDeck.track = track;
    this.activeDeckId = nextDeckId;

    const url = buildAudioProtocolUrl(track.filename);
    // Re-assert crossOrigin before assigning src
    nextDeck.el.crossOrigin = 'anonymous';
    nextDeck.el.src = url;

    const trimStart = Math.max(0, track.trimStartSec);
    this.currentTimeSec = trimStart;
    this.durationSec = track.durationSec ?? 0;
    this.status = 'playing';

    if (fadeMs > 10) {
      this.applyDeckVolume(nextDeck, 0, 0);
    } else {
      this.applyDeckVolume(nextDeck, track.volume, 0);
    }

    let endedForGen = false;
    const handleTrackFinished = () => {
      if (nextDeck.generation !== gen || endedForGen) return;
      endedForGen = true;
      void this.handleTrackEnd(track);
    };

    nextDeck.onLoadedHandler = () => {
      if (nextDeck.generation !== gen) return;
      if (Number.isFinite(nextDeck.el.duration) && nextDeck.el.duration > 0) {
        this.durationSec = nextDeck.el.duration;
      }
      if (trimStart > 0 && Math.abs(nextDeck.el.currentTime - trimStart) > 0.15) {
        try {
          nextDeck.el.currentTime = trimStart;
        } catch {
          // Ignore seek before ready
        }
      }
      this.emit();
    };

    nextDeck.onTimeUpdateHandler = () => {
      if (nextDeck.generation !== gen || this.activeDeckId !== nextDeckId) return;
      this.currentTimeSec = nextDeck.el.currentTime || 0;
      if (Number.isFinite(nextDeck.el.duration) && nextDeck.el.duration > 0) {
        this.durationSec = nextDeck.el.duration;
      }
      const trimEnd = track.trimEndSec;
      if (trimEnd !== null && trimEnd > trimStart && this.currentTimeSec >= trimEnd) {
        if (this.routing.playbackMode === 'loop') {
          try {
            nextDeck.el.currentTime = trimStart;
            this.currentTimeSec = trimStart;
            void nextDeck.el.play().catch(() => {});
          } catch {
            // Ignore
          }
        } else {
          try {
            nextDeck.el.pause();
          } catch {
            // Ignore
          }
          handleTrackFinished();
          return;
        }
      }
      this.emit();
    };

    nextDeck.onEndedHandler = () => {
      if (this.routing.playbackMode === 'loop' && nextDeck.generation === gen) {
        try {
          nextDeck.el.currentTime = trimStart;
          this.currentTimeSec = trimStart;
          void nextDeck.el.play().catch(() => {});
          this.emit();
          return;
        } catch {
          // Fall through
        }
      }
      handleTrackFinished();
    };

    nextDeck.onErrorHandler = () => {
      if (nextDeck.generation !== gen) return;
      this.error = `Could not play "${track.name}".`;
      this.status = 'stopped';
      this.emit();
    };

    nextDeck.el.addEventListener('loadedmetadata', nextDeck.onLoadedHandler);
    nextDeck.el.addEventListener('timeupdate', nextDeck.onTimeUpdateHandler);
    nextDeck.el.addEventListener('ended', nextDeck.onEndedHandler);
    nextDeck.el.addEventListener('error', nextDeck.onErrorHandler);

    this.emit();

    try {
      await nextDeck.el.play();
      if (nextDeck.generation !== gen) return;
      if (trimStart > 0 && nextDeck.el.readyState >= 1 && nextDeck.el.currentTime < trimStart) {
        try {
          nextDeck.el.currentTime = trimStart;
        } catch {
          // Ignore
        }
      }
      if (fadeMs > 10) {
        const fadeInSec = Math.min(fadeMs, 1800) / 1000;
        this.applyDeckVolume(nextDeck, track.volume, fadeInSec);
      }
    } catch (err) {
      if (nextDeck.generation !== gen) return;
      this.status = 'paused';
      this.error =
        err instanceof Error ? `Playback blocked or failed: ${err.message}` : 'Playback failed.';
      this.emit();
    }
  }

  private async handleTrackEnd(endedTrack: AudioTrack): Promise<void> {
    const orderedIds = this.queue.map((t) => t.id);
    const nextId = pickNextTrackId({
      orderedIds,
      currentId: endedTrack.id,
      mode: this.routing.playbackMode,
      shuffle: this.routing.shuffle,
      direction: 'next',
    });

    if (!nextId) {
      const deck = this.getDeck(this.activeDeckId);
      if (deck) {
        this.stopDeckImmediate(deck, false);
        try {
          deck.el.currentTime = Math.max(0, endedTrack.trimStartSec);
        } catch {
          // Ignore seek reset error
        }
      }
      this.status = 'stopped';
      this.currentTimeSec = Math.max(0, endedTrack.trimStartSec);
      this.emit();
      return;
    }

    const nextTrack = this.queue.find((t) => t.id === nextId);
    if (!nextTrack) {
      this.status = 'stopped';
      this.emit();
      return;
    }
    await this.playTrack(nextTrack);
  }

  pause(): void {
    this.cancelClearTimer();
    const deck = this.getDeck(this.activeDeckId);
    if (!deck || !deck.track) return;
    try {
      deck.el.pause();
    } catch {
      // Ignore
    }
    this.status = 'paused';
    this.emit();
  }

  async resume(): Promise<void> {
    this.cancelClearTimer();
    const deck = this.getDeck(this.activeDeckId);
    if (!deck || !deck.track) {
      if (this.queue.length > 0) {
        await this.playTrack(this.queue[0], this.queue);
      }
      return;
    }

    if (this.ctx && this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
      } catch {
        // Ignore
      }
    }
    if (this.routedOutputEl && this.routedOutputEl.paused) {
      try {
        await this.routedOutputEl.play();
      } catch {
        // Ignore
      }
    }

    const trimStart = Math.max(0, deck.track.trimStartSec);
    const trimEnd = deck.track.trimEndSec;
    if (
      deck.el.ended ||
      (trimEnd !== null && trimEnd > trimStart && deck.el.currentTime >= trimEnd)
    ) {
      try {
        deck.el.currentTime = trimStart;
        this.currentTimeSec = trimStart;
      } catch {
        // Ignore
      }
    }

    this.applyDeckVolume(deck, deck.track.volume, 0.08);
    try {
      await deck.el.play();
      this.status = 'playing';
      this.error = null;
    } catch (err) {
      this.error = err instanceof Error ? err.message : 'Unable to resume audio.';
    }
    this.emit();
  }

  async togglePlayPause(): Promise<void> {
    if (this.status === 'playing') {
      this.pause();
      return;
    }
    await this.resume();
  }

  seek(timeSec: number): void {
    const deck = this.getDeck(this.activeDeckId);
    if (!deck || !deck.track) return;
    const trimStart = Math.max(0, deck.track.trimStartSec);
    const snap = this.getSnapshot();
    const maxTime = snap.effectiveEndSec > trimStart ? snap.effectiveEndSec : Math.max(trimStart, snap.durationSec);
    const clamped =
      maxTime > trimStart
        ? Math.max(trimStart, Math.min(maxTime, timeSec))
        : Math.max(trimStart, timeSec);
    try {
      deck.el.currentTime = clamped;
    } catch {
      // Ignore seek errors before metadata loads
    }
    this.currentTimeSec = clamped;
    this.emit();
  }

  async next(): Promise<void> {
    if (this.queue.length === 0) return;
    const deck = this.getDeck(this.activeDeckId);
    const currentId = deck?.track?.id ?? null;
    const orderedIds = this.queue.map((t) => t.id);
    const mode = this.routing.playbackMode === 'stop' ? 'next' : this.routing.playbackMode;
    const nextId =
      pickNextTrackId({
        orderedIds,
        currentId,
        mode: mode === 'loop' ? 'next' : mode,
        shuffle: this.routing.shuffle,
        direction: 'next',
      }) ?? orderedIds[0];
    const target = this.queue.find((t) => t.id === nextId);
    if (target) {
      await this.playTrack(target);
    }
  }

  async prev(): Promise<void> {
    if (this.queue.length === 0) return;
    const deck = this.getDeck(this.activeDeckId);
    // If more than 3s into current track, restart track from trimStart
    const trimStart = deck?.track?.trimStartSec ?? 0;
    if (deck?.track && this.currentTimeSec - trimStart > 3) {
      this.seek(trimStart);
      return;
    }
    const currentId = deck?.track?.id ?? null;
    const orderedIds = this.queue.map((t) => t.id);
    const prevId =
      pickNextTrackId({
        orderedIds,
        currentId,
        mode: 'next',
        shuffle: this.routing.shuffle,
        direction: 'prev',
      }) ?? orderedIds[orderedIds.length - 1];
    const target = this.queue.find((t) => t.id === prevId);
    if (target) {
      await this.playTrack(target);
    }
  }

  clearAudio(): void {
    this.cancelClearTimer();
    const active = this.getDeck(this.activeDeckId);
    const other = this.getDeck(this.activeDeckId === 'A' ? 'B' : 'A');
    if (other) {
      this.stopDeckImmediate(other, true);
    }

    if (!active || !active.track) {
      this.status = 'stopped';
      this.currentTimeSec = 0;
      this.durationSec = 0;
      this.emit();
      return;
    }

    const fadeMs = Math.max(0, Math.min(5000, this.routing.fadeDurationMs));
    if (this.status !== 'playing' || fadeMs <= 10) {
      this.stopDeckImmediate(active, true);
      this.status = 'stopped';
      this.currentTimeSec = 0;
      this.durationSec = 0;
      this.emit();
      return;
    }

    const clearGen = this.clearGeneration;
    this.status = 'fading-out';
    this.fadeOutDeck(active, fadeMs, true);
    this.emit();

    this.clearTimer = setTimeout(() => {
      if (this.clearGeneration !== clearGen) return;
      this.clearTimer = null;
      this.status = 'stopped';
      this.currentTimeSec = 0;
      this.durationSec = 0;
      this.emit();
    }, fadeMs + 40);
  }

  dispose(): void {
    this.disposed = true;
    this.cancelClearTimer();
    if (this.deckA) this.stopDeckImmediate(this.deckA, true);
    if (this.deckB) this.stopDeckImmediate(this.deckB, true);
    if (this.routedOutputEl) {
      try {
        this.routedOutputEl.pause();
        this.routedOutputEl.srcObject = null;
      } catch {
        // Ignore
      }
      this.routedOutputEl = null;
    }
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.listeners.clear();
  }
}

export const audioEngine = new AudioEngine();
