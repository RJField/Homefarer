import type { WaitingInvitation } from '@homefarer/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { AiCard } from '@/components/ai-card';
import { AppearanceCard } from '@/components/appearance-card';
import { AvatarView, personKind } from '@/components/avatar';
import { CalendarCard } from '@/components/calendar-card';
import { dietarySummary } from '@/components/dietary';
import { FamilyScene } from '@/components/family-scene';
import { InviteCard } from '@/components/invite-card';
import { MealChoresSettingCard } from '@/components/meal-chores';
import { MealTimesCard } from '@/components/meal-times-card';
import { NotificationsCard } from '@/components/notifications-card';
import { SignInMethodsCard } from '@/components/sign-in-methods-card';
import { PlanCycleCard } from '@/components/plan-cycle-card';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Loading, Screen, TextField } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api, type Household, type Me } from '@/lib/api';
import { authClient, signInOptions } from '@/lib/auth';
import {
  householdSlug, inviteIdFrom, ROLE_NAME, settingsKeeper, STEP_TITLE, stepFrom, suggestedHouseholdName, welcomeSteps, type WelcomeStep,
} from '@/lib/onboarding';
import { keys, useMe } from '@/lib/queries';
import { RequireSession } from '@/lib/session';

export default function WelcomeScreen() {
  return (
    <RequireSession>
      <Welcome />
    </RequireSession>
  );
}

/**
 * Setting up, one step at a time: you, your household (start one or join one),
 * then, for someone who just started a household, how it eats and who lives
 * there, and last this device. Only the household is needed to carry on;
 * everything else saves as it's changed and can be skipped, and all of it is
 * on the Household page and in Meal settings later. The step is in the address
 * (?step=), so the avatar and dietary editors come back to the same place.
 */
function Welcome() {
  const me = useMe();
  const { step: param } = useLocalSearchParams<{ step?: string }>();
  if (me.isPending) return <Loading />;
  if (!me.data) {
    return (
      <Screen>
        <ErrorText error={me.error ?? 'Could not load your account'} />
      </Screen>
    );
  }
  const household = me.data.households[0];
  const steps = welcomeSteps(household?.role ?? null);
  const step = stepFrom(param, steps);
  const index = steps.indexOf(step);
  const go = (next: WelcomeStep) => router.setParams({ step: next });
  const finish = () => router.replace('/');
  const next = () => (index < steps.length - 1 ? go(steps[index + 1]!) : finish());

  return (
    <Screen>
      <Progress steps={steps} current={index} known={Boolean(household)} />
      {step === 'you' ? <YouStep me={me.data} /> : null}
      {step === 'household' ? <HouseholdStep me={me.data} household={household} onDone={(made) => go(made ? 'rhythm' : 'device')} /> : null}
      {step === 'rhythm' && household ? <RhythmStep household={household} aiAvailable={me.data.aiAvailable} /> : null}
      {step === 'people' && household ? <PeopleStep household={household} /> : null}
      {step === 'device' ? <DeviceStep isOwner={household?.role === 'owner'} /> : null}
      <View style={styles.nav}>
        {index > 0 ? <Button kind="secondary" title="Back" onPress={() => go(steps[index - 1]!)} style={styles.navButton} /> : null}
        <Button
          title={index === steps.length - 1 ? 'Go to my home' : 'Continue'}
          onPress={next}
          // The one thing needed: a household to be in.
          disabled={step !== 'you' && !household}
          style={styles.navButton}
        />
      </View>
    </Screen>
  );
}

/** Where you are in the setup: one bar per step, the steps done filled in, and the current step's name. */
// Until there's a household, how many steps are left isn't known: starting one adds two, joining one doesn't.
function Progress({ steps, current, known }: { steps: WelcomeStep[]; current: number; known: boolean }) {
  const theme = useTheme();
  return (
    <View
      style={styles.progress}
      accessibilityRole="progressbar"
      accessibilityLabel={`Step ${current + 1}${known ? ` of ${steps.length}` : ''}: ${STEP_TITLE[steps[current]!]}`}>
      <View style={styles.bars}>
        {steps.map((s, i) => (
          <View key={s} style={[styles.bar, { backgroundColor: i <= current ? theme.tint : theme.backgroundSelected }]} />
        ))}
      </View>
      <ThemedText type="small" themeColor="textSecondary">
        Step {current + 1}
        {known ? ` of ${steps.length}` : ''} · {STEP_TITLE[steps[current]!]}
      </ThemedText>
    </View>
  );
}

