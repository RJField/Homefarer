import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, TextField } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { api, type Household } from '@/lib/api';
import { authClient } from '@/lib/auth';
import { downloadMyData } from '@/lib/my-data';
import { persister } from '@/lib/queries';
import { forgetSignedIn } from '@/lib/session';

/**
 * Your data: download everything the server holds about you, or delete your
 * account. Deleting asks for your email address, and your password if you
 * have one, so a phone left signed in isn't enough.
 */
export function YourDataCard({ email, selfId, household }: { email: string; selfId: string; household: Household | undefined }) {
  const qc = useQueryClient();
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [confirming, setConfirming] = useState(false);
  const [typedEmail, setTypedEmail] = useState('');
  const [password, setPassword] = useState('');
  const [deleting, setDeleting] = useState(false);
  // Same query as the sign-in methods card: whether this account has a password to ask for.
  const accounts = useQuery({
    queryKey: ['sign-in-accounts'],
    queryFn: async () => {
      const res = await authClient.listAccounts();
      if (res.error) throw new Error(res.error.message ?? "Couldn't load how you sign in");
      return res.data ?? [];
    },
  });
  const hasPassword = accounts.data?.some((a) => a.providerId === 'credential') ?? true;

  async function download() {
    setError(null);
    setDownloading(true);
    try {
      await downloadMyData();
    } catch (e) {
      setError(e);
    } finally {
      setDownloading(false);
    }
  }

  async function deleteForGood() {
    setError(null);
    setDeleting(true);
    try {
      await api.deleteAccount(typedEmail.trim(), hasPassword ? password : undefined);
    } catch (e) {
      setError(e);
      setDeleting(false);
      return;
    }
    // The account is gone on the server; nothing of it stays on this device either.
    await authClient.signOut().catch(() => undefined);
    forgetSignedIn();
    qc.clear();
    await Promise.resolve(persister.removeClient()).catch(() => undefined);
    router.replace('/sign-in');
  }

  const others = household?.members.filter((m) => m.userId !== selfId) ?? [];
  const owner = household?.members.find((m) => m.role === 'owner');
  const isOwner = owner?.userId === selfId;
  const nextOwner = others.find((m) => m.role === 'adult' || m.role === 'owner');
  const householdNote = !household
    ? null
    : !isOwner
      ? `What you shared with the family stays in ${household.name}${owner ? ` and becomes ${owner.name}'s` : ''}.`
      : others.length === 0
        ? `${household.name} is deleted too, since nobody else is in it.`
        : nextOwner
          ? `${household.name} passes to another adult, who runs it from then on. What you shared with the family stays there.`
          : `${household.name} still has children in it and no other adult. Invite another adult, or remove the children, before you delete your account.`;
  const blocked = Boolean(household && isOwner && others.length > 0 && !nextOwner);

  return (
    <Card>
      <ThemedText type="smallBold">Your data</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        Download everything this Homefarer holds about you: your account, your lists, recipes and plans, what you
        wrote, your settings and devices, and any usage analytics about you. It&apos;s a JSON file.
      </ThemedText>
      <Button kind="secondary" title="Download my data" onPress={download} busy={downloading} />
      {confirming ? (
        <View style={styles.confirm}>
          <ThemedText type="smallBold">Delete your account?</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {householdNote ? `${householdNote} ` : ''}Everything else of yours is deleted: private lists, recipes,
            meals and events, your messages in chats, your sign-ins, devices and calendar link, and the usage analytics
            about you. This can&apos;t be undone, so download your data first if you want a copy.
          </ThemedText>
          {blocked ? null : (
            <>
              <TextField
                label={`Type your email address (${email}) to confirm`}
                value={typedEmail}
                onChangeText={setTypedEmail}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                accessibilityLabel="Your email address"
              />
              {hasPassword ? (
                <TextField
                  label="Your password"
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry
                  autoComplete="current-password"
                  textContentType="password"
                  accessibilityLabel="Your password"
                />
              ) : null}
            </>
          )}
          <ErrorText error={error} />
          <View style={styles.confirmButtons}>
            <Button kind="secondary" title="Cancel" onPress={() => setConfirming(false)} disabled={deleting} />
            {blocked ? null : (
              <Button
                kind="danger"
                title="Delete my account"
                onPress={deleteForGood}
                busy={deleting}
                disabled={typedEmail.trim().toLowerCase() !== email.toLowerCase() || (hasPassword && !password)}
              />
            )}
          </View>
        </View>
      ) : (
        <>
          <ErrorText error={error} />
          <Button
            kind="danger"
            title="Delete my account"
            onPress={() => {
              setError(null);
              setConfirming(true);
            }}
          />
        </>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  confirm: { gap: Spacing.two, paddingVertical: Spacing.two },
  confirmButtons: { flexDirection: 'row', gap: Spacing.two, justifyContent: 'flex-end' },
});
