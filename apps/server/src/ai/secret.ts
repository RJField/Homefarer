import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

import { env } from "../env";

/**
 * Households' own AI keys are kept encrypted (AES-256-GCM), with a key made
 * from BETTER_AUTH_SECRET, so a copy of the database alone doesn't give them
 * away. Changing BETTER_AUTH_SECRET makes saved keys unreadable: the owner
 * then adds theirs again.
 */
const key = Buffer.from(hkdfSync("sha256", env.BETTER_AUTH_SECRET, "homefarer", "household-ai-key", 32));

/** "v1.<iv>.<tag>.<ciphertext>", base64url. */
export function sealSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return ["v1", iv, cipher.getAuthTag(), data].map((p) => (typeof p === "string" ? p : p.toString("base64url"))).join(".");
}

/** The key again, or null when it can't be read (such as after BETTER_AUTH_SECRET changed). */
export function openSecret(sealed: string): string | null {
  const [version, iv, tag, data] = sealed.split(".");
  if (version !== "v1" || !iv || !tag || !data) return null;
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}

/** The last four characters, to tell keys apart. */
export function keyHint(plain: string): string {
  return plain.slice(-4);
}
