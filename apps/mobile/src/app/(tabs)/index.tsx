import { homeSceneFor } from '@homefarer/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, Redirect, router, type Href } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { localDay } from '@/components/family-scene';
import { RoomBackdrop, SceneFade, useSceneHeight, useWall } from '@/components/room-backdrop';
import { SCENE_ASPECT } from '@/components/room-header';
import { RoomScene } from '@/components/room-scene';
import { EntryPrompt, useCheckedAdd } from '@/components/checked-add';
import { useDockSpace } from '@/components/dock-space';
import { NeedsYou, useNeeds } from '@/components/needs-you';
import { RoomDoors } from '@/components/room-doors';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Loading } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useNow } from '@/hooks/use-now';
import { useTheme } from '@/hooks/use-theme';
import { useAppearance } from '@/lib/appearance';
import { api, ApiError, type AssistantTurn, type ShoppingListSummary } from '@/lib/api';
import { longDay, toDay } from '@/lib/dates';
import { keys, useIsOnline, useList, useLists, useMe } from '@/lib/queries';
import { RequireSession } from '@/lib/session';

/** Wide enough for two columns: tablets and the web. */
const WIDE = 900;

export default function HomeScreen() {
  return (
    <RequireSession>
      <Home />
    </RequireSession>
  );
}

/**
 * Home is the house: each person's greeting, the quick add, what needs them now, and a door into each room with a
 * line on what's going on there. The details live in the rooms. Built from the same data as the rooms, so it
 * works offline from the cache too.
 */
