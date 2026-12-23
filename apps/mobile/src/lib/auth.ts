import { expoClient } from '@better-auth/expo/client';
import { householdAc, householdRoles } from '@homefarer/shared/household-roles';
import { passkeyClient } from '@better-auth/passkey/client';
import { organizationClient } from 'better-auth/client/plugins';
import { createAuthClient } from 'better-auth/react';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { onServerChange, serverUrl } from './server';

const organization = organizationClient({ ac: householdAc, roles: householdRoles });

/**
 * Sign-in client. On the web the browser keeps the session cookie; on iOS and
 * Android it is kept in the device's secure storage. The phone apps can move
 * to another server, so the client is made again when that happens: always
 * use it as `authClient` from this module, never a copy kept from before.
 */
function makeAuthClient() {
  return Platform.OS === 'web'
    ? createAuthClient({ baseURL: serverUrl(), plugins: [organization, passkeyClient()] })
    : createAuthClient({
        baseURL: serverUrl(),
        plugins: [
          expoClient({ scheme: 'homefarer', storagePrefix: 'homefarer', storage: SecureStore }),
          organization,
          // Passkeys are offered on the web for now; the phone apps need a native module first.
          passkeyClient(),
        ],
      });
}

export let authClient = makeAuthClient();
onServerChange(() => {
  authClient = makeAuthClient();
});

/** The session cookie to send with API calls on native. Empty on the web. */
export async function sessionCookie(): Promise<string> {
  if (Platform.OS === 'web') return '';
  // Only the phone apps' client has this. Typed from the library, so a change there fails the type check.
  const client = authClient as unknown as ReturnType<ReturnType<typeof expoClient>['getActions']>;
  return client.getCookie();
}

/** Passkeys work where the browser supports WebAuthn. */
export function passkeysSupported(): boolean {
  return Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.PublicKeyCredential !== 'undefined';
}

export interface SignInOptions {
  password: boolean;
  passkey: boolean;
  google: boolean;
  /** The server can send email: invites are emailed and "Forgot password?" works. */
  email: boolean;
  /** Where this server's source code is (AGPL). */
  sourceUrl?: string;
  /** The server's version, such as 0.2.0. */
  version?: string;
  /** The address the server is set up for (PUBLIC_URL). */
  publicUrl?: string;
  apple: boolean;
  /** Who may make an account: everyone, or (the default) only people a household invited. */
  signUps?: 'open' | 'invite';
  /** Nobody has an account yet: the first person to sign up sets this Homefarer up. */
  firstAccount?: boolean;
  /** The server counts screens viewed and features used, anonymously, for whoever runs it. */
  visitorAnalytics?: boolean;
  /** How much it counts: anonymously ("on"), or everything per device, session and person ("detailed"). */
  analyticsMode?: 'off' | 'on' | 'detailed';
}

/** Which ways in this server offers. Asked without signing in. */
export async function signInOptions(): Promise<SignInOptions> {
  const res = await fetch(`${serverUrl()}/api/public/sign-in-options`, { credentials: 'omit' });
  if (!res.ok) return { password: true, passkey: false, google: false, apple: false, email: false };
  return (await res.json()) as SignInOptions;
}
