import { createHash, createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";

/**
 * Signing secret for sessions and links. Prefer AUTH_SECRET; otherwise derive one from
 * DATABASE_URL (itself a secret), so a missing variable doesn't lock everyone out.
 */
export function authSecret() {
  if (process.env.AUTH_SECRET) return process.env.AUTH_SECRET;
  return createHash("sha256").update(`contentlab:${process.env.DATABASE_URL ?? "dev"}`).digest("base64url");
}

/** Code that unlocks first-time setup. Printed in the server logs on start until an admin exists. */
export function setupCode() {
  return createHmac("sha256", authSecret()).update("first-admin-setup").digest("base64url").slice(0, 16);
}

export function setupLink() {
  const base = (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");
  return `${base}/setup?code=${setupCode()}`;
}

const N = 16384;
export function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return new Promise((resolve, reject) =>
    scrypt(password.normalize("NFKC"), salt, 64, { N }, (err, key) =>
      err ? reject(err) : resolve(`scrypt$${N}$${salt.toString("base64url")}$${key.toString("base64url")}`),
    ),
  );
}

export function verifyPassword(password: string, stored: string | null | undefined): Promise<boolean> {
  const [kind, n, salt, hash] = (stored ?? "").split("$");
  if (kind !== "scrypt" || !salt || !hash) return Promise.resolve(false);
  const expected = Buffer.from(hash, "base64url");
  return new Promise((resolve) =>
    scrypt(password.normalize("NFKC"), Buffer.from(salt, "base64url"), expected.length, { N: Number(n) }, (err, key) =>
      resolve(!err && key.length === expected.length && timingSafeEqual(key, expected)),
    ),
  );
}

/** A one-time link token and the hash we store. */
export function newToken() {
  const token = randomBytes(24).toString("base64url");
  return { token, hash: hashToken(token) };
}
export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export { MIN_PASSWORD } from "./secrets-shared";
