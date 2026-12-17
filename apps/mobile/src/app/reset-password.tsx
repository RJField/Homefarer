import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Screen, TextField } from '@/components/ui';
import { authClient } from '@/lib/auth';

/** Where the emailed "reset your password" link lands. */
export default function ResetPasswordScreen() {
  const { token, error: linkError } = useLocalSearchParams<{ token?: string; error?: string }>();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function save() {
    if (!token) return;
    setBusy(true);
    setError(null);
    const result = await authClient.resetPassword({ newPassword: password, token });
    setBusy(false);
    if (result.error) return setError(result.error.message ?? "The password wasn't changed");
    setDone(true);
  }

  return (
    <Screen>
      <Card>
        <ThemedText type="smallBold">Choose a new password</ThemedText>
        {done ? (
          <ThemedText>Your password is changed, and you&apos;re signed out everywhere else. Sign in with the new one.</ThemedText>
        ) : !token || linkError ? (
          <ThemedText>This link has expired or was already used. Ask for a new one from the sign-in screen.</ThemedText>
        ) : (
          <>
            <TextField
              label="New password"
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              autoComplete="new-password"
              textContentType="newPassword"
              onSubmitEditing={save}
            />
            <ThemedText type="small" themeColor="textSecondary">
              At least 8 characters.
            </ThemedText>
            <ErrorText error={error} />
            <Button title="Save new password" onPress={save} busy={busy} disabled={password.length < 8} />
          </>
        )}
        {done || !token || linkError ? <Button kind="secondary" title="Go to sign in" onPress={() => router.replace('/sign-in')} /> : null}
      </Card>
    </Screen>
  );
}
