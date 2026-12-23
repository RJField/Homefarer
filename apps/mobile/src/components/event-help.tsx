/**
 * Asking someone without the app to help with a family event, by text: who
 * was asked, what they said, and a way to ask. They reply in their own words
 * from their own phone; their yes shows on the event for everyone who sees it.
 */
import { askText, MAX_QUESTION, normalizePhone, PHONE_PROBLEM, suggestedQuestion, type Nudge, type TextRequest } from '@homefarer/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button, Card, Chip, ErrorText, TextField } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api, type FamilyEvent } from '@/lib/api';
import { clockOf, dateOf } from '@/lib/dates';
import { keys, useMe, useTextContacts, useTextRequests } from '@/lib/queries';

const NUDGE: { value: Nudge; label: string }[] = [
  { value: 'hour', label: 'An hour before' },
  { value: 'evening', label: 'The evening before' },
  { value: 'none', label: 'No reminder' },
];

const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;

/** Everyone asked about this event, with the texts to and from them. Nothing when nobody was. */
export function EventHelpers({ event }: { event: FamilyEvent }) {
  const requests = useTextRequests(event.id);
  const adult = useIsAdult();
  if (!requests.data?.length) return requests.error ? <ErrorText error={requests.error} /> : null;
  return (
    <>
      {requests.data.map((r) => (
        <RequestCard key={r.id} request={r} eventId={event.id} adult={adult} />
      ))}
    </>
  );
}

function useIsAdult(): boolean {
  const role = useMe().data?.households[0]?.role;
  return role === 'owner' || role === 'adult';
}

function headline(r: TextRequest): string {
  const name = firstName(r.name);
  if (r.status === 'cancelled') return `${name}: called off`;
  if (r.status === 'yes') return `${name} said yes`;
  if (r.status === 'no') return `${name} can't help`;
  return `Waiting to hear from ${name}`;
}

function RequestCard({ request: r, eventId, adult }: { request: TextRequest; eventId: string; adult: boolean }) {
  const theme = useTheme();
  const qc = useQueryClient();
  const on = Boolean(useMe().data?.texts?.outside);
  const [text, setText] = useState('');
  const [confirming, setConfirming] = useState(false);
  const saved = (data: TextRequest[]) => {
    qc.setQueryData(keys.textRequests(eventId), data);
    qc.invalidateQueries({ queryKey: keys.events });
  };
  const reply = useMutation({
    mutationFn: () => api.replyToHelper(r.id, text.trim()),
    onSuccess: (data) => {
      setText('');
      saved(data);
    },
  });
  const cancel = useMutation({ mutationFn: () => api.callOffHelper(r.id), onSuccess: saved });
  const name = firstName(r.name);
  const open = r.status === 'waiting' || r.status === 'yes';

  return (
    <Card>
      <ThemedText type="smallBold" style={r.status === 'yes' ? { color: theme.tint } : undefined} accessibilityLiveRegion="polite">
        {headline(r)}
      </ThemedText>
      {r.outdated ? (
        <ThemedText type="small" themeColor="danger">
          {name} was told a different time. Ask again to send the new one.
        </ThemedText>
      ) : open && !on ? (
        <ThemedText type="small" themeColor="danger">
          Texts are turned off, so {name} won&apos;t get a reminder or hear about changes from Homefarer.
        </ThemedText>
      ) : r.status === 'yes' && r.nudgeAt && !r.nudgedAt ? (
        <ThemedText type="small" themeColor="textSecondary">
          {name} gets a reminder on {dateOf(r.nudgeAt)} at {clockOf(r.nudgeAt)}.
        </ThemedText>
      ) : null}
      {r.messages.map((m) => {
        const ours = m.from === 'us';
        return (
          <View key={m.id} style={[styles.bubbleRow, ours && styles.oursRow]}>
            <ThemedView type={ours ? 'backgroundSelected' : 'background'} style={styles.bubble}>
              {(m.pictures ?? []).map((p) => (
                <TextedPicture key={p.id} id={p.id} from={name} />
              ))}
              {m.body ? <ThemedText type="small">{m.body}</ThemedText> : null}
              <ThemedText type="small" themeColor={m.state === 'failed' ? 'danger' : 'textSecondary'}>
                {m.state === 'failed' ? `Not sent. ${m.error ?? ''}` : m.state === 'queued' ? 'Sending…' : `${dateOf(m.createdAt)}, ${clockOf(m.createdAt)}`}
              </ThemedText>
            </ThemedView>
          </View>
        );
      })}
      {adult && on && open ? (
        <>
          <TextField placeholder={`Text ${name}`} accessibilityLabel={`Text ${name}`} value={text} onChangeText={setText} multiline maxLength={MAX_QUESTION} style={styles.reply} />
          {text.trim() ? <Button title="Send" onPress={() => reply.mutate()} busy={reply.isPending} /> : null}
          {confirming ? (
            <>
              <ThemedText type="small">{name} gets a text saying there&apos;s no need to help any more.</ThemedText>
              <View style={styles.row}>
                <Button kind="secondary" title="Keep it" onPress={() => setConfirming(false)} style={styles.flex} />
                <Button kind="danger" title="Call it off" onPress={() => cancel.mutate()} busy={cancel.isPending} style={styles.flex} />
              </View>
            </>
          ) : (
            <Button kind="secondary" title="Call it off" onPress={() => setConfirming(true)} />
          )}
          <ErrorText error={reply.error ?? cancel.error} />
        </>
      ) : null}
    </Card>
  );
}

