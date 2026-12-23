import type { Avatar, AvatarKind } from '@homefarer/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { AddressWarning } from '@/components/address-warning';
import { ServerCard } from '@/components/server-card';
import { useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';

import { AppearanceCard } from '@/components/appearance-card';
import { AvatarView, personKind } from '@/components/avatar';
import { CalendarCard } from '@/components/calendar-card';
import { dietarySummary } from '@/components/dietary';
import { InviteCard } from '@/components/invite-card';
import { NotificationsCard } from '@/components/notifications-card';
import { SignInMethodsCard } from '@/components/sign-in-methods-card';
import { TextSettingsCard } from '@/components/text-settings-card';
import { MyTextsCard, PeopleToTextCard } from '@/components/texts-card';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Loading, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { api, type Household } from '@/lib/api';
import { authClient, signInOptions } from '@/lib/auth';
import { keys, persister, useMe } from '@/lib/queries';
import { turnOffPush } from '@/lib/push';
import { WordsCard } from '@/components/words-card';
import { YourDataCard } from '@/components/your-data-card';
import { AiCard } from '@/components/ai-card';
import { forgetSignedIn, RequireSession } from '@/lib/session';
import { ROLE_LABEL, settingsKeeper } from '@/lib/onboarding';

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
      {household && me.data ? <Members household={household} selfId={me.data.user.id} /> : <NoHousehold />}
      {household && household.role === 'owner' ? <InviteCard household={household} /> : null}
      {household && me.data ? <AiCard household={household} available={me.data.aiAvailable} setup={me.data.aiSetup} /> : null}
      {household ? <WordsCard canChange={household.role === 'owner'} keeper={settingsKeeper(household)} /> : null}
      {me.data?.texts && (household?.role === 'owner' || household?.role === 'adult') ? <PeopleToTextCard on={me.data.texts.outside} /> : null}
      {me.data?.serverAdmin ? <TextSettingsCard /> : null}
      {me.data?.serverAdmin ? <ServerCard /> : null}
      {/* Below here is about you and this device, not the household. */}
      <ThemedText type="subtitle" style={styles.section} accessibilityRole="header">
        You
      </ThemedText>
      {/* Whoever runs the server can set up Google; only the owner needs to hear that it isn't. */}
      {me.data ? <CalendarCard showUnavailable={!household || household.role === 'owner'} /> : null}
      {me.data ? <NotificationsCard /> : null}
      {household && me.data?.texts ? <MyTextsCard on={me.data.texts.members} ai={me.data.ai} /> : null}
      {me.data ? <SignInMethodsCard returnTo="/household" /> : null}
      <AppearanceCard />
      {me.data ? <Account name={me.data.user.name} email={me.data.user.email} optedOut={Boolean(me.data.analyticsOptOut)} /> : null}
      {me.data ? <YourDataCard email={me.data.user.email} selfId={me.data.user.id} household={household} /> : null}
    </Screen>
  );
}

/** No household yet: the welcome flow makes one or joins one. */
function NoHousehold() {
  return (
    <Card>
      <ThemedText type="smallBold">You're not in a household yet</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        Start one for the people you live with, or join one with the invite you were sent.
      </ThemedText>
      <Button title="Start or join a household" onPress={() => router.push({ pathname: '/welcome', params: { step: 'household' } })} />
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

function Account({ name, email, optedOut }: { name: string; email: string; optedOut: boolean }) {
  const qc = useQueryClient();
  const options = useQuery({ queryKey: ['sign-in-options'], queryFn: signInOptions, staleTime: 60_000 });
  const source = options.data?.sourceUrl;
  return (
    <>
      <AddressWarning publicUrl={options.data?.publicUrl} />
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
            try {
              await authClient.signOut();
            } finally {
              // Nothing of this account stays on the device after signing out,
              // even when the server couldn't be reached to end the session.
              forgetSignedIn();
              qc.clear();
              await Promise.resolve(persister.removeClient()).catch(() => undefined);
              router.replace('/sign-in');
            }
          }}
        />
        {options.data?.analyticsMode === 'detailed' ? (
          <UsageSharing optedOut={optedOut} />
        ) : options.data?.visitorAnalytics ? (
          <ThemedText type="small" themeColor="textSecondary">
            This Homefarer counts which screens and features get used, for whoever runs it. It's anonymous, without
            cookies, IP addresses or names, and stays on this server. Turn on Do Not Track or Global Privacy Control in
            your browser to be left out.
          </ThemedText>
        ) : null}
        {source ? (
          <ThemedText type="small" themeColor="textSecondary">
            Homefarer{options.data?.version ? ` ${options.data.version}` : ''} is free software under the AGPL-3.0.{' '}
            <ThemedText type="small" style={styles.linkText} onPress={() => Linking.openURL(source)}>
              Source code
            </ThemedText>
          </ThemedText>
        ) : null}
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  usage: { gap: Spacing.two },
  section: { marginTop: Spacing.three },
  flex: { flex: 1 },
  member: { flexDirection: 'row', alignItems: 'center', minHeight: 44 },
  avatar: { marginRight: Spacing.two },
  linkText: { textDecorationLine: 'underline' },
  remove: { marginRight: Spacing.three, textDecorationLine: 'underline' },
  confirm: { gap: Spacing.two, paddingVertical: Spacing.two },
  confirmButtons: { flexDirection: 'row', gap: Spacing.two, justifyContent: 'flex-end' },
});

/** Detailed analytics are on: say so, and let the person turn them off for themselves. */
function UsageSharing({ optedOut }: { optedOut: boolean }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  async function change(optOut: boolean) {
    setBusy(true);
    setError(null);
    try {
      await api.setAnalyticsOptOut(optOut);
      await qc.invalidateQueries({ queryKey: keys.me });
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <View style={styles.usage}>
      <ThemedText type="small" themeColor="textSecondary">
        {optedOut
          ? "You've turned off usage analytics: nothing you do here is recorded for whoever runs this Homefarer."
          : 'Whoever runs this Homefarer records how it gets used: the screens you open, what you do, errors, your device and IP address, with your account. It stays on this server.'}
      </ThemedText>
      <Button kind="secondary" title={optedOut ? 'Share my usage again' : "Don't record my usage"} onPress={() => change(!optedOut)} busy={busy} />
      <ErrorText error={error} />
    </View>
  );
}
