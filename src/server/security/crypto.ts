import "server-only";
import { createHash, createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { getServerEnv } from "../env";

const DEFAULT_TOKEN_BYTES = 32;
const MIN_TOKEN_BYTES = 16;

const SCRYPT_N = 16_384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEY_LENGTH = 64;
const SCRYPT_SALT_BYTES = 16;
const SCRYPT_MAXMEM = 64 * 1024 * 1024;
const HASH_PREFIX = "scrypt";

function deriveScrypt(
  password: string,
  salt: Buffer,
  keyLength: number,
  options: { N: number; r: number; p: number; maxmem: number },
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, keyLength, options, (error, derivedKey) => {
      if (error) {
        reject(error);
        return;
      }
      resolve(derivedKey);
    });
  });
}

function isPowerOfTwo(value: number): boolean {
  return value > 0 && (value & (value - 1)) === 0;
}

export function generateToken(byteLength = DEFAULT_TOKEN_BYTES): string {
  if (!Number.isInteger(byteLength) || byteLength < MIN_TOKEN_BYTES) {
    throw new RangeError(`Token length must be an integer of at least ${MIN_TOKEN_BYTES} bytes`);
  }
  return randomBytes(byteLength).toString("base64url");
}

export function hmacSha256(value: string, secret?: string): string {
  const key = secret ?? getServerEnv().TOKEN_HMAC_SECRET;
  if (key.length === 0) {
    throw new Error("HMAC secret must not be empty");
  }
  return createHmac("sha256", key).update(value, "utf8").digest("hex");
}

export function hashToken(token: string, purpose: string, secret?: string): string {
  if (token.length === 0) {
    throw new Error("Token must not be empty");
  }
  if (purpose.length === 0) {
    throw new Error("Token purpose must not be empty");
  }
  return hmacSha256(`${purpose}:${token}`, secret);
}

export function timingSafeEqualString(a: string, b: string): boolean {
  // Hash both inputs first so timingSafeEqual always operates on equal-length 32-byte digests.
  const digestA = createHash("sha256").update(a, "utf8").digest();
  const digestB = createHash("sha256").update(b, "utf8").digest();
  return timingSafeEqual(digestA, digestB);
}

export async function hashPassword(password: string): Promise<string> {
  if (password.length === 0) {
    throw new Error("Password must not be empty");
  }
  const salt = randomBytes(SCRYPT_SALT_BYTES);
  const derived = await deriveScrypt(password, salt, SCRYPT_KEY_LENGTH, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
    maxmem: SCRYPT_MAXMEM,
  });
  return [
    HASH_PREFIX,
    String(SCRYPT_N),
    String(SCRYPT_R),
    String(SCRYPT_P),
    salt.toString("base64url"),
    derived.toString("base64url"),
  ].join("$");
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  if (password.length === 0 || storedHash.length === 0) return false;

  const parts = storedHash.split("$");
  if (parts.length !== 6 || parts[0] !== HASH_PREFIX) return false;

  const n = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  const saltEncoded = parts[4];
  const hashEncoded = parts[5];

  if (
    !Number.isInteger(n) ||
    !isPowerOfTwo(n) ||
    n < 1024 ||
    n > 131_072 ||
    !Number.isInteger(r) ||
    r < 1 ||
    r > 32 ||
    !Number.isInteger(p) ||
    p < 1 ||
    p > 16 ||
    !saltEncoded ||
    !hashEncoded
  ) {
    return false;
  }

  let salt: Buffer;
  let expected: Buffer;
  try {
    salt = Buffer.from(saltEncoded, "base64url");
    expected = Buffer.from(hashEncoded, "base64url");
  } catch {
    return false;
  }

  if (salt.length < SCRYPT_SALT_BYTES || expected.length < 32) return false;

  try {
    const derived = await deriveScrypt(password, salt, expected.length, {
      N: n,
      r,
      p,
      maxmem: SCRYPT_MAXMEM,
    });
    return timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}
