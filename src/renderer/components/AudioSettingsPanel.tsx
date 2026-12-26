import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, RefreshCw, RotateCcw, Speaker, Volume2 } from 'lucide-react';
import type { AudioChannelCount, AudioRoutingSettings } from '@shared/audio';
import {
  applyMediaSinkId,
  audioEngine,
  isSetSinkIdSupported,
  type AudioRoutingCapability,
} from '../audio/audioEngine';

export { applyMediaSinkId, isSetSinkIdSupported };

export interface AudioOutputDeviceOption {
  deviceId: string;
  label: string;
}

export interface AudioDeviceEnumerationResult {
  devices: AudioOutputDeviceOption[];
  enumerationSupported: boolean;
  hasBlankLabels: boolean;
  error: string | null;
}

export async function enumerateAudioOutputDevices(): Promise<AudioDeviceEnumerationResult> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.enumerateDevices !== 'function'
  ) {
    return {
      devices: [],
      enumerationSupported: false,
      hasBlankLabels: false,
      error: 'navigator.mediaDevices.enumerateDevices() is unavailable in this environment.',
    };
  }

  try {
    const all = await navigator.mediaDevices.enumerateDevices();
    const outputs = all.filter((d) => d.kind === 'audiooutput');
    let hasBlankLabels = false;
    const mapped: AudioOutputDeviceOption[] = outputs.map((d, idx) => {
      const trimmed = (d.label || '').trim();
      if (!trimmed) {
        hasBlankLabels = true;
      }
      const id = d.deviceId || (idx === 0 ? 'default' : `audiooutput-${idx}`);
      const fallbackLabel =
        id === 'default'
          ? 'System Default Output'
          : id === 'communications'
            ? 'System Communications Output'
            : `Audio Output ${idx + 1}`;
      return {
        deviceId: id,
        label: trimmed || fallbackLabel,
      };
    });

    const deduped: AudioOutputDeviceOption[] = [];
    const seen = new Set<string>();
    for (const item of mapped) {
      if (seen.has(item.deviceId)) continue;
      seen.add(item.deviceId);
      deduped.push(item);
    }

    return {
      devices: deduped,
      enumerationSupported: true,
      hasBlankLabels,
      error: null,
    };
  } catch (err) {
    return {
      devices: [],
      enumerationSupported: true,
      hasBlankLabels: false,
      error: err instanceof Error ? err.message : 'Unable to enumerate audio output devices.',
    };
  }
}

export interface AudioSettingsPanelProps {
  audioSettings: AudioRoutingSettings;
  onSaveAudioSettings: (patch: Partial<AudioRoutingSettings>) => void;
  capability?: AudioRoutingCapability;
}

const CHANNEL_OPTIONS: Array<{ count: AudioChannelCount; label: string; hint: string }> = [
  { count: 2, label: '2 Channels', hint: 'Stereo' },
  { count: 4, label: '4 Channels', hint: 'Quad' },
  { count: 8, label: '8 Channels', hint: '7.1 / Multi' },
  { count: 16, label: '16 Channels', hint: 'Multi-bus' },
];

