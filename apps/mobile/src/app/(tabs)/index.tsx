import { MEAL_SLOTS, plansDay, plansMeal, type MealSlot } from '@homefarer/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, router, type Href } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AvatarView, personKind } from '@/components/avatar';
import { ChoreRow } from '@/components/chore-row';
import { FamilyScene } from '@/components/family-scene';
import { EntryPrompt, useCheckedAdd } from '@/components/checked-add';
import { DietNuggetsCard } from '@/components/diet-nuggets-card';
import { MealProposalCard } from '@/components/meal-proposal-card';
import { ShoppingCard } from '@/components/shopping-card';
import { UseSoonCard } from '@/components/use-soon-card';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button, Card, ErrorText, Loading } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { ConflictNotes } from '@/components/dietary';
import { api, type AssistantTurn, type Household, type Meal, type ShoppingList, type ShoppingListSummary } from '@/lib/api';
import { addDays, eventTimeLabel, fromDay, longDay, shortDay, SLOT_LABEL, toDay, today, weekDays, weekStart } from '@/lib/dates';
import {
  keys,
  useChats,
  useChoreDays,
  useIsOnline,
  useList,
  useEvents,
  useLists,
  useMe,
  useMealPlan,
  useMealTimes,
  useOpenProposals,
  usePeekCheckin,
  useRecipes,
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
 * Each person's start page: what needs them, their chores, the next meal, chats, open
 * lists, notes on the coming week's food, the week's meals at a glance and
 * what's coming up. Built from the
 * same data as the other tabs, so it works offline from the cache too.
 */
function Home() {
  const me = useMe();
  const lists = useLists();
  const { width } = useWindowDimensions();
  const wide = width >= WIDE;
  const household = me.data?.households[0];
  const target = mainList(lists.data);

  if (me.isPending) return <Loading />;

  const header = <Greeting name={me.data?.user.name ?? ''} myId={me.data?.user.id} household={household} wide={wide} />;
  const quickAdd = target ? <QuickAdd list={target} /> : null;
  const needs = household ? <NeedsYou /> : null;
  const chores = household ? <MyChores household={household} myId={me.data!.user.id} /> : null;
  const next = <NextMeal />;
  const useSoon = household ? <UseSoonCard /> : null;
  const chats = household ? <ChatsCard /> : null;
  const listsCard = <ListsCard lists={lists.data} error={lists.error} householdName={household?.name} />;
  const nuggets = <DietNuggetsCard household={household} wide={wide} />;
  const week = <WeekCard />;
  const coming = <ComingUp />;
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
            {wide ? (
              <>
                {nuggets}
                {week}
                <View style={styles.columns}>
                  <View style={styles.column}>
                    {needs}
                    {chores}
                    {next}
                    {useSoon}
                    {coming}
                  </View>
                  <View style={styles.column}>
                    {chats}
                    {listsCard}
                  </View>
                </View>
              </>
            ) : (
              <>
                {needs}
                {chores}
                {next}
                {useSoon}
                {chats}
                {listsCard}
                {nuggets}
                {week}
                {coming}
              </>
            )}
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
 * change what it just added ("make that 6"). Without AI, or offline, it adds
 * straight away after a quick spelling and duplicate check.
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
      setTurns((t) => [...t, { from: 'homefarer', text: answer.reply }]);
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
          accessibilityLabel={chat ? `Tell the assistant what to add to ${list.name}` : `Add an item to ${list.name}`}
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

function Badge({ count }: { count: number }) {
  const theme = useTheme();
  return (
    <View style={[styles.badge, { backgroundColor: theme.accent }]}>
      <ThemedText type="smallBold" style={{ color: theme.onAccent, fontSize: 12, lineHeight: 16 }}>
        {count}
      </ThemedText>
    </View>
  );
}

/** Only what's waiting on this person: the week's check-in and meal votes. Hidden when there's nothing. */
function NeedsYou() {
  const theme = useTheme();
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
  if (!showCheckin && !waiting.length) return null;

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

/** The person's chores for today, and any from the last few days still not done. Hidden when there are none. */
function MyChores({ household, myId }: { household: Household; myId: string }) {
  const now = today();
  const days = useChoreDays(addDays(now, -3), now);
  const mine = (days.data ?? []).filter((d) => d.assigneeId === myId && (d.day === now || d.status === 'open' || d.status === 'started'));
  if (mine.length === 0) return null;
  const left = mine.filter((d) => d.status !== 'done' && d.status !== 'skipped').length;
  return (
    <View style={styles.cardGap}>
      <SectionTitle title="Your chores" extra={left ? <Badge count={left} /> : null} link="/chores" linkLabel="All chores" />
      {mine.map((d) => (
        <ChoreRow key={`${d.choreId}/${d.day}`} item={d} household={household} showDay={d.day !== now} />
      ))}
    </View>
  );
}

function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

/** The meal that's next today: breakfast in the morning, lunch around midday, dinner after. */
function nextSlot(hour: number): MealSlot {
  if (hour < 10) return 'breakfast';
  if (hour < 14) return 'lunch';
  return 'dinner';
}

const NEXT_LABEL: Record<MealSlot, string> = { breakfast: 'Breakfast today', lunch: 'Lunch today', dinner: 'Dinner tonight' };

function NextMeal() {
  const theme = useTheme();
  const day = today();
  const slot = nextSlot(new Date().getHours());
  const plan = useMealPlan(weekStart(day), addDays(weekStart(day), 6));
  const recipes = useRecipes();
  const meals = (plan.data ?? []).filter((m) => m.day === day && m.slot === slot);
  const meal = meals[0];
  const recipe = meal?.recipeId ? recipes.data?.find((r) => r.id === meal.recipeId) : undefined;
  const minutes = (recipe?.prepMinutes ?? 0) + (recipe?.cookMinutes ?? 0);

  return (
    <Card style={styles.cardGap}>
      <ThemedText type="small" themeColor="textSecondary" style={styles.eyebrow}>
        {NEXT_LABEL[slot]}
      </ThemedText>
      {plan.isPending ? (
        <Loading />
      ) : meal ? (
        <>
          <ThemedText style={styles.mealTitle}>
            {meals.map((m) => m.title).join(' & ')}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {[minutes ? `${minutes} min` : null, `serves ${meal.servings}`].filter(Boolean).join(' · ')}
            {' · '}
            <ShoppingState meal={meal} />
          </ThemedText>
          <ConflictNotes conflicts={meals.flatMap((m) => m.conflicts ?? [])} />
          <View style={styles.buttons}>
            {meal.recipeId ? (
              <Link href={{ pathname: '/recipes/[id]', params: { id: meal.recipeId } }} asChild>
                <Button title="Open recipe" onPress={() => {}} />
              </Link>
            ) : null}
            <Link href="/plan" asChild>
              <Button kind="secondary" title="Week plan" onPress={() => {}} style={{ backgroundColor: theme.backgroundSelected }} />
            </Link>
          </View>
        </>
      ) : (
        <>
          <ThemedText style={styles.mealTitle}>Nothing planned yet</ThemedText>
          <Button
            kind="secondary"
            title="Plan it"
            onPress={() => router.push({ pathname: '/plan/add', params: { day, slot } })}
            style={{ ...styles.alignStart, backgroundColor: theme.backgroundSelected }}
          />
        </>
      )}
    </Card>
  );
}

/**
 * "Shopping done" once every line the meal put on a list is ticked off,
 * "Shopping not done" while some are open. Lines merged with others count too.
 */
function ShoppingState({ meal }: { meal: Meal }) {
  const list = useQuery({
    queryKey: keys.list(meal.listId ?? ''),
    queryFn: () => api.list(meal.listId!),
    enabled: Boolean(meal.listId),
  });
  if (!meal.listedAt || !meal.listId) return <>not on a list yet</>;
  if (!list.data) return null;
  const open = openLinesFor(list.data, meal);
  return <>{open ? `shopping not done (${open} to get)` : 'shopping done'}</>;
}

function openLinesFor(list: ShoppingList, meal: Meal): number {
  return list.items.filter(
    (i) => !i.checked && i.sources?.some((s) => s.source === 'meal_plan' && s.day === meal.day && s.slot === meal.slot),
  ).length;
}

function ChatsCard() {
  const chats = useChats();
  const theme = useTheme();
  const recent = [...(chats.data ?? [])].sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt)).slice(0, 3);
  const unread = (chats.data ?? []).reduce((n, c) => n + c.unread, 0);
  return (
    <Card style={styles.cardGap}>
      <SectionTitle
        title="Chats"
        extra={
          unread ? (
            <ThemedText type="smallBold" style={{ color: theme.secondary }}>
              {unread} new
            </ThemedText>
          ) : null
        }
        link="/chats"
        linkLabel="All chats"
      />
      <ErrorText error={chats.error} />
      {recent.map((c) => (
        <Link key={c.id} href={{ pathname: '/chats/[id]', params: { id: c.id } }} asChild>
          <Pressable accessibilityRole="link" style={StyleSheet.flatten([styles.row, { borderTopColor: theme.border }])}>
            <View style={styles.flex}>
              <View style={styles.rowTop}>
                <ThemedText type="smallBold" numberOfLines={1} style={styles.flex}>
                  {c.title}
                </ThemedText>
                {c.lastMessage ? (
                  <ThemedText type="small" themeColor="textSecondary">
                    {timeLabel(c.lastMessage.createdAt)}
                  </ThemedText>
                ) : null}
              </View>
              <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                {c.lastMessage
                  ? `${c.lastMessage.authorName ? `${c.lastMessage.authorName}: ` : ''}${c.lastMessage.body || (c.lastMessage.hasAttachment ? 'Shared something' : '')}`
                  : 'No messages yet'}
              </ThemedText>
            </View>
            {c.unread > 0 ? <Badge count={c.unread} /> : null}
          </Pressable>
        </Link>
      ))}
      {chats.isSuccess && !recent.length ? (
        <ThemedText type="small" themeColor="textSecondary">
          No chats yet.
        </ThemedText>
      ) : null}
    </Card>
  );
}

/** "18:42" today, "Tue" this week, else "12 Dec". */
function timeLabel(iso: string): string {
  const d = new Date(iso);
  const day = today();
  const msgDay = toDay(d);
  if (msgDay === day) return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  if (msgDay > addDays(day, -7)) return d.toLocaleDateString(undefined, { weekday: 'short' });
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

/** Lists with something left to get: shared ones first, then the person's own. */
function ListsCard({
  lists,
  error,
  householdName,
}: {
  lists: ShoppingListSummary[] | undefined;
  error: unknown;
  householdName?: string;
}) {
  const theme = useTheme();
  const open = (lists ?? []).filter((l) => l.openItems > 0).sort((a, b) => b.openItems - a.openItems);
  const shared = open.filter((l) => l.visibility !== 'private');
  const mine = open.filter((l) => l.visibility === 'private');
  return (
    <Card style={styles.cardGap}>
      <SectionTitle title="Open lists" link="/lists" linkLabel="All lists" />
      {lists ? null : <ErrorText error={error} />}
      {shared.length ? (
        <>
          <ThemedText type="small" themeColor="textSecondary" style={styles.eyebrow}>
            {householdName ? `Shared with ${householdName}` : 'Shared'}
          </ThemedText>
          {shared.map((l) => (
            <ListRow key={l.id} list={l} />
          ))}
        </>
      ) : null}
      {mine.length ? (
        <>
          <ThemedText type="small" themeColor="textSecondary" style={styles.eyebrow}>
            Only you
          </ThemedText>
          <View style={styles.privateLists}>
            {mine.map((l) => (
              <Link key={l.id} href={{ pathname: '/lists/[id]', params: { id: l.id } }} asChild>
                <Pressable accessibilityRole="link" style={StyleSheet.flatten([styles.privateList, { borderColor: theme.border }])}>
                  <ThemedText type="small" numberOfLines={1} style={styles.flex}>
                    {l.name}
                  </ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    {l.openItems}
                  </ThemedText>
                </Pressable>
              </Link>
            ))}
          </View>
        </>
      ) : null}
      {lists && !open.length ? (
        <ThemedText type="small" themeColor="textSecondary">
          Nothing left to get. Nice.
        </ThemedText>
      ) : null}
      {householdName ? <ShoppingCard /> : null}
    </Card>
  );
}

function ListRow({ list }: { list: ShoppingListSummary }) {
  const theme = useTheme();
  return (
    <Link href={{ pathname: '/lists/[id]', params: { id: list.id } }} asChild>
      <Pressable accessibilityRole="link" style={StyleSheet.flatten([styles.listRow, { borderColor: theme.border }])}>
        <ThemedText type="smallBold" numberOfLines={1} style={styles.flex}>
          {list.name}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {list.openItems} to get
        </ThemedText>
      </Pressable>
    </Link>
  );
}

const SLOT_SHORT: Record<MealSlot, string> = { breakfast: 'B', lunch: 'L', dinner: 'D' };

/**
 * The week's meals at a glance: which are planned and which are still open.
 * Only the days and meals the household plans, plus any meal planned outside
 * them anyway; only the ones it plans count towards the total.
 */
function WeekCard() {
  const theme = useTheme();
  const start = weekStart(today());
  const end = addDays(start, 6);
  const plan = useMealPlan(start, end);
  const times = useMealTimes();
  const { width } = useWindowDimensions();
  const named = width >= WIDE;
  const meals = plan.data ?? [];
  const at = (day: string, slot: MealSlot) => meals.filter((m) => m.day === day && m.slot === slot);
  const days = weekDays(start).filter((d) => plansDay(times, d) || meals.some((m) => m.day === d));
  const slots = MEAL_SLOTS.filter((s) => times.slots.includes(s) || meals.some((m) => m.slot === s));
  const planned = days.flatMap((d) => slots.filter((s) => plansMeal(times, d, s)).map((s) => [d, s] as const));
  const filled = planned.filter(([d, s]) => at(d, s).length).length;
  const total = planned.length;

  return (
    <Card style={styles.cardGap}>
      <SectionTitle title="This week's meals" link="/plan" linkLabel="Open plan" />
      <View style={styles.countRow}>
        <ThemedText style={styles.count}>{filled}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          of {total} meals planned
        </ThemedText>
      </View>
      <ErrorText error={plan.error} />
      <View style={styles.grid} accessibilityLabel={`${filled} of ${total} meals planned this week`}>
        <View style={styles.gridRow}>
          <View style={named ? styles.gridLabelWide : styles.gridLabel} />
          {days.map((d) => (
            <ThemedText
              key={d}
              type="small"
              style={[styles.gridHead, { color: d === today() ? theme.tint : theme.textSecondary, fontWeight: d === today() ? 700 : 500 }]}>
              {named ? shortDay(d) : fromDay(d).toLocaleDateString(undefined, { weekday: 'narrow' })}
            </ThemedText>
          ))}
        </View>
        {slots.map((slot) => (
          <View key={slot} style={styles.gridRow}>
            <ThemedText type="small" themeColor="textSecondary" style={named ? styles.gridLabelWide : styles.gridLabel}>
              {named ? SLOT_LABEL[slot] : SLOT_SHORT[slot]}
            </ThemedText>
            {days.map((d) => {
              const here = at(d, slot);
              // A meal the household doesn't plan, shown only because another is planned on that day or meal.
              if (!here.length && !plansMeal(times, d, slot)) return <View key={d} style={[styles.cell, named && styles.cellWide]} />;
              // Past open slots stay empty: meals are planned from today on.
              const gone = !here.length && d < today();
              return (
                <Pressable
                  key={d}
                  accessibilityRole="button"
                  accessibilityLabel={`${shortDay(d)} ${SLOT_LABEL[slot]}: ${here.length ? here.map((m) => m.title).join(', ') : gone ? 'nothing planned' : 'open, add a meal'}`}
                  disabled={gone}
                  // A planned meal opens; an open slot goes straight to adding one.
                  onPress={() =>
                    here[0]
                      ? router.push({ pathname: '/plan/meal', params: { id: here[0].id, day: d } })
                      : router.push({ pathname: '/plan/add', params: { day: d, slot } })
                  }
                  style={[
                    styles.cell,
                    named && styles.cellWide,
                    here.length
                      ? { backgroundColor: named ? theme.backgroundSelected : theme.tint }
                      : { borderColor: theme.textSecondary, borderWidth: 1, borderStyle: 'dashed' },
                    gone && styles.cellGone,
                  ]}>
                  {named && here.length ? (
                    <ThemedText type="small" numberOfLines={2}>
                      {here.map((m) => m.title).join(', ')}
                    </ThemedText>
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>
    </Card>
  );
}

/** The next few family events, from today on. */
function ComingUp() {
  const theme = useTheme();
  const from = today();
  const events = useEvents(from, addDays(from, 7));
  const upcoming = [...(events.data ?? [])]
    .sort((a, b) => (a.day + (a.startTime ?? '')).localeCompare(b.day + (b.startTime ?? '')))
    .slice(0, 4);
  return (
    <Card style={styles.cardGap}>
      <SectionTitle title="Coming up" link="/plan" linkLabel="Calendar" />
      <ErrorText error={events.error} />
      {upcoming.map((e) => (
        <Pressable
          key={e.id}
          accessibilityRole="link"
          onPress={() => router.push({ pathname: '/events/edit', params: { id: e.id } })}
          style={[styles.row, { borderTopColor: theme.border }]}>
          <View style={styles.when}>
            <ThemedText type="small" themeColor="textSecondary">
              {shortDay(e.day < from ? from : e.day)}
            </ThemedText>
            <ThemedText type="smallBold">{e.startTime ?? 'All day'}</ThemedText>
          </View>
          <View style={styles.flex}>
            <ThemedText type="smallBold" numberOfLines={1}>
              {e.title}
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
              {[e.endTime || (e.endDay && e.endDay !== e.day) ? eventTimeLabel(e) : null, e.location].filter(Boolean).join(' · ') ||
                (e.startTime ? 'Family calendar' : 'All day')}
            </ThemedText>
          </View>
        </Pressable>
      ))}
      {events.isSuccess && !upcoming.length ? (
        <ThemedText type="small" themeColor="textSecondary">
          Nothing on the family calendar this week.
        </ThemedText>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  flex: { flex: 1, minWidth: 0 },
  scroll: { flexGrow: 1, alignItems: 'center' },
  page: { width: '100%', maxWidth: 640, padding: Spacing.three, gap: Spacing.three },
  pageWide: { maxWidth: 1200, padding: Spacing.four, gap: Spacing.four },
  columns: { flexDirection: 'row', gap: Spacing.four, alignItems: 'flex-start' },
  column: { flex: 1, gap: Spacing.four, minWidth: 0 },
  greetingRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', gap: Spacing.three },
  greeting: { gap: 2 },
  hello: { fontSize: 28, lineHeight: 34, fontWeight: 700, letterSpacing: -0.4 },
  greetingStack: { gap: Spacing.three },
  sceneWide: { width: 480, maxWidth: '55%' },
  meButton: { width: 52, height: 52, borderRadius: 26, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  quickAddWrap: { gap: Spacing.one },
  quickChat: { gap: 4 },
  quickTurn: { flexDirection: 'row' },
  quickTurnMine: { justifyContent: 'flex-end' },
  quickBubble: { borderRadius: 12, paddingHorizontal: Spacing.two, paddingVertical: 4, maxWidth: '90%' },
  quickClear: { alignSelf: 'flex-start' },
  quickAdd: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 14, paddingLeft: Spacing.three, paddingRight: 6, minHeight: 52 },
  quickAddInput: { flex: 1, fontSize: 16, minHeight: 44, minWidth: 0 },
  quickAddButton: { minHeight: 40, minWidth: 56, paddingHorizontal: 14, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  card: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.three },
  cardGap: { gap: Spacing.two + 2 },
  sectionTitle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  sectionTitleText: { flexDirection: 'row', alignItems: 'baseline', gap: Spacing.two, flexShrink: 1 },
  h2: { fontSize: 18, lineHeight: 24, fontWeight: 700 },
  eyebrow: { textTransform: 'uppercase', letterSpacing: 0.6, fontSize: 12, fontWeight: 600 },
  needsRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  pill: { minHeight: 40, paddingHorizontal: 14, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  mealTitle: { fontSize: 22, lineHeight: 28, fontWeight: 700 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, paddingTop: Spacing.one },
  alignStart: { alignSelf: 'flex-start' },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, minHeight: 56, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: Spacing.two },
  rowTop: { flexDirection: 'row', alignItems: 'baseline', gap: Spacing.two },
  badge: { minWidth: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, borderWidth: 1, borderRadius: 12, paddingHorizontal: Spacing.three, minHeight: 48 },
  privateLists: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  privateList: { flexGrow: 1, flexBasis: 140, flexDirection: 'row', alignItems: 'center', gap: Spacing.two, borderWidth: 1, borderRadius: 12, paddingHorizontal: Spacing.three, minHeight: 44 },
  countRow: { flexDirection: 'row', alignItems: 'baseline', gap: Spacing.two },
  count: { fontSize: 30, lineHeight: 36, fontWeight: 700 },
  grid: { gap: 6 },
  gridRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  gridLabel: { width: 18 },
  gridLabelWide: { width: 76 },
  gridHead: { flex: 1, textAlign: 'center', fontSize: 12 },
  cell: { flex: 1, height: 28, borderRadius: 7 },
  cellWide: { height: 48, borderRadius: 10, padding: 6, justifyContent: 'center' },
  cellGone: { opacity: 0.35 },
  when: { width: 72 },
});