/** A picture they sent, small in the conversation; tapping it shows all of it. */
function TextedPicture({ id, from }: { id: string; from: string }) {
  const [large, setLarge] = useState(false);
  const [source, setSource] = useState<Awaited<ReturnType<typeof api.textPicture>> | null>(null);
  useEffect(() => {
    let live = true;
    api.textPicture(id).then((s) => live && setSource(s), () => undefined);
    return () => {
      live = false;
    };
  }, [id]);
  return (
    <Pressable onPress={() => setLarge(!large)} accessibilityRole="button" accessibilityLabel={large ? 'Make the picture smaller' : `See all of the picture from ${from}`}>
      <Image source={source} style={large ? styles.pictureLarge : styles.picture} contentFit={large ? 'contain' : 'cover'} cachePolicy="memory" />
    </Pressable>
  );
}

/** "Ask someone by text", for adults, on an event the household has saved. */
export function AskForHelp({ event }: { event: FamilyEvent }) {
  const me = useMe();
  const adult = useIsAdult();
  const [open, setOpen] = useState(false);
  const [asked, setAsked] = useState<string | null>(null);
  if (!me.data?.texts?.outside || !adult) return null;
  if (open) return <AskForm event={event} close={() => setOpen(false)} asked={setAsked} />;
  return (
    <>
      {asked ? (
        <ThemedText type="small" accessibilityLiveRegion="polite">
          Texting {asked}. Their answer shows at the top of this page.
        </ThemedText>
      ) : null}
      <Button kind="secondary" title={asked ? 'Ask someone else by text' : 'Ask someone to help by text'} onPress={() => setOpen(true)} />
    </>
  );
}

