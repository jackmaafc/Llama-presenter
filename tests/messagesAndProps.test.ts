import { describe, expect, it } from 'vitest';
import {
  createDefaultCustomVariables,
  filterOverlaysForOutput,
  hexToRgba,
  interpolateTokens,
  pruneExpiredOverlays,
  toActiveMessage,
  toActiveProp,
  validateActiveMessageState,
  validateActivePropState,
  validateCustomVariables,
  validateMessageItem,
  validatePropItem,
  type PropItem,
  type StageMessageItem,
} from '../src/shared/messagesProps';
import type { StageTimer } from '../src/shared/stage';

function makeTimers(): { stageTimers: StageTimer[]; generalTimers: StageTimer[] } {
  return {
    stageTimers: [
      {
        id: 'ag-1',
        name: 'Welcome',
        speaker: 'Host',
        notes: '',
        durationSec: 300,
        autoAdvance: true,
        remainingSec: 120,
        status: 'stopped',
        endTargetMs: null,
      },
      {
        id: 'ag-2',
        name: 'Worship Set',
        speaker: 'Band',
        notes: '',
        durationSec: 1200,
        autoAdvance: false,
        remainingSec: 754,
        status: 'running',
        endTargetMs: 1_700_000_000_000,
      },
    ],
    generalTimers: [
      {
        id: 'gen-1',
        name: 'Pre-Service',
        speaker: '',
        notes: '',
        durationSec: 600,
        autoAdvance: false,
        remainingSec: 45,
        status: 'running',
        endTargetMs: 1_700_000_000_000,
      },
    ],
  };
}

