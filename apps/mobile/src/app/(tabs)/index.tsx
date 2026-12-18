import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, router, type Href } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AvatarView, personKind } from '@/components/avatar';
import { FamilyScene } from '@/components/family-scene';
import { EntryPrompt, useCheckedAdd } from '@/components/checked-add';
import { MealProposalCard } from '@/components/meal-proposal-card';
import { RoomDoors } from '@/components/room-doors';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button, Card, Loading } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api, type AssistantTurn, type Household, type ShoppingListSummary } from '@/lib/api';
import { longDay, today, weekStart } from '@/lib/dates';
import {
  keys,
  useChats,
  useIsOnline,
  useList,
  useLists,
  useMe,
  useOpenProposals,
  usePeekCheckin,
} from '@/lib/queries';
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
  const me = useMe();
  const lists = useLists();
  const { width } = useWindowDimensions();
  const wide = width >= WIDE;
  const household = me.data?.households[0];
  const target = mainList(lists.data);

  const needs = useNeeds();
  const showNeeds = Boolean(household) && needs.any;

  if (me.isPending) return <Loading />;

  const header = <Greeting name={me.data?.user.name ?? ''} myId={me.data?.user.id} household={household} wide={wide} />;
  const quickAdd = target ? <QuickAdd list={target} /> : null;
  const setup = household ? null : (
    <Card>
      <ThemedText type="smallBold">Set up your household</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        Create a household to share lists, meals and chats with your family. Your own lists stay private either way.
      </ThemedText>
      <Link href="/household" asChild>
        <Button kind="secondary" title="Set up household" onPress={() => {}} />
      </Link>
    </Card>
  );

  return (
    <ThemedView style={styles.fill}>
      <SafeAreaView style={styles.fill} edges={['top', 'left', 'right']}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={[styles.page, wide && styles.pageWide]}>
            {header}
            {quickAdd}
            {setup}
            {/* On wide screens what needs you sits beside the house, so both show without scrolling. */}
            <View style={[styles.house, wide && styles.houseWide]}>
              {showNeeds ? (
                <View style={wide ? styles.needsWide : null}>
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

function Greeting({ name, myId, household, wide }: { name: string; myId?: string; household?: Household; wide: boolean }) {
  const first = name.split(' ')[0];
  const hello = (
    <View style={styles.greeting}>
      <ThemedText type="small" themeColor="textSecondary">
        {longDay(today())}
      </ThemedText>
      <ThemedText style={styles.hello} accessibilityRole="header">
        {greetingFor(new Date().getHours())}
        {first ? `, ${first}` : ''}
      </ThemedText>
    </View>
  );
  // On its own, just your avatar; with a household, everyone together in a little scene.
  if (!household) {
    return (
      <View style={styles.greetingRow}>
        {hello}
        <MeButton myId={myId} household={household} />
      </View>
    );
  }
  const scene = (
    <FamilyScene
      household={household}
      height={wide ? 124 : 116}
      onPress={() => router.push('/household')}
      style={wide ? styles.sceneWide : null}
    />
  );
  return wide ? (
    <View style={styles.greetingRow}>
      {hello}
      {scene}
    </View>
  ) : (
    <View style={styles.greetingStack}>
      {hello}
      {scene}
    </View>
  );
}

/** Your avatar: the way into the household and your own settings. */
function MeButton({ myId, household }: { myId?: string; household?: Household }) {
  const theme = useTheme();
  const meMember = household?.members.find((m) => m.userId === myId);
  return (
    <Pressable
      onPress={() => router.push('/household')}
      accessibilityRole="button"
      accessibilityLabel="Household and your settings"
      style={[styles.meButton, { backgroundColor: theme.backgroundSelected, borderColor: theme.border }]}>
      <AvatarView avatar={meMember?.avatar} fallbackKind={meMember ? personKind(meMember.role) : 'adult'} seed={myId ?? 'me'} size={44} />
    </Pressable>
  );
}

/**
 * The add box on Home. With AI on, it's a short chat with the assistant, which
 * reads what you mean, fixes typos, spots what's already on the list and can
 * change what it just added ("make that 6"). Unless the household turned it
 * off, it also finds your recipes ("anything with chickpeas?") and links them.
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
    mutationFn: (message: string) => api.askAssistant(list.id, message, turns.slice(-12)),
    onMutate: (message) => setTurns((t) => [...t, { from: 'person', text: message }]),
    onSuccess: (answer) => {
      setTurns((t) => [...t, { from: 'homefarer', text: answer.reply, recipes: answer.recipes }]);
      if (answer.changed) {
        qc.invalidateQueries({ queryKey: keys.list(list.id) });
        qc.invalidateQueries({ queryKey: keys.lists });
      }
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
  const shown = turns.slice(-6);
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
          placeholder={chat ? `Add to ${list.name}, or ask me…` : `Add to ${list.name}…`}
          placeholderTextColor={theme.textSecondary}
          accessibilityLabel={chat ? `Tell the assistant what to add to ${list.name}, or ask about recipes` : `Add an item to ${list.name}`}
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
      {chat && shown.length > 0 ? (
        <View style={styles.quickChat} accessibilityLiveRegion="polite">
          {shown.map((t, i) => (
            <View key={turns.length - shown.length + i} style={[styles.quickTurn, t.from === 'person' && styles.quickTurnMine]}>
              <ThemedText
                type="small"
                themeColor={t.from === 'person' ? 'textSecondary' : 'text'}
                style={[styles.quickBubble, t.from === 'homefarer' && { backgroundColor: theme.backgroundElement }]}>
                {t.text}
              </ThemedText>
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
          ))}
          {ask.isPending ? (
            <ThemedText type="small" themeColor="textSecondary" style={styles.quickBubble}>
              Thinking…
            </ThemedText>
          ) : (
            <Pressable accessibilityRole="button" onPress={() => setTurns([])} hitSlop={8} style={styles.quickClear}>
              <ThemedText type="small" themeColor="textSecondary">
                Clear
              </ThemedText>
            </Pressable>
          )}
        </View>
      ) : null}
      {ask.error ? (
        <ThemedText type="small" themeColor="textSecondary">
          Couldn&apos;t reach the assistant. Try again.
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

/** What's waiting on this person: the week's check-in, if they haven't answered, and meal votes. */
function useNeeds() {
  const me = useMe();
  const checkin = usePeekCheckin(weekStart(today()));
  const proposals = useOpenProposals();
  const chats = useChats();
  const householdChat = chats.data?.find((c) => c.kind === 'household');
  const myId = me.data?.user.id;
  const c = checkin.data;
  const iAnswered = c?.members.some((m) => m.userId === myId && m.answered) ?? false;
  const answered = c?.members.filter((m) => m.answered && m.userId !== myId).map((m) => m.name.split(' ')[0]) ?? [];
  const waiting = (proposals.data ?? []).filter((p) => p.mine || p.myVote === null);
  const showCheckin = !checkin.isPending && !iAnswered;
  return { showCheckin, answered, waiting, householdChat, any: showCheckin || waiting.length > 0 };
}

/** Only what's waiting on this person. Hidden when there's nothing. */
function NeedsYou({ needs }: { needs: ReturnType<typeof useNeeds> }) {
  const theme = useTheme();
  const { showCheckin, answered, waiting, householdChat } = needs;
  if (!needs.any) return null;

  return (
    <View style={[styles.card, { backgroundColor: theme.backgroundSelected }]}>
      <SectionTitle title="Needs you" />
      {showCheckin ? (
        <Link href="/checkin" asChild>
          <Pressable accessibilityRole="link" style={styles.needsRow}>
            <View style={styles.flex}>
              <ThemedText type="smallBold">Weekly check-in</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {answered.length
                  ? `${joinNames(answered)} ${answered.length === 1 ? 'has' : 'have'} answered. What do you need this week?`
                  : 'What do you need this week? Tell the family here.'}
              </ThemedText>
            </View>
            <View style={[styles.pill, { backgroundColor: theme.tint }]}>
              <ThemedText type="smallBold" style={{ color: theme.onTint }}>
                Answer
              </ThemedText>
            </View>
          </Pressable>
        </Link>
      ) : null}
      {householdChat
        ? waiting.map((p) => <MealProposalCard key={p.id} proposal={p} chatId={householdChat.id} />)
        : null}
    </View>
  );
}

function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  flex: { flex: 1, minWidth: 0 },
  scroll: { flexGrow: 1, alignItems: 'center' },
  page: { width: '100%', maxWidth: 640, padding: Spacing.three, gap: Spacing.three },
  pageWide: { maxWidth: 1200, padding: Spacing.four, gap: Spacing.four },
  greetingRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', gap: Spacing.three },
  greeting: { gap: 2 },
  hello: { fontSize: 28, lineHeight: 34, fontWeight: 700, letterSpacing: -0.4 },
  greetingStack: { gap: Spacing.three },
  sceneWide: { width: 480, maxWidth: '55%' },
  meButton: { width: 52, height: 52, borderRadius: 26, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  quickAddWrap: { gap: Spacing.one },
  quickChat: { gap: 4 },
  quickTurn: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.one },
  quickRecipes: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.one, width: '100%' },
  quickRecipe: { borderWidth: 1, borderRadius: 12, paddingHorizontal: Spacing.two, paddingVertical: 4, maxWidth: '100%' },
  quickTurnMine: { justifyContent: 'flex-end' },
  quickBubble: { borderRadius: 12, paddingHorizontal: Spacing.two, paddingVertical: 4, maxWidth: '90%' },
  quickClear: { alignSelf: 'flex-start' },
  quickAdd: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 14, paddingLeft: Spacing.three, paddingRight: 6, minHeight: 52 },
  quickAddInput: { flex: 1, fontSize: 16, minHeight: 44, minWidth: 0 },
  quickAddButton: { minHeight: 40, minWidth: 56, paddingHorizontal: 14, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  card: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.three },
  house: { gap: Spacing.three },
  houseWide: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.four },
  needsWide: { width: '42%' },
  cardGap: { gap: Spacing.two + 2 },
  sectionTitle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  sectionTitleText: { flexDirection: 'row', alignItems: 'baseline', gap: Spacing.two, flexShrink: 1 },
  h2: { fontSize: 18, lineHeight: 24, fontWeight: 700 },
  needsRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  pill: { minHeight: 40, paddingHorizontal: 14, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