export const AudioSettingsPanel: React.FC<AudioSettingsPanelProps> = ({
  audioSettings,
  onSaveAudioSettings,
  capability: externalCapability,
}) => {
  const [engineCapability, setEngineCapability] = useState<AudioRoutingCapability>(
    () => audioEngine.getSnapshot().capability,
  );
  const capability = externalCapability ?? engineCapability;

  const [devices, setDevices] = useState<AudioOutputDeviceOption[]>([]);
  const [enumerationSupported, setEnumerationSupported] = useState(true);
  const [hasBlankLabels, setHasBlankLabels] = useState(false);
  const [deviceError, setDeviceError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const sinkSupported = capability.setSinkIdSupported || isSetSinkIdSupported();

  useEffect(() => {
    if (externalCapability) return;
    return audioEngine.subscribe((snap) => {
      setEngineCapability(snap.capability);
    });
  }, [externalCapability]);

  useEffect(() => {
    audioEngine.updateRouting(audioSettings);
  }, [audioSettings]);

  const refreshDevices = useCallback(async () => {
    setRefreshing(true);
    const result = await enumerateAudioOutputDevices();
    setDevices(result.devices);
    setEnumerationSupported(result.enumerationSupported);
    setHasBlankLabels(result.hasBlankLabels);
    setDeviceError(result.error);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    void refreshDevices();
    if (
      typeof navigator !== 'undefined' &&
      navigator.mediaDevices &&
      typeof navigator.mediaDevices.addEventListener === 'function'
    ) {
      const handleDeviceChange = () => {
        void refreshDevices();
      };
      navigator.mediaDevices.addEventListener('devicechange', handleDeviceChange);
      return () => {
        navigator.mediaDevices.removeEventListener('devicechange', handleDeviceChange);
      };
    }
    return undefined;
  }, [refreshDevices]);

  const updateAudio = (patch: Partial<AudioRoutingSettings>) => {
    audioEngine.updateRouting(patch);
    onSaveAudioSettings(patch);
  };

  const renderDeviceOptions = (selectedId: string) => {
    const hasDefaultEntry = devices.some((d) => d.deviceId === 'default');
    const hasSelected =
      selectedId === 'default' || devices.some((d) => d.deviceId === selectedId);
    return (
      <>
        {!hasDefaultEntry && <option value="default">System Default Output</option>}
        {devices.map((d) => (
          <option key={d.deviceId} value={d.deviceId}>
            {d.label}
          </option>
        ))}
        {!hasSelected && (
          <option value={selectedId}>Saved Device ({selectedId.slice(0, 12)}… — unavailable)</option>
        )}
      </>
    );
  };

  const needsFallbackNote =
    !sinkSupported ||
    !enumerationSupported ||
    hasBlankLabels ||
    Boolean(deviceError) ||
    capability.usingFallback ||
    Boolean(capability.warning);

  return (
    <div className="cd-audio-settings">
      {/* Output Channel Count */}
      <div className="card-box">
        <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
          <span className="rail-section-label">Output Channel Configuration</span>
          <span className="cd-audio-hw-badge">
            {capability.webAudioSupported
              ? `Detected max: ${capability.maxChannelCount} ch · Active: ${capability.appliedChannelCount} ch`
              : 'Web Audio unavailable (direct fallback)'}
          </span>
        </div>

        <div className="cd-audio-channels-grid">
          {CHANNEL_OPTIONS.map((opt) => {
            const active = audioSettings.channelCount === opt.count;
            const exceedsHardware =
              capability.webAudioSupported && opt.count > capability.maxChannelCount;
            return (
              <button
                key={opt.count}
                type="button"
                className={`btn-secondary cd-audio-channel-btn ${active ? 'is-toggled' : ''}`}
                onClick={() => updateAudio({ channelCount: opt.count })}
              >
                <strong>{opt.label}</strong>
                <span>
                  {opt.hint}
                  {exceedsHardware ? ` (clamped to ${capability.maxChannelCount} ch)` : ''}
                </span>
              </button>
            );
          })}
        </div>

        <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
          Requests multichannel bus layout up to your audio interface&apos;s{' '}
          <code>AudioContext.destination.maxChannelCount</code>.
        </span>
      </div>

      {/* Per-Output Device Routing */}
      <div className="card-box">
        <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
          <span className="rail-section-label">Per-Output Audio Device Routing</span>
          <button
            type="button"
            className="btn-secondary"
            style={{ height: 26, fontSize: 11 }}
            disabled={refreshing}
            onClick={() => void refreshDevices()}
          >
            <RefreshCw size={12} />
            <span>{refreshing ? 'Refreshing…' : 'Refresh Devices'}</span>
          </button>
        </div>

        <div className="form-grid">
          <label className="field">
            <span>Background Music (Music Dock)</span>
            <select
              className="select"
              aria-label="Background Music output device"
              disabled={!sinkSupported && devices.length === 0}
              value={audioSettings.musicDeviceId}
              onChange={(e) => updateAudio({ musicDeviceId: e.target.value })}
            >
              {renderDeviceOptions(audioSettings.musicDeviceId)}
            </select>
          </label>

          <label className="field">
            <span>Video / Media Slide</span>
            <select
              className="select"
              aria-label="Video and Media Slide output device"
              disabled={!sinkSupported && devices.length === 0}
              value={audioSettings.mediaDeviceId}
              onChange={(e) => updateAudio({ mediaDeviceId: e.target.value })}
            >
              {renderDeviceOptions(audioSettings.mediaDeviceId)}
            </select>
          </label>

          <label className="field">
            <span>Preview / Inspector</span>
            <select
              className="select"
              aria-label="Preview and Inspector output device"
              disabled={!sinkSupported && devices.length === 0}
              value={audioSettings.previewDeviceId}
              onChange={(e) => updateAudio({ previewDeviceId: e.target.value })}
            >
              {renderDeviceOptions(audioSettings.previewDeviceId)}
            </select>
          </label>
        </div>

        {needsFallbackNote && (
          <div className="cd-audio-fallback-note" role="status">
            <AlertTriangle size={14} style={{ flexShrink: 0, marginTop: 1 }} />
            <div>
              {!sinkSupported && (
                <div>
                  <strong>Per-device routing fallback:</strong>{' '}
                  <code>HTMLMediaElement.setSinkId()</code> is not supported in this runtime, so
                  audio plays through the OS default output device.
                </div>
              )}
              {!enumerationSupported && (
                <div>
                  Device enumeration is unavailable in this environment; using system default output.
                </div>
              )}
              {deviceError && <div>Device scan note: {deviceError}</div>}
              {hasBlankLabels && (
                <div>
                  Some OS audio device names are hidden by browser/OS privacy policy until audio
                  device access is granted, or only the default device is exposed.
                </div>
              )}
              {capability.warning && <div>{capability.warning}</div>}
            </div>
          </div>
        )}
      </div>

      {/* Master Level, Delay & Ducking */}
      <div className="card-box">
        <span className="rail-section-label">Master Gain, Alignment Delay &amp; Ducking</span>

        <div className="cd-audio-dsp-grid">
          <div className="cd-audio-control-card">
            <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
              <span className="row-wrap" style={{ gap: 6, fontSize: 12, fontWeight: 600 }}>
                <Volume2 size={13} style={{ color: 'var(--accent)' }} />
                <span>Master Level</span>
              </span>
              <div className="row-wrap" style={{ gap: 6 }}>
                <span className="cd-audio-readout">
                  {audioSettings.masterLevelDb <= -60
                    ? '-60 dB (Muted)'
                    : `${audioSettings.masterLevelDb > 0 ? '+' : ''}${audioSettings.masterLevelDb.toFixed(1)} dB`}
                </span>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ height: 22, fontSize: 10.5, padding: '0 7px' }}
                  disabled={audioSettings.masterLevelDb === 0}
                  onClick={() => updateAudio({ masterLevelDb: 0 })}
                >
                  <RotateCcw size={10} />
                  <span>0 dB</span>
                </button>
              </div>
            </div>
            <input
              type="range"
              aria-label="Master Level dB"
              min={-60}
              max={6}
              step={0.5}
              value={audioSettings.masterLevelDb}
              onChange={(e) => updateAudio({ masterLevelDb: Number(e.target.value) })}
            />
            <div className="cd-audio-scale-marks">
              <span>-60 dB</span>
              <span>-24 dB</span>
              <span>0 dB</span>
              <span>+6 dB</span>
            </div>
          </div>

          <div className="cd-audio-control-card">
            <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
              <span className="row-wrap" style={{ gap: 6, fontSize: 12, fontWeight: 600 }}>
                <Speaker size={13} style={{ color: 'var(--accent)' }} />
                <span>Audio Delay</span>
              </span>
              <div className="row-wrap" style={{ gap: 6 }}>
                <input
                  type="number"
                  className="input"
                  aria-label="Audio Delay milliseconds"
                  style={{ width: 72, height: 24, padding: '2px 6px', fontSize: 11.5 }}
                  min={0}
                  max={500}
                  step={5}
                  value={audioSettings.delayMs}
                  onChange={(e) =>
                    updateAudio({
                      delayMs: Math.max(0, Math.min(500, Math.round(Number(e.target.value) || 0))),
                    })
                  }
                />
                <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>ms</span>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ height: 22, fontSize: 10.5, padding: '0 7px' }}
                  disabled={audioSettings.delayMs === 0}
                  onClick={() => updateAudio({ delayMs: 0 })}
                >
                  0 ms
                </button>
              </div>
            </div>
            <input
              type="range"
              aria-label="Audio Delay slider"
              min={0}
              max={500}
              step={5}
              value={audioSettings.delayMs}
              onChange={(e) => updateAudio({ delayMs: Number(e.target.value) })}
            />
            <div className="cd-audio-scale-marks">
              <span>0 ms</span>
              <span>125 ms</span>
              <span>250 ms</span>
              <span>500 ms</span>
            </div>
          </div>
        </div>

        <div className="cd-audio-duck-row">
          <label className="row-wrap" style={{ fontSize: 12, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={audioSettings.duckingEnabled}
              onChange={(e) => updateAudio({ duckingEnabled: e.target.checked })}
            />
            <span>Speaker Ducking Active</span>
          </label>
          <label className="row-wrap" style={{ flex: 1, justifyContent: 'flex-end', gap: 8 }}>
            <span style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
              Ducking Target: <strong>{Math.round(audioSettings.duckingLevel * 100)}%</strong>
            </span>
            <input
              type="range"
              aria-label="Ducking attenuation level"
              style={{ width: 140 }}
              min={0.05}
              max={0.8}
              step={0.05}
              value={audioSettings.duckingLevel}
              onChange={(e) => updateAudio({ duckingLevel: Number(e.target.value) })}
            />
          </label>
        </div>
      </div>
    </div>
  );
};
