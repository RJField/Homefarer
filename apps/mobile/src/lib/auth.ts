import { expoClient } from '@better-auth/expo/client';
import { householdAc, householdRoles } from '@homefarer/shared/household-roles';
import { organizationClient } from 'better-auth/client/plugins';
import { createAuthClient } from 'better-auth/react';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { serverUrl } from './server';

const organization = organizationClient({ ac: householdAc, roles: householdRoles });

/**
 * Sign-in client. On the web the browser keeps the session cookie; on iOS and
 * Android it is kept in the device's secure storage.
 */
export const authClient =
  Platform.OS === 'web'
    ? createAuthClient({ baseURL: serverUrl(), plugins: [organization] })
    : createAuthClient({
        baseURL: serverUrl(),
        plugins: [
          expoClient({ scheme: 'homefarer', storagePrefix: 'homefarer', storage: SecureStore }),
          organization,
        ],
      });

/** The session cookie to send with API calls on native. Empty on the web. */
export function sessionCookie(): string {
  if (Platform.OS === 'web') return '';
  const client = authClient as unknown as { getCookie?: () => string };
  return client.getCookie?.() ?? '';
}
