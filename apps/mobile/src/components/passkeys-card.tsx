import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { authClient, passkeysSupported } from '@/lib/auth';

const key = ['passkeys'];

/** A name for the new passkey, so the list says where each one lives. */
function deviceName(): string {
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  const os = /iPhone|iPad/.test(ua) ? 'iPhone or iPad' : /Android/.test(ua) ? 'Android' : /Mac/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : 'this device';
  return `Passkey on ${os}`;
}

/** Add, see and remove passkeys: sign in with the device's lock instead of a password. */
export function PasskeysCard() {
  const qc = useQueryClient();
  const supported = passkeysSupported();
  const list = useQuery({
    queryKey: key,
    enabled: supported,
    queryFn: async () => {
      const res = await authClient.passkey.listUserPasskeys();
      if (res.error) throw new Error(res.error.message ?? "Couldn't load your passkeys");
      return res.data ?? [];
    },
  });
  const add = useMutation({
    mutationFn: async () => {
      const res = await authClient.passkey.addPasskey({ name: deviceName() });
      if (res?.error) throw new Error(res.error.message ?? "The passkey wasn't added");
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: key }),
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const res = await authClient.passkey.deletePasskey({ id });
      if (res.error) throw new Error(res.error.message ?? "The passkey wasn't removed");
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: key }),
  });

  return (
    <Card>
      <ThemedText type="smallBold">Passkeys</ThemedText>
      {!supported ? (
        <ThemedText type="small" themeColor="textSecondary">
          Passkeys work in the web app for now. The phone apps will support them in a later update.
        </ThemedText>
      ) : (
        <>
          <ThemedText type="small" themeColor="textSecondary">
            Sign in with your fingerprint, face or device PIN instead of a password. The passkey stays on your device or in your
            password manager; Homefarer only keeps its public half.
          </ThemedText>
          {list.data?.map((p) => (
            <View key={p.id} style={styles.row}>
              <ThemedText style={styles.flex}>
                {p.name ?? 'Passkey'}
                <ThemedText type="small" themeColor="textSecondary">
                  {p.createdAt ? `  added ${new Date(p.createdAt).toLocaleDateString()}` : ''}
                </ThemedText>
              </ThemedText>
              <Button kind="danger" title="Remove" onPress={() => remove.mutate(p.id)} />
            </View>
          ))}
          <Button kind="secondary" title="Add a passkey" onPress={() => add.mutate()} busy={add.isPending} />
          <ErrorText error={list.error ?? add.error ?? remove.error} />
        </>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  flex: { flex: 1 },
});
