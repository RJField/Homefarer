import { type Avatar, type AvatarKind, type DietNuggets } from '@homefarer/shared';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AvatarView, personKind } from '@/components/avatar';
import { ThemedText } from '@/components/themed-text';
import { Button, Card } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { type Household } from '@/lib/api';
import { addDays, shortDay, today } from '@/lib/dates';
import { useDietNuggets } from '@/lib/queries';

/**
 * "Food for thought" at the top of the weekly menu: one short note about the
 * next 7 days of meals, picked at random and shown as a quote from one member
 * of the family, with a More button that opens all of them in a sheet. Who
 * says it changes once a day: a pet sniffs through the menu, a person strikes a
 * pose and peeks into the pots. With AI on the notes are written by the AI and
 * cached on the server per plan; without it they're simple facts. Hidden when
 * they can't be loaded, and while there's nothing planned to talk about.
 */
export function DietNuggetsCard({ household }: { household?: Household }) {
  const theme = useTheme();
  const from = today();
  const nuggets = useDietNuggets(from);
  const host = pickHost(household, from);
  // Which note the card quotes: a new one each time the page opens, then it stays put while you look at it.
  const [pick] = useState(Math.random);
  const [open, setOpen] = useState(false);
  const data = nuggets.data;
  if (!data && !nuggets.isPending) return null;
  if (data && !data.nuggets.length) return null;

  const busy = nuggets.isPending;
  const quote = data ? data.nuggets[Math.floor(pick * data.nuggets.length)] : null;
  const speaker = host.name || (host.pet ? 'The dog' : 'Someone');
  return (
    <Card style={[styles.card, { backgroundColor: theme.backgroundSelected }]}>
      <Portrait host={host} busy={busy} size={64} />
      <View style={styles.flex}>
        <ThemedText type="smallBold" themeColor="textSecondary" style={styles.label} accessibilityRole="header">
          Food for thought
        </ThemedText>
        {quote ? (
          <View style={styles.quote} accessibilityLabel={`${speaker} says: ${quote.text}`}>
            <ThemedText style={[styles.mark, { color: theme.tint }]} importantForAccessibility="no">
              {'\u201C'}
            </ThemedText>
            <ThemedText style={styles.quoteText}>{`${quote.text}\u201D`}</ThemedText>
          </View>
        ) : (
          <ThemedText type="small" themeColor="textSecondary" style={styles.quoteBusy}>
            {host.pet ? 'Sniffing through the menu…' : 'Lifting the lids…'}
          </ThemedText>
        )}
        <View style={styles.foot}>
          <ThemedText type="small" themeColor="textSecondary" style={styles.flex}>
            {`\u2014 ${speaker}`}
          </ThemedText>
          {data ? (
            <Pressable
              onPress={() => setOpen(true)}
              accessibilityRole="button"
              accessibilityLabel={`More food for thought, ${data.nuggets.length} notes`}
              hitSlop={8}
              style={({ pressed }) => [styles.more, { borderColor: theme.border, opacity: pressed ? 0.7 : 1 }]}>
              <ThemedText type="smallBold" style={{ color: theme.tint }}>
                More ›
              </ThemedText>
            </Pressable>
          ) : null}
        </View>
      </View>
      {data ? <NuggetsSheet data={data} host={host} visible={open} onClose={() => setOpen(false)} /> : null}
    </Card>
  );
}

