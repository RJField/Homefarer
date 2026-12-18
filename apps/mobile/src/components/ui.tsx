import { useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type TextInputProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { usePathname } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { RoomHeader } from '@/components/room-header';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { roomTabAt } from '@/lib/rooms';

/** A scrollable page, centred and width-limited on large screens. */
export function Screen({ children, scroll = true }: { children: ReactNode; scroll?: boolean }) {
  // A room's own screens open with the room's header, and draw under the status bar themselves.
  const inRoom = Boolean(roomTabAt(usePathname()));
  const content = (
    <View style={styles.content}>
      {inRoom ? <RoomHeader /> : null}
      {children}
    </View>
  );
  return (
    <ThemedView style={styles.fill}>
      <SafeAreaView style={styles.fill} edges={inRoom ? ['top', 'bottom', 'left', 'right'] : ['bottom', 'left', 'right']}>
        {scroll ? (
          <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
            {content}
          </ScrollView>
        ) : (
          content
        )}
      </SafeAreaView>
    </ThemedView>
  );
}

type ButtonKind = 'primary' | 'secondary' | 'danger';

export function Button({
  title,
  onPress,
  kind = 'primary',
  disabled,
  busy,
  style,
}: {
  title: string;
  onPress: () => void;
  kind?: ButtonKind;
  disabled?: boolean;
  busy?: boolean;
  style?: ViewStyle;
}) {
  const theme = useTheme();
  const background = kind === 'primary' ? theme.tint : theme.backgroundElement;
  const color = kind === 'primary' ? theme.onTint : kind === 'danger' ? theme.danger : theme.text;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled || busy}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: background, opacity: disabled ? 0.5 : pressed ? 0.8 : 1 },
        style,
      ]}>
      {busy ? (
        <ActivityIndicator color={color} />
      ) : (
        <ThemedText type="smallBold" style={{ color }}>
          {title}
        </ThemedText>
      )}
    </Pressable>
  );
}

export function TextField({ label, ...props }: TextInputProps & { label?: string }) {
  const theme = useTheme();
  return (
    <View style={styles.field}>
      {label ? (
        <ThemedText type="small" themeColor="textSecondary">
          {label}
        </ThemedText>
      ) : null}
      <TextInput
        placeholderTextColor={theme.textSecondary}
        {...props}
        style={[
          styles.input,
          { color: theme.text, backgroundColor: theme.backgroundElement, borderColor: theme.border },
          props.style,
        ]}
      />
    </View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <ThemedView type="backgroundElement" style={[styles.card, style]}>
      {children}
    </ThemedView>
  );
}

/**
 * A titled row that folds a group of cards away beneath it, closed unless
 * told otherwise. `summary` is shown beside the title, open or closed, for
 * something worth knowing without opening it.
 */
export function CollapsibleSection({
  title,
  summary,
  initiallyOpen = false,
  children,
}: {
  title: string;
  summary?: string;
  initiallyOpen?: boolean;
  children: ReactNode;
}) {
  const theme = useTheme();
  const [open, setOpen] = useState(initiallyOpen);
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={summary ? `${title}, ${summary}` : title}
        onPress={() => setOpen((o) => !o)}>
        <Card style={styles.collapsibleHeader}>
          <ThemedText type="smallBold" style={styles.fill}>
            {title}
          </ThemedText>
          {summary ? (
            <ThemedText type="small" themeColor="textSecondary">
              {summary}
            </ThemedText>
          ) : null}
          <ThemedText
            type="smallBold"
            style={[styles.chevron, { color: theme.textSecondary, transform: [{ rotate: open ? '90deg' : '0deg' }] }]}>
            ›
          </ThemedText>
        </Card>
      </Pressable>
      {open ? children : null}
    </>
  );
}

export function ErrorText({ error }: { error: unknown }) {
  if (!error) return null;
  const message = error instanceof Error ? error.message : String(error);
  return (
    <ThemedText type="small" themeColor="danger">
      {message}
    </ThemedText>
  );
}

export function Loading() {
  const theme = useTheme();
  return <ActivityIndicator color={theme.tint} style={{ marginTop: Spacing.five }} />;
}

/** A pill-shaped choice in a row of options. */
export function Chip({
  label,
  selected,
  onPress,
  role = 'radio',
  accessibilityLabel,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  /** "button" for a chip that does something, such as adding a suggested tag; "checkbox" for one of several that can be on. */
  role?: 'radio' | 'button' | 'checkbox';
  accessibilityLabel?: string;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={role === 'radio' ? { selected } : role === 'checkbox' ? { checked: selected } : undefined}
      onPress={onPress}
      style={[
        styles.chip,
        { borderColor: selected ? theme.tint : theme.border, backgroundColor: selected ? theme.tint : 'transparent' },
      ]}>
      <ThemedText type="small" style={{ color: selected ? theme.onTint : theme.text }}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  collapsibleHeader: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  chevron: { width: 16, textAlign: 'center', fontSize: 20 },
  scroll: { flexGrow: 1, alignItems: 'center' },
  content: {
    width: '100%',
    maxWidth: MaxContentWidth,
    padding: Spacing.three,
    gap: Spacing.three,
  },
  button: {
    minHeight: 44,
    paddingHorizontal: Spacing.three,
    borderRadius: Spacing.three,
    alignItems: 'center',
    justifyContent: 'center',
  },
  field: { gap: Spacing.one },
  input: {
    minHeight: 44,
    paddingHorizontal: Spacing.three,
    borderRadius: Spacing.two,
    borderWidth: StyleSheet.hairlineWidth,
    fontSize: 16,
  },
  card: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.two },
  chip: {
    paddingVertical: Spacing.one + 2,
    paddingHorizontal: Spacing.three,
    borderRadius: 999,
    borderWidth: 1,
  },
});
