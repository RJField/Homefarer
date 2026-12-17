import { Link } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { today, weekStart } from '@/lib/dates';
import { useMe, usePeekCheckin } from '@/lib/queries';

/**
 * The weekly check-in, where everyone says what they need. Pinned at the top
 * of Chats, since it's a conversation; Home links here when it needs you.
 */
export function CheckinCard() {
  const theme = useTheme();
  const me = useMe();
  const checkin = usePeekCheckin(weekStart(today()));
  const c = checkin.data;
  const answered = c?.members.filter((m) => m.answered).length ?? 0;
  const iAnswered = c?.members.some((m) => m.userId === me.data?.user.id && m.answered);
  return (
    <Link href="/checkin" asChild>
      <Pressable accessibilityLabel="This week's check-in, pinned">
        <Card style={[styles.row, { borderColor: theme.tint, borderWidth: 1 }]}>
          <View style={styles.rowText}>
            <ThemedText type="smallBold">This week&apos;s check-in</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {c
                ? iAnswered
                  ? `${answered} of ${c.members.length} have said what they need`
                  : 'What do you need this week? Tell the family here.'
                : 'Everyone says what they need for the week'}
            </ThemedText>
          </View>
          {c && !iAnswered ? (
            <View style={[styles.dot, { backgroundColor: theme.accent }]} accessibilityLabel="Waiting for you" />
          ) : (
            <ThemedText type="small" themeColor="textSecondary">
              ›
            </ThemedText>
          )}
        </Card>
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  rowText: { flex: 1, gap: Spacing.half },
  dot: { width: 12, height: 12, borderRadius: 6 },
});
