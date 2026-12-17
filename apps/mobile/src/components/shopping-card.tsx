import { Link, router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { ProgressBar, tripListNames } from '@/components/shopping-trip-card';
import { ThemedText } from '@/components/themed-text';
import { Button, Card } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useMe, useTrips } from '@/lib/queries';

/** "I'm going shopping", or the trips going on now: yours to carry on, others' to follow. */
export function ShoppingCard() {
  const me = useMe();
  const trips = useTrips();
  const myId = me.data?.user.id;
  const mine = trips.data?.find((t) => t.shopper.userId === myId);
  const others = trips.data?.filter((t) => t.shopper.userId !== myId) ?? [];
  return (
    <>
      {others.map((t) => (
        <Link key={t.id} href={{ pathname: '/chats/[id]', params: { id: t.chatId } }} asChild>
          <Pressable>
            <Card style={styles.row}>
              <View style={styles.rowText}>
                <ThemedText type="smallBold">{t.shopper.name} is shopping</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {tripListNames(t)}. Add what you need, or say it in the chat.
                </ThemedText>
              </View>
              <ThemedText type="small" themeColor="textSecondary">
                ›
              </ThemedText>
            </Card>
          </Pressable>
        </Link>
      ))}
      {mine ? (
        <Link href={{ pathname: '/shop/[id]', params: { id: mine.id } }} asChild>
          <Pressable>
            <Card>
              <View style={styles.row}>
                <ThemedText type="smallBold" style={styles.rowText}>
                  You&apos;re shopping
                </ThemedText>
                <ThemedText type="smallBold">
                  {mine.done} of {mine.total} ›
                </ThemedText>
              </View>
              <ProgressBar done={mine.done} total={mine.total} />
            </Card>
          </Pressable>
        </Link>
      ) : (
        <Button title="I'm going shopping" onPress={() => router.push('/shop')} />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  rowText: { flex: 1, gap: Spacing.half },
});
