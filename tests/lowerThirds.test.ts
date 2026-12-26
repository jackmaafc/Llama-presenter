import { describe, expect, it } from 'vitest';
import { createDefaultSettings, DEFAULT_STREAM_PORT } from '../src/shared/defaults';
import { createDefaultLooks } from '../src/shared/looksActions';
import { toActiveMessage, toActiveProp } from '../src/shared/messagesProps';
import { formatClock, type StageTimer } from '../src/shared/stage';
import {
  buildStreamLivePayload,
  createDefaultLowerThirdConfig,
  createDefaultSpeakerCards,
  createDefaultStreamServerSettings,
  DEFAULT_LOWER_THIRD_CONFIG,
  isSpeakerCardExpired,
  toActiveSpeakerCard,
  validateLowerThirdConfig,
  validateSpeakerCardItem,
  validateSpeakerCards,
  validateStreamServerSettings,
} from '../src/shared/lowerThirds';
import type { AppSettings, LiveState } from '../src/shared/types';

function makeBaseSettings(overrides?: Partial<AppSettings>): AppSettings {
  return {
    ...createDefaultSettings('/tmp/churchdesk-test'),
    ...overrides,
  };
}

function makeBaseLiveState(overrides?: Partial<LiveState>): LiveState {
  return {
    songId: 'amazing-grace',
    songTitle: 'Amazing Grace',
    playlistId: null,
    playlistItemId: null,
    activeSlideIndex: 0,
    totalSlides: 2,
    cleared: false,
    slide: {
      slideKey: '0:v1',
      index: 0,
      sectionId: 'v1',
      type: 'verse',
      label: 'Verse 1',
      lyricsByLang: {
        en: '[G]Amazing [G7]grace how [C]sweet the [G]sound',
        ta: '[G]அதிசய [C]கிருபை [G]என் மேல்',
        ml: '[G]അത്ഭുത [C]കൃപയാൽ [G]രക്ഷിച്ചു',
        hi: '[G]अद्भुत [C]अनुग्रह [G]मुझ पर',
      },
    },
    updatedAt: 1_700_000_000_000,
    ...overrides,
  };
}

