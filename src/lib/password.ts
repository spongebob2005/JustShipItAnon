import crypto from "node:crypto";
import { compare as bcryptCompare } from "bcryptjs";

/**
 * Password hashing with Node's built-in scrypt.
 *
 * scrypt runs in libuv's thread pool, so checking a password doesn't stop the server from rendering
 * pages for everyone else (bcryptjs, used before, is pure JavaScript on the main thread: a login flood
 * slowed every page down). Older bcrypt hashes are still accepted, and upgraded at the next login.
 *
 * Stored format: scrypt$N$r$p$<salt base64>$<key base64>
 */
const N = 16384; // 2^14: ~16 MB and a few tens of ms per check
const R = 8;
const P = 1;
const KEY_LENGTH = 32;
const PREFIX = `scrypt$${N}$${R}$${P}$`;

/** Stored instead of a hash for accounts that only sign in with Google: it matches no password. */
export const NO_PASSWORD = "none";

/** Longest password accepted anywhere (login trims to this too). */
export const MAX_PASSWORD_LENGTH = 200;

function scrypt(password: string, salt: Buffer, n: number, r: number, p: number): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    crypto.scrypt(password, salt, KEY_LENGTH, { N: n, r, p, maxmem: 128 * n * r * 2 }, (err, key) => (err ? reject(err) : resolve(key))),
  );
}

/** A small counting semaphore. `acquire` throws when too many callers are already waiting. */
class Slots {
  private active = 0;
  private waiting: (() => void)[] = [];
  constructor(private max: number, private maxWaiting: number) {}
  async run<T>(fn: () => Promise<T>): Promise<T> {
    if (this.active < this.max) this.active++;
    else if (this.waiting.length >= this.maxWaiting) throw new PasswordChecksBusy();
    else await new Promise<void>((resolve) => this.waiting.push(resolve)); // the slot is handed over in release()
    try {
      return await fn();
    } finally {
      const next = this.waiting.shift();
      if (next) next();
      else this.active--;
    }
  }
}

/** Thrown when so many password checks are queued that the login should be retried later. */
export class PasswordChecksBusy extends Error {
  constructor() {
    super("Too many password checks in progress");
  }
}

// At most 4 scrypt checks at once (libuv's default thread pool has 4 threads), with a short queue.
// Under a login flood, extra attempts are turned away instantly instead of piling up memory and CPU.
const scryptSlots = new Slots(4, 32);
// Legacy bcrypt checks run on the main thread, so only one at a time.
const bcryptSlots = new Slots(1, 8);

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(password, salt, N, R, P);
  return `${PREFIX}${salt.toString("base64")}$${key.toString("base64")}`;
}

/** For first-run seeding only, before the server takes requests. */
export function hashPasswordSync(password: string): string {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(password, salt, KEY_LENGTH, { N, r: R, p: P, maxmem: 128 * N * R * 2 });
  return `${PREFIX}${salt.toString("base64")}$${key.toString("base64")}`;
}

/** Checks a password against a stored hash (scrypt, or a legacy bcrypt one). May throw PasswordChecksBusy. */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  if (stored.startsWith("scrypt$")) {
    const [, n, r, p, salt, key] = stored.split("$");
    const expected = Buffer.from(key ?? "", "base64");
    if (expected.length !== KEY_LENGTH) return false;
    const actual = await scryptSlots.run(() => scrypt(password, Buffer.from(salt ?? "", "base64"), Number(n), Number(r), Number(p)));
    return crypto.timingSafeEqual(actual, expected);
  }
  if (/^\$2[aby]\$/.test(stored)) return bcryptSlots.run(() => bcryptCompare(password, stored));
  return false;
}

/** True for hashes made with older settings or bcrypt: re-hash them after a successful login. */
export const needsRehash = (stored: string) => !stored.startsWith(PREFIX);
