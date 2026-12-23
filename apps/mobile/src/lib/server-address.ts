/**
 * Reading what someone types, pastes or scans to say which Homefarer server
 * the phone app should use. Kept free of React Native so it can be tested.
 */

export interface ServerAddress {
  /** The server's origin, such as https://home.example.com. */
  origin: string;
  /** An invite to open once the app is on that server, when the address was an invite link. */
  inviteId?: string;
}

/** The link a phone's camera opens in the app: the server and, optionally, an invite. */
export function connectLink(origin: string, inviteId?: string): string {
  const params = new URLSearchParams({ server: origin });
  if (inviteId) params.set('invite', inviteId);
  return `homefarer://connect?${params.toString()}`;
}

/**
 * Accepts a bare host ("home.example.com"), an address ("https://home.example.com/"),
 * an invite link ("https://home.example.com/invite/abc") or a connect link
 * ("homefarer://connect?server=…&invite=…"). Without a scheme, https is assumed.
 * Returns null when it isn't an address at all.
 */
export function parseServerAddress(input: string): ServerAddress | null {
  const text = input.trim();
  if (!text) return null;

  if (/^homefarer:/i.test(text)) {
    const query = text.slice(text.indexOf('?') + 1);
    if (!text.includes('?')) return null;
    const params = new URLSearchParams(query);
    const server = params.get('server');
    if (!server) return null;
    const parsed = parseServerAddress(server);
    if (!parsed) return null;
    const invite = params.get('invite');
    return invite ? { origin: parsed.origin, inviteId: invite } : { origin: parsed.origin };
  }

  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  // A host needs a dot (home.example.com), to be localhost, or to be an IP address.
  if (!url.hostname || (!url.hostname.includes('.') && !url.hostname.includes(':') && url.hostname !== 'localhost')) return null;

  const invite = url.pathname.match(/^\/invite\/([^/?#]+)/);
  return invite ? { origin: url.origin, inviteId: decodeURIComponent(invite[1]) } : { origin: url.origin };
}

/** Phones only talk to a server over https, apart from one on this network for testing. */
export function needsHttps(origin: string): boolean {
  const url = new URL(origin);
  if (url.protocol === 'https:') return false;
  const host = url.hostname;
  // Whole addresses only: 10.example.com is a name anyone can register, not an address on this network.
  const ip = /^\d+\.\d+\.\d+\.\d+$/.test(host);
  const local =
    host === 'localhost' ||
    host.endsWith('.local') ||
    (ip && /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host));
  return !local;
}

export type ServerCheck = { ok: true; version: string } | { ok: false; message: string };

/** Asks a server whether it is a Homefarer, before the app moves to it. */
export async function checkServer(origin: string, fetchImpl: typeof fetch = fetch): Promise<ServerCheck> {
  const host = new URL(origin).host;
  // The Android app can open plain http, for a server at home, so the app itself has to refuse it anywhere else.
  if (needsHttps(origin)) {
    return { ok: false, message: `Phones only connect to ${host} over https, so nobody on the way can read what you type. See "HTTPS" in the self-hosting guide.` };
  }
  let res: Response;
  try {
    res = await fetchImpl(`${origin}/api/public/server-info`, { credentials: 'omit' });
  } catch {
    return { ok: false, message: `Couldn't reach ${host}. Check the address, and that the server is on.` };
  }
  const body = (await res.json().catch(() => null)) as { app?: unknown; version?: unknown } | null;
  if (!res.ok || body?.app !== 'homefarer') {
    return { ok: false, message: `${host} answered, but it isn't a Homefarer server, or it runs a version from before December 2026.` };
  }
  return { ok: true, version: String(body.version ?? '') };
}
