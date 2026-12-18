import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { Pressable, StyleSheet, View } from 'react-native';

import { ProgressBar, tripListNames } from '@/components/shopping-trip-card';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { ShoppingTrip } from '@/lib/api';
import { useChats, useMe, useTrips } from '@/lib/queries';

/**
 * The trips going on now, at the top of the Lists tab: "Sam is shopping · 12 of 29". Yours leads back to your list;
 * someone else's opens the trip's chat, where you can ask them for something or add it to the list. Nothing shows
 * when nobody is out: starting a trip is the cart button on each list.
 */
export function TripBanners() {
  const me = useMe();
  const trips = useTrips();
  const chats = useChats();
  const myId = me.data?.user.id;
  const live = (trips.data ?? []).filter((t) => t.endedAt === null);
  // Your own first: it's the one you'll want back.
  live.sort((a, b) => Number(b.shopper.userId === myId) - Number(a.shopper.userId === myId));
  return (
    <>
      {live.map((t) => (
        <TripBanner key={t.id} trip={t} mine={t.shopper.userId === myId} unread={chats.data?.find((c) => c.id === t.chatId)?.unread ?? 0} />
      ))}
    </>
  );
}

function TripBanner({ trip, mine, unread }: { trip: ShoppingTrip; mine: boolean; unread: number }) {
  const theme = useTheme();
  const who = mine ? "You're shopping" : `${trip.shopper.name} is shopping`;
  const lists = tripListNames(trip);
  const action = mine ? 'Back to my list' : 'Ask for something';
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${who}, ${lists}. ${trip.done} of ${trip.total} in the basket${unread ? `, ${unread} new in the chat` : ''}. ${action}`}
      onPress={() =>
        mine
          ? router.push({ pathname: '/shop/[id]', params: { id: trip.id } })
          : router.push({ pathname: '/chats/[id]', params: { id: trip.chatId } })
      }
      style={({ pressed }) => [styles.banner, { backgroundColor: theme.backgroundElement, borderColor: theme.tint, opacity: pressed ? 0.85 : 1 }]}>
      <View style={styles.row}>
        <View style={[styles.icon, { backgroundColor: theme.tint }]}>
          <SymbolView name={{ ios: 'cart.fill', android: 'shopping_cart', web: 'shopping_cart' }} tintColor={theme.onTint} size={18} />
        </View>
        <View style={styles.text}>
          <ThemedText type="smallBold" numberOfLines={1}>
            {who} · {trip.done} of {trip.total}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
            {lists}
            {unread ? ` · ${unread} new` : ''}
          </ThemedText>
        </View>
        <ThemedText type="smallBold" themeColor="tint">
          {mine ? 'Back ›' : 'Ask ›'}
        </ThemedText>
      </View>
      {trip.total ? <ProgressBar done={trip.done} total={trip.total} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  banner: { borderRadius: Spacing.three, borderWidth: 1, padding: Spacing.three, gap: Spacing.two },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two + 4 },
  icon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, minWidth: 0, gap: Spacing.half },
});
