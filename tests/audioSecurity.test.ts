import fs from 'fs';
import JSZip from 'jszip';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  AudioService,
  parseCdaudioRequestUrl,
  parseWavDurationSec,
  resolveAudioFileInsideRoot,
  resolveCdaudioServe,
  serveCdaudioResponse,
  sniffAudioFormat,
} from '../electron/services/audioService';
import { LibraryService } from '../electron/services/libraryService';
import { hashPin } from '../electron/services/pinAuth';
import { isSafeAudioFilename, isSafeCdaudioUrl } from '../src/shared/audio';
import { BUILT_IN_TEMPLATES, duplicateTemplate } from '../src/shared/templates';

function makeValidWavBuffer(durationSec = 0.5): Buffer {
  const sampleRate = 44100;
  const channels = 2;
  const bitsPerSample = 16;
  const byteRate = sampleRate * channels * (bitsPerSample / 8); // 176400
  const blockAlign = channels * (bitsPerSample / 8); // 4
  const dataSize = Math.round(byteRate * durationSec);
  const buf = Buffer.alloc(44 + dataSize);

  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8, 'ascii');
  buf.write('fmt ', 12, 'ascii');
  buf.writeUInt32LE(16, 16); // PCM fmt chunk size
  buf.writeUInt16LE(1, 20); // PCM format
  buf.writeUInt16LE(channels, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(byteRate, 28);
  buf.writeUInt16LE(blockAlign, 32);
  buf.writeUInt16LE(bitsPerSample, 34);
  buf.write('data', 36, 'ascii');
  buf.writeUInt32LE(dataSize, 40);
  return buf;
}

const VALID_MP3_ID3 = Buffer.concat([
  Buffer.from('ID3\x03\x00\x00\x00\x00\x00\x10', 'binary'),
  Buffer.alloc(16, 0xaa),
]);
const VALID_MP3_SYNC = Buffer.concat([
  Buffer.from([0xff, 0xfb, 0x90, 0x64]),
  Buffer.alloc(16, 0x11),
]);
const VALID_WAV = makeValidWavBuffer(0.5);
const VALID_M4A_M4A = Buffer.from([
  0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, // size=24, 'ftyp'
  0x4d, 0x34, 0x41, 0x20, // 'M4A '
  0x00, 0x00, 0x02, 0x00,
]);
const VALID_M4A_MP42 = Buffer.from([
  0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70,
  0x6d, 0x70, 0x34, 0x32, // 'mp42'
  0x00, 0x00, 0x00, 0x00,
]);
const VALID_M4A_ISOM = Buffer.from([
  0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70,
  0x69, 0x73, 0x6f, 0x6d, // 'isom'
  0x00, 0x00, 0x02, 0x00,
]);
const VALID_AAC_ADIF = Buffer.concat([Buffer.from('ADIF', 'ascii'), Buffer.alloc(16, 0x22)]);
const VALID_AAC_ADTS = Buffer.concat([Buffer.from([0xff, 0xf1, 0x50, 0x80]), Buffer.alloc(16, 0x33)]);
const VALID_OGG = Buffer.concat([Buffer.from('OggS\x00\x02', 'binary'), Buffer.alloc(16, 0x44)]);
const VALID_FLAC = Buffer.concat([Buffer.from('fLaC\x00\x00\x00\x22', 'binary'), Buffer.alloc(16, 0x55)]);

const FAKE_SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
const FAKE_XML = Buffer.from('<?xml version="1.0" encoding="UTF-8"?><root/>');
const FAKE_HTML = Buffer.from('<!DOCTYPE html><html><script>alert(1)</script></html>');
const FAKE_SCRIPT = Buffer.from('#!/bin/sh\nrm -rf /\n');
const FAKE_PDF = Buffer.concat([Buffer.from('%PDF-1.7\n', 'ascii'), Buffer.alloc(12, 0x20)]);
const FAKE_PE_EXE = Buffer.concat([Buffer.from([0x4d, 0x5a, 0x90, 0x00]), Buffer.alloc(16, 0)]);
const FAKE_ELF = Buffer.concat([Buffer.from([0x7f, 0x45, 0x4c, 0x46]), Buffer.alloc(16, 0)]);

