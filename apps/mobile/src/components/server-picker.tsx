import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, TextField } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { defaultServer, pickedServer, serverUrl } from '@/lib/server';
import { checkServer, parseServerAddress } from '@/lib/server-address';
import { moveToServer } from '@/lib/server-switch';

/**
 * Where the phone app asks which Homefarer to use: at first launch, from
 * "Change server" on the sign-in screen, and from a scanned QR code
 * (`initial`). Takes an address or an invite link, checks that a Homefarer
 * answers there, then moves the app to it.
 */
export function ServerPicker({ initial, onCancel }: { initial?: string; onCancel?: () => void }) {
  const [text, setText] = useState(initial ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hosted = defaultServer();

  async function use(input: string) {
    const address = parseServerAddress(input);
    if (!address) return setError('That doesn\'t look like an address. It\'s what you open Homefarer at in a browser, such as home.example.com.');
    setBusy(true);
    setError(null);
    const check = await checkServer(address.origin);
    if (!check.ok) {
      setBusy(false);
      return setError(check.message);
    }
    const next = address.inviteId ? `/invite/${encodeURIComponent(address.inviteId)}` : '/';
    if (address.origin === serverUrl() && pickedServer()) {
      setBusy(false);
      return router.replace(next);
    }
    // The whole app starts again on the new server, this screen included: go on once it has.
    await moveToServer(address.origin);
    setTimeout(() => router.replace(next), 0);
  }

  return (
    <Card>
      <ThemedText type="smallBold">Where is your Homefarer?</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        Enter the address you open it at in a browser, or paste an invite link. Whoever runs it can show you a QR code
        to scan instead, on their Household page.
      </ThemedText>
      <TextField
        value={text}
        onChangeText={setText}
        placeholder="home.example.com"
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        inputMode="url"
        returnKeyType="go"
        onSubmitEditing={() => use(text)}
        accessibilityLabel="Server address"
      />
      {error ? (
        <ThemedText type="small" themeColor="danger">
          {error}
        </ThemedText>
      ) : null}
      <Button title="Continue" onPress={() => use(text)} busy={busy} disabled={!text.trim()} />
      {hosted && pickedServer() ? (
        <View style={styles.row}>
          <Button kind="secondary" title={`Use ${new URL(hosted).host}`} onPress={() => use(hosted)} disabled={busy} />
        </View>
      ) : null}
      {onCancel ? <Button kind="secondary" title="Cancel" onPress={onCancel} disabled={busy} /> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { gap: Spacing.two },
});
