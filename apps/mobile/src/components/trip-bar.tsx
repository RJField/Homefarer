import { useQuery } from '@tanstack/react-query';
import { router, usePathname } from 'expo-router';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import { inChat, useKeyboardShown, WITHOUT_TAB_BAR } from '@/components/app-tab-bar';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api } from '@/lib/api';
import { useSignedIn } from '@/lib/session';
import { keys } from '@/lib/queries';
import { under } from '@/lib/rooms';

/**
 * While you're shopping, a bar floating above the menu on every screen leads back to
 * your list, so checking a recipe or answering the chat never loses it.
 * It goes when you tap Done.
 */
export function TripBar() {
  const theme = useTheme();
  const path = usePathname();
  const { width } = useWindowDimensions();
  const keyboard = useKeyboardShown();
  const { signedIn } = useSignedIn();
  const me = useQuery({ queryKey: keys.me, queryFn: api.me, enabled: signedIn });
  const trips = useQuery({ queryKey: keys.trips, queryFn: api.trips, enabled: signedIn });
  const chats = useQuery({ queryKey: keys.chats, queryFn: api.chats, enabled: signedIn });

  const myId = me.data?.user.id;
  const trip = myId ? trips.data?.find((t) => t.shopper.userId === myId && t.endedAt === null) : undefined;
  if (!trip || keyboard || under(path, ...WITHOUT_TAB_BAR) || inChat(path) || path === `/shop/${trip.id}`) return null;

  // Someone answering in the trip's chat: say so here, so the shopper doesn't miss it.
  const unread = chats.data?.find((c) => c.id === trip.chatId)?.unread ?? 0;
  const share = trip.total ? Math.min(1, trip.done / trip.total) : 0;
  const color = { color: theme.onTint };

  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`Back to my list. ${trip.done} of ${trip.total} in the basket${unread ? `, ${unread} new in the chat` : ''}`}
      onPress={() => router.navigate({ pathname: '/shop/[id]', params: { id: trip.id } })}
      style={[styles.bar, { backgroundColor: theme.tint, width: Math.min(width - 24, 560) }]}>
      <View style={styles.row}>
        <Text style={[styles.text, color]} numberOfLines={1}>
          You&apos;re shopping · {trip.done} of {trip.total}
          {unread ? ` · ${unread} new` : ''}
        </Text>
        <Text style={[styles.link, color]}>Back to my list ›</Text>
      </View>
      <View style={[styles.track, { backgroundColor: 'rgba(255,255,255,0.25)' }]}>
        <View style={[styles.fill, { width: `${share * 100}%`, backgroundColor: theme.onTint }]} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // A floating card just above the menu, the same width as it on phones.
  bar: {
    marginBottom: Spacing.two,
    alignSelf: 'center',
    borderRadius: 24,
    paddingHorizontal: Spacing.three + 4,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.two + 2,
    gap: 6,
    minHeight: 48,
    justifyContent: 'center',
    boxShadow: '0 6px 20px rgba(0,0,0,0.28)',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  text: { flex: 1, fontSize: 14, fontWeight: '600' },
  link: { fontSize: 14, fontWeight: '700' },
  track: { height: 3, borderRadius: 2, overflow: 'hidden' },
  fill: { height: 3, borderRadius: 2 },
});
