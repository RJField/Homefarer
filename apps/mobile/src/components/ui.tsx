import { useCallback, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type TextInputProps,
  type StyleProp,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useDockSpace } from '@/components/dock-space';
import { RoomBackdrop, useSceneHeight, useWall } from '@/components/room-backdrop';
import { RoomIntro, RoomTabs, SCENE_ASPECT } from '@/components/room-header';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useRoomTab, useTheme } from '@/hooks/use-theme';

/** Android answers a touch with a ripple; elsewhere buttons fade a little while pressed. */
const android = Platform.OS === 'android';
const ripple = (color: string) => ({ color: `${color}2E` });

/**
 * A scrollable page, centred and width-limited on large screens. `add` is the screen's one add button, such as
 * <AddButton label="New list" />: it floats bottom right on every screen that has one, so it's always in the same place.
 */
export function Screen({ children, scroll = true, add }: { children: ReactNode; scroll?: boolean; add?: ReactNode }) {
  // A room's own screens open with the room's name, scene and tabs, and draw under the status bar themselves.
  const inRoom = Boolean(useRoomTab());
  const dock = useDockSpace();
  const floating = add ? (
    <View pointerEvents="box-none" style={[styles.addSpot, { bottom: Spacing.three + dock }]}>
      {add}
    </View>
  ) : null;
  if (inRoom)
    return (
      <RoomScreen scroll={scroll} floating={floating} dock={dock}>
        {children}
      </RoomScreen>
    );
  const content = <View style={[styles.content, add ? styles.clearOfAdd : null]}>{children}</View>;
  return (
    <ThemedView style={styles.fill}>
      {/* The page runs on under the floating menu; while the menu shows it keeps the home bar clear itself. */}
      <SafeAreaView style={styles.fill} edges={dock ? ['left', 'right'] : ['bottom', 'left', 'right']}>
        {scroll ? (
          <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: dock }]} keyboardShouldPersistTaps="handled">
            {content}
          </ScrollView>
        ) : (
          <View style={[styles.fill, { paddingBottom: dock }]}>{content}</View>
        )}
      </SafeAreaView>
      {floating}
    </ThemedView>
  );
}

