import { Redirect, usePathname } from 'expo-router';
import type { ReactNode } from 'react';

import { Loading, Screen } from '@/components/ui';
import { authClient } from './auth';

/** Shows its children only to signed-in users; everyone else goes to sign-in and comes back after. */
export function RequireSession({ children }: { children: ReactNode }) {
  const { data, isPending } = authClient.useSession();
  const pathname = usePathname();
  if (isPending) {
    return (
      <Screen>
        <Loading />
      </Screen>
    );
  }
  if (!data) return <Redirect href={{ pathname: '/sign-in', params: { next: pathname } }} />;
  return children;
}