/** All of the week's notes, with who read them out and over which days. */
function NuggetsSheet({ data, host, visible, onClose }: { data: DietNuggets; host: Host; visible: boolean; onClose: () => void }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  // The last day named, so it's plain the notes start today and can run into next week.
  const span = `the next 7 days, to ${shortDay(addDays(data.from, 6))}`;
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable accessibilityLabel="Close" onPress={onClose} style={styles.scrim} />
      <View pointerEvents="box-none" style={styles.anchor}>
        <View
          accessibilityViewIsModal
          style={[styles.sheet, { backgroundColor: theme.background, borderColor: theme.border, paddingBottom: insets.bottom + Spacing.three }]}>
          <View style={styles.head}>
            <Portrait host={host} busy={false} size={56} />
            <View style={styles.flex}>
              <ThemedText style={styles.title} accessibilityRole="header">
                Food for thought
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {host.pet
                  ? `${host.name ? `${host.name} sniffed` : 'Sniffed'} through ${span}`
                  : `${host.name} peeked into the pots for ${span}`}
              </ThemedText>
            </View>
          </View>
          <ScrollView style={styles.scroll} contentContainerStyle={styles.nuggets}>
            {data.nuggets.map((n, i) => (
              <View key={`${i}-${n.text}`} style={[styles.nugget, { backgroundColor: theme.backgroundSelected }]}>
                <View style={[styles.emoji, { backgroundColor: theme.backgroundElement }]}>
                  <ThemedText style={styles.emojiText} importantForAccessibility="no">
                    {n.emoji}
                  </ThemedText>
                </View>
                <ThemedText style={styles.flex}>{n.text}</ThemedText>
              </View>
            ))}
          </ScrollView>
          <ThemedText type="small" themeColor="textSecondary" style={styles.footnote}>
            {data.source === 'ai'
              ? 'Written by AI from your planned meals and recipes. Just for fun, not health advice.'
              : 'Simple facts from your planned meals and recipes.'}
          </ThemedText>
          <Button kind="secondary" title="Close" onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

/** The host's portrait in a round frame, zoomed in so a pet's face or a person's pose reads at this size. */
function Portrait({ host, busy, size }: { host: Host; busy: boolean; size: number }) {
  const theme = useTheme();
  return (
    <View style={[styles.mascot, { width: size, height: size, borderRadius: size / 2, backgroundColor: `${theme.accent}55` }]}>
      {host.pet ? (
        <AvatarView
          avatar={host.avatar}
          fallbackKind="dog"
          seed={host.id}
          size={size * 1.5}
          // Zoomed in on the head and shoulders, like the people's portraits.
          style={{ marginBottom: -size * 0.32, marginLeft: -size * 0.3 }}
          mood={busy ? 'sleepy' : 'joy'}
        />
      ) : (
        <AvatarView
          avatar={host.avatar}
          fallbackKind={host.kind}
          seed={host.id}
          size={size * 1.4}
          style={{ marginBottom: host.kind === 'kid' ? -size * 0.22 : -size * 0.47 }}
          mood={busy ? 'wow' : 'wink'}
          pose={busy ? 'hold' : 'point'}
        />
      )}
    </View>
  );
}

type Host =
  | { pet: true; id: string; name: string; avatar: Avatar | null }
  | { pet: false; id: string; name: string; avatar: Avatar | null; kind: AvatarKind };

/**
 * One member of the family to read the notes out: people and pets take turns,
 * one a day, so it stays the same all day. Without a household it's a Bean dog.
 */
function pickHost(household: Household | undefined, day: string): Host {
  const pets: Host[] = (household?.pets ?? []).map((p) => ({ pet: true, id: p.id, name: firstName(p.name), avatar: p.avatar }));
  const people: Host[] = (household?.members ?? []).map((m) => ({
    pet: false,
    id: m.userId,
    name: firstName(m.name),
    avatar: m.avatar,
    kind: personKind(m.role),
  }));
  const everyone = [...people, ...pets].sort((a, b) => a.id.localeCompare(b.id));
  if (!everyone.length) return { pet: true, id: 'homefarer-nuggets', name: '', avatar: null };
  let hash = 0;
  for (const c of day) hash = (hash * 31 + c.charCodeAt(0)) >>> 0;
  return everyone[hash % everyone.length];
}

function firstName(name: string) {
  return name.trim().split(/\s+/)[0] ?? '';
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.three },
  flex: { flex: 1, minWidth: 0 },
  head: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  mascot: { alignItems: 'center', justifyContent: 'flex-end', overflow: 'hidden' },
  label: { fontSize: 12, lineHeight: 16, letterSpacing: 0.4, textTransform: 'uppercase' },
  quote: { flexDirection: 'row', gap: 2, marginTop: Spacing.one },
  mark: { fontSize: 30, lineHeight: 34, fontWeight: 700, marginTop: -4 },
  quoteText: { flex: 1, fontStyle: 'italic', fontSize: 16, lineHeight: 22 },
  quoteBusy: { marginTop: Spacing.one },
  foot: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, marginTop: Spacing.two },
  more: { borderWidth: 1, borderRadius: 999, paddingHorizontal: Spacing.three, minHeight: 32, justifyContent: 'center' },
  title: { fontSize: 18, lineHeight: 24, fontWeight: 700 },
  scrim: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(0,0,0,0.45)' },
  anchor: { flex: 1, justifyContent: 'flex-end', alignItems: 'center' },
  sheet: {
    width: '100%',
    maxWidth: 520,
    maxHeight: '85%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    borderBottomWidth: 0,
    padding: Spacing.four,
    gap: Spacing.three,
  },
  scroll: { flexGrow: 0 },
  nuggets: { gap: Spacing.two },
  nugget: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, borderRadius: 14, padding: Spacing.two, paddingRight: Spacing.three, minHeight: 52 },
  emoji: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  emojiText: { fontSize: 20, lineHeight: 24 },
  footnote: { fontSize: 12, lineHeight: 16 },
});
