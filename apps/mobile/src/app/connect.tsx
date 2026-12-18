import { Redirect, useLocalSearchParams } from 'expo-router';

import { ServerPicker } from '@/components/server-picker';
import { Screen } from '@/components/ui';
import { serverUrl } from '@/lib/server';
import { connectLink, parseServerAddress } from '@/lib/server-address';

/**
 * Opened by homefarer://connect?server=…&invite=…, the link in the QR codes on
 * the Household page. Already on that server: straight on to the invite or
 * home. Otherwise the app checks the server and asks before moving to it.
 */
export default function ConnectScreen() {
  const { server, invite } = useLocalSearchParams<{ server?: string; invite?: string }>();
  const address = server ? parseServerAddress(connectLink(server, invite || undefined)) : null;

  if (address && address.origin === serverUrl()) {
    return <Redirect href={address.inviteId ? `/invite/${encodeURIComponent(address.inviteId)}` : '/'} />;
  }
  return (
    <Screen>
      <ServerPicker initial={address ? (address.inviteId ? `${address.origin}/invite/${address.inviteId}` : address.origin) : ''} />
    </Screen>
  );
}