function Intro({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.intro}>
      <ThemedText type="subtitle" accessibilityRole="header">
        {title}
      </ThemedText>
      <ThemedText themeColor="textSecondary">{children}</ThemedText>
    </View>
  );
}

/** Your name, how you look in the family scene, and what you eat. */
function YouStep({ me }: { me: Me }) {
  const qc = useQueryClient();
  const [name, setName] = useState(me.user.name);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const household = me.households[0];
  const role = household?.members.find((m) => m.userId === me.user.id)?.role ?? 'adult';
  const changed = name.trim() !== me.user.name && name.trim().length > 0;
  const dietary = dietarySummary(me.user.dietary);

  async function saveName() {
    if (!changed) return;
    setBusy(true);
    setError(null);
    const result = await authClient.updateUser({ name: name.trim() });
    setBusy(false);
    if (result.error) return setError(result.error.message ?? 'Could not change your name');
    setSaved(true);
    await qc.invalidateQueries({ queryKey: keys.me });
  }

  return (
    <>
      <Intro title={`Welcome, ${me.user.name.split(' ')[0]}`}>
        A few things to set up, then you&apos;re in. Only your household is needed; you can skip the rest and change
        all of it later.
      </Intro>
      <Card style={styles.center}>
        <AvatarView avatar={me.user.avatar} fallbackKind={personKind(role)} seed={me.user.id} size={120} />
        <ThemedText type="small" themeColor="textSecondary" style={styles.centerText}>
          This is you in the family scene, on Home and beside everything you add.
        </ThemedText>
        <Button
          kind="secondary"
          title={me.user.avatar ? 'Change how you look' : 'Make it look like you'}
          onPress={() => router.push('/avatar')}
        />
      </Card>
      <Card>
        <ThemedText type="smallBold">Your name</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          What your household sees on lists, chats and chores. Your first name is enough.
        </ThemedText>
        <TextField
          value={name}
          onChangeText={(t) => {
            setName(t);
            setSaved(false);
          }}
          autoComplete="name"
          textContentType="name"
          onSubmitEditing={saveName}
        />
        <ErrorText error={error} />
        {changed ? <Button title="Save name" onPress={saveName} busy={busy} /> : null}
        {saved && !changed ? <ThemedText type="small">Saved.</ThemedText> : null}
      </Card>
      <Card>
        <ThemedText type="smallBold">What you eat</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {dietary
            ? dietary
            : 'Diets, allergies, faith rules and things you just don\u2019t like. The weekly menu and recipes warn when a meal clashes.'}
        </ThemedText>
        <Button kind="secondary" title={dietary ? 'Change dietary needs' : 'Add dietary needs'} onPress={() => router.push('/dietary')} />
      </Card>
      <SignInMethodsCard returnTo="/welcome?step=you" />
    </>
  );
}

/** Start a household, or join one: from an invite waiting for you, or a pasted invite link. */
function HouseholdStep({ me, household, onDone }: { me: Me; household: Household | undefined; onDone: (made: boolean) => void }) {
  if (household) return <InHousehold household={household} />;
  return (
    <>
      <Intro title="Your household">
        A household is the people you live with: you share lists, meals, chores and chats with them. Everything stays
        private to you until you share it.
      </Intro>
      <WaitingInvites onJoined={() => onDone(false)} />
      <JoinWithLink onJoined={() => onDone(false)} />
      <StartHousehold personName={me.user.name} onMade={() => onDone(true)} />
    </>
  );
}