/** The add button that floats bottom right: "+ New list", "+ New chore". Pass it to Screen as `add`. */
export function AddButton({ label, onPress, accessibilityLabel }: { label: string; onPress: () => void; accessibilityLabel?: string }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      onPress={onPress}
      android_ripple={ripple(theme.onTint)}
      style={({ pressed }) => [styles.add, { backgroundColor: theme.tint, opacity: pressed && !android ? 0.85 : 1 }]}>
      <ThemedText style={[styles.addPlus, { color: theme.onTint }]}>+</ThemedText>
      <ThemedText type="smallBold" style={{ color: theme.onTint }}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

/**
 * A room's own screen. The scene scrolls away, the room's tabs stay pinned at the top, and once the scene is gone
 * the room's name joins the tabs.
 */
function RoomScreen({ children, scroll, floating, dock }: { children: ReactNode; scroll: boolean; floating: ReactNode; dock: number }) {
  const room = useRoomTab()!.room;
  const theme = useTheme();
  const wallTop = useWall(room).top;
  const sceneHeight = useSceneHeight(SCENE_ASPECT);
  const [compact, setCompact] = useState(false);
  const introHeight = useRef(0);
  const onIntroLayout = useCallback((e: LayoutChangeEvent) => {
    introHeight.current = e.nativeEvent.layout.height;
  }, []);
  // Only re-render when the scene crosses the top, not on every scrolled pixel.
  const onScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const next = introHeight.current > 0 && e.nativeEvent.contentOffset.y >= introHeight.current;
    setCompact((was) => (was === next ? was : next));
  }, []);

  // The room's wall runs behind the scene, the name and the top of the page, then fades into it.
  const backdrop = <RoomBackdrop room={room} from={sceneHeight} />;
  const intro = (
    <View onLayout={onIntroLayout} style={styles.roomIntro}>
      <RoomIntro contentStyle={[styles.content, styles.roomName]} />
    </View>
  );
  const body = <View style={[styles.content, styles.roomBody, floating ? styles.clearOfAdd : null]}>{children}</View>;

  return (
    // Under the status bar, the scene's own wall colour, so the scene runs to the top of the screen.
    <ThemedView style={[styles.fill, { backgroundColor: compact ? theme.background : wallTop }]}>
      <SafeAreaView style={styles.fill} edges={dock ? ['top', 'left', 'right'] : ['top', 'bottom', 'left', 'right']}>
        {scroll ? (
          <ScrollView
            style={{ backgroundColor: theme.background }}
            contentContainerStyle={[styles.roomScroll, { paddingBottom: dock }]}
            stickyHeaderIndices={[2]}
            onScroll={onScroll}
            scrollEventThrottle={32}
            keyboardShouldPersistTaps="handled">
            {backdrop}
            {intro}
            <RoomTabs compact={compact} />
            {body}
          </ScrollView>
        ) : (
          <View style={[styles.fill, { backgroundColor: theme.background, paddingBottom: dock }]}>
            {backdrop}
            {intro}
            <RoomTabs compact={false} />
            {body}
          </View>
        )}
      </SafeAreaView>
      {floating}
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
      android_ripple={ripple(color)}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: background, opacity: disabled ? 0.5 : pressed && !android ? 0.8 : 1 },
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
        // So a screen reader says which field this is; the label above is separate text to it.
        accessibilityLabel={label}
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
  /** Left out only for a "text" chip, which just shows something. */
  onPress?: () => void;
  /**
   * "button" for a chip that does something, such as adding a suggested tag; "checkbox" for one of several that can
   * be on; "text" for one that only shows a value, such as a setting you can't change.
   */
  role?: 'radio' | 'button' | 'checkbox' | 'text';
  accessibilityLabel?: string;
}) {
  const theme = useTheme();
  const look = [
    styles.chip,
    { borderColor: selected ? theme.tint : theme.border, backgroundColor: selected ? theme.tint : 'transparent' },
  ];
  const text = (
    <ThemedText type="small" style={{ color: selected ? theme.onTint : theme.text }}>
      {label}
    </ThemedText>
  );
  if (role === 'text') {
    return (
      <View accessibilityLabel={accessibilityLabel} style={look}>
        {text}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={role === 'radio' ? { selected } : role === 'checkbox' ? { checked: selected } : undefined}
      onPress={onPress}
      android_ripple={ripple(selected ? theme.onTint : theme.text)}
      style={look}>
      {text}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  collapsibleHeader: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  chevron: { width: 16, textAlign: 'center', fontSize: 20 },
  scroll: { flexGrow: 1, alignItems: 'center' },
  roomScroll: { flexGrow: 1 },
  roomIntro: { paddingBottom: Spacing.one },
  roomName: { alignSelf: 'center', paddingBottom: 0 },
  roomBody: { alignSelf: 'center', flexGrow: 1 },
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
    // Keeps the ripple inside the rounded corners.
    overflow: 'hidden',
  },
  field: { gap: Spacing.one },
  input: {
    minHeight: 44,
    paddingHorizontal: Spacing.three,
    borderRadius: Spacing.two,
    borderWidth: StyleSheet.hairlineWidth,
    fontSize: 16,
  },
  addSpot: { position: 'absolute', right: Spacing.three, bottom: Spacing.three },
  add: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one + 2,
    minHeight: 52,
    paddingLeft: Spacing.three,
    paddingRight: Spacing.three + 4,
    borderRadius: 26,
    overflow: 'hidden',
    boxShadow: '0 4px 14px rgba(0,0,0,0.28)',
  },
  addPlus: { fontSize: 24, lineHeight: 26, fontWeight: 600 },
  // Room for the add button under the last card, so it never covers it.
  clearOfAdd: { paddingBottom: 88 },
  card: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.two },
  chip: {
    paddingVertical: Spacing.one + 2,
    paddingHorizontal: Spacing.three,
    borderRadius: 999,
    borderWidth: 1,
    overflow: 'hidden',
  },
});
