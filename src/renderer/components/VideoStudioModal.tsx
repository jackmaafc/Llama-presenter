import React, { useEffect, useRef, useState } from 'react';
import { Download, Film, Sparkles, X } from 'lucide-react';
import {
  VIDEO_COLORWAYS,
  VIDEO_LOOKS,
  VIDEO_RESOLUTION_PRESETS,
  getVideoBitrate,
  renderProceduralFrame,
  type VideoLookId,
  type VideoQualityPreset,
} from '@shared/videoStudio';
import type { ExternalToolsStatus } from '@shared/presentations';
import type { MediaItem } from '@shared/media';
import { getApi } from '../utils/api';

interface VideoStudioModalProps {
  externalTools: ExternalToolsStatus | null;
  onClose: () => void;
  onSavedToMedia: (item: MediaItem) => void;
}

export const VideoStudioModal: React.FC<VideoStudioModalProps> = ({
  externalTools,
  onClose,
  onSavedToMedia,
}) => {
  const [lookId, setLookId] = useState<VideoLookId>('dawn-rays');
  const [colors, setColors] = useState<[string, string, string]>(VIDEO_LOOKS[0].defaultColors);
  const [speed, setSpeed] = useState(1);
  const [durationSec, setDurationSec] = useState(8);
  const [resId, setResId] = useState('720p');
  const [quality, setQuality] = useState<VideoQualityPreset>('standard');
  const [title, setTitle] = useState('Dawn Rays Loop');
  const [rendering, setRendering] = useState(false);
  const [alsoExportMp4, setAlsoExportMp4] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const start = performance.now();
    const tick = (now: number) => {
      const canvas = previewCanvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const elapsedSec = (now - start) / 1000;
          const progress = (elapsedSec % durationSec) / durationSec;
          renderProceduralFrame(ctx, canvas.width, canvas.height, progress, {
            lookId,
            colors,
            speed,
          });
        }
      }
      rafRef.current = window.requestAnimationFrame(tick);
    };
    rafRef.current = window.requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
    };
  }, [lookId, colors, speed, durationSec]);

  const handleSelectLook = (id: VideoLookId) => {
    setLookId(id);
    const def = VIDEO_LOOKS.find((l) => l.id === id);
    if (def) {
      setColors([...def.defaultColors]);
      setTitle(`${def.name} Loop`);
    }
  };

  const handleRenderAndSave = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    const preset = VIDEO_RESOLUTION_PRESETS.find((r) => r.id === resId) || VIDEO_RESOLUTION_PRESETS[0];

    if (typeof MediaRecorder === 'undefined') {
      setErrorMsg('Video recording (MediaRecorder) is unavailable in this environment.');
      return;
    }

    const mimeCandidates = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
    const mimeType = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';
    if (!mimeType) {
      setErrorMsg('WebM encoding is not supported by this system.');
      return;
    }

    setRendering(true);
    setProgressPct(0);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = preset.width;
      canvas.height = preset.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D context unavailable.');

      const fps = quality === 'draft' ? 24 : 30;
      const stream = canvas.captureStream(fps);
      const recorder = new MediaRecorder(stream, {
        mimeType,
        videoBitsPerSecond: getVideoBitrate(quality, preset.width, preset.height),
      });

      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      const done = new Promise<Blob>((resolve, reject) => {
        recorder.onstop = () => resolve(new Blob(chunks, { type: 'video/webm' }));
        recorder.onerror = () => reject(new Error('Video recorder failed while encoding.'));
      });

      recorder.start();
      const totalMs = durationSec * 1000;
      const startTime = performance.now();

      await new Promise<void>((resolve) => {
        const step = () => {
          const elapsed = performance.now() - startTime;
          const prog = Math.min(1, elapsed / totalMs);
          renderProceduralFrame(ctx, canvas.width, canvas.height, prog % 1, {
            lookId,
            colors,
            speed,
          });
          setProgressPct(Math.round(prog * 100));
          if (elapsed >= totalMs) {
            resolve();
            return;
          }
          window.setTimeout(step, Math.round(1000 / fps));
        };
        step();
      });

      recorder.stop();
      stream.getTracks().forEach((t) => t.stop());
      const blob = await done;
      const buffer = new Uint8Array(await blob.arrayBuffer());
      const safeStem = title.trim().replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 60) || lookId;
      const res = await getApi().importMediaBuffer({
        filename: `${safeStem}.webm`,
        bytes: buffer,
      });
      if (!res.ok || !res.data) {
        throw new Error(res.error || 'Could not save rendered video to Media Library.');
      }
      onSavedToMedia(res.data);
      if (alsoExportMp4 && externalTools?.ffmpegInstalled) {
        setStatusMsg(`Saved WebM — transcoding H.264 MP4 via local FFmpeg…`);
        const mp4Res = await getApi().convertMediaToMp4(res.data.id);
        if (mp4Res.ok && mp4Res.data) {
          onSavedToMedia(mp4Res.data);
          setStatusMsg(`Saved WebM and H.264 MP4 ("${mp4Res.data.name}") to Media Library!`);
        } else {
          setStatusMsg(`Saved WebM (${(buffer.byteLength / (1024 * 1024)).toFixed(2)} MB). MP4 transcode skipped: ${mp4Res.error || 'FFmpeg error'}`);
        }
      } else {
        setStatusMsg(`Saved "${res.data.name}" (${(buffer.byteLength / (1024 * 1024)).toFixed(2)} MB) to Media Library!`);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Render failed.');
    } finally {
      setRendering(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Background Video Maker">
      <div className="modal-dialog wide">
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Sparkles size={18} color="var(--accent)" />
            <h2 className="modal-title">Background Video Maker (Local Procedural Loops)</h2>
          </div>
          <button type="button" className="btn-icon" onClick={onClose} aria-label="Close" disabled={rendering}>
            <X size={18} />
          </button>
        </div>

        <div className="modal-body" style={{ display: 'grid', gridTemplateColumns: '1.15fr 1fr', gap: 14 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ borderRadius: 10, overflow: 'hidden', border: '1px solid var(--border-subtle)', background: '#09090b' }}>
              <canvas ref={previewCanvasRef} width={640} height={360} style={{ width: '100%', display: 'block' }} />
            </div>

            <div className="card-box">
              <span className="rail-section-label">12 Original Seamless Looks</span>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
                {VIDEO_LOOKS.map((look) => (
                  <button
                    key={look.id}
                    type="button"
                    className={`btn-secondary ${lookId === look.id ? 'cd-look-selected' : ''}`}
                    style={{
                      height: 'auto',
                      padding: '6px 8px',
                      justifyContent: 'flex-start',
                      textAlign: 'left',
                      borderColor: lookId === look.id ? 'var(--accent)' : undefined,
                    }}
                    onClick={() => handleSelectLook(look.id)}
                  >
                    <div>
                      <div style={{ fontSize: 11.5, fontWeight: 700 }}>{look.name}</div>
                      <div style={{ fontSize: 9.5, color: 'var(--text-muted)' }}>{look.description}</div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="card-box">
              <label className="field-label">Clip Name</label>
              <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} />

              <label className="field-label" style={{ marginTop: 8 }}>Colourway Presets</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {VIDEO_COLORWAYS.map((cw) => (
                  <button
                    key={cw.id}
                    type="button"
                    className="btn-secondary"
                    style={{ height: 26, fontSize: 11, padding: '0 8px' }}
                    onClick={() => setColors([...cw.colors])}
                  >
                    <span
                      style={{
                        width: 10,
                        height: 10,
                        borderRadius: '50%',
                        background: `linear-gradient(135deg, ${cw.colors[0]}, ${cw.colors[2]})`,
                        display: 'inline-block',
                      }}
                    />
                    <span>{cw.name}</span>
                  </button>
                ))}
              </div>

              <div style={{ display: 'flex', gap: 12, marginTop: 8 }}>
                {(['Base', 'Mid', 'Glow'] as const).map((lbl, idx) => (
                  <label key={lbl} style={{ fontSize: 11, display: 'flex', alignItems: 'center', gap: 4 }}>
                    {lbl}
                    <input
                      type="color"
                      value={colors[idx]}
                      onChange={(e) => {
                        const next = [...colors] as [string, string, string];
                        next[idx] = e.target.value;
                        setColors(next);
                      }}
                    />
                  </label>
                ))}
              </div>
            </div>

            <div className="card-box">
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div>
                  <label className="field-label">Loop Length ({durationSec}s)</label>
                  <input
                    type="range"
                    min={4}
                    max={20}
                    step={2}
                    value={durationSec}
                    onChange={(e) => setDurationSec(Number(e.target.value))}
                    style={{ width: '100%' }}
                  />
                </div>
                <div>
                  <label className="field-label">Motion Cycles ({speed}×)</label>
                  <input
                    type="range"
                    min={1}
                    max={3}
                    step={1}
                    value={speed}
                    onChange={(e) => setSpeed(Number(e.target.value))}
                    style={{ width: '100%' }}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 8 }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <label className="field-label" htmlFor="vs-res">Resolution</label>
                  <select id="vs-res" className="select" style={{ width: '100%' }} value={resId} onChange={(e) => setResId(e.target.value)}>
                    {VIDEO_RESOLUTION_PRESETS.map((r) => (
                      <option key={r.id} value={r.id}>{r.label}</option>
                    ))}
                  </select>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <label className="field-label" htmlFor="vs-qual">Quality</label>
                  <select
                    id="vs-qual"
                    className="select"
                    style={{ width: '100%' }}
                    value={quality}
                    onChange={(e) => setQuality(e.target.value as VideoQualityPreset)}
                  >
                    <option value="draft">Draft (fast)</option>
                    <option value="standard">Standard</option>
                    <option value="high">High</option>
                  </select>
                </div>
              </div>

              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 8 }}>
                Renders locally as seamless looping <code>.webm</code> with zero cloud or watermark.
                Optional FFmpeg (for MP4 transcoding):{' '}
                <strong>{externalTools?.ffmpegInstalled ? 'Detected' : 'Not installed'}</strong>.
              </div>
              {externalTools?.ffmpegInstalled && (
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 6, fontSize: 11.5, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={alsoExportMp4}
                    onChange={(e) => setAlsoExportMp4(e.target.checked)}
                  />
                  <span>Also transcode to universal H.264 <code>.mp4</code> via FFmpeg</span>
                </label>
              )}
            </div>

            {rendering && (
              <div className="card-box">
                <div style={{ fontSize: 12, fontWeight: 700 }}>Rendering seamless loop… {progressPct}%</div>
                <div style={{ height: 6, borderRadius: 4, background: '#27272a', overflow: 'hidden' }}>
                  <div style={{ width: `${progressPct}%`, height: '100%', background: 'var(--accent)' }} />
                </div>
              </div>
            )}
            {statusMsg && <div style={{ fontSize: 12, color: '#37b28e' }}>{statusMsg}</div>}
            {errorMsg && <div className="inline-error">{errorMsg}</div>}
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn-secondary" onClick={onClose} disabled={rendering}>
            Close
          </button>
          <button
            type="button"
            className="btn-accent"
            onClick={() => void handleRenderAndSave()}
            disabled={rendering}
          >
            {rendering ? <Film size={14} /> : <Download size={14} />}
            <span>{rendering ? `Rendering ${progressPct}%…` : 'Render & Save to Media Library'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
