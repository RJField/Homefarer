import { Redirect, usePathname } from 'expo-router';
import type { ReactNode } from 'react';
import { Platform } from 'react-native';

import { Loading, Screen } from '@/components/ui';
import { authClient } from './auth';

/**
 * On the web the session lives in a cookie only the server can read, so with
 * no connection the app can't ask whether someone is signed in. The phone apps
 * keep the session on the device and don't have this problem. So the web app
 * remembers that this browser was signed in (a flag, nothing about the person),
 * and trusts it only when the server can't be reached. The server still checks
 * the real cookie on every request once the connection is back.
 */
const SIGNED_IN = 'homefarer-signed-in';

function remembered(): boolean {
  try {
    return Platform.OS === 'web' && globalThis.localStorage?.getItem(SIGNED_IN) === '1';
  } catch {
    return false;
  }
}

function remember(signedIn: boolean) {
  if (Platform.OS !== 'web') return;
  try {
    if (signedIn) globalThis.localStorage?.setItem(SIGNED_IN, '1');
    else globalThis.localStorage?.removeItem(SIGNED_IN);
  } catch {
    // Private browsing or storage turned off: offline start just won't work.
  }
}

/** Forgets that this browser was signed in. Call when signing out. */
export function forgetSignedIn() {
  remember(false);
}

/**
 * Whether someone is signed in on this device. While the server can't be
 * reached, the web app goes by whether this browser was signed in last time.
 */
export function useSignedIn(): { signedIn: boolean; isPending: boolean } {
  const { data, error, isPending } = authClient.useSession();
  if (data) {
    if (!remembered()) remember(true);
    return { signedIn: true, isPending: false };
  }
  if (isPending) return { signedIn: false, isPending: true };
  // A 401 or an empty answer means the server says no; anything else means it couldn't be asked.
  const unreachable = error != null && error.status !== 401;
  if (!unreachable) {
    if (remembered()) remember(false);
    return { signedIn: false, isPending: false };
  }
  return { signedIn: remembered(), isPending: false };
}

/** Shows its children only to signed-in users; everyone else goes to sign-in and comes back after. */
export function RequireSession({ children }: { children: ReactNode }) {
  const { signedIn, isPending } = useSignedIn();
  const pathname = usePathname();
  if (isPending) {
    return (
      <Screen>
        <Loading />
      </Screen>
    );
  }
  if (!signedIn) return <Redirect href={{ pathname: '/sign-in', params: { next: pathname } }} />;
  return children;
}
