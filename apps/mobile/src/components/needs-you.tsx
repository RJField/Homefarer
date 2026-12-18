import { plansMeal, type MealSlot } from '@homefarer/shared';
import { Link, type Href } from 'expo-router';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { MealProposalCard } from '@/components/meal-proposal-card';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { ChatSummary, Meal } from '@/lib/api';
import { addDays, chatTitle, shortDay, today } from '@/lib/dates';
import {
  useChats,
  useChoreDays,
  useCycleStart,
  useMe,
  useMealPlan,
  useMealTimes,
  useOpenProposals,
  usePeekCheckin,
  useTrips,
} from '@/lib/queries';

/** How far ahead Home looks for meals: today and the six days after. */
const AHEAD = 7;
/** Chats with something new shown one by one; any more fold into one line. */
const MAX_CHATS = 3;

/**
 * What's waiting on this person, gathered from every room: the week's check-in, meal votes, new messages,
 * someone out shopping, their chores, meals that still need a cook, and meals nobody has planned. Each one only shows when there's something in it.
 */
export function useNeeds() {
  const me = useMe();
  const day = today();
  const end = addDays(day, AHEAD - 1);
  const household = me.data?.households[0];
  const myId = me.data?.user.id;
  const times = useMealTimes();

  const checkin = usePeekCheckin(useCycleStart());
  const proposals = useOpenProposals();
  const chats = useChats();
  const trips = useTrips();
  const plan = useMealPlan(day, end);
  const choreDays = useChoreDays(addDays(day, -3), day);

  // The weekly check-in, until this person answers.
  const c = checkin.data;
  const iAnswered = c?.members.some((m) => m.userId === myId && m.answered) ?? false;
  const answered = c?.members.filter((m) => m.answered && m.userId !== myId).map((m) => firstName(m.name)) ?? [];
  const showCheckin = Boolean(household) && !checkin.isPending && !checkin.isError && !iAnswered;

  // Meal suggestions to vote on, or your own to decide.
  const householdChat = chats.data?.find((x) => x.kind === 'household');
  const waiting = householdChat ? (proposals.data ?? []).filter((p) => p.mine || p.myVote === null) : [];

  // Someone else out shopping: a chance to add what you need. Their trip's chat goes with it.
  const shopping = household ? (trips.data ?? []).filter((t) => t.shopper.userId !== myId && t.endedAt === null) : [];
  const tripChats = new Set(shopping.map((t) => t.chatId));
  const unreadIn = (chatId: string) => chats.data?.find((x) => x.id === chatId)?.unread ?? 0;

  // Chats with new messages, newest first.
  const unread = (chats.data ?? [])
    .filter((x) => !x.archivedAt && x.unread > 0 && !tripChats.has(x.id))
    .sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt));

  // This person's chores: today's, and any from the last few days still open.
  const open = (d: { status: string }) => d.status !== 'done' && d.status !== 'skipped';
  const myChores = (choreDays.data ?? []).filter((d) => d.assigneeId === myId && open(d));
  const choresToday = myChores.filter((d) => d.day === day);
  const choresEarlier = myChores.length - choresToday.length;

  // The meals ahead, from now on: a breakfast or lunch already gone today doesn't need anything.
  const hour = new Date().getHours();
  const ahead = (m: { day: string; slot: MealSlot }) => m.day !== day || !slotGone(m.slot, hour);
  const meals = household ? (plan.data ?? []).filter(ahead) : [];

  // Meals the household plans that nobody has planned yet, by its "Meals we plan" setting.
  const unplanned: { day: string; slot: MealSlot }[] = [];
  if (household && plan.data) {
    const taken = new Set(plan.data.map((m) => `${m.day} ${m.slot}`));
    for (let i = 0; i < AHEAD; i++) {
      const d = addDays(day, i);
      for (const slot of SLOTS) {
        const meal = { day: d, slot };
        if (plansMeal(times, d, slot) && ahead(meal) && !taken.has(`${d} ${slot}`)) unplanned.push(meal);
      }
    }
  }

  // Meals with nobody to cook, or to clean up when the household wants that as a chore too.
  const noCook = meals.filter((m) => m.cook?.assigneeId === null);
  const noCleanUp = meals.filter((m) => m.cleanUp?.assigneeId === null);
  const needsHands = meals.filter((m) => m.cook?.assigneeId === null || m.cleanUp?.assigneeId === null);

  const any =
    showCheckin ||
    waiting.length > 0 ||
    unread.length > 0 ||
    shopping.length > 0 ||
    myChores.length > 0 ||
    needsHands.length > 0 ||
    unplanned.length > 0;

  return {
    any,
    showCheckin,
    answered,
    waiting,
    householdChat,
    unread,
    shopping: shopping.map((t) => ({ trip: t, unread: unreadIn(t.chatId) })),
    choresToday,
    choresEarlier,
    needsHands,
    cleanUpToo: noCleanUp.length > 0,
    cookToo: noCook.length > 0,
    unplanned,
  };
}

