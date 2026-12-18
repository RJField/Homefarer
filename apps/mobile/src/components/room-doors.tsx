import type { MealSlot } from '@homefarer/shared';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { RoomScene } from '@/components/room-scene';
import { roomPalette, Spacing, type RoomId } from '@/constants/theme';
import { useScheme } from '@/hooks/use-theme';
import { useAppearance } from '@/lib/appearance';
import { addDays, today, weekStart } from '@/lib/dates';
import { useChats, useChoreDays, useEvents, useLists, useMe, useMealPlan, useRecipes } from '@/lib/queries';
import { ROOM_ORDER, ROOMS, roomHref } from '@/lib/rooms';

/** What a door says: one line on what's happening in the room, and a quieter second line. */
type Status = { line: string; detail?: string };

/**
 * Home is the house: a door into each room, with its scene and a line on what's going on in there.
 * Two across on phones, four across on wide screens. The details live in the rooms themselves.
 */
export function RoomDoors({ columns }: { columns: 2 | 4 }) {
  const status: Record<RoomId, Status> = {
    kitchen: useKitchenStatus(),
    pantry: usePantryStatus(),
    utility: useUtilityStatus(),
    living: useLivingStatus(),
  };
  return (
    <View style={styles.grid} accessibilityRole="list">
      {ROOM_ORDER.map((room) => (
        <Door key={room} room={room} status={status[room]} width={columns === 4 ? '23.5%' : '48.5%'} />
      ))}
    </View>
  );
}

function Door({ room, status, width }: { room: RoomId; status: Status; width: `${number}%` }) {
  const { theme } = useAppearance();
  const scheme = useScheme();
  const lit = roomPalette(theme, scheme, room);
  const info = ROOMS[room];
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${info.name}. ${status.line}${status.detail ? `. ${status.detail}` : ''}`}
      onPress={() => router.navigate(roomHref(room))}
      style={({ pressed }) => [
        styles.door,
        { width, backgroundColor: lit.backgroundElement, borderColor: lit.border },
        pressed && styles.pressed,
      ]}>
      <RoomScene room={room} style={[styles.scene, { backgroundColor: lit.backgroundSelected }]} />
      <View style={styles.text}>
        <ThemedText type="smallBold" style={{ color: lit.tint }}>
          {info.name}
        </ThemedText>
        <ThemedText type="small" numberOfLines={2}>
          {status.line}
        </ThemedText>
        {status.detail ? (
          <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
            {status.detail}
          </ThemedText>
        ) : null}
      </View>
    </Pressable>
  );
}

const SLOT_NOW: Record<MealSlot, string> = { breakfast: 'breakfast', lunch: 'lunch', dinner: 'dinner tonight' };

/** The meal that's next today: breakfast in the morning, lunch around midday, dinner after. */
function nextSlot(hour: number): MealSlot {
  if (hour < 10) return 'breakfast';
  if (hour < 14) return 'lunch';
  return 'dinner';
}

function useKitchenStatus(): Status {
  const day = today();
  const start = weekStart(day);
  const plan = useMealPlan(start, addDays(start, 6));
  const slot = nextSlot(new Date().getHours());
  const meals = plan.data ?? [];
  const next = meals.filter((m) => m.day === day && m.slot === slot);
  const week = `${meals.length} ${meals.length === 1 ? 'meal' : 'meals'} planned this week`;
  if (plan.isPending) return { line: 'Looking at the week…' };
  if (!next.length) return { line: `Nothing planned for ${SLOT_NOW[slot]}`, detail: week };
  const label = SLOT_NOW[slot];
  return { line: `${label[0].toUpperCase()}${label.slice(1)}: ${next.map((m) => m.title).join(' & ')}`, detail: week };
}

function usePantryStatus(): Status {
  const lists = useLists();
  const recipes = useRecipes();
  const all = lists.data ?? [];
  const count = recipes.data?.length ?? 0;
  const shelf = count ? `${count} ${count === 1 ? 'recipe' : 'recipes'} on the shelf` : undefined;
  if (lists.isPending) return { line: 'Checking the lists…' };
  if (!all.length) return { line: 'No lists yet', detail: shelf ?? 'Start one in here' };
  const open = all.filter((l) => l.openItems > 0).sort((a, b) => b.openItems - a.openItems);
  if (!open.length) return { line: 'Everything is got', detail: shelf ?? `${all.length} ${all.length === 1 ? 'list' : 'lists'}` };
  const [top] = open;
  return {
    line: `${top.name}: ${top.openItems} to get`,
    detail: open.length > 1 ? `and ${open.length - 1} more ${open.length === 2 ? 'list' : 'lists'}` : shelf,
  };
}

function useUtilityStatus(): Status {
  const me = useMe();
  const now = today();
  const days = useChoreDays(addDays(now, -3), now);
  const myId = me.data?.user.id;
  const open = (d: { status: string }) => d.status !== 'done' && d.status !== 'skipped';
  const mine = (days.data ?? []).filter((d) => d.assigneeId === myId && open(d));
  const todays = mine.filter((d) => d.day === now);
  const missed = mine.length - todays.length;
  if (days.isPending) return { line: 'Checking the chores…' };
  if (!mine.length) return { line: 'Nothing for you today', detail: 'All caught up' };
  return {
    line: todays.length ? `${todays.length} ${todays.length === 1 ? 'chore' : 'chores'} for you today` : 'Nothing new for you today',
    detail: missed ? `${missed} still open from earlier` : todays[0]?.title,
  };
}

function useLivingStatus(): Status {
  const chats = useChats();
  const day = today();
  const events = useEvents(day, day);
  const todays = (events.data ?? []).filter((e) => e.day <= day && day <= (e.endDay ?? e.day));
  const nextUp = [...todays].sort((a, b) => (a.startTime ?? '').localeCompare(b.startTime ?? ''))[0];
  const happening = nextUp
    ? `Today: ${nextUp.startTime ? `${nextUp.startTime} ` : ''}${nextUp.title}${todays.length > 1 ? ` and ${todays.length - 1} more` : ''}`
    : undefined;
  const all = (chats.data ?? []).filter((c) => !c.archivedAt);
  const unread = all.reduce((n, c) => n + c.unread, 0);
  const latest = [...all].sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt))[0];
  const preview = latest?.lastMessage
    ? `${latest.title}: ${latest.lastMessage.hasAttachment && !latest.lastMessage.body ? 'a photo' : latest.lastMessage.body}`
    : undefined;
  if (chats.isPending) return { line: 'Checking the chats…' };
  if (unread) return { line: `${unread} new ${unread === 1 ? 'message' : 'messages'}`, detail: happening ?? preview };
  if (happening) return { line: happening, detail: preview ?? 'No new messages' };
  return { line: preview ?? 'All quiet', detail: preview ? 'Nothing new' : undefined };
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: Spacing.three },
  door: { borderRadius: Spacing.three, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  pressed: { opacity: 0.85, transform: [{ scale: 0.99 }] },
  scene: { width: '100%', aspectRatio: 2 },
  text: { padding: Spacing.three, paddingTop: Spacing.two, gap: 2 },
});
