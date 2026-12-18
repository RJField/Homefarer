import { Link } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { AskShopper } from '@/components/trip-request-card';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { ShoppingTrip } from '@/lib/api';

/** A thin bar for "7 of 18". */
export function ProgressBar({ done, total }: { done: number; total: number }) {
  const theme = useTheme();
  const share = total ? Math.min(1, done / total) : 0;
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: total, now: done }}
      style={[styles.track, { backgroundColor: theme.backgroundSelected }]}>
      <View style={[styles.fill, { width: `${share * 100}%`, backgroundColor: theme.tint }]} />
    </View>
  );
}

/** "just now", "3 min ago", "1 h ago", "yesterday", "4 days ago" */
export function sinceLabel(iso: string): string {
  const minutes = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000));
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 24 * 60) return `${Math.round(minutes / 60)} h ago`;
  const days = Math.round(minutes / (24 * 60));
  return days === 1 ? 'yesterday' : `${days} days ago`;
}

/** "Weekly shop and Sam's list, and 1 more" */
export function tripListNames(trip: Pick<ShoppingTrip, 'lists' | 'otherLists'>): string {
  const names = trip.lists.map((l) => l.name);
  if (trip.otherLists) names.push(`${trip.otherLists} more ${trip.otherLists === 1 ? 'list' : 'lists'}`);
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

/**
 * The card a shopping trip shows in its chat: who, which lists, how far along
 * and the last thing in the basket, and a way in. It updates in place as
 * things are ticked, instead of a message for every tick. Everyone else can
 * ask the shopper for something from here.
 */
export function ShoppingTripCard({ trip, myId }: { trip: ShoppingTrip; myId: string | undefined }) {
  const mine = trip.shopper.userId === myId;
  const over = trip.endedAt !== null;
  return (
    <ThemedView type="backgroundElement" style={styles.card}>
      <ThemedText type="small" themeColor="textSecondary">
        {over ? 'Shopping trip, finished' : mine ? "You're shopping" : `${trip.shopper.name} is shopping`}
      </ThemedText>
      <ThemedText type="smallBold">{tripListNames(trip) || 'Shopping'}</ThemedText>
      {trip.total ? (
        <View style={styles.row}>
          <View style={styles.flex}>
            <ProgressBar done={trip.done} total={trip.total} />
          </View>
          <ThemedText type="smallBold">
            {trip.done} of {trip.total}
          </ThemedText>
        </View>
      ) : null}
      {trip.lastTicked && !over ? (
        <ThemedText type="small" themeColor="textSecondary">
          Last in the basket: {trip.lastTicked.text}, {sinceLabel(trip.lastTicked.at)}
          {trip.lastTicked.byShopper ? '' : ' (ticked at home)'}
        </ThemedText>
      ) : null}
      <Link href={{ pathname: '/shop/[id]', params: { id: trip.id } }} asChild>
        <Pressable accessibilityRole="link">
          <ThemedText type="smallBold">{mine && !over ? 'Back to my list ›' : 'See the list ›'}</ThemedText>
        </Pressable>
      </Link>
      {!mine && !over ? <AskShopper tripId={trip.id} shopperName={trip.shopper.name} /> : null}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
  card: { borderRadius: 18, padding: Spacing.three, gap: Spacing.one, width: '85%' },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  flex: { flex: 1 },
});
