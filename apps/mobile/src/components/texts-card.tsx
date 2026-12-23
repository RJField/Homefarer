import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, TextField } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { api } from '@/lib/api';
import { keys, useTextContacts } from '@/lib/queries';

const phoneKey = ['myTextPhone'];

/** Link your own phone, to answer the weekly check-in and the Home assistant by text. While texts are off it only shows a linked phone, to unlink. */
export function MyTextsCard({ ai, on }: { ai: boolean; on: boolean }) {
  const qc = useQueryClient();
  const mine = useQuery({ queryKey: phoneKey, queryFn: api.myTextPhone });
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [again, setAgain] = useState(false);
  const saved = (data: unknown) => qc.setQueryData(phoneKey, data);
  const link = useMutation({
    mutationFn: () => api.linkTextPhone(phone, Intl.DateTimeFormat().resolvedOptions().timeZone),
    onSuccess: (data) => {
      setAgain(false);
      setCode('');
      saved(data);
    },
  });
  const verify = useMutation({ mutationFn: () => api.verifyTextPhone(code), onSuccess: saved });
  const checkin = useMutation({ mutationFn: api.setCheckinTexts, onSuccess: saved });
  const unlink = useMutation({
    mutationFn: api.unlinkTextPhone,
    onSuccess: () => {
      setPhone('');
      link.reset();
      verify.reset();
      return qc.invalidateQueries({ queryKey: phoneKey });
    },
  });
  const m = mine.data;
  if (!on && !m?.phone) return null;

  return (
    <Card>
      <ThemedText type="smallBold">Text Homefarer</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        {!on
          ? 'Texts are turned off on this server, so Homefarer won\'t text you or read your texts.'
          : ai
          ? 'Answer the weekly check-in by text, or text things like "we need milk" or "I did the bins" any time, and Homefarer does it as if you had typed it in the app. You can text a photo too, such as a handwritten shopping list.'
          : 'Answer the weekly check-in by text: things like "oat milk, 2 lemons" go on the grocery list.'}
      </ThemedText>
      {m?.phone && !on ? (
        <>
          <ThemedText selectable>{m.phone}</ThemedText>
          <Button kind="secondary" title="Unlink this number" onPress={() => unlink.mutate()} busy={unlink.isPending} />
        </>
      ) : m?.verified ? (
        <>
          <ThemedText selectable>{m.phone}</ThemedText>
          {m.stopped ? (
            <ThemedText type="small" themeColor="danger">
              This number replied STOP, so Homefarer won&apos;t text it. Text START to turn it back on.
            </ThemedText>
          ) : (
            <View style={styles.row}>
              <View style={styles.flex}>
                <ThemedText>Text me the weekly check-in</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  At 9:00 on the first day of each planning week, unless you&apos;ve answered already.
                </ThemedText>
              </View>
              <Switch accessibilityLabel="Text me the weekly check-in" value={m.checkin} onValueChange={(on) => checkin.mutate(on)} />
            </View>
          )}
          <Button kind="secondary" title="Unlink this number" onPress={() => unlink.mutate()} busy={unlink.isPending} />
        </>
      ) : m?.phone && !again ? (
        <>
          <TextField label={`The code texted to ${m.phone}`} value={code} onChangeText={setCode} keyboardType="number-pad" autoComplete="one-time-code" maxLength={6} />
          <Button title="Link this number" onPress={() => verify.mutate()} busy={verify.isPending} disabled={!/^\d{6}$/.test(code.trim())} />
          <Button kind="secondary" title="Send a new code" onPress={() => { setPhone(m.phone ?? ''); setAgain(true); verify.reset(); }} />
        </>
      ) : m ? (
        <>
          <TextField label="Your mobile number" value={phone} onChangeText={setPhone} placeholder="+44 7700 900123" keyboardType="phone-pad" autoComplete="tel" />
          <Button kind="secondary" title="Text me a code" onPress={() => link.mutate()} busy={link.isPending} disabled={!phone.trim()} />
        </>
      ) : null}
      <ErrorText error={mine.error ?? link.error ?? verify.error ?? checkin.error ?? unlink.error} />
    </Card>
  );
}

/** The people outside the household an adult can ask for help by text. They're added from an event. */
export function PeopleToTextCard({ on }: { on: boolean }) {
  const qc = useQueryClient();
  const contacts = useTextContacts();
  const [confirming, setConfirming] = useState<string | null>(null);
  const remove = useMutation({
    mutationFn: api.removeTextContact,
    onSuccess: () => {
      setConfirming(null);
      qc.invalidateQueries({ queryKey: keys.events });
      return qc.invalidateQueries({ queryKey: keys.textContacts });
    },
  });
  if (!contacts.data?.length) return null;
  return (
    <Card>
      <ThemedText type="smallBold">People you text</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        {on ? 'They don\'t have Homefarer. Open an event to ask one of them for help.' : 'Texts are turned off on this server.'} Only adults see their numbers.
      </ThemedText>
      {contacts.data.map((c) =>
        confirming === c.id ? (
          <View key={c.id} style={styles.confirm}>
            <ThemedText type="small">Remove {c.name}, and every text to and from them?</ThemedText>
            <View style={styles.row}>
              <Button kind="secondary" title="Keep" onPress={() => { setConfirming(null); remove.reset(); }} style={styles.flex} />
              <Button kind="danger" title={`Remove ${c.name}`} onPress={() => remove.mutate(c.id)} busy={remove.isPending} style={styles.flex} />
            </View>
          </View>
        ) : (
          <View key={c.id} style={styles.row}>
            <View style={styles.flex}>
              <ThemedText>{c.name}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {c.phone}
                {c.stopped ? ' · replied STOP' : ''}
              </ThemedText>
            </View>
            <ThemedText type="small" themeColor="textSecondary" style={styles.remove} accessibilityRole="button" accessibilityLabel={`Remove ${c.name}`} onPress={() => { remove.reset(); setConfirming(c.id); }}>
              Remove
            </ThemedText>
          </View>
        ),
      )}
      <ErrorText error={remove.error} />
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: 44 },
  flex: { flex: 1 },
  confirm: { gap: Spacing.two, paddingVertical: Spacing.two },
  remove: { textDecorationLine: 'underline' },
});
