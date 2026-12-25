import crypto from 'crypto';

const SCRYPT_KEYLEN = 64;
const SALT_BYTES = 16;
const SESSION_TOKEN_BYTES = 32;

export const PIN_MIN_LENGTH = 4;
export const PIN_MAX_LENGTH = 8;
export const DEFAULT_MAX_ATTEMPTS = 5;
export const DEFAULT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
export const DEFAULT_SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
export const DEFAULT_MAX_SESSIONS = 256;
export const DEFAULT_MAX_TRACKED_IPS = 1024;

/** Validates that a PIN is strictly 4–8 ASCII digits. */
export function validatePinFormat(pin: string): string {
  if (typeof pin !== 'string') {
    throw new Error('PIN must be 4 to 8 digits.');
  }
  const trimmed = pin.trim();
  if (!new RegExp(`^[0-9]{${PIN_MIN_LENGTH},${PIN_MAX_LENGTH}}$`).test(trimmed)) {
    throw new Error(`PIN must be ${PIN_MIN_LENGTH} to ${PIN_MAX_LENGTH} digits (0–9 only).`);
  }
  return trimmed;
}

/** Validates whether a stored value looks like a `saltHex:hashHex` scrypt record. */
export function isValidStoredPinHash(stored: unknown): stored is string {
  if (typeof stored !== 'string') return false;
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [saltHex, hashHex] = parts;
  return (
    /^[0-9a-f]{32}$/i.test(saltHex) &&
    /^[0-9a-f]{128}$/i.test(hashHex)
  );
}

/** Hashes a numeric PIN using a fresh random salt and `crypto.scryptSync`. */
export function hashPin(pin: string): string {
  const validPin = validatePinFormat(pin);
  const salt = crypto.randomBytes(SALT_BYTES).toString('hex');
  const derived = crypto.scryptSync(validPin, salt, SCRYPT_KEYLEN).toString('hex');
  return `${salt}:${derived}`;
}

/** Verifies a PIN candidate against a stored `salt:hash` string in constant time. */
export function verifyPin(pin: string, storedHash: string | null | undefined): boolean {
  if (typeof pin !== 'string' || !isValidStoredPinHash(storedHash)) {
    return false;
  }
  const trimmed = pin.trim();
  if (!/^[0-9]{1,16}$/.test(trimmed)) {
    return false;
  }

  const [saltHex, expectedHex] = storedHash.split(':');
  let expectedBuf: Buffer;
  let actualBuf: Buffer;
  try {
    expectedBuf = Buffer.from(expectedHex, 'hex');
    actualBuf = crypto.scryptSync(trimmed, saltHex, SCRYPT_KEYLEN);
  } catch {
    return false;
  }

  if (expectedBuf.length !== actualBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

/** Generates a cryptographically random numeric PIN (default 6 digits). */
export function generateRandomPin(length = 6): string {
  const len = Math.max(PIN_MIN_LENGTH, Math.min(PIN_MAX_LENGTH, Math.round(length)));
  let out = '';
  for (let i = 0; i < len; i += 1) {
    out += crypto.randomInt(0, 10).toString();
  }
  return out;
}

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

export interface RateLimitStatus {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

/**
 * Per-IP fixed-window rate limiter for PIN login attempts.
 * Defaults to max 5 failed attempts per 15 minutes.
 */
export class PinRateLimiter {
  private readonly maxAttempts: number;
  private readonly windowMs: number;
  private readonly maxTrackedIps: number;
  private readonly entries = new Map<string, RateLimitEntry>();

  constructor(options?: {
    maxAttempts?: number;
    windowMs?: number;
    maxTrackedIps?: number;
  }) {
    this.maxAttempts = options?.maxAttempts ?? DEFAULT_MAX_ATTEMPTS;
    this.windowMs = options?.windowMs ?? DEFAULT_WINDOW_MS;
    this.maxTrackedIps = options?.maxTrackedIps ?? DEFAULT_MAX_TRACKED_IPS;
  }

  private normalizeIp(ip: string): string {
    const clean = (ip || 'unknown').trim().toLowerCase().slice(0, 64);
    return clean.startsWith('::ffff:') ? clean.slice(7) : clean;
  }

  private pruneExpired(now: number): void {
    for (const [ip, entry] of this.entries.entries()) {
      if (now >= entry.resetAt) {
        this.entries.delete(ip);
      }
    }
  }

  /** Checks whether `ip` is currently allowed to attempt PIN login. */
  check(ip: string, now = Date.now()): RateLimitStatus {
    const key = this.normalizeIp(ip);
    const entry = this.entries.get(key);
    if (!entry || now >= entry.resetAt) {
      if (entry) this.entries.delete(key);
      return {
        allowed: true,
        remaining: this.maxAttempts,
        retryAfterSeconds: 0,
      };
    }

    if (entry.count >= this.maxAttempts) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
      };
    }

    return {
      allowed: true,
      remaining: Math.max(0, this.maxAttempts - entry.count),
      retryAfterSeconds: 0,
    };
  }

  /** Records a failed PIN attempt for `ip` and returns the updated status. */
  recordFailure(ip: string, now = Date.now()): RateLimitStatus {
    const key = this.normalizeIp(ip);
    let entry = this.entries.get(key);
    if (!entry || now >= entry.resetAt) {
      if (this.entries.size >= this.maxTrackedIps) {
        this.pruneExpired(now);
        if (this.entries.size >= this.maxTrackedIps) {
          const oldest = this.entries.keys().next().value;
          if (oldest !== undefined) this.entries.delete(oldest);
        }
      }
      entry = { count: 0, resetAt: now + this.windowMs };
      this.entries.set(key, entry);
    }

    entry.count += 1;
    if (entry.count >= this.maxAttempts) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
      };
    }

    return {
      allowed: true,
      remaining: this.maxAttempts - entry.count,
      retryAfterSeconds: 0,
    };
  }

  /** Clears failed attempts for `ip` after a successful login. */
  reset(ip: string): void {
    this.entries.delete(this.normalizeIp(ip));
  }

  /** Clears all rate limit state (e.g. on server stop or PIN reset). */
  clearAll(): void {
    this.entries.clear();
  }
}

