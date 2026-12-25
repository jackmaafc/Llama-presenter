import { describe, expect, it } from 'vitest';
import {
  PinRateLimiter,
  SessionStore,
  generateRandomPin,
  hashPin,
  isValidStoredPinHash,
  validatePinFormat,
  verifyPin,
} from '../electron/services/pinAuth';

describe('PIN Auth, Rate Limiter, and Session Store', () => {
  it('validates PIN format strictly (4-8 digits only)', () => {
    expect(validatePinFormat('1234')).toBe('1234');
    expect(validatePinFormat(' 98765432 ')).toBe('98765432');
    expect(() => validatePinFormat('123')).toThrow();
    expect(() => validatePinFormat('123456789')).toThrow();
    expect(() => validatePinFormat('12ab')).toThrow();
    expect(() => validatePinFormat('')).toThrow();
  });

  it('hashes PINs with unique random salts and verifies in constant time', () => {
    const h1 = hashPin('246810');
    const h2 = hashPin('246810');
    expect(h1).not.toBe(h2);
    expect(h1).not.toContain('246810');
    expect(isValidStoredPinHash(h1)).toBe(true);
    expect(isValidStoredPinHash('plaintext')).toBe(false);
    expect(isValidStoredPinHash('abc:def')).toBe(false);

    expect(verifyPin('246810', h1)).toBe(true);
    expect(verifyPin('246810', h2)).toBe(true);
    expect(verifyPin('246811', h1)).toBe(false);
    expect(verifyPin('', h1)).toBe(false);
    expect(verifyPin('246810', null)).toBe(false);
    expect(verifyPin('246810', 'corrupt')).toBe(false);
  });

  it('generates cryptographically random numeric PINs of requested length', () => {
    const p6 = generateRandomPin();
    expect(p6).toMatch(/^[0-9]{6}$/);
    const p4 = generateRandomPin(4);
    expect(p4).toMatch(/^[0-9]{4}$/);
    const p8 = generateRandomPin(8);
    expect(p8).toMatch(/^[0-9]{8}$/);
  });

  it('rate-limits after 5 failed attempts per 15-minute window and resets cleanly', () => {
    const limiter = new PinRateLimiter({ maxAttempts: 5, windowMs: 15 * 60 * 1000 });
    const t0 = 1_000_000;
    const ipA = '192.168.1.50';
    const ipB = '192.168.1.51';

    for (let i = 1; i <= 4; i += 1) {
      const s = limiter.recordFailure(ipA, t0 + i * 1000);
      expect(s.allowed).toBe(true);
      expect(s.remaining).toBe(5 - i);
    }

    const locked = limiter.recordFailure(ipA, t0 + 5000);
    expect(locked.allowed).toBe(false);
    expect(locked.remaining).toBe(0);
    expect(locked.retryAfterSeconds).toBeGreaterThan(800);

    // Other IP is unaffected
    expect(limiter.check(ipB, t0 + 5000).allowed).toBe(true);

    // Still locked before window expires
    expect(limiter.check(ipA, t0 + 10 * 60 * 1000).allowed).toBe(false);

    // Automatically unlocks after window expires
    expect(limiter.check(ipA, t0 + 16 * 60 * 1000).allowed).toBe(true);

    // Explicit reset clears lock immediately
    limiter.recordFailure(ipB, t0);
    limiter.reset(ipB);
    expect(limiter.check(ipB, t0).remaining).toBe(5);

    // IPv4-mapped IPv6 addresses share the same bucket as plain IPv4
    limiter.recordFailure('::ffff:192.168.1.99', t0);
    expect(limiter.check('192.168.1.99', t0).remaining).toBe(4);
  });

  it('issues random session tokens, enforces TTL, and revokes cleanly', () => {
    const store = new SessionStore({ ttlMs: 1000 });
    const now = 5000;
    const t1 = store.issue(now);
    const t2 = store.issue(now);
    expect(t1).toMatch(/^[0-9a-f]{64}$/);
    expect(t1).not.toBe(t2);
    expect(store.validate(t1, now + 500)).toBe(true);
    expect(store.validate(t1, now + 1500)).toBe(false);
    expect(store.validate('not-a-token', now)).toBe(false);

    store.revoke(t2);
    expect(store.validate(t2, now + 100)).toBe(false);

    const t3 = store.issue(now);
    store.revokeAll();
    expect(store.validate(t3, now + 100)).toBe(false);
  });
});
