import type { Role } from '@homefarer/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Loading, Screen } from '@/components/ui';
import { api } from '@/lib/api';
import { authClient } from '@/lib/auth';
import { ROLE_NAME } from '@/lib/onboarding';
import { useMe } from '@/lib/queries';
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
  const me = useMe();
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
  // Better Auth's invitation only carries the inviter's email; the public preview has their name, as sign-up showed it.
  const preview = useQuery({
    queryKey: ['invitation-preview', id],
    queryFn: () => api.invitationPreview(id),
    retry: false,
  });
  const inviter = preview.data?.inviterName || invitation.data?.inviterEmail;

  async function accept() {
    setBusy(true);
    const result = await authClient.organization.acceptInvitation({ invitationId: id });
    setBusy(false);
    if (result.error) return setError(result.error.message ?? 'Could not join');
    // Everything the household shares is now theirs to see.
    await qc.invalidateQueries();
    // Someone new carries on setting themselves up.
    router.replace({ pathname: '/welcome', params: { step: 'you' } });
  }

  // One person belongs to one household, so someone already in one can't join another.
  const current = me.data?.households[0];

  if (invitation.isPending) return <Loading />;

  return (
    <Screen>
      <Card>
        {invitation.data ? (
          <>
            <ThemedText type="smallBold">Join {invitation.data.organizationName}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {inviter} invited you, as {ROLE_NAME[invitation.data.role as Role] ?? 'a member'}. You&apos;ll
              see what the household shares: lists, meals, chores and chats. What&apos;s yours stays private until you share it.
            </ThemedText>
            {current ? (
              <>
                <ThemedText type="small">
                  You&apos;re already in {current.name}, and you can only be in one household. To join this one,
                  ask the owner of {current.name} to remove you first.
                </ThemedText>
                <Button kind="secondary" title="Go home" onPress={() => router.replace('/')} />
              </>
            ) : (
              <>
                <ErrorText error={error} />
                <Button title="Join household" onPress={accept} busy={busy} />
              </>
            )}
          </>
        ) : (
          <>
            <ErrorText error={invitation.error} />
            <ThemedText type="small" themeColor="textSecondary">
              Invites only work for the email address they were sent to. Check you&apos;re signed in with that address.
            </ThemedText>
            <Button kind="secondary" title="Start or join another way" onPress={() => router.replace({ pathname: '/welcome', params: { step: 'household' } })} />
          </>
        )}
      </Card>
    </Screen>
  );
}
