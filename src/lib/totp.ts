import crypto from "node:crypto";

/**
 * Authenticator-app codes (TOTP, RFC 6238): the 6-digit codes Google Authenticator, 1Password, Authy
 * and others show, from a shared secret and the clock. SHA-1, 30-second steps, 6 digits: the defaults
 * every app supports. No Next.js imports, so scripts/security-check.ts can test it directly.
 */
const PERIOD = 30;
const DIGITS = 6;
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export const ISSUER = "JustShipItAnon";

export function base32Encode(buf: Buffer): string {
  let bits = 0, value = 0, out = "";
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(s: string): Buffer {
  const clean = s.toUpperCase().replace(/[\s=-]/g, "");
  let bits = 0, value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const i = B32.indexOf(ch);
    if (i < 0) throw new Error("Not a base32 secret");
    value = (value << 5) | i;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** A new random secret: 160 bits, as RFC 4226 recommends. */
export const newTotpSecret = () => base32Encode(crypto.randomBytes(20));

export const currentStep = (nowMs = Date.now()) => Math.floor(nowMs / 1000 / PERIOD);

/** The code for one 30-second step (HOTP of the step counter, RFC 4226 dynamic truncation). */
export function totpCode(secretBase32: string, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = crypto.createHmac("sha1", base32Decode(secretBase32)).update(counter).digest();
  const offset = mac[mac.length - 1] & 15;
  const n = (mac.readUInt32BE(offset) & 0x7fffffff) % 10 ** DIGITS;
  return String(n).padStart(DIGITS, "0");
}

/**
 * Checks a typed code against the steps just before, at and after now (phones drift a little).
 * Returns the step it matched, or null. Codes from `lastStep` or earlier are refused, so a code
 * someone watched being typed can't be used again.
 */
export function verifyTotp(secretBase32: string, code: string, lastStep: number | null, nowMs = Date.now()): number | null {
  const typed = code.replace(/\s/g, "");
  if (!/^\d{6}$/.test(typed)) return null;
  const now = currentStep(nowMs);
  for (const step of [now - 1, now, now + 1]) {
    if (lastStep !== null && step <= lastStep) continue;
    const expected = totpCode(secretBase32, step);
    if (crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(typed))) return step;
  }
  return null;
}

/** What an authenticator app scans: otpauth://totp/Issuer:email?secret=…&issuer=… */
export const otpauthUri = (secretBase32: string, account: string) =>
  `otpauth://totp/${encodeURIComponent(`${ISSUER}:${account}`)}?secret=${secretBase32}&issuer=${encodeURIComponent(ISSUER)}&algorithm=SHA1&digits=${DIGITS}&period=${PERIOD}`;

/** The secret in groups of four, for typing into an app by hand. */
export const formatSecret = (secretBase32: string) => secretBase32.match(/.{1,4}/g)!.join(" ");
