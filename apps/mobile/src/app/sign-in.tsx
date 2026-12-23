import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { defaultAvatar, homeSceneFor, type CastMember } from '@homefarer/shared';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Linking, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AddressWarning } from '@/components/address-warning';
import { ServerPicker } from '@/components/server-picker';
import { localDay } from '@/components/family-scene';
import { RoomBackdrop, SceneFade, useSceneHeight, useWall } from '@/components/room-backdrop';
import { SCENE_ASPECT } from '@/components/room-header';
import { PaintedRoom } from '@/components/room-scene';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button, Card, Chip, ErrorText, TextField } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useAndroidBack } from '@/hooks/use-android-back';
import { useTheme } from '@/hooks/use-theme';
import { api } from '@/lib/api';
import { useAppearance } from '@/lib/appearance';
import { authClient, passkeysSupported, signInOptions } from '@/lib/auth';
import { inviteIdInPath, passwordStrength, ROLE_NAME } from '@/lib/onboarding';
import { serverUrl, useServer } from '@/lib/server';
import { connectLink } from '@/lib/server-address';
import { track } from '@/lib/analytics';

export default function SignInScreen() {
  const { next } = useLocalSearchParams<{ next?: string }>();
  const queryClient = useQueryClient();
  // What the person picked; until they pick, the screen picks for them (below).
  const [picked, setMode] = useState<'sign-in' | 'sign-up' | 'forgot' | null>(null);
  const [resetSent, setResetSent] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [signedUp, setSignedUp] = useState(false);
  // The phone apps pick their server here: first at first launch, and again from "Change server".
  const server = useServer();
  const [changingServer, setChangingServer] = useState(false);
  useAndroidBack(changingServer, () => setChangingServer(false));
  const session = authClient.useSession();
  const options = useQuery({ queryKey: ['sign-in-options'], queryFn: signInOptions, staleTime: 60_000 });
  const target = next && next.startsWith('/') && !next.startsWith('//') ? next : '/';
  // Arriving from an invite link: say whose household it is, before there's an account.
  const inviteId = inviteIdInPath(target);
  const invite = useQuery({
    queryKey: ['invitation-preview', inviteId],
    queryFn: () => api.invitationPreview(inviteId!),
    enabled: inviteId !== null,
    retry: false,
  });
  const firstAccount = options.data?.firstAccount ?? false;
  const inviteOnly = options.data?.signUps !== 'open';

  // A new server, or a fresh invite, most likely means a new account.
  const mode = picked ?? (firstAccount || invite.data?.status === 'pending' ? 'sign-up' : 'sign-in');

  const theme = useTheme();
  // The quicker ways in sit on the card as outlined buttons, so they read as buttons and not as text.
  const outlined = { borderWidth: 1, borderColor: theme.border };
  const others = options.data;
  const passkeyOffered = Boolean(others?.passkey) && passkeysSupported();

  // Where a passkey is saved for this site, the browser offers it right in the email field's suggestions (conditional
  // UI), so signing in is one tap. Waits quietly in the background until picked; the button below does the same.
  useEffect(() => {
    if (mode !== 'sign-in' || !passkeyOffered) return;
    const pkc = globalThis.PublicKeyCredential as unknown as { isConditionalMediationAvailable?: () => Promise<boolean> };
    if (!pkc.isConditionalMediationAvailable) return;
    let live = true;
    pkc
      .isConditionalMediationAvailable()
      .then(async (ok) => {
        if (!ok || !live) return;
        const result = await authClient.signIn.passkey({ autoFill: true });
        if (live && result && !result.error) queryClient.clear();
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [mode, passkeyOffered, queryClient]);

  // Once signed in, go back to where the person was headed. Only in-app paths, never a full address. Someone who just
  // made an account goes to the welcome flow, unless they came to accept an invite.
  if (session.data) return <Redirect href={(signedUp && target === '/' ? '/welcome' : target) as never} />;

  if (Platform.OS !== 'web' && (server.needed || changingServer)) {
    return (
      <Welcoming>
        <View style={styles.hero}>
          <ThemedText style={styles.title} accessibilityRole="header">
            Welcome to Homefarer
          </ThemedText>
          <ThemedText themeColor="textSecondary">
            Your household&apos;s Homefarer runs on a server: your own, or one someone runs for you. Everything you add
            stays there.
          </ThemedText>
        </View>
        <ServerPicker onCancel={server.needed ? undefined : () => setChangingServer(false)} />
      </Welcoming>
    );
  }

  async function withPasskey() {
    setBusy(true);
    setError(null);
    const result = await authClient.signIn.passkey();
    setBusy(false);
    track('sign_in', { method: 'passkey', ok: !result?.error });
    if (result?.error) {
      setError(result.error.message ?? "That passkey didn't work");
      return;
    }
    queryClient.clear();
  }

  async function withProvider(provider: 'google' | 'apple') {
    setError(null);
    track('sign_in', { method: provider });
    // Goes to Google or Apple and comes back signed in. A brand-new account goes on to the welcome flow, unless it
    // came to accept an invite.
    const result = await authClient.signIn.social({
      provider,
      callbackURL: target,
      newUserCallbackURL: target === '/' ? '/welcome' : target,
    });
    if (result?.error) setError(result.error.message ?? 'Something went wrong');
  }

  const showPasskey = mode === 'sign-in' && passkeyOffered;
  const quickWays = showPasskey || others?.apple || others?.google;

  async function sendReset() {
    setBusy(true);
    setError(null);
    // The emailed link opens the web app's reset page, which works from any device.
    const result = await authClient.requestPasswordReset({ email: email.trim(), redirectTo: `${serverUrl()}/reset-password` });
    setBusy(false);
    if (result.error) return setError(result.error.message ?? 'Something went wrong');
    setResetSent(true);
  }

  if (mode === 'forgot') {
    return (
      <Welcoming>
        <Card>
          <ThemedText type="smallBold">Forgot your password?</ThemedText>
          {resetSent ? (
            <ThemedText>
              If there&apos;s an account for {email.trim()}, we&apos;ve emailed it a link to choose a new password. The link lasts an hour.
            </ThemedText>
          ) : (
            <>
              <ThemedText type="small" themeColor="textSecondary">
                We&apos;ll email you a link to choose a new one.
              </ThemedText>
              <TextField
                label="Email"
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                autoComplete="email"
                keyboardType="email-address"
                textContentType="emailAddress"
                onSubmitEditing={sendReset}
              />
              <ErrorText error={error} />
              <Button title="Email me a link" onPress={sendReset} busy={busy} disabled={!email.includes('@')} />
            </>
          )}
          <Button
            kind="secondary"
            title="Back to sign in"
            onPress={() => {
              setMode('sign-in');
              setResetSent(false);
              setError(null);
            }}
          />
        </Card>
      </Welcoming>
    );
  }

  async function submit() {
    setBusy(true);
    setError(null);
    const result =
      mode === 'sign-in'
        ? await authClient.signIn.email({ email, password })
        : await authClient.signUp.email({ name, email, password });
    setBusy(false);
    track(mode === 'sign-in' ? 'sign_in' : 'sign_up', { method: 'password', ok: !result.error });
    if (result.error) {
      setError(result.error.message ?? 'Something went wrong');
      return;
    }
    if (mode === 'sign-up') setSignedUp(true);
    // The session hook above picks up the new session and redirects.
    queryClient.clear();
  }

  return (
    <Welcoming>
      <View style={styles.hero}>
        <ThemedText style={styles.title} accessibilityRole="header">
          {firstAccount ? 'Set up your Homefarer' : mode === 'sign-up' ? 'Welcome to Homefarer' : 'Welcome home'}
        </ThemedText>
        <ThemedText themeColor="textSecondary">
          {firstAccount
            ? "Nobody has an account here yet. Yours is the first: you'll start your household and invite everyone else."
            : 'Meals, shopping, chores and chats for your household.'}
        </ThemedText>
      </View>
      <AddressWarning publicUrl={options.data?.publicUrl} />
      {Platform.OS !== 'web' ? (
        <ThemedText type="small" themeColor="textSecondary">
          On {new URL(server.url).host}.{' '}
          <ThemedText type="small" themeColor="tint" onPress={() => setChangingServer(true)} accessibilityRole="button">
            Change server
          </ThemedText>
        </ThemedText>
      ) : inviteId && !invite.error && onAPhone() ? (
        <ThemedText type="small" themeColor="textSecondary">
          Have the Homefarer app on this phone?{' '}
          <ThemedText type="small" themeColor="tint" onPress={() => Linking.openURL(connectLink(serverUrl(), inviteId))} accessibilityRole="link">
            Open this invite in the app
          </ThemedText>
        </ThemedText>
      ) : null}
      {invite.data ? (
        <Card>
          <ThemedText type="smallBold">
            {invite.data.status === 'pending' ? `Join ${invite.data.householdName}` : `Your invite to ${invite.data.householdName}`}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {invite.data.status === 'pending'
              ? `${invite.data.inviterName} invited you, as ${ROLE_NAME[invite.data.role]}. ${
                  mode === 'sign-up' ? 'Create your account' : 'Sign in'
                } with the address the invite went to (${invite.data.emailHint}), then join.`
              : invite.data.status === 'expired'
                ? `This invite ran out. Ask ${invite.data.inviterName} to send a new one.`
                : `This invite has already been used or taken back. If it was yours, sign in. Otherwise ask ${invite.data.inviterName} for a new one.`}
          </ThemedText>
        </Card>
      ) : invite.error ? (
        <Card>
          <ErrorText error={invite.error} />
        </Card>
      ) : null}
      <Card>
        <ThemedText type="smallBold">{mode === 'sign-in' ? 'Sign in' : 'Create your account'}</ThemedText>
        {quickWays ? (
          <>
            {showPasskey ? <Button kind="secondary" title="Sign in with a passkey" onPress={withPasskey} busy={busy} style={outlined} /> : null}
            {others?.apple ? <Button kind="secondary" title="Continue with Apple" onPress={() => withProvider('apple')} style={outlined} /> : null}
            {others?.google ? <Button kind="secondary" title="Continue with Google" onPress={() => withProvider('google')} style={outlined} /> : null}
            {mode === 'sign-up' && (others?.apple || others?.google) ? (
              <ThemedText type="small" themeColor="textSecondary">
                {inviteOnly && !firstAccount
                  ? 'Google and Apple use the email address on that account, so pick the one your invite went to.'
                  : 'Google and Apple use the email address on that account. No password needed.'}
              </ThemedText>
            ) : null}
            <View style={styles.divider} accessibilityRole="text">
              <View style={[styles.line, { backgroundColor: theme.border }]} />
              <ThemedText type="small" themeColor="textSecondary">
                or with your email
              </ThemedText>
              <View style={[styles.line, { backgroundColor: theme.border }]} />
            </View>
          </>
        ) : null}
        {mode === 'sign-up' && (
          <TextField label="Name" value={name} onChangeText={setName} autoComplete="name" textContentType="name" />
        )}
        <TextField
          label="Email"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          // On the web, "webauthn" lets the browser offer saved passkeys in this field's suggestions.
          autoComplete={(Platform.OS === 'web' && mode === 'sign-in' && passkeyOffered ? 'username webauthn' : 'email') as 'email'}
          keyboardType="email-address"
          textContentType="emailAddress"
        />
        <TextField
          label="Password"
          value={password}
          onChangeText={setPassword}
          secureTextEntry={!showPassword}
          autoCapitalize="none"
          autoComplete={mode === 'sign-in' ? 'current-password' : 'new-password'}
          textContentType={mode === 'sign-in' ? 'password' : 'newPassword'}
          onSubmitEditing={submit}
        />
        <View style={styles.passwordRow}>
          {mode === 'sign-up' && password ? (
            <ThemedText type="small" themeColor={passwordStrength(password).ok ? 'textSecondary' : 'danger'} style={styles.flex}>
              {passwordStrength(password).label}
            </ThemedText>
          ) : (
            <View style={styles.flex} />
          )}
          <Chip label="Show password" role="checkbox" selected={showPassword} onPress={() => setShowPassword(!showPassword)} />
        </View>
        <ErrorText error={error} />
        <Button
          title={mode === 'sign-in' ? 'Sign in' : 'Create account'}
          onPress={submit}
          busy={busy}
          disabled={!email || password.length < 8 || (mode === 'sign-up' && !name)}
        />
        <Button
          kind="secondary"
          title={mode === 'sign-in' ? 'New here? Create an account' : 'Already have an account? Sign in'}
          onPress={() => {
            setMode(mode === 'sign-in' ? 'sign-up' : 'sign-in');
            setError(null);
          }}
        />
        {mode === 'sign-in' && others?.email ? (
          <Button
            kind="secondary"
            title="Forgot password?"
            onPress={() => {
              setMode('forgot');
              setError(null);
            }}
          />
        ) : null}
        {mode === 'sign-up' && (
          <ThemedText type="small" themeColor="textSecondary">
            {inviteOnly && !firstAccount && !invite.data
              ? 'This Homefarer is invite-only: use the email address your invite was sent to. '
              : ''}
            Passwords need at least 8 characters. Once you&apos;re in, you can add a passkey and skip the password next time.
          </ThemedText>
        )}
      </Card>
    </Welcoming>
  );
}

/**
 * Signing in opens on the living room (or the day's place), like Home: its scene runs edge to edge from the top and its wall carries on
 * behind the welcome and the form before fading into the page. Nobody has a household yet, so the sofa holds a
 * stand-in family (two grown-ups, a child and a pet) in the app's default looks, a different one each day.
 */
function Welcoming({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const day = localDay(new Date());
  const { roomStyle } = useAppearance();
  const spot = homeSceneFor(roomStyle, day, 'sign-in');
  const wall = useWall(spot);
  const sceneHeight = useSceneHeight(SCENE_ASPECT);
  const cast = useMemo(() => standInFamily(day), [day]);
  return (
    <ThemedView style={[styles.fill, { backgroundColor: wall.top }]}>
      <SafeAreaView style={styles.fill} edges={['top', 'bottom', 'left', 'right']}>
        <ScrollView
          style={{ backgroundColor: theme.background }}
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled">
          <RoomBackdrop room={spot} from={sceneHeight} />
          <View style={[styles.scene, { height: sceneHeight }]}>
            <PaintedRoom room={spot} cast={cast} seed="sign-in" style={StyleSheet.absoluteFill} />
            <SceneFade room={spot} />
          </View>
          <View style={styles.page}>{children}</View>
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

/** A made-up household for the sign-in scene: nobody's real avatar, and no names anyone will see. */
function standInFamily(day: string): CastMember[] {
  const look = (kind: 'adult' | 'kid' | 'dog' | 'cat', who: string) => ({
    id: who,
    name: who,
    avatar: defaultAvatar(kind, `${who}:${day}`),
  });
  // Dogs some days, cats on others.
  const pet = Number(day.slice(-2)) % 3 === 0 ? 'cat' : 'dog';
  return [look('adult', 'one'), look('adult', 'two'), look('kid', 'three'), look(pet, 'four')];
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  scroll: { flexGrow: 1, alignItems: 'center' },
  scene: { width: '100%', overflow: 'hidden' },
  page: { width: '100%', maxWidth: 520, padding: Spacing.three, gap: Spacing.three },
  hero: { gap: Spacing.two, paddingBottom: Spacing.two },
  title: { fontSize: 28, lineHeight: 34, fontWeight: 700, letterSpacing: -0.4 },
  passwordRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  flex: { flex: 1 },
  divider: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, marginVertical: Spacing.one },
  line: { flex: 1, height: StyleSheet.hairlineWidth },
});

/** The web app open in a phone's browser, where the Homefarer app may be installed too. */
function onAPhone(): boolean {
  return typeof navigator !== 'undefined' && /Android|iPhone|iPad/.test(navigator.userAgent);
}
