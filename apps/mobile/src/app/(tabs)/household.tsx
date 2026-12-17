import type { Role } from '@homefarer/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import { CalendarCard } from '@/components/calendar-card';
import { NotificationsCard } from '@/components/notifications-card';
import { PasskeysCard } from '@/components/passkeys-card';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chip, ErrorText, Loading, Screen, TextField } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import type { Household } from '@/lib/api';
import { authClient, signInOptions } from '@/lib/auth';
import { keys, persister, useMe } from '@/lib/queries';
import { turnOffPush } from '@/lib/push';
import { serverUrl } from '@/lib/server';
import { RequireSession } from '@/lib/session';

const ROLE_LABEL: Record<Role, string> = { owner: 'Owner', adult: 'Adult', child: 'Child' };

export default function HouseholdScreen() {
  return (
    <RequireSession>
      <HouseholdDetail />
    </RequireSession>
  );
}

function HouseholdDetail() {
  const me = useMe();
  if (me.isPending) return <Loading />;
  const household = me.data?.households[0];

  return (
    <Screen>
      <ErrorText error={me.error} />
      {household ? <Members household={household} /> : <CreateHousehold />}
      {household && household.role !== 'child' ? <Invite household={household} /> : null}
      {me.data ? <CalendarCard /> : null}
      {me.data ? <NotificationsCard /> : null}
      {me.data ? <PasskeysCard /> : null}
      {me.data ? <Account name={me.data.user.name} email={me.data.user.email} /> : null}
    </Screen>
  );
}

function CreateHousehold() {
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function create() {
    setBusy(true);
    setError(null);
    const slug = `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${Math.random().toString(36).slice(2, 8)}`;
    const result = await authClient.organization.create({ name: name.trim(), slug });
    setBusy(false);
    if (result.error) return setError(result.error.message ?? 'Could not create the household');
    await qc.invalidateQueries({ queryKey: keys.me });
  }

  return (
    <Card>
      <ThemedText type="smallBold">Create your household</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        A household is who you share lists with, usually the people you live with. You can invite them next.
      </ThemedText>
      <TextField placeholder="e.g. The Field family" value={name} onChangeText={setName} onSubmitEditing={create} />
      <ErrorText error={error} />
      <Button title="Create household" onPress={create} busy={busy} disabled={!name.trim()} />
    </Card>
  );
}

function Members({ household }: { household: Household }) {
  return (
    <Card>
      <ThemedText type="smallBold">{household.name}</ThemedText>
      {household.members.map((m) => (
        <View key={m.userId} style={styles.member}>
          <ThemedText style={styles.flex}>{m.name}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {ROLE_LABEL[m.role] ?? m.role}
          </ThemedText>
        </View>
      ))}
    </Card>
  );
}

function Invite({ household }: { household: Household }) {
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'adult' | 'child'>('adult');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const options = useQuery({ queryKey: ['sign-in-options'], queryFn: signInOptions, staleTime: 60_000 });
  const emails = options.data?.email ?? false;

  async function invite() {
    setBusy(true);
    setError(null);
    const result = await authClient.organization.inviteMember({
      email: email.trim(),
      role,
      organizationId: household.id,
    });
    setBusy(false);
    if (result.error || !result.data) return setError(result.error?.message ?? 'Could not create the invite');
    setLink(`${serverUrl()}/invite/${result.data.id}`);
    setSentTo(emails ? email.trim() : null);
    setEmail('');
  }

  return (
    <Card>
      <ThemedText type="smallBold">Invite someone</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        {emails
          ? "We'll email them a link. They sign in with that address to join. Invites last 7 days."
          : 'They sign in with this email address and open the link. Invites last 7 days.'}
      </ThemedText>
      <TextField
        placeholder="Their email"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        keyboardType="email-address"
      />
      <View style={styles.chips}>
        <Chip label="Adult" selected={role === 'adult'} onPress={() => setRole('adult')} />
        <Chip label="Child" selected={role === 'child'} onPress={() => setRole('child')} />
      </View>
      <ThemedText type="small" themeColor="textSecondary">
        {role === 'adult'
          ? 'Adults can invite others and manage shared lists.'
          : 'Children can see shared lists and add to them, but not delete them.'}
      </ThemedText>
      <ErrorText error={error} />
      <Button title={emails ? 'Send invite' : 'Create invite link'} onPress={invite} busy={busy} disabled={!email.includes('@')} />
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
    </Card>
  );
}

function Account({ name, email }: { name: string; email: string }) {
  const qc = useQueryClient();
  const options = useQuery({ queryKey: ['sign-in-options'], queryFn: signInOptions, staleTime: 60_000 });
  const source = options.data?.sourceUrl;
  return (
    <Card>
      <ThemedText type="small" themeColor="textSecondary">
        Signed in as {name} ({email})
      </ThemedText>
      <Button
        kind="secondary"
        title="Sign out"
        onPress={async () => {
          // This device stops getting the account's notifications.
          await turnOffPush().catch(() => undefined);
          await authClient.signOut();
          // Nothing of this account stays on the device after signing out.
          qc.clear();
          await persister.removeClient();
          router.replace('/sign-in');
        }}
      />
      {source ? (
        <ThemedText type="small" themeColor="textSecondary">
          Homefarer is free software under the AGPL-3.0.{' '}
          <ThemedText type="small" style={styles.linkText} onPress={() => Linking.openURL(source)}>
            Source code
          </ThemedText>
        </ThemedText>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  member: { flexDirection: 'row', alignItems: 'center', minHeight: 32 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  link: { gap: Spacing.one },
  linkText: { textDecorationLine: 'underline' },
});