export type Needs = ReturnType<typeof useNeeds>;

/** What's waiting on this person, under a way into the household chat and all the chats. */
export function NeedsYou({ needs }: { needs: Needs }) {
  const theme = useTheme();
  const { answered, unread, shopping, choresToday, choresEarlier, needsHands, unplanned } = needs;
  const extraChats = unread.slice(MAX_CHATS);

  return (
    <View style={[styles.card, { backgroundColor: theme.backgroundSelected }]}>
      <ThemedText style={styles.h2} accessibilityRole="header">
        Check in
      </ThemedText>

      <View style={styles.shortcuts}>
        <ChatShortcut
          href={needs.householdChat ? { pathname: '/chats/[id]', params: { id: needs.householdChat.id } } : '/chats'}
          icon={{ ios: 'house.fill', android: 'house', web: 'house' }}
          label="Household chat"
        />
        <ChatShortcut
          href="/chats"
          icon={{ ios: 'bubble.left.and.bubble.right.fill', android: 'forum', web: 'forum' }}
          label="All chats"
        />
      </View>

      {needs.any ? null : (
        <ThemedText type="small" themeColor="textSecondary">
          Nothing right now.
        </ThemedText>
      )}

      {needs.showCheckin ? (
        <NeedRow
          href="/checkin"
          title="Weekly check-in"
          detail={
            answered.length
              ? `${joinNames(answered)} ${answered.length === 1 ? 'has' : 'have'} answered. What do you need this week?`
              : 'What do you need this week? Tell the family here.'
          }
          action="Answer"
          strong
        />
      ) : null}

      {needs.householdChat
        ? needs.waiting.map((p) => <MealProposalCard key={p.id} proposal={p} chatId={needs.householdChat!.id} />)
        : null}

      {unread.slice(0, MAX_CHATS).map((c) => (
        <NeedRow
          key={c.id}
          href={{ pathname: '/chats/[id]', params: { id: c.id } }}
          title={chatTitle(c)}
          detail={preview(c)}
          count={c.unread}
          label={`${chatTitle(c)}, ${c.unread} new ${c.unread === 1 ? 'message' : 'messages'}`}
        />
      ))}
      {extraChats.length ? (
        <NeedRow
          href="/chats"
          title={`${extraChats.length} more ${extraChats.length === 1 ? 'chat' : 'chats'} with new messages`}
          detail={joinNames(extraChats.map((c) => chatTitle(c)))}
          count={extraChats.reduce((n, c) => n + c.unread, 0)}
        />
      ) : null}

      {shopping.map(({ trip, unread: news }) => (
        <NeedRow
          key={trip.id}
          href={{ pathname: '/chats/[id]', params: { id: trip.chatId } }}
          title={`${firstName(trip.shopper.name)} is shopping`}
          detail={news ? `${news} new in the trip's chat. Anything you need?` : 'Anything you need? Say it in the chat.'}
          count={news || undefined}
          action={news ? undefined : 'Add'}
        />
      ))}

      {choresToday.length || choresEarlier ? (
        <NeedRow
          href="/chores"
          title={
            choresToday.length
              ? `${choresToday.length} ${choresToday.length === 1 ? 'chore' : 'chores'} for you today`
              : `${choresEarlier} ${choresEarlier === 1 ? 'chore' : 'chores'} still open`
          }
          detail={
            choresToday.length
              ? `${joinSome(choresToday.map((d) => d.title))}${choresEarlier ? `. Plus ${choresEarlier} still open from earlier.` : ''}`
              : 'From the last few days.'
          }
          action="Ugh"
        />
      ) : null}

      {needsHands.length ? (
        <NeedRow
          href={needsHands.length === 1 ? mealHref(needsHands[0]!) : '/plan'}
          title={`${needsHands.length} ${needsHands.length === 1 ? 'meal needs' : 'meals need'} ${
            needs.cookToo && needs.cleanUpToo ? 'a cook or clean-up' : needs.cookToo ? 'a cook' : 'someone to clean up'
          }`}
          detail={joinSome(needsHands.map((m) => mealWhen(m.day, m.slot)))}
          action="Get busy"
        />
      ) : null}

      {unplanned.length ? (
        <NeedRow
          href="/plan"
          title={`${unplanned.length} unplanned ${unplanned.length === 1 ? 'meal' : 'meals'} in the next ${AHEAD} days`}
          detail={joinSome(unplanned.map((m) => mealWhen(m.day, m.slot)))}
          action="Oh no"
        />
      ) : null}

    </View>
  );
}

