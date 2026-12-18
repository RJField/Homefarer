import type { ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { authClient, passkeysSupported, signInOptions } from '@/lib/auth';

type Provider = 'google' | 'apple';
const PROVIDER_NAME: Record<Provider, string> = { google: 'Google', apple: 'Apple' };

/**
 * Every way this person gets in, in one place: their password, Google or
 * Apple (connected, or a button to connect when this server offers it), and
 * passkeys. `returnTo` is where Google or Apple send them back to.
 */
export function SignInMethodsCard({ returnTo }: { returnTo: string }) {
  const theme = useTheme();
  const options = useQuery({ queryKey: ['sign-in-options'], queryFn: signInOptions, staleTime: 60_000 });
  const accounts = useQuery({
    queryKey: ['sign-in-accounts'],
    queryFn: async () => {
      const res = await authClient.listAccounts();
      if (res.error) throw new Error(res.error.message ?? "Couldn't load how you sign in");
      return res.data ?? [];
    },
  });
  const link = useMutation({
    mutationFn: async (provider: Provider) => {
      // Off to Google or Apple to say yes, and back here.
      const res = await authClient.linkSocial({ provider, callbackURL: returnTo, errorCallbackURL: returnTo });
      if (res?.error) throw new Error(res.error.message ?? `Couldn't connect ${PROVIDER_NAME[provider]}`);
    },
  });
  const has = (id: string) => accounts.data?.some((a) => a.providerId === id) ?? false;
  const offered = (['apple', 'google'] as Provider[]).filter((p) => options.data?.[p] || has(p));

  return (
    <Card>
      <ThemedText type="smallBold">How you sign in</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        More than one way in means a lost password or a new phone doesn&apos;t lock you out.
      </ThemedText>
      {accounts.data ? (
        <>
          <MethodRow label="Password" detail={has('credential') ? 'Set' : 'Not set'} />
          {offered.map((p) => (
            <MethodRow
              key={p}
              label={PROVIDER_NAME[p]}
              detail={has(p) ? 'Connected' : undefined}
              action={has(p) ? undefined : <Button
                    kind="secondary"
                    title={`Connect ${PROVIDER_NAME[p]}`}
                    onPress={() => link.mutate(p)}
                    busy={link.isPending && link.variables === p}
                    style={{ borderWidth: 1, borderColor: theme.border }}
                  />}
            />
          ))}
        </>
      ) : null}
      <ErrorText error={accounts.error ?? link.error} />
      <PasskeysSection />
    </Card>
  );
}

function MethodRow({ label, detail, action }: { label: string; detail?: string; action?: ReactNode }) {
  return (
    <View style={styles.row}>
      <ThemedText style={styles.flex}>{label}</ThemedText>
      {detail ? (
        <ThemedText type="small" themeColor="textSecondary">
          {detail}
        </ThemedText>
      ) : null}
      {action}
    </View>
  );
}

const key = ['passkeys'];

/** A name for the new passkey, so the list says where each one lives. */
function deviceName(): string {
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  const os = /iPhone|iPad/.test(ua) ? 'iPhone or iPad' : /Android/.test(ua) ? 'Android' : /Mac/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : 'this device';
  return `Passkey on ${os}`;
}

/**
 * Add, see and remove passkeys: sign in with the device's lock instead of a
 * password. Part of the "How you sign in" card, under its own heading.
 */
export function PasskeysSection() {
  const theme = useTheme();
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
    <View style={styles.section}>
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
          <Button
            kind="secondary"
            title="Add a passkey"
            onPress={() => add.mutate()}
            busy={add.isPending}
            style={{ borderWidth: 1, borderColor: theme.border }}
          />
          <ErrorText error={list.error ?? add.error ?? remove.error} />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: Spacing.two, marginTop: Spacing.two },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: 44 },
  flex: { flex: 1 },
});