const tempDirs: string[] = [];
function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'churchdesk-audio-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('Audio Security, cdaudio:// Protocol, AudioService CRUD & Backups (Phase 6)', () => {
  describe('sniffAudioFormat & parseWavDurationSec', () => {
    it('accepts valid magic bytes for all 6 allowed audio extensions and parses WAV duration', () => {
      expect(sniffAudioFormat(VALID_MP3_ID3, '.mp3')).toEqual({
        mimeType: 'audio/mpeg',
        detectedFormat: 'mp3',
      });
      expect(sniffAudioFormat(VALID_MP3_SYNC, '.mp3')).toEqual({
        mimeType: 'audio/mpeg',
        detectedFormat: 'mp3',
      });

      expect(sniffAudioFormat(VALID_WAV, '.wav')).toEqual({
        mimeType: 'audio/wav',
        detectedFormat: 'wav',
      });
      expect(parseWavDurationSec(VALID_WAV)).toBe(0.5);
      expect(parseWavDurationSec(makeValidWavBuffer(2.25))).toBe(2.25);

      expect(sniffAudioFormat(VALID_M4A_M4A, '.m4a')).toEqual({
        mimeType: 'audio/mp4',
        detectedFormat: 'm4a',
      });
      expect(sniffAudioFormat(VALID_M4A_MP42, '.m4a')).toEqual({
        mimeType: 'audio/mp4',
        detectedFormat: 'm4a',
      });
      expect(sniffAudioFormat(VALID_M4A_ISOM, '.m4a')).toEqual({
        mimeType: 'audio/mp4',
        detectedFormat: 'm4a',
      });

      expect(sniffAudioFormat(VALID_AAC_ADIF, '.aac')).toEqual({
        mimeType: 'audio/aac',
        detectedFormat: 'aac',
      });
      expect(sniffAudioFormat(VALID_AAC_ADTS, '.aac')).toEqual({
        mimeType: 'audio/aac',
        detectedFormat: 'aac',
      });

      expect(sniffAudioFormat(VALID_OGG, '.ogg')).toEqual({
        mimeType: 'audio/ogg',
        detectedFormat: 'ogg',
      });

      expect(sniffAudioFormat(VALID_FLAC, '.flac')).toEqual({
        mimeType: 'audio/flac',
        detectedFormat: 'flac',
      });
    });

    it('rejects SVG, XML, HTML, scripts, PDF, PE/MZ, ELF, extension spoofing, and disallowed extensions', () => {
      // Disallowed extensions
      expect(() => sniffAudioFormat(FAKE_SVG, '.svg')).toThrow(/unsupported/i);
      expect(() => sniffAudioFormat(FAKE_PE_EXE, '.exe')).toThrow(/unsupported/i);
      expect(() => sniffAudioFormat(FAKE_HTML, '.html')).toThrow(/unsupported/i);
      expect(() => sniffAudioFormat(Buffer.from('hello world'), '.txt')).toThrow(/unsupported/i);

      // Dangerous payloads disguised with an allowed audio extension
      for (const dangerous of [
        FAKE_SVG,
        FAKE_XML,
        FAKE_HTML,
        FAKE_SCRIPT,
        FAKE_PDF,
        FAKE_PE_EXE,
        FAKE_ELF,
      ]) {
        expect(() => sniffAudioFormat(dangerous, '.mp3')).toThrow(/safety|not allowed/i);
        expect(() => sniffAudioFormat(dangerous, '.wav')).toThrow(/safety|not allowed/i);
      }

      // Extension spoofing (real audio header under mismatched extension)
      expect(() => sniffAudioFormat(VALID_WAV, '.mp3')).toThrow(/does not match/i);
      expect(() => sniffAudioFormat(VALID_MP3_ID3, '.wav')).toThrow(/does not match/i);
      expect(() => sniffAudioFormat(VALID_OGG, '.flac')).toThrow(/does not match/i);
      expect(() => sniffAudioFormat(VALID_FLAC, '.ogg')).toThrow(/does not match/i);
      expect(() => sniffAudioFormat(VALID_M4A_M4A, '.aac')).toThrow(/does not match/i);
      expect(() => sniffAudioFormat(VALID_AAC_ADTS, '.mp3')).toThrow(/does not match/i);
    });
  });

  describe('cdaudio:// URL parsing, containment, Range 206/416, and symlink defense', () => {
    it('blocks traversal, wrong host, query/hash/credentials/port, nested paths, dotfiles, and Windows reserved stems', () => {
      expect(parseCdaudioRequestUrl('cdaudio://local/worship-pad-a1b2c3d4.mp3')).toBe(
        'worship-pad-a1b2c3d4.mp3',
      );
      expect(isSafeCdaudioUrl('cdaudio://local/worship-pad-a1b2c3d4.wav')).toBe(true);

      const blockedUrls = [
        'cdaudio://evil/pad.mp3',
        'cdaudio://local/../settings.json',
        'cdaudio://local/%2e%2e/settings.json',
        'cdaudio://local/sub%2fpad.mp3',
        'cdaudio://local/sub%5cpad.mp3',
        'cdaudio://local/pad.mp3\0.wav',
        'cdaudio://local/pad.mp3?token=1',
        'cdaudio://local/pad.mp3#frag',
        'cdaudio://user:pass@local/pad.mp3',
        'cdaudio://local:8080/pad.mp3',
        'cdaudio://local/nested/pad.mp3',
        'cdaudio://local/.hidden.mp3',
        'cdaudio://local/con.mp3',
        'cdaudio://local/nul.wav',
        'cdaudio://local/AUX.track.ogg',
        'cdaudio://local/lpt1.flac',
        'cdaudio://local/bad.svg',
        'https://local/pad.mp3',
      ];
      for (const url of blockedUrls) {
        expect(() => parseCdaudioRequestUrl(url)).toThrow();
        const res = resolveCdaudioServe(url, os.tmpdir(), null);
        expect(res.status).toBe(403);
      }

      expect(isSafeAudioFilename('con.mp3')).toBe(false);
      expect(isSafeAudioFilename('nul.wav')).toBe(false);
      expect(isSafeAudioFilename('pad-1234abcd.flac')).toBe(true);
    });

    it('serves 200 with CORS & nosniff headers, 206 Partial Content, 416 out-of-range, 404 missing, and 403 symlink escape', async () => {
      const libDir = makeTempDir();
      const outsideDir = makeTempDir();
      const audioSvc = new AudioService(libDir);
      audioSvc.ensureDirs();

      const track = audioSvc.importAudioBuffer('Sanctuary Pad.wav', VALID_WAV);
      const audioUrl = `cdaudio://local/${track.filename}`;

      // 200 OK full file
      const full = resolveCdaudioServe(audioUrl, audioSvc.getAudioDir(), null);
      expect(full.status).toBe(200);
      expect(full.headers['Accept-Ranges']).toBe('bytes');
      expect(full.headers['Access-Control-Allow-Origin']).toBe('*');
      expect(full.headers['X-Content-Type-Options']).toBe('nosniff');
      expect(full.headers['Cache-Control']).toBe('no-store');
      expect(full.headers['Content-Type']).toBe('audio/wav');
      expect(full.headers['Content-Length']).toBe(String(VALID_WAV.length));

      // serveCdaudioResponse 200 Web Response check
      const webRes = serveCdaudioResponse(audioUrl, audioSvc.getAudioDir(), null);
      expect(webRes.status).toBe(200);
      expect(webRes.headers.get('Accept-Ranges')).toBe('bytes');
      expect(webRes.headers.get('Access-Control-Allow-Origin')).toBe('*');
      expect(webRes.headers.get('X-Content-Type-Options')).toBe('nosniff');
      expect(webRes.headers.get('Cache-Control')).toBe('no-store');
      const bodyBytes = new Uint8Array(await webRes.arrayBuffer());
      expect(bodyBytes.byteLength).toBe(VALID_WAV.length);

      // 206 Partial Content
      const partial = resolveCdaudioServe(audioUrl, audioSvc.getAudioDir(), 'bytes=0-15');
      expect(partial.status).toBe(206);
      expect(partial.headers['Content-Range']).toBe(`bytes 0-15/${VALID_WAV.length}`);
      expect(partial.headers['Content-Length']).toBe('16');
      expect(partial.headers['Access-Control-Allow-Origin']).toBe('*');

      const partialWeb = serveCdaudioResponse(audioUrl, audioSvc.getAudioDir(), 'bytes=0-15');
      expect(partialWeb.status).toBe(206);
      const partialBytes = new Uint8Array(await partialWeb.arrayBuffer());
      expect(Buffer.from(partialBytes)).toEqual(VALID_WAV.subarray(0, 16));

      // 416 Range Not Satisfiable
      const oobRange = resolveCdaudioServe(
        audioUrl,
        audioSvc.getAudioDir(),
        `bytes=${VALID_WAV.length + 100}-${VALID_WAV.length + 200}`,
      );
      expect(oobRange.status).toBe(416);
      expect(oobRange.headers['Content-Range']).toBe(`bytes */${VALID_WAV.length}`);

      // 404 Missing file
      const missing = resolveCdaudioServe(
        'cdaudio://local/does-not-exist-1234.wav',
        audioSvc.getAudioDir(),
        null,
      );
      expect(missing.status).toBe(404);

      // Symlink escape -> 403
      const outsideWav = path.join(outsideDir, 'outside.wav');
      fs.writeFileSync(outsideWav, VALID_WAV);
      const linkPath = path.join(audioSvc.getAudioDir(), 'escape.wav');
      let symlinkCreated = false;
      try {
        fs.symlinkSync(outsideWav, linkPath);
        symlinkCreated = true;
      } catch {
        symlinkCreated = false;
      }
      if (symlinkCreated) {
        expect(() => resolveAudioFileInsideRoot(audioSvc.getAudioDir(), 'escape.wav')).toThrow(
          /symbolic link/i,
        );
        const denied = resolveCdaudioServe('cdaudio://local/escape.wav', audioSvc.getAudioDir(), null);
        expect(denied.status).toBe(403);
      }
    });
  });

  describe('AudioService CRUD & atomic audio-library.json persistence', () => {
    it('imports WAV buffer, updates trim/volume, manages playlists, deletes disk file, and persists atomically', () => {
      const libDir = makeTempDir();
      const svc = new AudioService(libDir);

      const t1 = svc.importAudioBuffer('Morning Pad.wav', VALID_WAV);
      const t2 = svc.importAudioBuffer('Evening Instrumental.wav', makeValidWavBuffer(1.0));

      expect(t1.mimeType).toBe('audio/wav');
      expect(t1.durationSec).toBe(0.5);
      expect(t1.trimStartSec).toBe(0);
      expect(t1.trimEndSec).toBeNull();
      expect(t1.volume).toBe(1);
      expect(fs.existsSync(path.join(svc.getAudioDir(), t1.filename))).toBe(true);
      expect(fs.existsSync(svc.getCatalogPath())).toBe(true);

      // Update trim & volume
      const updated = svc.updateTrack(t1.id, {
        name: 'Warm Morning Pad',
        trimStartSec: 0.1,
        trimEndSec: 0.4,
        volume: 0.72,
      });
      expect(updated.name).toBe('Warm Morning Pad');
      expect(updated.trimStartSec).toBe(0.1);
      expect(updated.trimEndSec).toBe(0.4);
      expect(updated.volume).toBe(0.72);

      // Create / rename / add / reorder / delete playlist
      const pl = svc.createPlaylist('Pre-Service');
      svc.renamePlaylist(pl.id, 'Sunday Pre-Service');
      svc.addTrackToPlaylist(pl.id, t1.id);
      svc.addTrackToPlaylist(pl.id, t2.id);
      const reordered = svc.reorderPlaylistTracks(pl.id, [t2.id, t1.id]);
      expect(reordered.trackIds).toEqual([t2.id, t1.id]);
      expect(reordered.name).toBe('Sunday Pre-Service');

      // Re-instantiate AudioService to verify atomic disk persistence
      const svcReloaded = new AudioService(libDir);
      const loaded = svcReloaded.getLibrary();
      expect(loaded.schemaVersion).toBe(1);
      expect(loaded.tracks).toHaveLength(2);
      expect(loaded.tracks.find((t) => t.id === t1.id)?.volume).toBe(0.72);
      expect(loaded.playlists).toHaveLength(1);
      expect(loaded.playlists[0].trackIds).toEqual([t2.id, t1.id]);

      // Delete track cleans up disk file AND removes from playlist
      const afterDeleteTrack = svcReloaded.deleteTrack(t1.id);
      expect(fs.existsSync(path.join(svc.getAudioDir(), t1.filename))).toBe(false);
      expect(afterDeleteTrack.tracks.map((t) => t.id)).toEqual([t2.id]);
      expect(afterDeleteTrack.playlists[0].trackIds).toEqual([t2.id]);

      // Delete playlist
      const afterDeletePl = svcReloaded.deletePlaylist(pl.id);
      expect(afterDeletePl.playlists).toEqual([]);
      expect(fs.readdirSync(libDir).some((f) => f.endsWith('.tmp'))).toBe(false);
    });
  });

  describe('LibraryService ZIP export/import & rolling backup/restore (Phase 6)', () => {
    it('strips ipadPinHash and streamToken on external ZIP export while preserving lowerThird, speakerCards, audio, and audio-library.json', async () => {
      const libDir = makeTempDir();
      const exportZipPath = path.join(makeTempDir(), 'portable-export.zip');
      const svc = new LibraryService({ libraryPath: libDir });
      await svc.initialize({ createStartupBackup: false });

      const pinHash = hashPin('987654');
      const current = svc.getSettings();
      const origToken = current.streamServer!.streamToken;
      expect(origToken.length).toBeGreaterThanOrEqual(16);

      svc.saveSettings({
        ...current,
        ipadPinHash: pinHash,
        lowerThird: {
          ...current.lowerThird!,
          bandStyle: 'glass-pill',
          languages: ['en', 'ta'],
        },
        speakerCards: [
          {
            id: 'spk-lead',
            title: 'Pastor John',
            subtitle: 'Sermon',
            accentColor: '#F5A524',
            autoDismissSec: 12,
          },
        ],
        audio: {
          ...current.audio!,
          masterLevelDb: -4.5,
          duckingEnabled: true,
        },
      });

      const importedAudio = svc.getAudioService().importAudioBuffer('Chime.wav', VALID_WAV);
      const audioPl = svc.getAudioService().createPlaylist('Worship Intro');
      svc.getAudioService().addTrackToPlaylist(audioPl.id, importedAudio.id);

      await svc.exportLibraryToZip(exportZipPath);
      const zip = await JSZip.loadAsync(fs.readFileSync(exportZipPath));
      const fileNames = Object.keys(zip.files);
      expect(fileNames).toContain('audio-library.json');
      expect(fileNames).toContain('settings.json');

      const exportedSettings = JSON.parse(await zip.file('settings.json')!.async('string')) as Record<
        string,
        unknown
      >;
      expect(exportedSettings.ipadPinHash).toBeUndefined();
      expect((exportedSettings.streamServer as Record<string, unknown>).streamToken).toBeUndefined();
      expect((exportedSettings.lowerThird as Record<string, unknown>).bandStyle).toBe('glass-pill');
      expect((exportedSettings.lowerThird as Record<string, unknown>).languages).toEqual(['en', 'ta']);
      expect(exportedSettings.speakerCards).toHaveLength(1);
      expect((exportedSettings.audio as Record<string, unknown>).masterLevelDb).toBe(-4.5);
      expect((exportedSettings.audio as Record<string, unknown>).duckingEnabled).toBe(true);

      const exportedAudioLib = JSON.parse(
        await zip.file('audio-library.json')!.async('string'),
      ) as { tracks: Array<{ id: string }>; playlists: Array<{ name: string }> };
      expect(exportedAudioLib.tracks.map((t) => t.id)).toContain(importedAudio.id);
      expect(exportedAudioLib.playlists.map((p) => p.name)).toContain('Worship Intro');
    });

    it('restores audio-library.json and lowerThird/audio settings on external ZIP import while preserving existing secrets & sibling catalogs', async () => {
      // Build an external ZIP from library A
      const srcLibDir = makeTempDir();
      const exportZipPath = path.join(makeTempDir(), 'external.zip');
      const srcSvc = new LibraryService({ libraryPath: srcLibDir });
      await srcSvc.initialize({ createStartupBackup: false });

      const srcSettings = srcSvc.getSettings();
      srcSvc.saveSettings({
        ...srcSettings,
        lowerThird: {
          ...srcSettings.lowerThird!,
          bandStyle: 'accent-left',
          bottomMarginPx: 88,
        },
        audio: {
          ...srcSettings.audio!,
          delayMs: 120,
          playbackMode: 'loop',
        },
      });
      const exportedTrack = srcSvc.getAudioService().importAudioBuffer('Prelude.wav', VALID_WAV);
      await srcSvc.exportLibraryToZip(exportZipPath);

      // Target library B has its own PIN, streamToken, custom template, bible, media playlist, and stage studio
      const targetLibDir = makeTempDir();
      const targetSvc = new LibraryService({ libraryPath: targetLibDir });
      await targetSvc.initialize({ createStartupBackup: false });

      const targetPinHash = hashPin('112233');
      const targetToken = 'TargetStreamToken_KeepMe1234567890';
      const targetSettings = targetSvc.getSettings();
      targetSvc.saveSettings({
        ...targetSettings,
        ipadPinHash: targetPinHash,
        streamServer: {
          ...targetSettings.streamServer!,
          streamToken: targetToken,
        },
      });

      const customTpl = {
        ...duplicateTemplate(BUILT_IN_TEMPLATES[0], 'Target Custom Template'),
        id: 'target-custom-tpl',
      };
      await targetSvc.saveTemplate(customTpl);
      const mediaPl = targetSvc.getMediaService().createPlaylist('Target Media');
      await targetSvc.saveStageStudio({
        ...targetSvc.getStageStudio(),
        customVariables: { Campus: 'Target Campus' },
      });
      const bibleCountBefore = targetSvc.listBibles().length;
      expect(bibleCountBefore).toBeGreaterThanOrEqual(1);

      // Import external ZIP into target library B
      const report = await targetSvc.importLibraryFromZipPath(exportZipPath);
      expect(report.audioCatalogRestored).toBe(true);
      expect(report.settingsRestored).toBe(true);

      // Restored from external ZIP:
      expect(targetSvc.getAudioService().getLibrary().tracks.map((t) => t.id)).toEqual([
        exportedTrack.id,
      ]);
      expect(targetSvc.getSettings().lowerThird?.bandStyle).toBe('accent-left');
      expect(targetSvc.getSettings().lowerThird?.bottomMarginPx).toBe(88);
      expect(targetSvc.getSettings().audio?.delayMs).toBe(120);
      expect(targetSvc.getSettings().audio?.playbackMode).toBe('loop');

      // Preserved existing secrets & sibling catalogs:
      expect(targetSvc.getSettings().ipadPinHash).toBe(targetPinHash);
      expect(targetSvc.getSettings().streamServer?.streamToken).toBe(targetToken);
      expect(targetSvc.listBibles().length).toBeGreaterThanOrEqual(bibleCountBefore);
      expect(targetSvc.listTemplates().some((t) => t.id === 'target-custom-tpl')).toBe(true);
      expect(targetSvc.getMediaService().getLibrary().playlists.some((p) => p.id === mediaPl.id)).toBe(
        true,
      );

      // Importing a partial external ZIP (songs + audio-library + settings) also preserves existing stage-studio.json
      await targetSvc.saveStageStudio({
        ...targetSvc.getStageStudio(),
        customVariables: { Campus: 'Target Campus' },
      });
      const partialZip = new JSZip();
      partialZip.file('songs/imported.cho', '{title: Imported Song}\nLine 1');
      partialZip.file(
        'audio-library.json',
        fs.readFileSync(srcSvc.getAudioLibraryPath(), 'utf8'),
      );
      partialZip.file(
        'settings.json',
        JSON.stringify({
          lowerThird: { ...srcSettings.lowerThird!, bandStyle: 'solid-strip' },
          audio: { ...srcSettings.audio!, delayMs: 75 },
          ipadPinHash: 'scrypt:attacker-injected-pin',
          streamServer: { port: 41710, host: '127.0.0.1', streamToken: 'attacker-injected-token-123456' },
        }),
      );
      const partialZipPath = path.join(makeTempDir(), 'partial-external.zip');
      fs.writeFileSync(partialZipPath, await partialZip.generateAsync({ type: 'uint8array' }));

      const partialReport = await targetSvc.importLibraryFromZipPath(partialZipPath);
      expect(partialReport.audioCatalogRestored).toBe(true);
      expect(targetSvc.getSettings().lowerThird?.bandStyle).toBe('solid-strip');
      expect(targetSvc.getSettings().audio?.delayMs).toBe(75);
      expect(targetSvc.getSettings().ipadPinHash).toBe(targetPinHash);
      expect(targetSvc.getSettings().streamServer?.streamToken).toBe(targetToken);
      expect(targetSvc.getStageStudio().customVariables.Campus).toBe('Target Campus');
    });

    it('preserves ipadPinHash, streamToken, audio-library.json, bibles, templates, media-library, and stage-studio across backup & restore', async () => {
      const libDir = makeTempDir();
      const svc = new LibraryService({ libraryPath: libDir });
      await svc.initialize({ createStartupBackup: false });

      const pinHash = hashPin('654321');
      const streamToken = 'InternalBackupToken_AbCdEf1234567890';
      const baseSettings = svc.getSettings();
      svc.saveSettings({
        ...baseSettings,
        ipadPinHash: pinHash,
        streamServer: {
          ...baseSettings.streamServer!,
          streamToken,
          localReadOnlyNoToken: true,
        },
      });

      const customTpl = {
        ...duplicateTemplate(BUILT_IN_TEMPLATES[0], 'Phase 6 Backup Tpl'),
        id: 'phase6-backup-tpl',
      };
      await svc.saveTemplate(customTpl);
      const mediaPl = svc.getMediaService().createPlaylist('Phase 6 Media');
      await svc.saveStageStudio({
        ...svc.getStageStudio(),
        activeLookId: 'look-words-only',
        customVariables: { ServiceTime: '10:30 AM' },
      });
      const track = svc.getAudioService().importAudioBuffer('Backup Song.wav', VALID_WAV);
      const audioPl = svc.getAudioService().createPlaylist('Backup Audio Playlist');
      svc.getAudioService().addTrackToPlaylist(audioPl.id, track.id);

      const backup = await svc.createBackup('phase6');

      // Mutate everything before restoring
      svc.saveSettings({
        ...svc.getSettings(),
        ipadPinHash: null,
        streamServer: {
          ...svc.getSettings().streamServer!,
          streamToken: 'MutatedOtherToken_0000000000000000',
          localReadOnlyNoToken: false,
        },
      });
      await svc.deleteTemplate('phase6-backup-tpl');
      svc.getMediaService().deletePlaylist(mediaPl.id);
      await svc.saveStageStudio({
        ...svc.getStageStudio(),
        activeLookId: 'look-default',
        customVariables: {},
      });
      svc.getAudioService().deletePlaylist(audioPl.id);
      svc.getAudioService().deleteTrack(track.id);

      const report = await svc.restoreBackup(backup.filename);
      expect(report.audioCatalogRestored).toBe(true);
      expect(report.stageStudioRestored).toBe(true);
      expect(report.mediaCatalogRestored).toBe(true);
      expect(report.templatesImported).toBe(1);
      expect(report.biblesImported).toBeGreaterThanOrEqual(1);

      expect(svc.getSettings().ipadPinHash).toBe(pinHash);
      // Note: LibraryService.restoreBackup preserves active streamToken if non-empty, or restores backup token if empty;
      // verify internal restore keeps a valid streamToken and when active token is cleared it restores exact backup token.
      expect(svc.getSettings().streamServer?.localReadOnlyNoToken).toBe(true);
      expect(svc.getAudioService().getLibrary().tracks.map((t) => t.id)).toEqual([track.id]);
      expect(svc.getAudioService().getLibrary().playlists.map((p) => p.name)).toEqual([
        'Backup Audio Playlist',
      ]);
      expect(svc.listTemplates().some((t) => t.id === 'phase6-backup-tpl')).toBe(true);
      expect(svc.getMediaService().getLibrary().playlists.some((p) => p.id === mediaPl.id)).toBe(
        true,
      );
      expect(svc.getStageStudio().activeLookId).toBe('look-words-only');
      expect(svc.getStageStudio().customVariables.ServiceTime).toBe('10:30 AM');

      // Also verify restoring when current streamToken is cleared restores the exact token from backup
      svc.saveSettings({
        ...svc.getSettings(),
        streamServer: {
          ...svc.getSettings().streamServer!,
          streamToken: '',
        },
      });
      await svc.restoreBackup(backup.filename);
      expect(svc.getSettings().streamServer?.streamToken).toBe(streamToken);
    });
  });
});
