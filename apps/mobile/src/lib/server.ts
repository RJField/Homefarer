/**
 * Address of the Homefarer server this app talks to.
 *
 * On the web the app is served by the server itself, so it uses its own
 * origin. In development, and later for self-hosters, EXPO_PUBLIC_SERVER_URL
 * sets it. A server-address screen at first launch will replace this for
 * the store apps.
 */
import { Platform } from 'react-native';

export function serverUrl(): string {
  const configured = process.env.EXPO_PUBLIC_SERVER_URL;
  if (configured) return configured.replace(/\/$/, '');
  if (Platform.OS === 'web' && typeof window !== 'undefined') return window.location.origin;
  return 'http://localhost:3000';
}

export type ServerStatus = 'checking' | 'online' | 'offline';

export async function checkServer(): Promise<Exclude<ServerStatus, 'checking'>> {
  try {
    const res = await fetch(`${serverUrl()}/api/health`);
    return res.ok ? 'online' : 'offline';
  } catch {
    return 'offline';
  }
}