/** Already in one: who's there, and for the owner, its name. */
function InHousehold({ household }: { household: Household }) {
  const qc = useQueryClient();
  const isOwner = household.role === 'owner';
  const [name, setName] = useState(household.name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const changed = name.trim() !== household.name && name.trim().length > 0;

  async function rename() {
    setBusy(true);
    setError(null);
    const result = await authClient.organization.update({ organizationId: household.id, data: { name: name.trim() } });
    setBusy(false);
    if (result.error) return setError(result.error.message ?? 'Could not rename the household');
    await qc.invalidateQueries({ queryKey: keys.me });
  }

  return (
    <>
      <Intro title={`You're in ${household.name}`}>
        {isOwner
          ? 'You started it, so you look after it: you invite people, and only you change its settings. Next, how it eats.'
          : `You joined as ${ROLE_NAME[household.role]}. ${settingsKeeper(household)} looks after its settings; you can change your own.`}
      </Intro>
      <FamilyScene household={household} height={140} onPress={() => undefined} />
      {isOwner ? (
        <Card>
          <ThemedText type="smallBold">Its name</ThemedText>
          <TextField value={name} onChangeText={setName} onSubmitEditing={() => changed && rename()} />
          <ErrorText error={error} />
          {changed ? <Button title="Rename" onPress={rename} busy={busy} /> : null}
        </Card>
      ) : null}
    </>
  );
}

/**
 * Invites for your address, when the server knows it's yours (Google or Apple
 * sign-in). Others join with the link they were sent.
 */
function WaitingInvites({ onJoined }: { onJoined: () => void }) {
  const waiting = useQuery({ queryKey: ['my-invitations'], queryFn: api.myInvitations });
  const invitations = waiting.data?.invitations ?? [];
  if (invitations.length === 0) return null;
  return (
    <Card>
      <ThemedText type="smallBold">{invitations.length === 1 ? 'An invite is waiting for you' : 'Invites waiting for you'}</ThemedText>
      {invitations.map((i) => (
        <InviteRow key={i.id} invitation={i} onJoined={onJoined} />
      ))}
    </Card>
  );
}

function InviteRow({ invitation, onJoined }: { invitation: WaitingInvitation; onJoined: () => void }) {
  const join = useJoin(onJoined);
  return (
    <View style={styles.inviteRow}>
      <ThemedText>
        {invitation.inviterName} invited you to {invitation.householdName}, as {ROLE_NAME[invitation.role]}.
      </ThemedText>
      <ErrorText error={join.error} />
      <Button title={`Join ${invitation.householdName}`} onPress={() => join.accept(invitation.id)} busy={join.busy} />
    </View>
  );
}

function useJoin(onJoined: () => void) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function accept(invitationId: string) {
    setBusy(true);
    setError(null);
    const result = await authClient.organization.acceptInvitation({ invitationId });
    setBusy(false);
    if (result.error) return setError(result.error.message ?? 'Could not join');
    // Everything the household shares is now yours to see.
    await qc.invalidateQueries();
    onJoined();
  }
  return { accept, busy, error };
}

/** Paste the link from an invite email or message; it shows whose household it is before you join. */
function JoinWithLink({ onJoined }: { onJoined: () => void }) {
  const [text, setText] = useState('');
  const id = inviteIdFrom(text);
  const preview = useQuery({
    queryKey: ['invitation-preview', id],
    queryFn: () => api.invitationPreview(id!),
    enabled: id !== null,
    retry: false,
  });
  const join = useJoin(onJoined);
  const p = preview.data;

  return (
    <Card>
      <ThemedText type="smallBold">Join with an invite</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        Paste the link you were sent. Invites only work for the email address they were sent to.
      </ThemedText>
      <TextField
        placeholder="https://…/invite/…"
        value={text}
        onChangeText={setText}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
      />
      {text.trim() && !id ? (
        <ThemedText type="small" themeColor="danger">
          That doesn&apos;t look like an invite link.
        </ThemedText>
      ) : null}
      <ErrorText error={preview.error} />
      {p ? (
        p.status === 'pending' ? (
          <>
            <ThemedText>
              {p.inviterName} invited {p.emailHint} to {p.householdName}, as {ROLE_NAME[p.role]}.
            </ThemedText>
            <ErrorText error={join.error} />
            <Button title={`Join ${p.householdName}`} onPress={() => join.accept(id!)} busy={join.busy} />
          </>
        ) : (
          <ThemedText type="small" themeColor="danger">
            {p.status === 'expired'
              ? `This invite to ${p.householdName} ran out. Ask ${p.inviterName} for a new one.`
              : `This invite to ${p.householdName} has already been used or taken back. Ask ${p.inviterName} for a new one.`}
          </ThemedText>
        )
      ) : null}
    </Card>
  );
}

