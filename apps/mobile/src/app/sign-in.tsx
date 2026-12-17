import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Screen, TextField } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { authClient, passkeysSupported, signInOptions } from '@/lib/auth';

export default function SignInScreen() {
  const { next } = useLocalSearchParams<{ next?: string }>();
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<'sign-in' | 'sign-up'>('sign-in');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const session = authClient.useSession();
  const options = useQuery({ queryKey: ['sign-in-options'], queryFn: signInOptions, staleTime: 60_000 });
  const target = next && next.startsWith('/') && !next.startsWith('//') ? next : '/';

  // Once signed in, go back to where the person was headed. Only in-app paths, never a full address.
  if (session.data) return <Redirect href={target as never} />;

  async function withPasskey() {
    setBusy(true);
    setError(null);
    const result = await authClient.signIn.passkey();
    setBusy(false);
    if (result?.error) {
      setError(result.error.message ?? "That passkey didn't work");
      return;
    }
    queryClient.clear();
  }

  async function withProvider(provider: 'google' | 'apple') {
    setError(null);
    // Goes to Google or Apple and comes back signed in.
    const result = await authClient.signIn.social({ provider, callbackURL: target });
    if (result?.error) setError(result.error.message ?? 'Something went wrong');
  }

  const others = options.data;
  const showPasskey = mode === 'sign-in' && others?.passkey && passkeysSupported();

  async function submit() {
    setBusy(true);
    setError(null);
    const result =
      mode === 'sign-in'
        ? await authClient.signIn.email({ email, password })
        : await authClient.signUp.email({ name, email, password });
    setBusy(false);
    if (result.error) {
      setError(result.error.message ?? 'Something went wrong');
      return;
    }
    // The session hook above picks up the new session and redirects.
    queryClient.clear();
  }

  return (
    <Screen>
      <View style={styles.hero}>
        <ThemedText type="subtitle">Homefarer</ThemedText>
        <ThemedText themeColor="textSecondary">Shopping lists, recipes and meal plans for your household.</ThemedText>
      </View>
      <Card>
        <ThemedText type="smallBold">{mode === 'sign-in' ? 'Sign in' : 'Create your account'}</ThemedText>
        {mode === 'sign-up' && (
          <TextField label="Name" value={name} onChangeText={setName} autoComplete="name" textContentType="name" />
        )}
        <TextField
          label="Email"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          textContentType="emailAddress"
        />
        <TextField
          label="Password"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete={mode === 'sign-in' ? 'current-password' : 'new-password'}
          textContentType={mode === 'sign-in' ? 'password' : 'newPassword'}
          onSubmitEditing={submit}
        />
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
        {mode === 'sign-up' && (
          <ThemedText type="small" themeColor="textSecondary">
            Passwords need at least 8 characters. Once you&apos;re in, you can add a passkey and skip the password next time.
          </ThemedText>
        )}
      </Card>
      {showPasskey || others?.apple || others?.google ? (
        <Card>
          <ThemedText type="smallBold">Or</ThemedText>
          {showPasskey ? <Button kind="secondary" title="Sign in with a passkey" onPress={withPasskey} busy={busy} /> : null}
          {others?.apple ? <Button kind="secondary" title="Continue with Apple" onPress={() => withProvider('apple')} /> : null}
          {others?.google ? <Button kind="secondary" title="Continue with Google" onPress={() => withProvider('google')} /> : null}
        </Card>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { gap: Spacing.two, paddingVertical: Spacing.four },
});
