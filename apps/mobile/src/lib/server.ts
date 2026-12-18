/**
 * Address of the Homefarer server this app talks to.
 *
 * On the web the app is served by the server itself, so it uses its own
 * origin. The phone apps keep the server the person picked on the device.
 * A build can set a default with EXPO_PUBLIC_SERVER_URL (development, or a
 * hosted Homefarer later); without one, the app asks at first launch.
 */
import * as SecureStore from 'expo-secure-store';
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

const KEY = 'homefarer-server';
/** Where the Expo auth client keeps the session for the current server. */
const SESSION_KEYS = ['homefarer_cookie', 'homefarer_session_data'];

const buildDefault = process.env.EXPO_PUBLIC_SERVER_URL?.replace(/\/$/, '') || null;

function stored(): string | null {
  if (Platform.OS === 'web') return null;
  try {
    return SecureStore.getItem(KEY);
  } catch {
    return null;
  }
}

let picked = stored();
const listeners = new Set<() => void>();

/** The server the person picked on this device, if they picked one. */
export function pickedServer(): string | null {
  return picked;
}

/** The build's own server, if it has one. */
export function defaultServer(): string | null {
  return buildDefault;
}

export function serverUrl(): string {
  if (Platform.OS === 'web') {
    if (buildDefault) return buildDefault;
    if (typeof window !== 'undefined') return window.location.origin;
  }
  return picked ?? buildDefault ?? 'http://localhost:3000';
}

/** The phone apps need a server before anything else; the web app is always on its own. */
export function needsServer(): boolean {
  return Platform.OS !== 'web' && !picked && !buildDefault;
}

/** Calls `listener` when the server changes. Returns a function that stops it. */
export function onServerChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * Moves the app to another server. The session for the old one is dropped
 * first, so its cookie is never sent to the new one.
 */
export async function setServer(origin: string | null) {
  if (origin === picked) return;
  await Promise.all(SESSION_KEYS.map((k) => SecureStore.deleteItemAsync(k).catch(() => undefined)));
  if (origin) await SecureStore.setItemAsync(KEY, origin);
  else await SecureStore.deleteItemAsync(KEY);
  picked = origin;
  for (const listener of [...listeners]) listener();
}

/** The current server, re-rendering when it changes. */
export function useServer(): { url: string; needed: boolean } {
  const url = useSyncExternalStore(onServerChange, serverUrl, serverUrl);
  return { url, needed: needsServer() };
}
