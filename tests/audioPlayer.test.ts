import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioEngine } from '../src/renderer/audio/audioEngine';
import {
  AUDIO_LIBRARY_SCHEMA_VERSION,
  computePlaylistTotalDuration,
  computeTrimmedTrackDuration,
  createDefaultAudioRoutingSettings,
  createEmptyAudioLibrary,
  dbToGain,
  pickNextTrackId,
  validateAudioLibraryData,
  validateAudioRoutingSettings,
  validateAudioTrackPatch,
  type AudioTrack,
} from '../src/shared/audio';

function makeTrack(overrides: Partial<AudioTrack> = {}): AudioTrack {
  const now = '2026-01-01T00:00:00.000Z';
  return {
    id: 'trk-1',
    name: 'Pre-Service Pad',
    filename: 'pad.mp3',
    mimeType: 'audio/mpeg',
    sizeBytes: 1024,
    durationSec: 180,
    trimStartSec: 0,
    trimEndSec: null,
    volume: 0.9,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

class FakeAudioParam {
  value = 1;
  lastTarget: number | null = null;
  lastRamp: { value: number; endTime: number } | null = null;

  setValueAtTime(val: number, _time: number): void {
    this.value = val;
  }

  setTargetAtTime(val: number, _startTime: number, _timeConstant: number): void {
    this.value = val;
    this.lastTarget = val;
  }

  linearRampToValueAtTime(val: number, endTime: number): void {
    this.value = val;
    this.lastRamp = { value: val, endTime };
  }

  cancelScheduledValues(_time: number): void {
    // no-op
  }
}

class FakeAudioNode {
  connections: unknown[] = [];

  connect(dest: unknown): void {
    if (!this.connections.includes(dest)) {
      this.connections.push(dest);
    }
  }

  disconnect(dest?: unknown): void {
    if (dest === undefined) {
      this.connections = [];
    } else {
      this.connections = this.connections.filter((c) => c !== dest);
    }
  }
}

class FakeGainNode extends FakeAudioNode {
  gain = new FakeAudioParam();
}

class FakeDelayNode extends FakeAudioNode {
  delayTime = new FakeAudioParam();
}

class FakeMediaStreamDestNode extends FakeAudioNode {
  stream = { id: 'fake-media-stream' };
}

class FakeAudioContext {
  state: 'running' | 'suspended' | 'closed' = 'running';
  currentTime = 10;
  destination = {
    channelCount: 2,
    maxChannelCount: 8,
  };
  gainNodes: FakeGainNode[] = [];
  delayNodes: FakeDelayNode[] = [];
  streamDestNodes: FakeMediaStreamDestNode[] = [];

  createGain(): FakeGainNode {
    const node = new FakeGainNode();
    this.gainNodes.push(node);
    return node;
  }

  createDelay(_maxDelayTime?: number): FakeDelayNode {
    const node = new FakeDelayNode();
    this.delayNodes.push(node);
    return node;
  }

  createMediaElementSource(_el: unknown): FakeAudioNode {
    return new FakeAudioNode();
  }

  createMediaStreamDestination(): FakeMediaStreamDestNode {
    const node = new FakeMediaStreamDestNode();
    this.streamDestNodes.push(node);
    return node;
  }

  async resume(): Promise<void> {
    this.state = 'running';
  }

  async close(): Promise<void> {
    this.state = 'closed';
  }
}

class FakeAudioElement {
  private _src = '';
  private _crossOrigin: string | null = null;
  preload = '';
  autoplay = false;
  srcObject: unknown = null;
  volume = 1;
  currentTime = 0;
  duration = 120;
  readyState = 4;
  paused = true;
  ended = false;
  sinkId = '';
  crossOriginWasSetBeforeSrc = false;
  listeners = new Map<string, Set<() => void>>();

  get crossOrigin(): string | null {
    return this._crossOrigin;
  }

  set crossOrigin(val: string | null) {
    this._crossOrigin = val;
  }

  get src(): string {
    return this._src;
  }

  set src(val: string) {
    if (this._crossOrigin === 'anonymous') {
      this.crossOriginWasSetBeforeSrc = true;
    }
    this._src = val;
  }

  removeAttribute(name: string): void {
    if (name === 'src') {
      this._src = '';
    }
  }

  load(): void {
    // no-op
  }

  async play(): Promise<void> {
    this.paused = false;
    this.ended = false;
  }

  pause(): void {
    this.paused = true;
  }

  addEventListener(type: string, fn: () => void): void {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(fn);
  }

  removeEventListener(type: string, fn: () => void): void {
    this.listeners.get(type)?.delete(fn);
  }

  emit(type: string): void {
    const set = this.listeners.get(type);
    if (!set) return;
    for (const fn of [...set]) {
      fn();
    }
  }
}

describe('Audio Player, Routing & Shared Contracts (R4/R5)', () => {
  describe('dbToGain', () => {
    it('maps dB values accurately with -60 dB silent floor and +6 dB cap', () => {
      expect(dbToGain(-60)).toBe(0);
      expect(dbToGain(-120)).toBe(0);
      expect(dbToGain(0)).toBe(1);
      expect(dbToGain(6)).toBeCloseTo(1.99526, 4);
      expect(dbToGain(24)).toBeCloseTo(1.99526, 4);
      expect(dbToGain(Number.NaN)).toBe(1);
      expect(dbToGain(Number.POSITIVE_INFINITY)).toBe(1);
    });
  });

  describe('computeTrimmedTrackDuration & computePlaylistTotalDuration', () => {
    it('computes trimmed durations across trimStartSec, trimEndSec, and null durations', () => {
      expect(
        computeTrimmedTrackDuration({ durationSec: 120, trimStartSec: 10, trimEndSec: 55 }),
      ).toBe(45);
      expect(
        computeTrimmedTrackDuration({ durationSec: 120, trimStartSec: 15, trimEndSec: null }),
      ).toBe(105);
      expect(
        computeTrimmedTrackDuration({ durationSec: null, trimStartSec: 5, trimEndSec: null }),
      ).toBe(0);
      expect(
        computeTrimmedTrackDuration({ durationSec: 30, trimStartSec: 40, trimEndSec: null }),
      ).toBe(0);
    });

    it('sums trimmed durations for known tracks in a playlist and ignores missing IDs', () => {
      const tracks = [
        makeTrack({ id: 'a', durationSec: 100, trimStartSec: 10, trimEndSec: 40 }), // 30
        makeTrack({ id: 'b', durationSec: 90, trimStartSec: 5, trimEndSec: null }), // 85
        makeTrack({ id: 'c', durationSec: null, trimStartSec: 0, trimEndSec: null }), // 0
      ];
      const total = computePlaylistTotalDuration(
        { trackIds: ['a', 'missing', 'b', 'c'] },
        tracks,
      );
      expect(total).toBe(115);
    });
  });

  describe('pickNextTrackId', () => {
    const queue = ['t1', 't2', 't3'];

    it('handles empty queue, stop, loop, sequential wrap-around, and deterministic shuffle', () => {
      expect(
        pickNextTrackId({ orderedIds: [], currentId: null, mode: 'next', shuffle: false }),
      ).toBeNull();

      // stop mode ends after current track, or picks initial when currentId is null
      expect(
        pickNextTrackId({ orderedIds: queue, currentId: 't1', mode: 'stop', shuffle: false }),
      ).toBeNull();
      expect(
        pickNextTrackId({ orderedIds: queue, currentId: null, mode: 'stop', shuffle: false }),
      ).toBe('t1');

      // loop mode stays on current track
      expect(
        pickNextTrackId({ orderedIds: queue, currentId: 't2', mode: 'loop', shuffle: false }),
      ).toBe('t2');

      // next mode forward & backward wrap-around
      expect(
        pickNextTrackId({
          orderedIds: queue,
          currentId: 't3',
          mode: 'next',
          shuffle: false,
          direction: 'next',
        }),
      ).toBe('t1');
      expect(
        pickNextTrackId({
          orderedIds: queue,
          currentId: 't1',
          mode: 'next',
          shuffle: false,
          direction: 'prev',
        }),
      ).toBe('t3');

      // shuffle picks from remaining tracks deterministically
      expect(
        pickNextTrackId({
          orderedIds: queue,
          currentId: 't2',
          mode: 'next',
          shuffle: true,
          rng: () => 0,
        }),
      ).toBe('t1');
      expect(
        pickNextTrackId({
          orderedIds: queue,
          currentId: 't2',
          mode: 'next',
          shuffle: true,
          rng: () => 0.99,
        }),
      ).toBe('t3');

      // single-track queue in shuffle mode returns that track
      expect(
        pickNextTrackId({
          orderedIds: ['only'],
          currentId: 'only',
          mode: 'next',
          shuffle: true,
          rng: () => 0.5,
        }),
      ).toBe('only');
    });
  });

  describe('Validation helpers (track patch, library, routing)', () => {
    it('validates and clamps AudioTrack patches', () => {
      expect(() => validateAudioTrackPatch(makeTrack(), 'not-an-object')).toThrow();

      const updated = validateAudioTrackPatch(makeTrack(), {
        name: '  Sunday Warmup  ',
        durationSec: 215.456,
        trimStartSec: 30,
        trimEndSec: 20, // <= trimStartSec -> cleared to null
        volume: 1.5, // clamped to 1
      });
      expect(updated.name).toBe('Sunday Warmup');
      expect(updated.durationSec).toBe(215.46);
      expect(updated.trimStartSec).toBe(30);
      expect(updated.trimEndSec).toBeNull();
      expect(updated.volume).toBe(1);

      const validEnd = validateAudioTrackPatch(updated, { trimEndSec: 120.5 });
      expect(validEnd.trimEndSec).toBe(120.5);
    });

    it('sanitizes AudioLibraryData, dropping unsafe filenames and duplicate IDs', () => {
      expect(validateAudioLibraryData(null)).toEqual(createEmptyAudioLibrary());

      const lib = validateAudioLibraryData({
        schemaVersion: 99,
        tracks: [
          { id: 't1', name: 'Safe Track', filename: 'worship.mp3', sizeBytes: 500, volume: 0.8 },
          { id: 't1', name: 'Duplicate', filename: 'dup.mp3' },
          { id: 'bad1', name: 'Traversal', filename: '../secret.mp3' },
          { id: 'bad2', name: 'Reserved', filename: 'con.mp3' },
          { id: 'bad3', name: 'Bad Ext', filename: 'script.exe' },
        ],
        playlists: [
          { id: 'pl1', name: 'Pre-Service', trackIds: ['t1', 't1', 't2'] },
          { id: 'pl1', name: 'Dup PL', trackIds: [] },
          { id: 'pl2', name: '   ', trackIds: [] },
        ],
      });

      expect(lib.schemaVersion).toBe(AUDIO_LIBRARY_SCHEMA_VERSION);
      expect(lib.tracks).toHaveLength(1);
      expect(lib.tracks[0].filename).toBe('worship.mp3');
      expect(lib.playlists).toHaveLength(1);
      expect(lib.playlists[0].trackIds).toEqual(['t1', 't2']);
    });

    it('clamps AudioRoutingSettings and restricts channelCount to 2|4|8|16', () => {
      const defaults = createDefaultAudioRoutingSettings();
      expect(defaults.channelCount).toBe(2);

      const clamped = validateAudioRoutingSettings({
        channelCount: 6, // invalid -> fallback to 2
        masterLevelDb: 20, // clamp to 6
        delayMs: 900, // clamp to 500
        fadeDurationMs: 12000, // clamp to 5000
        duckingEnabled: true,
        duckingLevel: 0.01, // clamp to 0.05
        playbackMode: 'loop',
        shuffle: true,
      });
      expect(clamped.channelCount).toBe(2);
      expect(clamped.masterLevelDb).toBe(6);
      expect(clamped.delayMs).toBe(500);
      expect(clamped.fadeDurationMs).toBe(5000);
      expect(clamped.duckingEnabled).toBe(true);
      expect(clamped.duckingLevel).toBe(0.05);
      expect(clamped.playbackMode).toBe('loop');
      expect(clamped.shuffle).toBe(true);

      const lower = validateAudioRoutingSettings({
        channelCount: 16,
        masterLevelDb: -99,
        delayMs: -15,
        fadeDurationMs: -10,
        duckingLevel: 0.99,
        playbackMode: 'invalid',
      });
      expect(lower.channelCount).toBe(16);
      expect(lower.masterLevelDb).toBe(-60);
      expect(lower.delayMs).toBe(0);
      expect(lower.fadeDurationMs).toBe(0);
      expect(lower.duckingLevel).toBe(0.8);
      expect(lower.playbackMode).toBe('next');
    });
  });

  describe('AudioEngine state, routing, crossOrigin & playback', () => {
    const origDocument = (globalThis as { document?: unknown }).document;
    const origWindow = (globalThis as { window?: unknown }).window;
    const origHtmlMedia = (globalThis as { HTMLMediaElement?: unknown }).HTMLMediaElement;

    let createdAudioEls: FakeAudioElement[] = [];
    let createdContexts: FakeAudioContext[] = [];
    let sinkRejectError: Error | null = null;
    let lastSinkCalls: string[] = [];

    function setupDomEnv(options: { withSetSinkId: boolean }): void {
      createdAudioEls = [];
      createdContexts = [];
      sinkRejectError = null;
      lastSinkCalls = [];

      class MockHTMLMediaElement {}
      if (options.withSetSinkId) {
        (MockHTMLMediaElement.prototype as unknown as { setSinkId: (id: string) => Promise<void> }).setSinkId =
          async function (this: FakeAudioElement, id: string) {
            lastSinkCalls.push(id);
            if (sinkRejectError) throw sinkRejectError;
            this.sinkId = id;
          };
      }

      (globalThis as { HTMLMediaElement?: unknown }).HTMLMediaElement = MockHTMLMediaElement;
      (globalThis as { document?: unknown }).document = {
        createElement: (tag: string) => {
          if (tag !== 'audio') throw new Error(`Unexpected tag: ${tag}`);
          const el = new FakeAudioElement();
          if (options.withSetSinkId) {
            (el as unknown as { setSinkId: (id: string) => Promise<void> }).setSinkId = async (
              id: string,
            ) => {
              lastSinkCalls.push(id);
              if (sinkRejectError) throw sinkRejectError;
              el.sinkId = id;
            };
          }
          createdAudioEls.push(el);
          return el;
        },
      };
      (globalThis as { window?: unknown }).window = {
        AudioContext: class extends FakeAudioContext {
          constructor() {
            super();
            createdContexts.push(this);
          }
        },
      };
    }

    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
      (globalThis as { document?: unknown }).document = origDocument;
      (globalThis as { window?: unknown }).window = origWindow;
      (globalThis as { HTMLMediaElement?: unknown }).HTMLMediaElement = origHtmlMedia;
    });

    it('sets crossOrigin="anonymous" before src, updates routing/ducking parameters, and handles queue/trim', async () => {
      setupDomEnv({ withSetSinkId: true });
      const engine = new AudioEngine({ fadeDurationMs: 0, playbackMode: 'next' });
      const t1 = makeTrack({ id: 't1', name: 'Track One', filename: 'one.mp3', durationSec: 120, trimStartSec: 10, trimEndSec: 50, volume: 0.8 });
      const t2 = makeTrack({ id: 't2', name: 'Track Two', filename: 'two.mp3', durationSec: 90, trimStartSec: 0, trimEndSec: null, volume: 0.6 });

      await engine.playTrack(t1, [t1, t2]);

      const snap1 = engine.getSnapshot();
      expect(snap1.status).toBe('playing');
      expect(snap1.currentTrackId).toBe('t1');
      expect(snap1.effectiveStartSec).toBe(10);
      expect(snap1.effectiveEndSec).toBe(50);

      // Deck A and Deck B exist, and active deck had crossOrigin set before src
      const activeEl = createdAudioEls.find((el) => el.src.includes('one.mp3'));
      expect(activeEl).toBeDefined();
      expect(activeEl!.crossOrigin).toBe('anonymous');
      expect(activeEl!.crossOriginWasSetBeforeSrc).toBe(true);
      expect(activeEl!.src).toBe('cdaudio://local/one.mp3');

      // Update routing: master dB, delay, channelCount, ducking
      engine.updateRouting({
        masterLevelDb: -6,
        delayMs: 120,
        channelCount: 8,
        duckingEnabled: true,
        duckingLevel: 0.25,
      });

      const ctx = createdContexts[0];
      expect(ctx).toBeDefined();
      // gainNodes[0] = duckGainNode, gainNodes[1] = masterGainNode
      expect(ctx.gainNodes[0].gain.lastTarget).toBeCloseTo(0.25, 4);
      expect(ctx.gainNodes[1].gain.lastTarget).toBeCloseTo(dbToGain(-6), 4);
      expect(ctx.delayNodes[0].delayTime.lastTarget).toBeCloseTo(0.12, 4);
      expect(ctx.destination.channelCount).toBe(8);

      // Seek clamps within [effectiveStartSec, effectiveEndSec]
      engine.seek(2);
      expect(engine.getSnapshot().currentTimeSec).toBe(10);
      engine.seek(75);
      expect(engine.getSnapshot().currentTimeSec).toBe(50);

      // Pause & togglePlayPause
      engine.pause();
      expect(engine.getSnapshot().status).toBe('paused');
      await engine.togglePlayPause();
      expect(engine.getSnapshot().status).toBe('playing');

      // Trigger trimEndSec enforcement via timeupdate -> advances to t2
      activeEl!.currentTime = 50;
      activeEl!.emit('timeupdate');
      await vi.runAllTimersAsync();

      expect(engine.getSnapshot().currentTrackId).toBe('t2');

      // prev() when <= 3s into track wraps/steps back to t1
      await engine.prev();
      expect(engine.getSnapshot().currentTrackId).toBe('t1');

      // clearAudio() immediate stop when fadeDurationMs === 0
      engine.clearAudio();
      expect(engine.getSnapshot().status).toBe('stopped');
      expect(engine.getSnapshot().currentTrackId).toBeNull();

      engine.dispose();
    });

    it('reports setSinkId fallback capability when setSinkId is missing or fails, and fades out on clearAudio', async () => {
      setupDomEnv({ withSetSinkId: false });
      const engineNoSink = new AudioEngine({ musicDeviceId: 'usb-dac-1', fadeDurationMs: 400 });
      const t1 = makeTrack({ id: 't1', filename: 'one.mp3' });

      await engineNoSink.playTrack(t1, [t1]);
      const noSinkSnap = engineNoSink.getSnapshot();
      expect(noSinkSnap.capability.setSinkIdSupported).toBe(false);
      expect(noSinkSnap.capability.usingFallback).toBe(true);
      expect(noSinkSnap.capability.activeSinkId).toBe('default');
      expect(noSinkSnap.capability.warning).toBeTruthy();

      // clearAudio enters fading-out then transitions to stopped after fadeDurationMs + 40
      engineNoSink.clearAudio();
      expect(engineNoSink.getSnapshot().status).toBe('fading-out');
      await vi.advanceTimersByTimeAsync(450);
      expect(engineNoSink.getSnapshot().status).toBe('stopped');
      expect(engineNoSink.getSnapshot().currentTrackId).toBeNull();
      engineNoSink.dispose();

      // Now test setSinkId present, then rejecting on device switch
      setupDomEnv({ withSetSinkId: true });
      const engineWithSink = new AudioEngine({ musicDeviceId: 'usb-dac-2', fadeDurationMs: 0 });
      await engineWithSink.playTrack(t1, [t1]);
      await vi.runAllTimersAsync();

      expect(lastSinkCalls).toContain('usb-dac-2');
      expect(engineWithSink.getSnapshot().capability.setSinkIdSupported).toBe(true);
      expect(engineWithSink.getSnapshot().capability.activeSinkId).toBe('usb-dac-2');
      expect(engineWithSink.getSnapshot().capability.usingFallback).toBe(false);

      sinkRejectError = new Error('Device disconnected');
      engineWithSink.updateRouting({ musicDeviceId: 'usb-dac-3' });
      await vi.runAllTimersAsync();

      const fallbackSnap = engineWithSink.getSnapshot();
      expect(fallbackSnap.capability.usingFallback).toBe(true);
      expect(fallbackSnap.capability.activeSinkId).toBe('default');
      expect(fallbackSnap.capability.warning).toContain('Device disconnected');
      engineWithSink.dispose();
    });
  });
});
