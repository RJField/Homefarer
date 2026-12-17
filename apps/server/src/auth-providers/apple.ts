import { createPrivateKey, sign } from "node:crypto";

/** Apple accepts a client secret for at most six months; this makes one for 150 days. */
const LIFETIME_SECONDS = 150 * 24 * 60 * 60;

const b64url = (data: Buffer | string) => Buffer.from(data).toString("base64url");

/**
 * Sign in with Apple's client secret: a JWT signed with the team's .p8 key
 * (ES256). Made fresh each time the server starts, so a restart at least
 * every five months keeps it valid.
 */
export function appleClientSecret(opts: { teamId: string; keyId: string; clientId: string; privateKey: string; now?: Date }): string {
  const iat = Math.floor((opts.now ?? new Date()).getTime() / 1000);
  const header = b64url(JSON.stringify({ alg: "ES256", kid: opts.keyId }));
  const payload = b64url(
    JSON.stringify({ iss: opts.teamId, iat, exp: iat + LIFETIME_SECONDS, aud: "https://appleid.apple.com", sub: opts.clientId }),
  );
  // .env files often keep the key on one line with \n in it.
  const key = createPrivateKey(opts.privateKey.replace(/\\n/g, "\n"));
  const signature = sign("sha256", Buffer.from(`${header}.${payload}`), { key, dsaEncoding: "ieee-p1363" });
  return `${header}.${payload}.${b64url(signature)}`;
}
