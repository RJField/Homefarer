import type { Avatar, AvatarKind, Role } from '@homefarer/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';

import { AppearanceCard } from '@/components/appearance-card';
import { AvatarView, personKind } from '@/components/avatar';
import { CalendarCard } from '@/components/calendar-card';
import { dietarySummary } from '@/components/dietary';
import { NotificationsCard } from '@/components/notifications-card';
import { PasskeysCard } from '@/components/passkeys-card';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chip, ErrorText, Loading, Screen, TextField } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { api, type Household } from '@/lib/api';
import { authClient, signInOptions } from '@/lib/auth';
import { keys, persister, useMe } from '@/lib/queries';
import { turnOffPush } from '@/lib/push';
import { StaplesCard } from '@/components/staples-card';
import { WordsCard } from '@/components/words-card';
import { AiCard } from '@/components/ai-card';
import { MealTimesCard } from '@/components/meal-times-card';
import { MealChoresSettingCard } from '@/components/meal-chores';
import { serverUrl } from '@/lib/server';
import { forgetSignedIn, RequireSession } from '@/lib/session';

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
  // Keep the room header in place while the screen loads.
  if (me.isPending)
    return (
      <Screen>
        <Loading />
      </Screen>
    );
  const household = me.data?.households[0];

  return (
    <Screen>
      <ErrorText error={me.error} />
      {household && me.data ? <Members household={household} selfId={me.data.user.id} /> : <CreateHousehold />}
      {household && household.role === 'owner' ? <Invite household={household} /> : null}
      {household ? <MealTimesCard household={household} /> : null}
      {household ? <MealChoresSettingCard household={household} /> : null}
      {household && me.data ? <AiCard household={household} available={me.data.aiAvailable} /> : null}
      {household ? <StaplesCard canChange={household.role === 'owner'} /> : null}
      {household ? <WordsCard canChange={household.role === 'owner'} /> : null}
      {/* Below here is about you and this device, not the household. */}
      <ThemedText type="subtitle" style={styles.section} accessibilityRole="header">
        You
      </ThemedText>
      {/* Whoever runs the server can set up Google; only the owner needs to hear that it isn't. */}
      {me.data ? <CalendarCard showUnavailable={!household || household.role === 'owner'} /> : null}
      {me.data ? <NotificationsCard /> : null}
      {me.data ? <PasskeysCard /> : null}
      <AppearanceCard />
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

function Members({ household, selfId }: { household: Household; selfId: string }) {
  const qc = useQueryClient();
  // The owner runs the household: people, pets and settings. Everyone else sees them.
  const isOwner = household.role === 'owner';
  const [error, setError] = useState<unknown>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function removeMember(userId: string) {
    setError(null);
    setBusy(true);
    try {
      await api.removeMember(household.id, userId);
      setConfirming(null);
      // Shared things may have changed hands, so refresh everything.
      await qc.invalidateQueries();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  async function removePet(id: string) {
    setError(null);
    try {
      await api.removePet(id);
      await qc.invalidateQueries({ queryKey: keys.me });
    } catch (e) {
      setError(e);
    }
  }

  return (
    <Card>
      <ThemedText type="smallBold">{household.name}</ThemedText>
      {household.members.map((m) =>
        confirming === m.userId ? (
          <View key={m.userId} style={styles.confirm}>
            <ThemedText type="smallBold">Remove {m.name} from {household.name}?</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {m.name} loses access to the family's lists, recipes, plan and chats. What they shared with the family
              stays here, and becomes yours. Their private things go with them. You can invite them again later.
            </ThemedText>
            <View style={styles.confirmButtons}>
              <Button kind="secondary" title="Cancel" onPress={() => setConfirming(null)} disabled={busy} />
              <Button kind="danger" title={`Remove ${m.name}`} onPress={() => removeMember(m.userId)} busy={busy} />
            </View>
          </View>
        ) : (
          <View key={m.userId} style={styles.member}>
            <MemberAvatar
              name={m.name}
              avatar={m.avatar}
              kind={personKind(m.role)}
              seed={m.userId}
              editLabel={m.userId === selfId ? 'Change your avatar' : undefined}
              onEdit={m.userId === selfId ? () => router.push('/avatar') : undefined}
            />
            <View style={styles.flex}>
              <ThemedText>{m.name}</ThemedText>
              {dietarySummary(m.dietary) ? (
                <ThemedText type="small" themeColor="textSecondary">
                  {dietarySummary(m.dietary)}
                </ThemedText>
              ) : null}
            </View>
            {isOwner && m.userId !== selfId ? (
              <ThemedText
                type="small"
                themeColor="textSecondary"
                style={styles.remove}
                accessibilityRole="button"
                accessibilityLabel={`Remove ${m.name}`}
                onPress={() => {
                  setError(null);
                  setConfirming(m.userId);
                }}>
                Remove
              </ThemedText>
            ) : null}
            <ThemedText type="small" themeColor="textSecondary">
              {ROLE_LABEL[m.role] ?? m.role}
            </ThemedText>
          </View>
        ),
      )}
      {(household.pets ?? []).map((p) => (
        <View key={p.id} style={styles.member}>
          <MemberAvatar
            name={p.name}
            avatar={p.avatar}
            kind="dog"
            seed={p.id}
            editLabel={isOwner ? `Change how ${p.name} looks` : undefined}
            onEdit={isOwner ? () => router.push({ pathname: '/avatar', params: { pet: p.id } }) : undefined}
          />
          <ThemedText style={styles.flex}>{p.name}</ThemedText>
          {isOwner ? (
            <ThemedText
              type="small"
              themeColor="textSecondary"
              style={styles.remove}
              accessibilityRole="button"
              accessibilityLabel={`Remove ${p.name}`}
              onPress={() => removePet(p.id)}>
              Remove
            </ThemedText>
          ) : null}
          <ThemedText type="small" themeColor="textSecondary">
            Pet
          </ThemedText>
        </View>
      ))}
      <ErrorText error={error} />
      <Button kind="secondary" title="Your dietary needs" onPress={() => router.push('/dietary')} />
    </Card>
  );
}

/** A member's or pet's avatar in the list. Tapping it opens the editor when they may change it. */
function MemberAvatar({
  name,
  avatar,
  kind,
  seed,
  editLabel,
  onEdit,
}: {
  name: string;
  avatar: Avatar | null | undefined;
  kind: AvatarKind;
  seed: string;
  editLabel?: string;
  onEdit?: () => void;
}) {
  const picture = <AvatarView avatar={avatar} fallbackKind={kind} seed={seed} size={48} />;
  if (!onEdit) return <View style={styles.avatar}>{picture}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={editLabel ?? `Change ${name}'s avatar`}
      onPress={onEdit}
      style={({ pressed }) => [styles.avatar, { opacity: pressed ? 0.6 : 1 }]}>
      {picture}
    </Pressable>
  );
}

type MemberKind = 'adult' | 'child' | 'pet';

const KIND_HINT: Record<MemberKind, string> = {
  adult: 'Adults can manage shared lists and chores. Only you, the owner, invite people, remove them and change household settings.',
  child: 'Children can see shared lists and add to them, but not delete them.',
  pet: "Pets don't get an account or an invite. They're just part of the family.",
};

function Invite({ household }: { household: Household }) {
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
      <ThemedText type="smallBold">{isPet ? 'Add a pet' : 'Invite someone'}</ThemedText>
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
          forgetSignedIn();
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
  section: { marginTop: Spacing.three },
  flex: { flex: 1 },
  member: { flexDirection: 'row', alignItems: 'center', minHeight: 44 },
  avatar: { marginRight: Spacing.two },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  link: { gap: Spacing.one },
  linkText: { textDecorationLine: 'underline' },
  remove: { marginRight: Spacing.three, textDecorationLine: 'underline' },
  confirm: { gap: Spacing.two, paddingVertical: Spacing.two },
  confirmButtons: { flexDirection: 'row', gap: Spacing.two, justifyContent: 'flex-end' },
});