describe('Messages, Props & Token Interpolation (Phase 5)', () => {
  describe('interpolateTokens', () => {
    it('resolves clock, agenda, timer, and custom variables (with case-insensitive fallback)', () => {
      const { stageTimers, generalTimers } = makeTimers();
      const nowMs = new Date(2026, 2, 10, 14, 5, 0).getTime(); // 2:05 PM / 14:05
      const ctx = {
        nowMs,
        stageTimers,
        generalTimers,
        variables: {
          ChurchName: 'Grace Church',
          WifiName: 'Guest Wi-Fi',
        },
      };

      expect(interpolateTokens('Now {{clock}} / {{clock12}} / {{clock24}}', ctx)).toBe(
        'Now 2:05 PM / 2:05 PM / 14:05',
      );
      expect(interpolateTokens('Current: {{agenda:any}}', ctx)).toBe('Current: Worship Set');
      expect(interpolateTokens('Left: {{agenda:Worship Set}}', ctx)).toBe('Left: 12:34');
      expect(interpolateTokens('Starts in {{timer:Pre-Service}}', ctx)).toBe('Starts in 00:45');
      // {{timer:...}} also falls back to agenda timers
      expect(interpolateTokens('Welcome: {{timer:Welcome}}', ctx)).toBe('Welcome: 02:00');
      // Exact & case-insensitive custom variable lookup
      expect(interpolateTokens('{{ChurchName}} - {{wifiname}}', ctx)).toBe(
        'Grace Church - Guest Wi-Fi',
      );
    });

    it('leaves unknown tokens literal and preserves XSS/HTML payloads as plain text', () => {
      const ctx = {
        variables: {
          Announcement: '<script>alert(1)</script><img src=x onerror=alert(2)>',
        },
      };
      const out = interpolateTokens(
        '<b>{{Announcement}}</b> {{unknownToken}} {{agenda:Missing}} {{timer:Missing}}',
        ctx,
      );
      expect(out).toBe(
        '<b><script>alert(1)</script><img src=x onerror=alert(2)></b> {{unknownToken}} {{agenda:Missing}} {{timer:Missing}}',
      );
    });
  });

  describe('expiration & output category filtering', () => {
    const baseMsg: StageMessageItem = {
      id: 'msg-1',
      name: 'Notice',
      text: 'Hello',
      position: 'bottom',
      textColor: '#FDF7E8',
      bgColor: '#191818',
      bgOpacity: 0.9,
      fontScale: 1,
      dismissSec: 10,
      targetCategories: ['AUDIENCE', 'STREAM'],
    };

    const baseProp: PropItem = {
      id: 'prop-1',
      name: 'Logo Bug',
      text: 'Grace Church',
      position: 'top-right',
      textColor: '#191818',
      bgColor: '#FCDF50',
      bgOpacity: 0.95,
      fontScale: 0.9,
      autoClearSec: 0,
      targetCategories: ['STREAM', 'STAGE'],
    };

    it('computes expiresAtMs on active messages and props and prunes expired overlays', () => {
      const t0 = 1_700_000_000_000;
      const activeTimedMsg = toActiveMessage(baseMsg, t0);
      expect(activeTimedMsg.shownAtMs).toBe(t0);
      expect(activeTimedMsg.expiresAtMs).toBe(t0 + 10_000);

      const activeManualMsg = toActiveMessage({ ...baseMsg, id: 'msg-2', dismissSec: 0 }, t0);
      expect(activeManualMsg.expiresAtMs).toBeNull();

      const activeTimedProp = toActiveProp({ ...baseProp, autoClearSec: 15 }, t0);
      expect(activeTimedProp.expiresAtMs).toBe(t0 + 15_000);

      const activeManualProp = toActiveProp(baseProp, t0);
      expect(activeManualProp.expiresAtMs).toBeNull();

      const beforeExpiry = pruneExpiredOverlays([activeTimedMsg, activeManualMsg], t0 + 9_999);
      expect(beforeExpiry.changed).toBe(false);
      expect(beforeExpiry.items).toHaveLength(2);

      const atExpiry = pruneExpiredOverlays([activeTimedMsg, activeManualMsg], t0 + 10_000);
      expect(atExpiry.changed).toBe(true);
      expect(atExpiry.items.map((m) => m.id)).toEqual(['msg-2']);
    });

    it('filters active overlays strictly by OutputCategory and expiry', () => {
      const t0 = 1_700_000_000_000;
      const mAud = toActiveMessage(baseMsg, t0); // AUDIENCE, STREAM, expires t0+10s
      const mStage = toActiveMessage(
        { ...baseMsg, id: 'msg-stage', dismissSec: 0, targetCategories: ['STAGE'] },
        t0,
      );
      const pStreamStage = toActiveProp(baseProp, t0); // STREAM, STAGE, no expiry

      expect(filterOverlaysForOutput([mAud, mStage], 'AUDIENCE', t0 + 5_000).map((x) => x.id)).toEqual([
        'msg-1',
      ]);
      expect(filterOverlaysForOutput([mAud, mStage], 'STREAM', t0 + 5_000).map((x) => x.id)).toEqual([
        'msg-1',
      ]);
      expect(filterOverlaysForOutput([mAud, mStage], 'STAGE', t0 + 5_000).map((x) => x.id)).toEqual([
        'msg-stage',
      ]);
      // At t0 + 10_000, mAud is expired so AUDIENCE receives []
      expect(filterOverlaysForOutput([mAud, mStage], 'AUDIENCE', t0 + 10_000)).toEqual([]);

      expect(filterOverlaysForOutput([pStreamStage], 'AUDIENCE', t0)).toEqual([]);
      expect(filterOverlaysForOutput([pStreamStage], 'STREAM', t0).map((x) => x.id)).toEqual(['prop-1']);
      expect(filterOverlaysForOutput([pStreamStage], 'STAGE', t0).map((x) => x.id)).toEqual(['prop-1']);
    });
  });

  describe('validators & color helpers', () => {
    it('converts 3-char and 6-char hex colors to rgba safely', () => {
      expect(hexToRgba('#f0a', 0.5)).toBe('rgba(255, 0, 170, 0.50)');
      expect(hexToRgba('#102030', 2)).toBe('rgba(16, 32, 48, 1.00)');
      expect(hexToRgba('javascript:alert(1)', 0.5)).toBe('rgba(25, 24, 24, 0.50)');
    });

    it('sanitizes StageMessageItem, PropItem, customVariables, and active overlay states', () => {
      expect(validateMessageItem(null)).toBeNull();
      expect(validateMessageItem({ name: '   ' })).toBeNull();

      const msg = validateMessageItem({
        id: '../msg?bad',
        name: '  Nursery Call  ',
        text: 'Parent #12',
        position: 'floating',
        textColor: 'red',
        bgColor: '#123',
        bgOpacity: -2,
        fontScale: 9,
        dismissSec: 99999,
        targetCategories: ['STREAM', 'INVALID', 'STREAM'],
      });
      expect(msg).not.toBeNull();
      expect(msg!.id).toBe('msgbad');
      expect(msg!.name).toBe('Nursery Call');
      expect(msg!.position).toBe('bottom');
      expect(msg!.textColor).toBe('#FDF7E8');
      expect(msg!.bgColor).toBe('#123');
      expect(msg!.bgOpacity).toBe(0);
      expect(msg!.fontScale).toBe(2);
      expect(msg!.dismissSec).toBe(3600);
      expect(msg!.targetCategories).toEqual(['STREAM']);

      expect(validatePropItem(null)).toBeNull();
      const prop = validatePropItem({
        id: 'prop 1',
        name: 'Banner',
        text: 'X'.repeat(500),
        position: 'bottom-bar',
        textColor: '#AABBCC',
        bgColor: 'url(javascript:alert(1))',
        bgOpacity: 1.5,
        fontScale: 0.1,
        autoClearSec: -10,
        targetCategories: ['BOGUS'],
      });
      expect(prop).not.toBeNull();
      expect(prop!.position).toBe('bottom-bar');
      expect(prop!.text).toHaveLength(300);
      expect(prop!.textColor).toBe('#AABBCC');
      expect(prop!.bgColor).toBe('#191818');
      expect(prop!.bgOpacity).toBe(1);
      expect(prop!.fontScale).toBe(0.6);
      expect(prop!.autoClearSec).toBe(0);
      expect(prop!.targetCategories).toEqual(['AUDIENCE', 'STREAM']);

      expect(validateCustomVariables('bad')).toEqual(createDefaultCustomVariables());
      const vars = validateCustomVariables({
        ' Valid_Key ': 'Value',
        'bad!key': 'Cleaned',
        '   ': 'ignored',
        NumKey: 123,
      });
      expect(vars).toEqual({
        Valid_Key: 'Value',
        badkey: 'Cleaned',
      });

      expect(validateActiveMessageState({ text: '   ' })).toBeNull();
      expect(validateActivePropState({ text: '' })).toBeNull();
    });
  });
});
