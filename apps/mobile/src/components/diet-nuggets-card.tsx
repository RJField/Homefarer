import { type Avatar, type AvatarKind } from '@homefarer/shared';
import { StyleSheet, View } from 'react-native';

import { AvatarView, personKind } from '@/components/avatar';
import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { type Household } from '@/lib/api';
import { addDays, shortDay, today } from '@/lib/dates';
import { useDietNuggets } from '@/lib/queries';

/**
 * "Food for thought" on Home: three short notes about the next 7 days of
 * meals, read out by one member of the family: a pet sniffs through them, a
 * person strikes a pose and peeks into the pots. Who it is changes once a day.
 * With AI on the notes are written by the AI and cached on the server per
 * plan; without it they're simple facts. Hidden when it can't be loaded.
 */
export function DietNuggetsCard({ household, wide }: { household?: Household; wide: boolean }) {
  const theme = useTheme();
  const from = today();
  const nuggets = useDietNuggets(from);
  const host = pickHost(household, from);
  // The last day named, so it's plain the notes start today and can run into next week.
  const span = `the next 7 days, to ${shortDay(addDays(from, 6))}`;
  const data = nuggets.data;
  if (!data && !nuggets.isPending) return null;

  const busy = nuggets.isPending;
  const empty = data && !data.nuggets.length;
  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <View style={[styles.mascot, { backgroundColor: `${theme.accent}55` }]}>
          {host.pet ? (
            <AvatarView avatar={host.avatar} fallbackKind="dog" seed={host.id} size={56} mood={busy ? 'sleepy' : 'joy'} />
          ) : (
            <AvatarView
              avatar={host.avatar}
              fallbackKind={host.kind}
              seed={host.id}
              size={88}
              // Zoomed in on the upper body, so the pose reads at this size.
              style={{ marginBottom: host.kind === 'kid' ? -14 : -30 }}
              mood={busy ? 'wow' : 'wink'}
              pose={busy ? 'hold' : 'point'}
            />
          )}
        </View>
        <View style={styles.flex}>
          <ThemedText style={styles.title} accessibilityRole="header">
            Food for thought
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {host.pet
              ? busy
                ? 'Sniffing through the menu…'
                : `${host.name ? `${host.name} sniffed` : 'Sniffed'} through ${span}`
              : busy
                ? 'Lifting the lids…'
                : `${host.name} peeked into the pots for ${span}`}
          </ThemedText>
        </View>
      </View>

      {empty ? (
        <ThemedText type="small" themeColor="textSecondary">
          Nothing planned for the next 7 days yet. Plan a few meals and there&apos;ll be something to{' '}
          {host.pet ? 'sniff out' : 'taste'}.
        </ThemedText>
      ) : (
        <View style={[styles.nuggets, wide && styles.nuggetsWide]} accessibilityLiveRegion="polite">
          {(data?.nuggets ?? PLACEHOLDER).map((n, i) => (
            <View
              key={`${i}-${n.text}`}
              style={[styles.nugget, wide && styles.nuggetWide, { backgroundColor: theme.backgroundSelected, opacity: data ? 1 : 0.5 }]}>
              <View style={[styles.emoji, { backgroundColor: theme.backgroundElement }]}>
                <ThemedText style={styles.emojiText} importantForAccessibility="no">
                  {n.emoji}
                </ThemedText>
              </View>
              <ThemedText type="small" style={styles.flex}>
                {n.text}
              </ThemedText>
            </View>
          ))}
        </View>
      )}

      {data?.nuggets.length ? (
        <ThemedText type="small" themeColor="textSecondary" style={styles.footnote}>
          {data.source === 'ai'
            ? 'Written by AI from your planned meals and recipes. Just for fun, not health advice.'
            : 'Simple facts from your planned meals and recipes.'}
        </ThemedText>
      ) : null}
    </Card>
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

const PLACEHOLDER = [
  { emoji: '🥕', text: ' ' },
  { emoji: '🫘', text: '  ' },
  { emoji: '🍝', text: '   ' },
];

const styles = StyleSheet.create({
  card: { gap: Spacing.three },
  flex: { flex: 1, minWidth: 0 },
  head: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  mascot: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'flex-end', overflow: 'hidden' },
  title: { fontSize: 18, lineHeight: 24, fontWeight: 700 },
  nuggets: { gap: Spacing.two },
  nuggetsWide: { flexDirection: 'row' },
  nugget: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, borderRadius: 14, padding: Spacing.two, paddingRight: Spacing.three, minHeight: 52 },
  nuggetWide: { flex: 1, alignItems: 'flex-start' },
  emoji: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  emojiText: { fontSize: 20, lineHeight: 24 },
  footnote: { fontSize: 12, lineHeight: 16 },
});