/** An icon button into a chat, sharing the row's width, named for screen readers. */
function ChatShortcut({ href, icon, label }: { href: Href; icon: SymbolViewProps['name']; label: string }) {
  const theme = useTheme();
  return (
    <View style={styles.flex}>
      <Link href={href} asChild>
        <Pressable accessibilityRole="link" accessibilityLabel={label}>
          <View style={[styles.shortcut, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
            <SymbolView name={icon} tintColor={theme.tint} size={22} />
          </View>
        </Pressable>
      </Link>
    </View>
  );
}

/** One thing that needs you: what it is, a line on it, and either a count or what to do. */
function NeedRow({
  href,
  title,
  detail,
  action,
  count,
  strong,
  label,
}: {
  href: Href;
  title: string;
  detail?: ReactNode;
  action?: string;
  count?: number;
  strong?: boolean;
  label?: string;
}) {
  const theme = useTheme();
  return (
    <Link href={href} asChild>
      <Pressable accessibilityRole="link" accessibilityLabel={label} style={styles.row}>
        <View style={styles.text}>
          <ThemedText type="smallBold" numberOfLines={2}>
            {title}
          </ThemedText>
          {detail ? (
            <ThemedText type="small" themeColor="textSecondary" numberOfLines={2}>
              {detail}
            </ThemedText>
          ) : null}
        </View>
        {count ? (
          <View style={[styles.badge, { backgroundColor: theme.tint }]}>
            <ThemedText type="smallBold" style={{ color: theme.onTint }}>
              {count}
            </ThemedText>
          </View>
        ) : action ? (
          <View
            style={[
              styles.pill,
              strong ? { backgroundColor: theme.tint } : { backgroundColor: theme.backgroundElement, borderColor: theme.border, borderWidth: 1 },
            ]}>
            <ThemedText type="smallBold" style={{ color: strong ? theme.onTint : theme.tint }}>
              {action}
            </ThemedText>
          </View>
        ) : null}
      </Pressable>
    </Link>
  );
}

const SLOTS: MealSlot[] = ['breakfast', 'lunch', 'dinner'];

/** Whether today's meal is over: breakfast after ten, lunch after two. Dinner counts until the day ends. */
function slotGone(slot: MealSlot, hour: number): boolean {
  if (slot === 'breakfast') return hour >= 10;
  if (slot === 'lunch') return hour >= 14;
  return false;
}

/** "Dinner tonight", "Lunch today", "Dinner tomorrow", "Lunch Sat 20". */
export function mealWhen(day: string, slot: MealSlot): string {
  const name = slot[0]!.toUpperCase() + slot.slice(1);
  if (day === today()) return `${name} ${slot === 'dinner' ? 'tonight' : 'today'}`;
  const when = shortDay(day);
  return `${name} ${when === 'Tomorrow' ? 'tomorrow' : when}`;
}

function mealHref(m: Meal): Href {
  return { pathname: '/plan/meal', params: { id: m.id, day: m.day } };
}

function preview(c: ChatSummary): string {
  const last = c.lastMessage;
  if (!last) return '';
  const body = last.body || (last.hasAttachment ? 'Shared something' : '');
  // A direct chat is already named after the other person.
  return last.authorName && c.kind !== 'direct' ? `${firstName(last.authorName)}: ${body}` : body;
}

function firstName(name: string): string {
  return name.split(' ')[0] ?? name;
}

export function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

/** Up to three, then how many more: "Dinner tonight, Lunch tomorrow and 4 more". */
function joinSome(items: string[], max = 3): string {
  if (items.length <= max) return joinNames(items);
  return `${items.slice(0, max).join(', ')} and ${items.length - max} more`;
}

const styles = StyleSheet.create({
  card: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.three },
  h2: { fontSize: 18, lineHeight: 24, fontWeight: 700 },
  shortcuts: { flexDirection: 'row', gap: Spacing.two, marginTop: -Spacing.two },
  flex: { flex: 1 },
  shortcut: { height: 44, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  text: { flex: 1, minWidth: 0, gap: 2 },
  pill: { minHeight: 36, minWidth: 56, paddingHorizontal: 14, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  badge: { minWidth: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
});