function AskForm({ event, close, asked }: { event: FamilyEvent; close: () => void; asked: (name: string) => void }) {
  const qc = useQueryClient();
  const me = useMe();
  const contacts = useTextContacts();
  const [picked, setPicked] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [question, setQuestion] = useState(() => suggestedQuestion(event));
  const [nudge, setNudge] = useState<Nudge>('hour');

  const contact = contacts.data?.find((c) => c.id === picked);
  const isNew = adding || contacts.data?.length === 0;
  const who = isNew ? name.trim() : contact?.name;
  const badPhone = isNew && phone.trim().length > 5 && !normalizePhone(phone);
  const ready = Boolean(who && question.trim() && (isNew ? normalizePhone(phone) : contact && !contact.stopped));

  const send = useMutation({
    mutationFn: async () => {
      let id = contact?.id;
      if (isNew) {
        const added = await api.addTextContact({ name: name.trim(), phone });
        await qc.invalidateQueries({ queryKey: keys.textContacts });
        // If asking fails now, trying again shouldn't add them twice.
        setAdding(false);
        setPicked(added.id);
        id = added.id;
      }
      return api.askHelper({ eventId: event.id, contactId: id!, question: question.trim(), nudge, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone });
    },
    onSuccess: (data) => {
      qc.setQueryData(keys.textRequests(event.id), data);
      qc.invalidateQueries({ queryKey: keys.events });
      qc.invalidateQueries({ queryKey: keys.textContacts });
      asked(firstName(who ?? ''));
      close();
    },
  });

  return (
    <Card>
      <ThemedText type="smallBold">Ask someone by text</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        For someone who doesn&apos;t have Homefarer. They reply in their own words, and see only what you send.
      </ThemedText>
      {contacts.data?.length ? (
        <View style={styles.chips}>
          {contacts.data.map((c) => (
            <Chip key={c.id} label={c.name} selected={!isNew && picked === c.id} onPress={() => { setPicked(c.id); setAdding(false); }} />
          ))}
          <Chip label="Someone new" selected={isNew} onPress={() => setAdding(true)} />
        </View>
      ) : null}
      {isNew ? (
        <>
          <TextField label="Their name" value={name} onChangeText={setName} placeholder="e.g. Gran" maxLength={60} />
          <TextField label="Their mobile number" value={phone} onChangeText={setPhone} placeholder="+44 7700 900123" keyboardType="phone-pad" autoComplete="off" />
          {badPhone ? <ErrorText error={PHONE_PROBLEM} /> : null}
        </>
      ) : null}
      {contact?.stopped && !isNew ? <ErrorText error={`${contact.name} replied STOP, so can't be texted until they text START.`} /> : null}
      <TextField label="What to ask" value={question} onChangeText={setQuestion} multiline maxLength={MAX_QUESTION} style={styles.question} />
      <ThemedText type="small" themeColor="textSecondary">
        If they say yes, remind them
      </ThemedText>
      <View style={styles.chips}>
        {NUDGE.map((n) => (
          <Chip key={n.value} label={n.value === 'hour' && !event.startTime ? 'That morning' : n.label} selected={nudge === n.value} onPress={() => setNudge(n.value)} />
        ))}
      </View>
      {who && question.trim() ? (
        <ThemedView type="backgroundSelected" style={styles.preview}>
          <ThemedText type="small" themeColor="textSecondary">
            The text they get
          </ThemedText>
          <ThemedText type="small">
            {askText({
              contact: who, asker: me.data?.user.name ?? '', household: me.data?.households[0]?.name ?? '', question,
              introduce: isNew || !contact?.texted,
            })}
          </ThemedText>
        </ThemedView>
      ) : null}
      <ErrorText error={send.error ?? contacts.error} />
      <Button title={who ? `Text ${firstName(who)}` : 'Send'} onPress={() => send.mutate()} busy={send.isPending} disabled={!ready} />
      <Button kind="secondary" title="Not now" onPress={close} />
    </Card>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  row: { flexDirection: 'row', gap: Spacing.two },
  flex: { flex: 1 },
  bubbleRow: { flexDirection: 'row' },
  oursRow: { justifyContent: 'flex-end' },
  bubble: { maxWidth: '85%', borderRadius: 18, paddingVertical: Spacing.two, paddingHorizontal: Spacing.three, gap: 2 },
  reply: { minHeight: 44, paddingVertical: Spacing.two },
  question: { minHeight: 112, paddingVertical: Spacing.two, textAlignVertical: 'top' },
  picture: { width: 220, maxWidth: '100%', height: 160, borderRadius: Spacing.two },
  pictureLarge: { width: 280, maxWidth: '100%', height: 380, borderRadius: Spacing.two },
  preview: { borderRadius: Spacing.two, padding: Spacing.three, gap: Spacing.one },
});
