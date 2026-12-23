import { patternFromSegments, type AnalyticsMode, type TelemetryEvent } from '@homefarer/shared';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQuery } from '@tanstack/react-query';
import Constants from 'expo-constants';
import * as Crypto from 'expo-crypto';
import { useSegments } from 'expo-router';
import { useEffect, useRef } from 'react';
import { AppState, Dimensions, Platform } from 'react-native';

import { sessionCookie, signInOptions } from './auth';
import { serverUrl } from './server';

/**
 * The app's side of the server's usage analytics. It does nothing unless the
 * server has them on (ANALYTICS in its .env), and the server says which mode.
 *
 * "on", anonymous: the screens shown (by route pattern, "/lists/[id]", never
 * the real address), how long each stayed open, named actions (track below)
 * and errors. No id is kept on the device.
 *
 * "detailed": the same, plus an id this device keeps and a session id for
 * each sitting in the app (a new one after 30 minutes away), sent with these
 * reports and with every API call (see telemetryHeaders), so the server can
 * follow sessions, retention and each signed-in person's timeline. Someone
 * who opts out on their Household page sends nothing.
 *
 * Reports go in batches: every 10 seconds, at 20 waiting, and when the app
 * goes to the background.
 */

const VISITOR_KEY = 'homefarer.analytics.visitor';
const SESSION_GAP_MS = 30 * 60_000;
const startedAt = Date.now();

const state = {
  mode: 'off' as AnalyticsMode,
  optedOut: false,
  visitor: null as string | null,
  session: null as string | null,
  lastActive: 0,
  queue: [] as TelemetryEvent[],
  screen: null as { path: string; since: number } | null,
  timer: null as ReturnType<typeof setInterval> | null,
  errorsHooked: false,
};

const active = () => state.mode !== 'off' && !(state.mode === 'detailed' && state.optedOut);
const newId = () => Crypto.randomUUID().replace(/-/g, '');
const platform = (): 'web' | 'ios' | 'android' => (Platform.OS === 'ios' || Platform.OS === 'android' ? Platform.OS : 'web');
const appVersion = () => Constants.expoConfig?.version;

/** Starts a new session after a long gap; otherwise keeps the current one going. */
function touchSession() {
  const now = Date.now();
  if (!state.session || now - state.lastActive > SESSION_GAP_MS) state.session = newId();
  state.lastActive = now;
}

/** Headers for API calls, in detailed mode: which device and session they're from. Empty otherwise. */
export function telemetryHeaders(): Record<string, string> {
  if (state.mode !== 'detailed' || state.optedOut || !state.visitor) return {};
  touchSession();
  const headers: Record<string, string> = {
    'X-Homefarer-Visitor': state.visitor,
    'X-Homefarer-Session': state.session!,
    'X-Homefarer-Platform': platform(),
  };
  const version = appVersion();
  if (version) headers['X-Homefarer-Version'] = version;
  return headers;
}

function push(event: TelemetryEvent) {
  if (!active()) return;
  touchSession();
  state.queue.push({ ...event, at: event.at ?? Date.now() } as TelemetryEvent);
  if (state.queue.length >= 20) flush();
}

/**
 * Reports an action, such as track('theme_changed', { theme: 'lantern' }).
 * Details are small and flat; never put anything a person typed in them.
 */
export function track(name: string, props?: Record<string, string | number | boolean>) {
  push({ type: 'event', name, props, path: state.screen?.path });
}

/** Reports an error the app caught or that escaped. */
export function trackError(error: unknown, path = state.screen?.path) {
  const e = error instanceof Error ? error : new Error(String(error));
  push({ type: 'error', message: (e.message || e.name || 'Error').slice(0, 500), stack: e.stack?.slice(0, 4000), path });
}

/** The time on the screen being left (or put in the background). */
function closeScreen() {
  if (!state.screen) return;
  const durationMs = Date.now() - state.screen.since;
  if (durationMs > 250) push({ type: 'timing', path: state.screen.path, durationMs: Math.min(durationMs, 86_400_000) });
}