function Home() {
  // Home stays open in its tab: this moves the day, the greeting and everything below on at midnight.
  const now = useNow();
  const me = useMe();
  const lists = useLists();
  const { width } = useWindowDimensions();
  const wide = width >= WIDE;
  const theme = useTheme();
  const dock = useDockSpace();
  const household = me.data?.households[0];
  // The living room, or, when the person mixes the scenes up, somewhere else in or out of the house on some days.
  const { roomStyle } = useAppearance();
  const spot = homeSceneFor(roomStyle, localDay(now), household?.id ?? me.data?.user.id ?? 'house');
  const wall = useWall(spot);
  const sceneHeight = useSceneHeight(SCENE_ASPECT);
  const target = mainList(lists.data);

  const needs = useNeeds();
  // With a household, always: it holds the way into the chats, even when nothing else needs you.
  const showNeeds = Boolean(household);

  if (me.isPending) return <Loading />;
  // Someone new, or no longer in a household: the welcome flow sets one up or joins one.
  if (me.data && !household) return <Redirect href="/welcome" />;

  const header = <Greeting now={now} name={me.data?.user.name ?? ''} />;
  const quickAdd = target ? <QuickAdd list={target} /> : null;
  return (
    // Home is the living room (or the day's place): its scene runs edge to edge from the top, everyone on the sofa, and fades into its
    // wall, which carries on behind the greeting and the chat before fading into the page. Under the status bar,
    // the scene's own wall colour, so the scene runs to the top of the screen.
    <ThemedView style={[styles.fill, { backgroundColor: wall.top }]}>
      <SafeAreaView style={styles.fill} edges={['top', 'left', 'right']}>
        <ScrollView style={{ backgroundColor: theme.background }} contentContainerStyle={[styles.scroll, { paddingBottom: dock }]} keyboardShouldPersistTaps="handled">
          <RoomBackdrop room={spot} from={sceneHeight} />
          <View style={[styles.scene, { height: sceneHeight }]}>
            <RoomScene room={spot} style={StyleSheet.absoluteFill} />
            <SceneFade room={spot} />
          </View>
          <View style={[styles.page, wide && styles.pageWide]}>
            {header}
            {quickAdd}
            {/* On wide screens what needs you sits beside the house, so both show without scrolling; both titles sit above
                their boxes, level with each other. */}
            <View style={[styles.house, wide && styles.houseWide]}>
              {showNeeds ? (
                <View style={[styles.cardGap, wide && styles.needsWide]}>
                  <SectionTitle title="Check in" />
                  <NeedsYou needs={needs} />
                </View>
              ) : null}
              <View style={[styles.cardGap, wide && styles.flex]}>
                <SectionTitle title="The house" />
                <RoomDoors columns={wide && !showNeeds ? 4 : 2} />
              </View>
            </View>
          </View>
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

/** The list quick add and "I'm going shopping" use: the household's main list, else the person's own. */
function mainList(lists: ShoppingListSummary[] | undefined): ShoppingListSummary | undefined {
  if (!lists?.length) return undefined;
  const byRecent = [...lists].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return (
    byRecent.find((l) => l.kind === 'household' && l.visibility === 'household') ??
    byRecent.find((l) => l.visibility !== 'private') ??
    byRecent[0]
  );
}

function greetingFor(hour: number) {
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

function Greeting({ now, name }: { now: Date; name: string }) {
  const first = name.split(' ')[0];
  return (
    <View style={styles.greeting}>
      <ThemedText type="small" themeColor="textSecondary">
        {longDay(toDay(now))}
      </ThemedText>
      <ThemedText style={styles.hello} accessibilityRole="header">
        {greetingFor(now.getHours())}
        {first ? `, ${first}` : ''}
      </ThemedText>
    </View>
  );
}

/**
 * The add box on Home. With AI on, it's a short chat with the assistant, which
 * reads what you mean, fixes typos, spots what's already on the list and can
 * change what it just added ("make that 6"). Unless the household turned it
 * off, it also finds your recipes ("anything with chickpeas?") and links them,
 * and it looks after chores: sets them up, changes them and ticks them off
 * ("water the tree every Monday, for me"), with the Chores tab's rules.
 * Without AI, or offline, it adds straight away after a quick spelling and
 * duplicate check.
 */
function QuickAdd({ list }: { list: ShoppingListSummary }) {
  const theme = useTheme();
  const me = useMe();
  const online = useIsOnline();
  const items = useList(list.id);
  const check = useCheckedAdd(list.id, items.data?.items);
  const qc = useQueryClient();
  const [text, setText] = useState('');
  const [added, setAdded] = useState<string | null>(null);
  const [turns, setTurns] = useState<AssistantTurn[]>([]);
  const chat = !!me.data?.ai && online;
  const ask = useMutation({
    mutationFn: (message: string) => api.askAssistant(list.id, message, turns.slice(-12), toDay(new Date())),
    onMutate: (message) => setTurns((t) => [...t, { from: 'person', text: message }]),
    onSuccess: (answer) => {
      setTurns((t) => [...t, { from: 'homefarer', text: answer.reply, recipes: answer.recipes }]);
      if (answer.changed) {
        qc.invalidateQueries({ queryKey: keys.list(list.id) });
        qc.invalidateQueries({ queryKey: keys.lists });
      }
      if (answer.choresChanged) qc.invalidateQueries({ queryKey: keys.chores });
    },
    // Not lost: put back in the box to send again.
    onError: (_e, message) => {
      setTurns((t) => t.slice(0, -1));
      setText((now) => now || message);
    },
  });

  const submit = () => {
    const entry = text.trim();
    if (!entry || ask.isPending) return;
    setText('');
    setAdded(null);
    if (chat) ask.mutate(entry);
    else setAdded(check.submit(entry));
  };
  return (
    <View style={styles.quickAddWrap}>
      <View style={[styles.quickAdd, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
        <TextInput
          value={text}
          onChangeText={(t) => {
            setText(t);
            setAdded(null);
            if (check.prompt) check.dismiss();
          }}
          onSubmitEditing={submit}
          placeholder={chat ? 'How can I help?' : `Add to ${list.name}…`}
          placeholderTextColor={theme.textSecondary}
          accessibilityLabel={chat ? `Tell the assistant what to add to ${list.name}, ask about recipes, or set up a chore` : `Add an item to ${list.name}`}
          returnKeyType={chat ? 'send' : 'done'}
          style={[styles.quickAddInput, { color: theme.text }]}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={chat ? 'Send' : 'Add'}
          onPress={submit}
          disabled={!text.trim() || ask.isPending}
          style={[styles.quickAddButton, { backgroundColor: theme.tint, opacity: text.trim() && !ask.isPending ? 1 : 0.5 }]}>
          <ThemedText type="smallBold" style={{ color: theme.onTint }}>
            {chat ? 'Send' : 'Add'}
          </ThemedText>
        </Pressable>
      </View>
      {chat && turns.length > 0 ? (
        <Conversation turns={turns} thinking={ask.isPending} onClear={() => setTurns([])} />
      ) : null}
      {ask.error ? (
        <ThemedText type="small" themeColor="textSecondary">
          {ask.error instanceof ApiError ? ask.error.message : "Couldn't reach the assistant. Try again."}
        </ThemedText>
      ) : null}
      <EntryPrompt check={check} onAdded={setAdded} />
      {added ? (
        <ThemedText type="small" themeColor="textSecondary" accessibilityLiveRegion="polite">
          Added {added} to {list.name}.
        </ThemedText>
      ) : null}
    </View>
  );
}

/** How many earlier turns the conversation keeps to look back on; the assistant itself sees the last 12. */
const KEPT_TURNS = 30;

/**
 * The chat under the greeting, on the living room's wall. Folded, it shows only the latest exchange: what you said,
 * quietly, and the house's answer in a speech bubble pointing up at the family. Everything before it is one tap away
 * on a full-width row that opens the earlier messages in place, above the latest, and folds them again.
 */
function Conversation({ turns, thinking, onClear }: { turns: AssistantTurn[]; thinking: boolean; onClear: () => void }) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const kept = turns.slice(-KEPT_TURNS);
  // The latest exchange starts at your last message (or at the house's last reply, if it spoke on its own).
  let latestFrom = kept.length - 1;
  while (latestFrom > 0 && kept[latestFrom]!.from !== 'person') latestFrom--;
  const earlier = kept.slice(0, latestFrom);
  const latest = kept.slice(latestFrom);
  const shown = open ? kept : latest;
  // The bubble that points up: the first of the house's replies on show, so the speech comes from the family.
  const tailAt = shown.findIndex((t) => t.from === 'homefarer');
  const bubble = { backgroundColor: theme.backgroundElement, borderColor: theme.border };

  return (
    <View style={styles.chat} accessibilityLiveRegion="polite">
      <View style={styles.chatBar}>
        {earlier.length > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: open }}
            accessibilityLabel={open ? 'Hide earlier messages' : `Show ${earlier.length} earlier ${earlier.length === 1 ? 'message' : 'messages'}`}
            onPress={() => setOpen((o) => !o)}
            hitSlop={{ top: 6, bottom: 6 }}
            style={({ pressed }) => [styles.chatToggle, pressed && styles.pressed]}>
            <ThemedText type="smallBold" themeColor="tint">
              {open ? 'Hide earlier messages' : `Show ${earlier.length} earlier ${earlier.length === 1 ? 'message' : 'messages'}`}
            </ThemedText>
            <ThemedText type="smallBold" themeColor="tint" style={open ? styles.chevronUp : null}>
              ⌄
            </ThemedText>
          </Pressable>
        ) : (
          <View style={styles.flex} />
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Clear the conversation"
          onPress={() => {
            setOpen(false);
            onClear();
          }}
          hitSlop={{ top: 6, bottom: 6 }}
          style={({ pressed }) => [styles.chatClear, pressed && styles.pressed]}>
          <ThemedText type="small" themeColor="textSecondary">
            Clear
          </ThemedText>
        </Pressable>
      </View>
      {shown.map((t, i) =>
        t.from === 'person' ? (
          <ThemedText key={kept.length - shown.length + i} type="small" themeColor="textSecondary" style={styles.chatMine}>
            {t.text}
          </ThemedText>
        ) : (
          <View key={kept.length - shown.length + i} style={styles.chatBubbleRow}>
            <View style={[styles.chatBubble, bubble]}>
              {i === tailAt ? <View style={[styles.chatTail, bubble]} /> : null}
              <ThemedText type="small">{t.text}</ThemedText>
              {t.recipes?.length ? (
                <View style={styles.quickRecipes}>
                  {t.recipes.map((r) => (
                    <Pressable
                      key={r.id}
                      onPress={() => router.push({ pathname: '/recipes/[id]', params: { id: r.id } })}
                      accessibilityRole="link"
                      accessibilityLabel={`Open recipe ${r.title}`}
                      style={[styles.quickRecipe, { borderColor: theme.border }]}>
                      <ThemedText type="smallBold" themeColor="tint" numberOfLines={1}>
                        {r.title}
                      </ThemedText>
                    </Pressable>
                  ))}
                </View>
              ) : null}
            </View>
          </View>
        ),
      )}
      {thinking ? (
        <View style={styles.chatBubbleRow}>
          <View style={[styles.chatBubble, bubble]}>
            {tailAt < 0 ? <View style={[styles.chatTail, bubble]} /> : null}
            <ThemedText type="small" themeColor="textSecondary">
              Thinking…
            </ThemedText>
          </View>
        </View>
      ) : null}
    </View>
  );
}

function SectionTitle({ title, extra, link, linkLabel }: { title: string; extra?: ReactNode; link?: Href; linkLabel?: string }) {
  return (
    <View style={styles.sectionTitle}>
      <View style={styles.sectionTitleText}>
        <ThemedText style={styles.h2} accessibilityRole="header">
          {title}
        </ThemedText>
        {extra}
      </View>
      {link && linkLabel ? (
        <Link href={link} asChild>
          <Pressable accessibilityRole="link" hitSlop={10}>
            <ThemedText type="smallBold" themeColor="tint">
              {linkLabel}
            </ThemedText>
          </Pressable>
        </Link>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  flex: { flex: 1, minWidth: 0 },
  scroll: { flexGrow: 1, alignItems: 'center' },
  page: { width: '100%', maxWidth: 640, padding: Spacing.three, gap: Spacing.three },
  pageWide: { maxWidth: 1200, padding: Spacing.four, gap: Spacing.four },
  greeting: { gap: 2 },
  hello: { fontSize: 28, lineHeight: 34, fontWeight: 700, letterSpacing: -0.4 },
  scene: { width: '100%', overflow: 'hidden' },
  quickAddWrap: { gap: Spacing.one },
  quickRecipes: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.one },
  quickRecipe: { borderWidth: 1, borderRadius: 12, paddingHorizontal: Spacing.two, paddingVertical: 4, maxWidth: '100%', flexShrink: 1 },
  chat: { gap: Spacing.two },
  chatBar: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  chatToggle: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 },
  chatClear: { minHeight: 44, justifyContent: 'center', paddingLeft: Spacing.two },
  chevronUp: { transform: [{ rotate: '180deg' }] },
  chatMine: { alignSelf: 'flex-end', textAlign: 'right', maxWidth: '85%', paddingHorizontal: Spacing.one },
  // The bubble hugs short answers but never grows past the column (or 560 on wide screens). Its cap is a percentage of a
  // row with a definite width: a fixed 560 alone let long recipe names push the bubble past the edge of a phone screen.
  chatBubbleRow: { width: '100%', maxWidth: 560, alignItems: 'flex-start' },
  chatBubble: { maxWidth: '100%', borderWidth: 1, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10, gap: Spacing.two },
  // A small square turned on its corner, its top half showing above the bubble with the bubble's own border.
  chatTail: { position: 'absolute', top: -7, left: 28, width: 12, height: 12, borderTopWidth: 1, borderLeftWidth: 1, borderRightWidth: 0, borderBottomWidth: 0, transform: [{ rotate: '45deg' }] },
  pressed: { opacity: 0.6 },
  quickAdd: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 14, paddingLeft: Spacing.three, paddingRight: 6, minHeight: 52 },
  quickAddInput: { flex: 1, fontSize: 16, minHeight: 44, minWidth: 0 },
  quickAddButton: { minHeight: 40, minWidth: 56, paddingHorizontal: 14, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  house: { gap: Spacing.three },
  houseWide: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.four },
  needsWide: { width: '42%' },
  cardGap: { gap: Spacing.two + 2 },
  sectionTitle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  sectionTitleText: { flexDirection: 'row', alignItems: 'baseline', gap: Spacing.two, flexShrink: 1 },
  h2: { fontSize: 18, lineHeight: 24, fontWeight: 700 },
});