describe('Lower Thirds, Speaker Cards & Stream Server Contracts (R1/R2)', () => {
  describe('Default configuration', () => {
    it('creates single-language English lower-third defaults with valid plate, margins, colors, and transitions', () => {
      const cfg = createDefaultLowerThirdConfig();
      expect(cfg).toEqual(DEFAULT_LOWER_THIRD_CONFIG);
      expect(cfg.languages).toEqual(['en']);
      expect(cfg.enabled).toBe(true);
      expect(cfg.bandStyle).toBe('clean-bar');
      expect(cfg.position).toBe('bottom-center');
      expect(cfg.bottomMarginPx).toBe(42);
      expect(cfg.sideMarginPx).toBe(56);
      expect(cfg.fontScale).toBe(1.0);
      expect(cfg.maxLines).toBe(4);
      expect(cfg.plateEnabled).toBe(true);
      expect(cfg.plateOpacity).toBeGreaterThan(0);
      expect(cfg.plateOpacity).toBeLessThanOrEqual(1);
      expect(cfg.transition).toBe('fade');
      expect(cfg.textColor).toMatch(/^#[0-9a-fA-F]{6}$/);
      expect(cfg.bgColor).toMatch(/^#[0-9a-fA-F]{6}$/);

      // Ensure returned config has an independent languages array
      cfg.languages.push('ta');
      expect(createDefaultLowerThirdConfig().languages).toEqual(['en']);
    });

    it('wires lower-third, speaker-card, and stream-server defaults into createDefaultSettings', () => {
      const settings = createDefaultSettings('/tmp/lib');
      expect(settings.lowerThird?.languages).toEqual(['en']);
      expect(settings.speakerCards?.length).toBeGreaterThanOrEqual(3);
      expect(settings.streamServer).toEqual({
        port: DEFAULT_STREAM_PORT,
        host: '127.0.0.1',
        streamToken: '',
        localReadOnlyNoToken: false,
      });
    });
  });

  describe('validateLowerThirdConfig', () => {
    it('clamps numeric bounds and falls back on non-finite values', () => {
      const validated = validateLowerThirdConfig({
        bottomMarginPx: 999,
        sideMarginPx: -50,
        fontScale: 5.2,
        maxLines: 20,
        plateOpacity: -0.4,
        plateRadius: 100,
        transitionMs: 9000,
      });

      expect(validated.bottomMarginPx).toBe(240);
      expect(validated.sideMarginPx).toBe(0);
      expect(validated.fontScale).toBe(1.8);
      expect(validated.maxLines).toBe(8);
      expect(validated.plateOpacity).toBe(0);
      expect(validated.plateRadius).toBe(32);
      expect(validated.transitionMs).toBe(1500);

      const lowerClamped = validateLowerThirdConfig({
        bottomMarginPx: -1,
        sideMarginPx: 500,
        fontScale: 0.1,
        maxLines: 0,
        plateOpacity: 2.5,
        plateRadius: -10,
        transitionMs: -100,
      });

      expect(lowerClamped.bottomMarginPx).toBe(0);
      expect(lowerClamped.sideMarginPx).toBe(240);
      expect(lowerClamped.fontScale).toBe(0.6);
      expect(lowerClamped.maxLines).toBe(1);
      expect(lowerClamped.plateOpacity).toBe(1);
      expect(lowerClamped.plateRadius).toBe(0);
      expect(lowerClamped.transitionMs).toBe(0);
    });

    it('sanitizes hex colors, enum fallbacks, and language lists (empty falls back to ["en"])', () => {
      const validated = validateLowerThirdConfig({
        bandStyle: 'neon-disco',
        position: 'top-center',
        textAlign: 'justify',
        transition: 'spin-3d',
        textColor: '#FFF',
        secondaryColor: 'rgb(255,0,0)',
        referenceColor: '#12345G',
        accentColor: '#12abEF',
        bgColor: 'javascript:alert(1)',
        languages: ['  TA ', 'ta', 'ML!', ''],
      });

      expect(validated.bandStyle).toBe('clean-bar');
      expect(validated.position).toBe('bottom-center');
      expect(validated.textAlign).toBe('center');
      expect(validated.transition).toBe('fade');
      expect(validated.textColor).toBe('#FFF');
      expect(validated.secondaryColor).toBe(DEFAULT_LOWER_THIRD_CONFIG.secondaryColor);
      expect(validated.referenceColor).toBe(DEFAULT_LOWER_THIRD_CONFIG.referenceColor);
      expect(validated.accentColor).toBe('#12abEF');
      expect(validated.bgColor).toBe(DEFAULT_LOWER_THIRD_CONFIG.bgColor);
      expect(validated.languages).toEqual(['ta', 'ml']);

      const emptyLangs = validateLowerThirdConfig({ languages: [] });
      expect(emptyLangs.languages).toEqual(['en']);

      const invalidLangs = validateLowerThirdConfig({ languages: ['   ', '!!!'] });
      expect(invalidLangs.languages).toEqual(['en']);

      expect(validateLowerThirdConfig(null)).toEqual(createDefaultLowerThirdConfig());
    });
  });

  describe('Speaker cards validation & expiry lifecycle', () => {
    it('validates individual items, rejects blank titles, and deduplicates IDs in lists', () => {
      expect(validateSpeakerCardItem(null)).toBeNull();
      expect(validateSpeakerCardItem({ title: '   ' })).toBeNull();

      const item = validateSpeakerCardItem({
        id: 'pastor john!',
        title: '  Rev. Samuel  ',
        subtitle: '  Senior Pastor ',
        accentColor: 'bad-color',
        autoDismissSec: 99999,
      });
      expect(item).toEqual({
        id: 'pastorjohn',
        title: 'Rev. Samuel',
        subtitle: 'Senior Pastor',
        accentColor: '#FCDF50',
        autoDismissSec: 3600,
      });

      expect(validateSpeakerCards('not-an-array')).toEqual(createDefaultSpeakerCards());

      const list = validateSpeakerCards([
        { id: 'host', title: 'Host A' },
        { id: 'host', title: 'Host B' },
        { id: 'skip', title: '   ' },
      ]);
      expect(list.map((c) => c.id)).toEqual(['host', 'host-2']);
      expect(list.map((c) => c.title)).toEqual(['Host A', 'Host B']);
    });

    it('handles manual persistence (autoDismissSec: 0) vs timed auto-dismiss expiry', () => {
      const now = 1_700_000_000_000;
      const manual = toActiveSpeakerCard(
        {
          id: 'spk-guest',
          title: 'Guest Speaker',
          subtitle: 'Special Message',
          accentColor: '#FCDF50',
          autoDismissSec: 0,
        },
        now,
      );
      expect(manual.expiresAtMs).toBeNull();
      expect(isSpeakerCardExpired(manual, now)).toBe(false);
      expect(isSpeakerCardExpired(manual, now + 86_400_000)).toBe(false);

      const timed = toActiveSpeakerCard(
        {
          id: 'spk-pastor',
          title: 'Pastor',
          subtitle: 'Message',
          accentColor: '#FCDF50',
          autoDismissSec: 8,
        },
        now,
      );
      expect(timed.expiresAtMs).toBe(now + 8000);
      expect(isSpeakerCardExpired(timed, now + 7999)).toBe(false);
      expect(isSpeakerCardExpired(timed, now + 8000)).toBe(true);
      expect(isSpeakerCardExpired(null, now)).toBe(false);
    });
  });

  describe('validateStreamServerSettings', () => {
    it('gates streamToken updates behind allowToken and validates ports, hosts, and defaults', () => {
      const existing = {
        ...createDefaultStreamServerSettings(),
        streamToken: 'ExistingSecretToken1234',
      };

      // Omitting allowToken or passing allowToken: false must preserve existing token
      const withoutFlag = validateStreamServerSettings(
        {
          port: 42000,
          host: '0.0.0.0',
          streamToken: 'AttemptedOverrideToken999',
          localReadOnlyNoToken: true,
        },
        existing,
      );
      expect(withoutFlag).toEqual({
        port: 42000,
        host: '0.0.0.0',
        streamToken: 'ExistingSecretToken1234',
        localReadOnlyNoToken: true,
      });

      const deniedFlag = validateStreamServerSettings(
        { streamToken: 'AttemptedOverrideToken999' },
        existing,
        { allowToken: false },
      );
      expect(deniedFlag.streamToken).toBe('ExistingSecretToken1234');

      // allowToken: true accepts a valid 16..128 char token, rejects short/invalid ones
      const allowedValid = validateStreamServerSettings(
        { streamToken: 'NewValidStreamToken_2026' },
        existing,
        { allowToken: true },
      );
      expect(allowedValid.streamToken).toBe('NewValidStreamToken_2026');

      const allowedTooShort = validateStreamServerSettings(
        { streamToken: 'short' },
        existing,
        { allowToken: true },
      );
      expect(allowedTooShort.streamToken).toBe('ExistingSecretToken1234');

      // Invalid ports and hosts fall back safely; localReadOnlyNoToken defaults to false
      const badNet = validateStreamServerSettings({
        port: 80,
        host: '999.0.0.1',
      });
      expect(badNet).toEqual({
        port: DEFAULT_STREAM_PORT,
        host: '127.0.0.1',
        streamToken: '',
        localReadOnlyNoToken: false,
      });

      const badPortHigh = validateStreamServerSettings({ port: 70000, host: 'example.com' });
      expect(badPortHigh.port).toBe(DEFAULT_STREAM_PORT);
      expect(badPortHigh.host).toBe('127.0.0.1');

      const validLanIp = validateStreamServerSettings({ port: 41711, host: '192.168.1.45' });
      expect(validLanIp.port).toBe(41711);
      expect(validLanIp.host).toBe('192.168.1.45');
    });
  });

  describe('buildStreamLivePayload', () => {
    it('decouples STREAM from Audience/Stage outputs and respects STREAM enabled & blanked flags', () => {
      const nowMs = 1_700_000_000_000;
      const speaker = toActiveSpeakerCard(createDefaultSpeakerCards()[0], nowMs);
      const settingsAudienceStageBlanked = makeBaseSettings();
      settingsAudienceStageBlanked.outputs = settingsAudienceStageBlanked.outputs.map((o) =>
        o.category === 'AUDIENCE' || o.category === 'STAGE' ? { ...o, blanked: true, enabled: false } : o,
      );

      const livePayload = buildStreamLivePayload({
        liveState: makeBaseLiveState(),
        settings: settingsAudienceStageBlanked,
        activeSpeakerCard: speaker,
        nowMs,
      });
      expect(livePayload.streamBlanked).toBe(false);
      expect(livePayload.slide).not.toBeNull();
      expect(livePayload.activeSpeakerCard?.id).toBe('spk-pastor');

      // Now blank STREAM output while Audience/Stage remain enabled
      const settingsStreamBlanked = makeBaseSettings();
      settingsStreamBlanked.outputs = settingsStreamBlanked.outputs.map((o) =>
        o.category === 'STREAM' ? { ...o, blanked: true } : o,
      );
      const blankedPayload = buildStreamLivePayload({
        liveState: makeBaseLiveState(),
        settings: settingsStreamBlanked,
        activeSpeakerCard: speaker,
        nowMs,
      });
      expect(blankedPayload.streamBlanked).toBe(true);
      expect(blankedPayload.slide).toBeNull();
      expect(blankedPayload.activeSpeakerCard).toBeNull();
      expect(blankedPayload.messages).toEqual([]);
      expect(blankedPayload.props).toEqual([]);

      // Disabled STREAM output also blanks stream payload
      const settingsStreamDisabled = makeBaseSettings();
      settingsStreamDisabled.outputs = settingsStreamDisabled.outputs.map((o) =>
        o.category === 'STREAM' ? { ...o, enabled: false, blanked: false } : o,
      );
      const disabledPayload = buildStreamLivePayload({
        liveState: makeBaseLiveState(),
        settings: settingsStreamDisabled,
        activeSpeakerCard: speaker,
        nowMs,
      });
      expect(disabledPayload.streamBlanked).toBe(true);
      expect(disabledPayload.slide).toBeNull();
      expect(disabledPayload.activeSpeakerCard).toBeNull();
    });

    it('hides slide when lowerThird.enabled is false while keeping activeSpeakerCard and STREAM messages/props', () => {
      const nowMs = 1_700_000_000_000;
      const speaker = toActiveSpeakerCard(createDefaultSpeakerCards()[2], nowMs);
      const streamMsg = toActiveMessage(
        {
          id: 'm1',
          name: 'Stream Msg',
          text: 'Welcome livestream viewers!',
          position: 'bottom',
          textColor: '#FDF7E8',
          bgColor: '#141418',
          bgOpacity: 0.9,
          fontScale: 1,
          dismissSec: 0,
          targetCategories: ['STREAM'],
        },
        nowMs,
      );
      const streamProp = toActiveProp(
        {
          id: 'p1',
          name: 'Stream Bug',
          text: 'LIVE',
          position: 'top-right',
          textColor: '#141418',
          bgColor: '#FCDF50',
          bgOpacity: 0.95,
          fontScale: 1,
          autoClearSec: 0,
          targetCategories: ['STREAM'],
        },
        nowMs,
      );

      const settings = makeBaseSettings({
        lowerThird: { ...createDefaultLowerThirdConfig(), enabled: false },
      });
      const liveState = makeBaseLiveState({
        studio: {
          activeLook: createDefaultLooks()[0],
          activeMessages: [streamMsg],
          activeProps: [streamProp],
          stageTimers: [],
          generalTimers: [],
          customVariables: {},
          stageConfig: {
            mode: 'normal',
            quickMessage: {
              text: 'STAGE SECRET',
              color: 'red',
              bold: true,
              uppercase: true,
              fullScreen: false,
              visible: true,
            },
            showChordsOnStage: true,
            flashNonce: 0,
          },
          activeTestPatterns: {},
        },
      });

      const payload = buildStreamLivePayload({
        liveState,
        settings,
        activeSpeakerCard: speaker,
        nowMs,
      });

      expect(payload.lowerThird.enabled).toBe(false);
      expect(payload.slide).toBeNull();
      expect(payload.activeSpeakerCard?.title).toBe('Guest Speaker');
      expect(payload.messages).toHaveLength(1);
      expect(payload.messages[0].text).toBe('Welcome livestream viewers!');
      expect(payload.props).toHaveLength(1);
      expect(payload.props[0].text).toBe('LIVE');
    });

    it('enforces AudienceLook visibility rules and strips [Chords] while preserving multilingual lyrics and Scripture', () => {
      const nowMs = 1_700_000_000_000;
      const looks = createDefaultLooks();
      const wordsOnlyLook = looks.find((l) => l.id === 'look-words-only')!;
      const mediaOnlyLook = looks.find((l) => l.id === 'look-media-only')!;
      const stageFocusLook = looks.find((l) => l.id === 'look-stage-focus')!;

      const streamMsg = toActiveMessage(
        {
          id: 'm-stream',
          name: 'Msg',
          text: 'Banner',
          position: 'bottom',
          textColor: '#FFF',
          bgColor: '#000',
          bgOpacity: 0.9,
          fontScale: 1,
          dismissSec: 0,
          targetCategories: ['STREAM'],
        },
        nowMs,
      );
      const streamProp = toActiveProp(
        {
          id: 'p-stream',
          name: 'Prop',
          text: 'Bug',
          position: 'top-right',
          textColor: '#FFF',
          bgColor: '#000',
          bgOpacity: 0.9,
          fontScale: 1,
          autoClearSec: 0,
          targetCategories: ['STREAM'],
        },
        nowMs,
      );

      // Words only look: lyrics shown (chords stripped), messages & props hidden
      const wordsPayload = buildStreamLivePayload({
        liveState: makeBaseLiveState({
          studio: {
            activeLook: wordsOnlyLook,
            activeMessages: [streamMsg],
            activeProps: [streamProp],
            stageTimers: [],
            generalTimers: [],
            customVariables: {},
            stageConfig: {
              mode: 'normal',
              quickMessage: { text: '', color: 'white', bold: false, uppercase: false, fullScreen: false, visible: false },
              showChordsOnStage: false,
              flashNonce: 0,
            },
            activeTestPatterns: {},
          },
        }),
        settings: makeBaseSettings(),
        nowMs,
      });

      expect(wordsPayload.look).toMatchObject({
        id: 'look-words-only',
        showLyrics: true,
        showMessages: false,
        showProps: false,
        showChords: false,
      });
      expect(wordsPayload.messages).toEqual([]);
      expect(wordsPayload.props).toEqual([]);
      expect(wordsPayload.slide?.lyricsByLang).toEqual({
        en: 'Amazing grace how sweet the sound',
        ta: 'அதிசய கிருபை என் மேல்',
        ml: 'അത്ഭുത കൃപയാൽ രക്ഷിച്ചു',
        hi: 'अद्भुत अनुग्रह मुझ पर',
      });

      // Media only look: slide, messages, props all hidden
      const mediaPayload = buildStreamLivePayload({
        liveState: makeBaseLiveState({
          studio: {
            activeLook: mediaOnlyLook,
            activeMessages: [streamMsg],
            activeProps: [streamProp],
            stageTimers: [],
            generalTimers: [],
            customVariables: {},
            stageConfig: {
              mode: 'normal',
              quickMessage: { text: '', color: 'white', bold: false, uppercase: false, fullScreen: false, visible: false },
              showChordsOnStage: false,
              flashNonce: 0,
            },
            activeTestPatterns: {},
          },
        }),
        settings: makeBaseSettings(),
        nowMs,
      });
      expect(mediaPayload.slide).toBeNull();
      expect(mediaPayload.messages).toEqual([]);
      expect(mediaPayload.props).toEqual([]);

      // Stage focus look enables showChords -> preserves inline [Chords]
      const chordsPayload = buildStreamLivePayload({
        liveState: makeBaseLiveState({
          studio: {
            activeLook: stageFocusLook,
            activeMessages: [],
            activeProps: [],
            stageTimers: [],
            generalTimers: [],
            customVariables: {},
            stageConfig: {
              mode: 'normal',
              quickMessage: { text: '', color: 'white', bold: false, uppercase: false, fullScreen: false, visible: false },
              showChordsOnStage: true,
              flashNonce: 0,
            },
            activeTestPatterns: {},
          },
        }),
        settings: makeBaseSettings(),
        nowMs,
      });
      expect(chordsPayload.slide?.lyricsByLang.en).toBe('[G]Amazing [G7]grace how [C]sweet the [G]sound');

      // Scripture slide preserves reference when showReference is true, omits when false
      const scriptureState = makeBaseLiveState({
        songId: null,
        songTitle: 'John 3:16',
        slide: {
          slideKey: '0:scripture-1',
          index: 0,
          sectionId: 'scripture-1',
          type: 'verse',
          label: 'John 3:16',
          reference: 'John 3:16 (KJV)',
          lyricsByLang: {
            en: 'For God so loved the world',
            ta: 'தேவன் உலகத்தில் அன்புகூர்ந்து',
            ml: 'തന്റെ ഏകജാതനായ പുത്രനെ',
            hi: 'क्योंकि परमेश्वर ने जगत से ऐसा प्रेम रखा',
          },
        },
      });

      const scriptureWithRef = buildStreamLivePayload({
        liveState: scriptureState,
        settings: makeBaseSettings(),
        nowMs,
      });
      expect(scriptureWithRef.slide?.isScripture).toBe(true);
      expect(scriptureWithRef.slide?.reference).toBe('John 3:16 (KJV)');
      expect(scriptureWithRef.slide?.lyricsByLang.hi).toBe('क्योंकि परमेश्वर ने जगत से ऐसा प्रेम रखा');

      const scriptureHiddenRef = buildStreamLivePayload({
        liveState: scriptureState,
        settings: makeBaseSettings({
          lowerThird: { ...createDefaultLowerThirdConfig(), showReference: false },
        }),
        nowMs,
      });
      expect(scriptureHiddenRef.slide?.isScripture).toBe(true);
      expect(scriptureHiddenRef.slide?.reference).toBeUndefined();
    });

    it('filters overlays strictly to STREAM + unexpired and interpolates tokens server-side without leaking private data', () => {
      const nowMs = new Date(2026, 3, 5, 10, 30, 0).getTime();
      const stageTimers: StageTimer[] = [
        {
          id: 'ag-1',
          name: 'Sermon',
          speaker: 'Pastor',
          notes: 'Private operator note',
          durationSec: 1800,
          autoAdvance: false,
          remainingSec: 125, // 02:05
          status: 'running',
          endTargetMs: nowMs + 125_000,
        },
      ];
      const generalTimers: StageTimer[] = [
        {
          id: 'gt-1',
          name: 'Pre-Service',
          speaker: '',
          notes: '',
          durationSec: 600,
          autoAdvance: false,
          remainingSec: 75, // 01:15
          status: 'running',
          endTargetMs: nowMs + 75_000,
        },
      ];

      const validStreamMsg = toActiveMessage(
        {
          id: 'msg-stream',
          name: 'Stream Banner',
          text: '{{ChurchName}} • {{clock12}} • {{clock24}} • {{timer:Pre-Service}} • {{agenda:any}} ({{agenda:Sermon}})',
          position: 'bottom',
          textColor: '#FDF7E8',
          bgColor: '#141418',
          bgOpacity: 0.9,
          fontScale: 1,
          dismissSec: 30,
          targetCategories: ['STREAM'],
        },
        nowMs - 5000,
      );
      const audienceOnlyMsg = toActiveMessage(
        {
          id: 'msg-audience',
          name: 'Audience Only',
          text: 'Parking lot notice {{PrivatePin}}',
          position: 'top',
          textColor: '#FDF7E8',
          bgColor: '#141418',
          bgOpacity: 0.9,
          fontScale: 1,
          dismissSec: 0,
          targetCategories: ['AUDIENCE'],
        },
        nowMs,
      );
      const stageOnlyMsg = toActiveMessage(
        {
          id: 'msg-stage',
          name: 'Stage Only',
          text: 'Private stage cue {{PrivatePin}}',
          position: 'center',
          textColor: '#FDF7E8',
          bgColor: '#141418',
          bgOpacity: 0.9,
          fontScale: 1,
          dismissSec: 0,
          targetCategories: ['STAGE'],
        },
        nowMs,
      );
      const expiredStreamMsg = toActiveMessage(
        {
          id: 'msg-expired',
          name: 'Expired',
          text: 'Old alert',
          position: 'bottom',
          textColor: '#FDF7E8',
          bgColor: '#141418',
          bgOpacity: 0.9,
          fontScale: 1,
          dismissSec: 5,
          targetCategories: ['STREAM'],
        },
        nowMs - 6000,
      );

      const validStreamProp = toActiveProp(
        {
          id: 'prop-stream',
          name: 'Clock Prop',
          text: 'Live {{clock}} - {{ChurchName}}',
          position: 'top-right',
          textColor: '#141418',
          bgColor: '#FCDF50',
          bgOpacity: 0.95,
          fontScale: 0.95,
          autoClearSec: 0,
          targetCategories: ['AUDIENCE', 'STREAM'],
        },
        nowMs,
      );
      const expiredProp = toActiveProp(
        {
          id: 'prop-expired',
          name: 'Old Prop',
          text: 'Gone',
          position: 'bottom-right',
          textColor: '#141418',
          bgColor: '#FCDF50',
          bgOpacity: 0.95,
          fontScale: 0.95,
          autoClearSec: 5,
          targetCategories: ['STREAM'],
        },
        nowMs - 5000,
      );

      const expiredSpeaker = toActiveSpeakerCard(
        {
          id: 'spk-old',
          title: 'Expired Speaker',
          subtitle: 'Should not appear',
          accentColor: '#FCDF50',
          autoDismissSec: 5,
        },
        nowMs - 5000,
      );

      const payload = buildStreamLivePayload({
        liveState: makeBaseLiveState({
          studio: {
            activeLook: createDefaultLooks()[0],
            activeMessages: [validStreamMsg, audienceOnlyMsg, stageOnlyMsg, expiredStreamMsg],
            activeProps: [validStreamProp, expiredProp],
            stageTimers,
            generalTimers,
            customVariables: {
              ChurchName: 'Grace Church',
              PrivatePin: '998877',
            },
            stageConfig: {
              mode: 'timer',
              quickMessage: {
                text: 'DO NOT LEAK TO STREAM',
                color: 'red',
                bold: true,
                uppercase: true,
                fullScreen: true,
                visible: true,
              },
              showChordsOnStage: true,
              flashNonce: 3,
            },
            activeTestPatterns: { audience: 'color-bars' },
          },
        }),
        settings: makeBaseSettings(),
        activeSpeakerCard: expiredSpeaker,
        nowMs,
      });

      const expectedClock12 = formatClock(nowMs, '12');
      const expectedClock24 = formatClock(nowMs, '24');

      expect(payload.activeSpeakerCard).toBeNull();
      expect(payload.messages).toHaveLength(1);
      expect(payload.messages[0].text).toBe(
        `Grace Church • ${expectedClock12} • ${expectedClock24} • 01:15 • Sermon (02:05)`,
      );
      expect(payload.props).toHaveLength(1);
      expect(payload.props[0].text).toBe(`Live ${expectedClock12} - Grace Church`);

      // Ensure private variables, stage quick message, and non-STREAM messages never leak into serialized payload
      const serialized = JSON.stringify(payload);
      expect(serialized).not.toContain('998877');
      expect(serialized).not.toContain('DO NOT LEAK TO STREAM');
      expect(serialized).not.toContain('Private stage cue');
      expect(serialized).not.toContain('Parking lot notice');
    });
  });
});
