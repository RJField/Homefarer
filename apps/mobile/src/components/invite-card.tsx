import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chip, ErrorText, TextField } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { api, type Household } from '@/lib/api';
import { authClient, signInOptions } from '@/lib/auth';
import { keys } from '@/lib/queries';
import { QrCode } from '@/components/qr-code';
import { serverUrl } from '@/lib/server';

type MemberKind = 'adult' | 'child' | 'pet';

const KIND_HINT: Record<MemberKind, string> = {
  adult: 'Adults can manage shared lists and chores. Only you invite people, remove them and change household settings.',
  child: 'Children can see shared lists and add to them, but not delete them.',
  pet: "Pets don't get an account or an invite. They're just part of the family.",
};

const ROLE_WORD: Record<string, string> = { adult: 'Adult', child: 'Child', owner: 'Adult' };

export const invitationsKey = (householdId: string) => ['invitations', householdId] as const;

/**
 * The owner's way to grow the household: invite an adult or a child by email,
 * or add a pet. Underneath, the invites still waiting, each with its link to
 * pass on again, and a way to take it back.
 */
export function InviteCard({ household, title }: { household: Household; title?: string }) {
  const qc = useQueryClient();
  const [kind, setKind] = useState<MemberKind>('adult');
  const [email, setEmail] = useState('');
  const [petName, setPetName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [link, setLink] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [addedPet, setAddedPet] = useState<string | null>(null);
  const options = useQuery({ queryKey: ['sign-in-options'], queryFn: signInOptions, staleTime: 60_000 });
  const emails = options.data?.email ?? false;
  const isPet = kind === 'pet';

  function pick(next: MemberKind) {
    setKind(next);
    setError(null);
    setAddedPet(null);
  }

  async function invite() {
    if (kind === 'pet') return;
    setBusy(true);
    setError(null);
    const result = await authClient.organization.inviteMember({
      email: email.trim(),
      role: kind,
      organizationId: household.id,
    });
    setBusy(false);
    if (result.error || !result.data) return setError(result.error?.message ?? 'Could not create the invite');
    setLink(`${serverUrl()}/invite/${result.data.id}`);
    setSentTo(emails ? email.trim() : null);
    setEmail('');
    await qc.invalidateQueries({ queryKey: invitationsKey(household.id) });
  }

  async function addPet() {
    const name = petName.trim();
    if (!name) return;
    setBusy(true);
    setError(null);
    try {
      await api.addPet(household.id, name);
      await qc.invalidateQueries({ queryKey: keys.me });
      setAddedPet(name);
      setPetName('');
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <ThemedText type="smallBold">{title ?? (isPet ? 'Add a pet' : 'Invite someone')}</ThemedText>
      <View style={styles.chips}>
        <Chip label="Adult" selected={kind === 'adult'} onPress={() => pick('adult')} />
        <Chip label="Child" selected={kind === 'child'} onPress={() => pick('child')} />
        <Chip label="Pet" selected={isPet} onPress={() => pick('pet')} />
      </View>
      <ThemedText type="small" themeColor="textSecondary">
        {KIND_HINT[kind]}
      </ThemedText>
      {isPet ? (
        <>
          <TextField placeholder="Their name" value={petName} onChangeText={setPetName} onSubmitEditing={addPet} />
          <ErrorText error={error} />
          <Button title="Add pet" onPress={addPet} busy={busy} disabled={!petName.trim()} />
          {addedPet ? <ThemedText type="small">{addedPet} is now part of the household.</ThemedText> : null}
        </>
      ) : (
        <>
          <ThemedText type="small" themeColor="textSecondary">
            {emails
              ? "We'll email them a link. They sign up or sign in with that address to join. Invites last 7 days."
              : 'Send them the link. They sign up or sign in with this email address to join. Invites last 7 days.'}
          </ThemedText>
          <TextField
            placeholder="Their email"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            onSubmitEditing={() => email.includes('@') && invite()}
          />
          <ErrorText error={error} />
          <Button
            title={emails ? 'Send invite' : 'Create invite link'}
            onPress={invite}
            busy={busy}
            disabled={!email.includes('@')}
          />
          {link ? (
            <View style={styles.link}>
              <ThemedText type="small">
                {sentTo ? `Invite emailed to ${sentTo}. If it doesn't arrive, send them this link:` : 'Send them this link:'}
              </ThemedText>
              <ThemedText type="code" selectable>
                {link}
              </ThemedText>
            </View>
          ) : null}
        </>
      )}
      <WaitingToJoin household={household} />
    </Card>
  );
}

/** Invites the household has out, so the owner can pass a link on again or take one back. */
function WaitingToJoin({ household }: { household: Household }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const invitations = useQuery({
    queryKey: invitationsKey(household.id),
    queryFn: async () => {
      const result = await authClient.organization.listInvitations({ query: { organizationId: household.id } });
      if (result.error) throw new Error(result.error.message ?? 'Could not load the invites');
      const now = Date.now();
      return (result.data ?? []).filter((i) => i.status === 'pending' && new Date(i.expiresAt).getTime() > now);
    },
  });
  const waiting = invitations.data ?? [];
  if (waiting.length === 0) return null;

  async function withdraw(id: string) {
    setError(null);
    const result = await authClient.organization.cancelInvitation({ invitationId: id });
    if (result.error) return setError(result.error.message ?? 'Could not take the invite back');
    await qc.invalidateQueries({ queryKey: invitationsKey(household.id) });
  }

  return (
    <View style={styles.waiting}>
      <ThemedText type="smallBold">Waiting to join</ThemedText>
      {waiting.map((i) => (
        <View key={i.id} style={styles.waitingRow}>
          <View style={styles.row}>
            <ThemedText type="small" style={styles.flex} numberOfLines={1}>
              {i.email}
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {ROLE_WORD[i.role] ?? i.role} · until {new Date(i.expiresAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}
            </ThemedText>
          </View>
          <View style={styles.row}>
            <ThemedText
              type="small"
              themeColor="textSecondary"
              style={styles.action}
              accessibilityRole="button"
              onPress={() => setOpen(open === i.id ? null : i.id)}>
              {open === i.id ? 'Hide link' : 'Show link'}
            </ThemedText>
            <ThemedText
              type="small"
              themeColor="textSecondary"
              style={styles.action}
              accessibilityRole="button"
              accessibilityLabel={`Take back the invite to ${i.email}`}
              onPress={() => withdraw(i.id)}>
              Take back
            </ThemedText>
          </View>
          {open === i.id ? (
            <>
              <ThemedText type="code" selectable>
                {`${serverUrl()}/invite/${i.id}`}
              </ThemedText>
              {/* For someone in the room: their phone's camera opens the invite, in the browser or the app. */}
              <QrCode value={`${serverUrl()}/invite/${i.id}`} size={160} label={`QR code for the invite to ${i.email}`} />
            </>
          ) : null}
        </View>
      ))}
      <ErrorText error={error} />
    </View>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  link: { gap: Spacing.one },
  waiting: { gap: Spacing.two, marginTop: Spacing.two },
  waitingRow: { gap: Spacing.one },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  flex: { flex: 1 },
  action: { textDecorationLine: 'underline' },
});
