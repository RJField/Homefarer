import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Loading, Screen } from '@/components/ui';
import { authClient } from '@/lib/auth';
import { keys } from '@/lib/queries';
import { RequireSession } from '@/lib/session';

export default function InviteScreen() {
  return (
    <RequireSession>
      <AcceptInvite />
    </RequireSession>
  );
}

function AcceptInvite() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const invitation = useQuery({
    queryKey: ['invitation', id],
    queryFn: async () => {
      const result = await authClient.organization.getInvitation({ query: { id } });
      if (result.error) throw new Error(result.error.message ?? 'This invite is not valid for your account');
      return result.data;
    },
    retry: false,
  });

  async function accept() {
    setBusy(true);
    const result = await authClient.organization.acceptInvitation({ invitationId: id });
    setBusy(false);
    if (result.error) return setError(result.error.message ?? 'Could not join');
    await qc.invalidateQueries({ queryKey: keys.me });
    await qc.invalidateQueries({ queryKey: keys.lists });
    router.replace('/');
  }

  if (invitation.isPending) return <Loading />;

  return (
    <Screen>
      <Card>
        {invitation.data ? (
          <>
            <ThemedText type="smallBold">Join {invitation.data.organizationName}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {invitation.data.inviterEmail} invited you. You'll see the lists they share with the household. Your own
              lists stay private.
            </ThemedText>
            <ErrorText error={error} />
            <Button title="Join household" onPress={accept} busy={busy} />
          </>
        ) : (
          <>
            <ErrorText error={invitation.error} />
            <ThemedText type="small" themeColor="textSecondary">
              Invites only work for the email address they were sent to. Check you're signed in with that address.
            </ThemedText>
          </>
        )}
      </Card>
    </Screen>
  );
}
