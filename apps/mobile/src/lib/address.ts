/** Checks on the address the web app is open at, against the server's PUBLIC_URL. */

const LOCAL = new Set(['localhost', '127.0.0.1', '[::1]']);

/** What's wrong with opening the app here, or null when nothing is. */
export function addressProblem(here: string, publicUrl: string | undefined): { kind: 'elsewhere' | 'no-https'; origin: string } | null {
  let current: URL;
  let configured: URL | null = null;
  try {
    current = new URL(here);
    if (publicUrl) configured = new URL(publicUrl);
  } catch {
    return null;
  }
  if (configured && configured.origin !== current.origin) return { kind: 'elsewhere', origin: configured.origin };
  if (current.protocol === 'http:' && !LOCAL.has(current.hostname)) return { kind: 'no-https', origin: current.origin };
  return null;
}
