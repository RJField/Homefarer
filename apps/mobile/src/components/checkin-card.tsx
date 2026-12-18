import { Link } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { Pressable, StyleSheet, View } from 'react-native';

import { PersonAvatar } from '@/components/chat-avatar';
import { ThemedText } from '@/components/themed-text';
import { Spacing, mix } from '@/constants/theme';
import { useRoomColors, useTheme } from '@/hooks/use-theme';
import { useCycleStart, useMe, usePeekCheckin } from '@/lib/queries';

/**
 * The weekly check-in, where everyone says what they need. Pinned at the top of Chats, since it's a conversation;
 * Home links here when it needs you. It stands out while it's waiting for you, and once everyone has answered it
 * settles into one calm line.
 */
export function CheckinCard() {
  const theme = useTheme();
  const rooms = useRoomColors();
  const me = useMe();
  const checkin = usePeekCheckin(useCycleStart());
  const c = checkin.data;
  const answered = c?.members.filter((m) => m.answered).length ?? 0;
  const iAnswered = c?.members.some((m) => m.userId === me.data?.user.id && m.answered);
  const waiting = Boolean(c && !iAnswered);
  const done = Boolean(c && c.members.length > 0 && answered === c.members.length);

  const title = done ? "Week's check-in is done" : "This week's check-in";
  const sub = !c
    ? 'Everyone says what they need for the week'
    : waiting
      ? 'What do you need this week? Tell the family here.'
      : done
        ? c.members.length === 2
          ? 'Both of you said what you need'
          : 'Everyone said what they need'
        : `${answered} of ${c.members.length} have said what they need`;
  const mark = done ? rooms.pantry : waiting ? theme.accent : theme.tint;

  return (
    <Link href="/checkin" asChild>
      <Pressable accessibilityLabel={`${title}, pinned. ${sub}`}>
        <View
          style={[
            styles.row,
            {
              backgroundColor: waiting ? mix(theme.backgroundElement, theme.accent, 0.12) : mix(theme.backgroundElement, theme.tint, 0.06),
              borderColor: waiting ? theme.accent : mix(theme.border, theme.tint, 0.25),
            },
          ]}>
          <View style={[styles.mark, { backgroundColor: mix(theme.backgroundElement, mark, 0.2) }]}>
            <SymbolView
              name={
                done
                  ? { ios: 'checkmark', android: 'check', web: 'check' }
                  : {
                      ios: 'bubble.left.and.text.bubble.right',
                      android: 'forum',
                      web: 'forum',
                    }
              }
              tintColor={mark}
              size={17}
            />
          </View>
          <View style={styles.text}>
            <ThemedText type="smallBold">{title}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary" numberOfLines={2}>
              {sub}
            </ThemedText>
          </View>
          {c && !waiting ? (
            <View style={styles.faces}>
              {c.members
                .filter((m) => m.answered)
                .slice(0, 4)
                .map((m, i) => (
                  <View key={m.userId} style={i > 0 ? styles.overlap : null}>
                    <PersonAvatar userId={m.userId} size={24} ring={theme.backgroundElement} />
                  </View>
                ))}
            </View>
          ) : null}
          {waiting ? (
            <View style={[styles.dot, { backgroundColor: theme.accent }]} accessibilityLabel="Waiting for you" />
          ) : (
            <SymbolView
              name={{
                ios: 'chevron.right',
                android: 'chevron_right',
                web: 'chevron_right',
              }}
              tintColor={theme.textSecondary}
              size={14}
            />
          )}
        </View>
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two + 2,
    borderWidth: 1,
    borderRadius: Spacing.three,
    paddingVertical: 11,
    paddingHorizontal: 14,
  },
  mark: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { flex: 1, gap: Spacing.half },
  faces: { flexDirection: 'row' },
  overlap: { marginLeft: -8 },
  dot: { width: 12, height: 12, borderRadius: 6 },
});