export function flush() {
  if (state.queue.length === 0) return;
  const events = state.queue.splice(0, 50);
  const detailed = state.mode === 'detailed';
  const url = `${serverUrl()}/api/public/visits`;
  const body = JSON.stringify({
    ...(detailed && state.visitor ? { visitor: state.visitor, session: state.session ?? undefined } : {}),
    platform: platform(),
    appVersion: appVersion(),
    events,
  });
  const post = (headers: Record<string, string>) =>
    fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body,
      credentials: Platform.OS === 'web' ? 'include' : 'omit',
      keepalive: true,
    });
  // Straight away on the web, where the page may be closing.
  (Platform.OS === 'web' ? post({}) : sessionCookie().then((Cookie) => post({ Cookie }))).catch(() => undefined);
  if (state.queue.length > 0) flush();
}

/** Errors that nobody caught: window errors and rejected promises on the web, the global handler on phones. */
function hookErrors() {
  if (state.errorsHooked) return;
  state.errorsHooked = true;
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    window.addEventListener('error', (e) => trackError(e.error ?? e.message));
    window.addEventListener('unhandledrejection', (e) => trackError(e.reason));
    return;
  }
  const utils = (globalThis as { ErrorUtils?: { getGlobalHandler: () => (e: unknown, fatal?: boolean) => void; setGlobalHandler: (h: (e: unknown, fatal?: boolean) => void) => void } }).ErrorUtils;
  if (!utils) return;
  const previous = utils.getGlobalHandler();
  utils.setGlobalHandler((error, fatal) => {
    trackError(error);
    flush();
    previous(error, fatal);
  });
}

async function loadVisitor() {
  if (state.visitor) return;
  const saved = await AsyncStorage.getItem(VISITOR_KEY).catch(() => null);
  state.visitor = saved ?? newId();
  if (!saved) await AsyncStorage.setItem(VISITOR_KEY, state.visitor).catch(() => undefined);
}

/**
 * Follows the screens, the app going to the background, and errors. Call once, near the top of the app, with
 * whether the signed-in person opted out.
 */
export function useTelemetry(optedOut: boolean) {
  const segments = useSegments();
  const options = useQuery({ queryKey: ['sign-in-options'], queryFn: signInOptions, staleTime: 60_000 });
  const mode: AnalyticsMode = options.data?.analyticsMode ?? (options.data?.visitorAnalytics ? 'on' : 'off');
  const path = patternFromSegments(segments);
  const ready = useRef(false);

  // The mode and the person's choice.
  useEffect(() => {
    state.mode = mode;
    state.optedOut = optedOut;
    if (mode === 'off' || (mode === 'detailed' && optedOut)) {
      state.queue.length = 0;
      return;
    }
    hookErrors();
    if (mode === 'detailed') void loadVisitor();
    state.timer ??= setInterval(flush, 10_000);
  }, [mode, optedOut]);

  // Each screen: a view when it opens, and its time when it's left.
  useEffect(() => {
    if (!active() || state.screen?.path === path) return;
    closeScreen();
    const first = state.screen === null;
    state.screen = { path, since: Date.now() };
    const event: TelemetryEvent = { type: 'page', path, width: Math.round(Dimensions.get('window').width) };
    if (first && Platform.OS === 'web' && typeof document !== 'undefined' && document.referrer) event.referrer = document.referrer;
    push(event);
    if (first && !ready.current) {
      ready.current = true;
      const standalone = Platform.OS === 'web' && typeof window !== 'undefined' && window.matchMedia?.('(display-mode: standalone)').matches;
      track('app_start', { ms: Date.now() - startedAt, ...(Platform.OS === 'web' ? { installed: Boolean(standalone) } : {}) });
    }
  }, [path, mode, optedOut, ready]);

  // Leaving the app: the current screen's time so far, and everything waiting.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      if (!active()) return;
      if (next === 'active') {
        touchSession();
        if (state.screen) state.screen.since = Date.now();
        return;
      }
      closeScreen();
      if (state.screen) state.screen.since = Date.now();
      flush();
    });
    return () => sub.remove();
  }, []);
}