function StartHousehold({ personName, onMade }: { personName: string; onMade: () => void }) {
  const qc = useQueryClient();
  const [name, setName] = useState(() => suggestedHouseholdName(personName));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const options = useQuery({ queryKey: ['sign-in-options'], queryFn: signInOptions, staleTime: 60_000 });
  const inviteOnly = options.data?.signUps !== 'open';

  async function create() {
    if (!name.trim()) return;
    setBusy(true);
    setError(null);
    const result = await authClient.organization.create({ name: name.trim(), slug: householdSlug(name) });
    setBusy(false);
    if (result.error) return setError(result.error.message ?? 'Could not start the household');
    await qc.invalidateQueries({ queryKey: keys.me });
    onMade();
  }

  return (
    <Card>
      <ThemedText type="smallBold">Start a new household</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        You&apos;ll look after its settings.{' '}
        {inviteOnly ? 'This Homefarer is invite-only, so you invite everyone else next.' : 'You can invite everyone else next.'}
      </ThemedText>
      <TextField label="Name" placeholder="e.g. The Field family" value={name} onChangeText={setName} onSubmitEditing={create} />
      <ErrorText error={error} />
      <Button title="Start household" onPress={create} busy={busy} disabled={!name.trim()} />
    </Card>
  );
}

/** How the household eats and plans: the owner's settings, saved as they change. */
function RhythmStep({ household, aiAvailable }: { household: Household; aiAvailable: boolean }) {
  return (
    <>
      <Intro title="How you eat">
        Which meals you plan, when planning starts over, and who cooks. These shape the weekly menu, the grocery list and
        the weekly check-in. They&apos;re in Meal settings later.
      </Intro>
      <MealTimesCard household={household} />
      <PlanCycleCard household={household} />
      <MealChoresSettingCard household={household} />
      {aiAvailable ? <AiCard household={household} available={aiAvailable} /> : null}
    </>
  );
}

/** Invite the people, add the pets, and watch the family scene fill up. */
function PeopleStep({ household }: { household: Household }) {
  const alone = household.members.length === 1 && household.pets.length === 0;
  return (
    <>
      <Intro title="Who lives here">
        Invite the people you live with and add your pets. Each person joins with their own account, so what&apos;s
        theirs stays theirs.
      </Intro>
      <FamilyScene household={household} height={140} onPress={() => undefined} />
      {alone ? (
        <ThemedText type="small" themeColor="textSecondary" style={styles.centerText}>
          Just you on the sofa so far. Pets join straight away; people join once they accept.
        </ThemedText>
      ) : null}
      <InviteCard household={household} title="Invite someone or add a pet" />
    </>
  );
}

/** What belongs to this phone or browser: its look, notifications, and your calendar. */
function DeviceStep({ isOwner }: { isOwner: boolean }) {
  return (
    <>
      <Intro title="This device">
        These belong to this {Platform.OS === 'web' ? 'browser' : 'phone'}, not the household. Pick what suits you;
        they&apos;re all on the Household page later.
      </Intro>
      <AppearanceCard />
      <NotificationsCard />
      <CalendarCard showUnavailable={isOwner} />
    </>
  );
}

const styles = StyleSheet.create({
  progress: { gap: Spacing.two, marginTop: Spacing.two },
  bars: { flexDirection: 'row', gap: Spacing.one },
  bar: { flex: 1, height: 6, borderRadius: 3 },
  intro: { gap: Spacing.two, paddingVertical: Spacing.two },
  center: { alignItems: 'center' },
  centerText: { textAlign: 'center' },
  inviteRow: { gap: Spacing.two },
  nav: { flexDirection: 'row', gap: Spacing.two, marginTop: Spacing.two },
  navButton: { flex: 1 },
});
