import { patternFromSegments, type Visit } from '@homefarer/shared';
import { useQuery } from '@tanstack/react-query';
import { useSegments } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Dimensions, Platform } from 'react-native';

import { sessionCookie, signInOptions } from './auth';
import { serverUrl } from './server';

/**
 * Tells the server which screen is showing, for its visitor analytics, only
 * when the server has them on (ANALYTICS=on). What's sent is the screen's
 * route pattern ("/lists/[id]"), never the address with its ids, plus the
 * window width and, on the first screen, the site that linked here. The
 * server keeps no IP address or user agent (see apps/server/src/analytics).
 */
export function useScreenViews() {
  const segments = useSegments();
  const options = useQuery({ queryKey: ['sign-in-options'], queryFn: signInOptions, staleTime: 60_000 });
  const on = options.data?.visitorAnalytics === true;
  const path = patternFromSegments(segments);
  const last = useRef<string | null>(null);

  useEffect(() => {
    if (!on || last.current === path) return;
    const first = last.current === null;
    last.current = path;
    const visit: Visit = { path, width: Math.round(Dimensions.get('window').width) };
    if (first && Platform.OS === 'web' && typeof document !== 'undefined' && document.referrer) visit.referrer = document.referrer;
    send(visit);
  }, [on, path]);
}

function send(visit: Visit) {
  fetch(`${serverUrl()}/api/public/visits`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(Platform.OS === 'web' ? {} : { Cookie: sessionCookie() }) },
    body: JSON.stringify(visit),
    credentials: Platform.OS === 'web' ? 'include' : 'omit',
    keepalive: true,
  }).catch(() => undefined);
}