interface SessionRecord {
  createdAt: number;
  expiresAt: number;
}

/**
 * In-memory random session token store with bounded TTL and size.
 * Tokens are never persisted to disk and never logged.
 */
export class SessionStore {
  private readonly ttlMs: number;
  private readonly maxSessions: number;
  private readonly sessions = new Map<string, SessionRecord>();

  constructor(options?: { ttlMs?: number; maxSessions?: number }) {
    this.ttlMs = options?.ttlMs ?? DEFAULT_SESSION_TTL_MS;
    this.maxSessions = options?.maxSessions ?? DEFAULT_MAX_SESSIONS;
  }

  private pruneExpired(now: number): void {
    for (const [token, rec] of this.sessions.entries()) {
      if (now >= rec.expiresAt) {
        this.sessions.delete(token);
      }
    }
  }

  issue(now = Date.now()): string {
    this.pruneExpired(now);
    if (this.sessions.size >= this.maxSessions) {
      const oldest = this.sessions.keys().next().value;
      if (oldest !== undefined) this.sessions.delete(oldest);
    }
    const token = crypto.randomBytes(SESSION_TOKEN_BYTES).toString('hex');
    this.sessions.set(token, {
      createdAt: now,
      expiresAt: now + this.ttlMs,
    });
    return token;
  }

  validate(token: string | undefined | null, now = Date.now()): boolean {
    if (!token || typeof token !== 'string' || !/^[0-9a-f]{64}$/i.test(token)) {
      return false;
    }
    const rec = this.sessions.get(token);
    if (!rec) return false;
    if (now >= rec.expiresAt) {
      this.sessions.delete(token);
      return false;
    }
    return true;
  }

  revoke(token: string | undefined | null): void {
    if (!token || typeof token !== 'string') return;
    this.sessions.delete(token);
  }

  revokeAll(): void {
    this.sessions.clear();
  }

  get activeCount(): number {
    this.pruneExpired(Date.now());
    return this.sessions.size;
  }
}
