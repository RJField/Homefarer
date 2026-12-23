/**
 * For whoever runs this Homefarer (SERVER_ADMINS, or the first account): how
 * each part of the server is set up, what to paste where, and tests for email
 * and AI. Household owners on a server someone else runs never see it.
 */
import type { ServerCheck, ServerStatus } from '@homefarer/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { QrCode } from '@/components/qr-code';
import { api } from '@/lib/api';
import { connectLink } from '@/lib/server-address';

type Row = { title: string; state: 'on' | 'off' | 'warn'; detail: string };

const STATE_WORD: Record<Row['state'], string> = { on: 'On', off: 'Off', warn: 'Check' };

/** What each part of the setup looks like, in plain words, with what to set when it's off. */
export function serverRows(s: ServerStatus, now = new Date()): Row[] {
  const backupAge = s.backups.latest ? (now.getTime() - new Date(s.backups.latest.at).getTime()) / 3_600_000 : null;
  return [
    {
      title: 'Address',
      state: s.https ? 'on' : 'warn',
      detail: s.https
        ? `${s.publicUrl}, with https.`
        : `${s.publicUrl}, without https. Passkeys, offline use and notifications need https: see "HTTPS" in the self-hosting guide.`,
    },
    {
      title: 'Backups',
      state: !s.backups.dir ? 'off' : backupAge === null || backupAge > 48 ? 'warn' : 'on',
      detail: !s.backups.dir
        ? 'Set BACKUP_DIR (the Docker setup does) to back up every night.'
        : s.backups.latest
          ? `Last one ${new Date(s.backups.latest.at).toLocaleString()}${backupAge !== null && backupAge > 48 ? ', over two days ago' : ''}. Nightly at ${s.backups.hour}:00, keeping ${s.backups.keepDays} days and ${s.backups.keepWeeks} weeks. Copy the backups folder off this machine too.`
          : `None yet. The first one is made at ${s.backups.hour}:00, or now with "docker compose run --rm app backup".`,
    },
    {
      title: 'Email',
      state: s.email.configured ? 'on' : 'off',
      detail: s.email.configured
        ? `Invites and "forgot password" come from ${s.email.from}.`
        : 'Invites show a link to pass on, and "Forgot password?" is hidden. Set SMTP_URL and MAIL_FROM to turn it on.',
    },
    {
      title: 'Google sign-in and Calendar',
      state: s.google.configured ? 'on' : 'off',
      detail: `${s.google.configured ? '' : 'Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET. '}In Google Cloud, the redirect URI is ${s.google.redirectUri} and the JavaScript origin is ${s.google.origin}.`,
    },
    {
      title: 'Sign in with Apple',
      state: s.apple.configured ? 'on' : 'off',
      detail: `${s.apple.configured ? '' : 'Set the APPLE_ settings. '}The return URL is ${s.apple.returnUrl}.`,
    },
    {
      title: 'AI',
      state: s.ai.provider === 'off' ? 'off' : 'on',
      detail:
        s.ai.provider === 'off'
          ? 'Imports and the check-in use simple rules. Set AI_PROVIDER to turn it on.'
          : `${s.ai.provider === 'anthropic' ? 'Claude' : 'Your own model server'}${s.ai.model ? `, ${s.ai.model}` : ''}. Up to ${s.ai.limitPerHour || 'unlimited'} calls a person an hour.`,
    },
    {
      title: 'Text messages',
      state: !s.texts || s.texts.provider === 'off' || s.texts.settings?.enabled === false ? 'off' : 'on',
      detail:
        !s.texts || s.texts.provider === 'off'
          ? 'Set TEXT_PROVIDER to ask people without the app for help by text, and answer the check-in by text: see "Text messages" in the self-hosting guide.'
          : `${s.texts.settings?.enabled === false ? 'Turned off with the switch above. ' : ''}Through ${s.texts.provider === 'android' ? 'your own Android phone' : 'Twilio'}. Replies have to be sent to ${s.texts.incomingUrl}. Up to ${s.texts.limitPerDay || 'unlimited'} texts a household a day. Pictures from outside are kept ${s.texts.pictureDays ? `${s.texts.pictureDays} days` : 'as long as the event'}.`,
    },
    {
      title: 'Notifications',
      state: 'on',
      detail: `Web push, with ${s.push.keys === 'environment' ? 'keys from VAPID_ settings' : 'keys the server made itself'}.${s.push.subject ? '' : ' Set VAPID_SUBJECT so push services can reach you.'}`,
    },
    {
      title: 'Sign-ups',
      state: 'on',
      detail: s.signUps === 'open' ? 'Anyone who can reach this address can make an account.' : 'Only people a household invited can make an account.',
    },
  ];
}

function CheckResult({ result }: { result: ServerCheck | undefined }) {
  if (!result) return null;
  return (
    <ThemedText type="small" themeColor={result.ok ? 'textSecondary' : 'danger'}>
      {result.message}
    </ThemedText>
  );
}

export function ServerCard() {
  const status = useQuery({ queryKey: ['server-status'], queryFn: api.serverStatus });
  const email = useMutation({ mutationFn: api.testServerEmail });
  const ai = useMutation({ mutationFn: api.testServerAi });
  const s = status.data;

  return (
    <Card>
      <ThemedText type="smallBold">This server</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        {s ? `Homefarer ${s.version}. ` : ''}Only you see this, because you run this Homefarer
        {s?.admins ? ' (SERVER_ADMINS)' : ' (the first account made here)'}. Settings change in .env, then
        &quot;docker compose up -d&quot;.
      </ThemedText>
      <ErrorText error={status.error} />
      {s
        ? serverRows(s).map((row) => (
            <View key={row.title} style={styles.row}>
              <View style={styles.flex}>
                <ThemedText type="small">
                  {row.title}: <ThemedText type="smallBold">{STATE_WORD[row.state]}</ThemedText>
                </ThemedText>
                <ThemedText type="small" themeColor="textSecondary" selectable>
                  {row.detail}
                </ThemedText>
              </View>
            </View>
          ))
        : null}
      {s ? (
        <View style={styles.phone}>
          <ThemedText type="small">Connect a phone</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            Scan this with the phone&apos;s camera to open this server in the Homefarer app, or type {new URL(s.publicUrl).host}{' '}
            into the app. Phones only connect over https.
          </ThemedText>
          <QrCode value={connectLink(s.publicUrl)} size={160} label="QR code that opens this server in the Homefarer app" />
        </View>
      ) : null}
      {s?.email.configured ? (
        <>
          <Button kind="secondary" title="Send me a test email" onPress={() => email.mutate()} busy={email.isPending} />
          <CheckResult result={email.data} />
          <ErrorText error={email.error} />
        </>
      ) : null}
      {s && s.ai.provider !== 'off' ? (
        <>
          <Button kind="secondary" title="Test the AI" onPress={() => ai.mutate()} busy={ai.isPending} />
          <CheckResult result={ai.data} />
          <ErrorText error={ai.error} />
        </>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: Spacing.two, paddingVertical: Spacing.one },
  flex: { flex: 1, gap: Spacing.half },
  phone: { gap: Spacing.one, paddingVertical: Spacing.one },
});
