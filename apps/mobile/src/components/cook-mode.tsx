import { clockLabel, formatIngredient, type CookCast, type CookPage, type RecipeIngredient } from '@homefarer/shared';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { useState, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CookSceneView } from '@/components/cook-scene';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { timeLeft, type CookTimer } from '@/lib/cook-progress';

/** Pieces of the cook mode screen: its bars, buttons, timers, the whole-recipe sheet and the "leave?" check. */

type Symbol = SymbolViewProps['name'];
export const ICONS = {
  close: { ios: 'xmark', android: 'close', web: 'close' },
  book: { ios: 'book', android: 'menu_book', web: 'menu_book' },
  timer: { ios: 'timer', android: 'timer', web: 'timer' },
  check: { ios: 'checkmark', android: 'check', web: 'check' },
} satisfies Record<string, Symbol>;

/** An ingredient's amount for the servings being cooked: "800 g canned tomatoes". */
export function scaledIngredient(ing: RecipeIngredient, factor: number): string {
  const quantity = ing.quantity === null ? null : Math.round(ing.quantity * factor * 100) / 100;
  return formatIngredient({ ...ing, quantity });
}

/** A round button with an icon, for the top bar. */
export function IconButton({ icon, label, onPress }: { icon: Symbol; label: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [styles.iconButton, { backgroundColor: theme.backgroundElement, borderColor: theme.border, opacity: pressed ? 0.7 : 1 }]}>
      <SymbolView name={icon} tintColor={theme.text} size={18} />
    </Pressable>
  );
}

/** A pill with an icon and a word, for the top bar: "Recipe". */
export function PillButton({ icon, label, onPress, accessibilityLabel }: { icon: Symbol; label: string; onPress: () => void; accessibilityLabel?: string }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [styles.pill, { backgroundColor: theme.backgroundElement, borderColor: theme.border, opacity: pressed ? 0.7 : 1 }]}>
      <SymbolView name={icon} tintColor={theme.text} size={16} />
      <ThemedText type="smallBold">{label}</ThemedText>
    </Pressable>
  );
}

/** The big buttons along the bottom. */
export function BigButton({ title, onPress, kind = 'primary', disabled, flex, icon }: { title: string; onPress: () => void; kind?: 'primary' | 'secondary'; disabled?: boolean; flex?: boolean; icon?: Symbol }) {
  const theme = useTheme();
  const primary = kind === 'primary';
  const color = primary ? theme.onTint : theme.text;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.bigButton,
        flex ? styles.flex : styles.backButton,
        primary ? { backgroundColor: theme.tint } : { backgroundColor: theme.backgroundElement, borderColor: theme.border, borderWidth: 1.5 },
        { opacity: disabled ? 0.45 : pressed ? 0.85 : 1 },
      ]}>
      {icon ? <SymbolView name={icon} tintColor={color} size={18} /> : null}
      <ThemedText style={[styles.bigButtonText, { color }]}>{title}</ThemedText>
    </Pressable>
  );
}

/** The bar along the bottom: back, and the way on. */
export function Footer({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.footer, { borderTopColor: theme.border, backgroundColor: theme.background, paddingBottom: Math.max(insets.bottom, Spacing.three) }]}>
      <View style={styles.footerRow}>{children}</View>
    </View>
  );
}

/** Two bars, one segment a step: the mise en place, then the cooking. */
export function Progress({ prep, cook, at }: { prep: number; cook: number; at: CookPage }) {
  const theme = useTheme();
  // How far along each phase is, and which step is lit.
  const prepDone = at.kind === 'step' && at.phase === 'prep' ? at.index : at.kind === 'check' ? 0 : prep;
  const cookDone = at.kind === 'step' && at.phase === 'cook' ? at.index : at.kind === 'done' ? cook : 0;
  const inPrep = at.kind === 'step' && at.phase === 'prep';
  const inCook = (at.kind === 'step' && at.phase === 'cook') || at.kind === 'done';
  const bar = (count: number, done: number, current: boolean) => (
    <View style={styles.bar}>
      {Array.from({ length: count }, (_, i) => (
        <View
          key={i}
          style={[styles.segment, { backgroundColor: i < done ? theme.tint : i === done && current ? theme.tint : theme.backgroundSelected, opacity: i < done ? 0.45 : 1 }]}
        />
      ))}
    </View>
  );
  const phase = (word: string, count: number, done: number, current: boolean) =>
    count ? (
      <View style={styles.flex}>
        {bar(count, done, current)}
        <ThemedText style={[styles.phaseWord, { color: current ? theme.tint : theme.textSecondary }]}>
          {word}
          {done >= count ? ' ✓' : ''}
        </ThemedText>
      </View>
    ) : null;
  return (
    <View style={styles.progress} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {phase('PREP', prep, prepDone, inPrep)}
      {phase('COOK', cook, cookDone, inCook)}
    </View>
  );
}

/** The running timers, under the progress bars. Tap one to pause it, add a minute or stop it; one that's gone off stops with a tap. */
export function Timers({
  timers,
  now,
  onChange,
}: {
  timers: CookTimer[];
  now: number;
  onChange: (timers: CookTimer[]) => void;
}) {
  const theme = useTheme();
  const [open, setOpen] = useState<string | null>(null);
  if (!timers.length) return null;
  const update = (id: string, change: (t: CookTimer) => CookTimer | null) =>
    onChange(timers.flatMap((t) => (t.id === id ? [change(t)].filter((x): x is CookTimer => x !== null) : [t])));
  const opened = timers.find((t) => t.id === open);
  return (
    <View style={styles.timers}>
      <View style={styles.timerRow}>
        {timers.map((t) => {
          const left = timeLeft(t, now);
          const rang = left <= 0;
          const paused = t.endsAt === null;
          return (
            <Pressable
              key={t.id}
              accessibilityRole="button"
              accessibilityLabel={rang ? `${t.label} timer is done. Stop it.` : `${t.label} timer, ${clockLabel(left / 1000)} left${paused ? ', paused' : ''}`}
              onPress={() => (rang ? update(t.id, () => null) : setOpen(open === t.id ? null : t.id))}
              style={[styles.timerPill, { backgroundColor: rang ? theme.accent : paused ? theme.backgroundElement : theme.tint, borderColor: paused ? theme.border : 'transparent' }]}>
              <SymbolView name={ICONS.timer} tintColor={rang ? theme.onAccent : paused ? theme.text : theme.onTint} size={16} />
              <ThemedText type="smallBold" style={[styles.clock, { color: rang ? theme.onAccent : paused ? theme.text : theme.onTint }]}>
                {rang ? `${t.label} done · tap to stop` : clockLabel(left / 1000)}
              </ThemedText>
            </Pressable>
          );
        })}
      </View>
      {opened && timeLeft(opened, now) > 0 ? (
        <View style={styles.timerRow}>
          <SmallButton
            title={opened.endsAt === null ? 'Carry on' : 'Pause'}
            onPress={() =>
              update(opened.id, (t) =>
                t.endsAt === null ? { ...t, endsAt: now + (t.left ?? 0), left: null } : { ...t, endsAt: null, left: t.endsAt - now },
              )
            }
          />
          <SmallButton
            title="+1 min"
            onPress={() => update(opened.id, (t) => (t.endsAt === null ? { ...t, left: (t.left ?? 0) + 60_000 } : { ...t, endsAt: t.endsAt + 60_000 }))}
          />
          <SmallButton
            title="Stop"
            onPress={() => {
              setOpen(null);
              update(opened.id, () => null);
            }}
          />
        </View>
      ) : null}
    </View>
  );
}

function SmallButton({ title, onPress }: { title: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={[styles.smallButton, { borderColor: theme.border, backgroundColor: theme.backgroundElement }]}>
      <ThemedText type="smallBold">{title}</ThemedText>
    </Pressable>
  );
}

/** "Up next" at the bottom of a step: smaller and quieter than the step itself. */
export function UpNext({ label, text }: { label: string; text: string }) {
  const theme = useTheme();
  return (
    <View style={[styles.next, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
      <ThemedText style={[styles.nextLabel, { color: theme.textSecondary }]}>{label}</ThemedText>
      <ThemedText style={[styles.nextText, { color: theme.textSecondary }]}>{text}</ThemedText>
    </View>
  );
}

/** The whole recipe over cook mode: what's done is struck through, where you are is lit, and any step jumps there. */
export function RecipeSheet({
  visible,
  onClose,
  cast,
  ingredients,
  pages,
  at,
  onJump,
}: {
  visible: boolean;
  onClose: () => void;
  cast: CookCast | null;
  /** Scaled, ready to show. */
  ingredients: string[];
  pages: CookPage[];
  at: number;
  onJump: (page: number) => void;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const steps = pages.map((p, i) => [p, i] as const).filter((x): x is [Extract<CookPage, { kind: 'step' }>, number] => x[0].kind === 'step');
  const prep = steps.filter(([p]) => p.phase === 'prep');
  const cook = steps.filter(([p]) => p.phase === 'cook');
  const current = pages[at];
  const backLabel = current?.kind === 'step' ? `Back to step ${current.number + 1}` : 'Back';
  const section = (title: string, list: typeof steps) =>
    list.length ? (
      <View style={styles.sheetSection}>
        <ThemedText type="smallBold">{title}</ThemedText>
        {list.map(([p, i]) => {
          const done = i < at;
          const here = i === at;
          return (
            <Pressable
              key={i}
              accessibilityRole="button"
              accessibilityLabel={`${here ? 'Current step' : `Go to step ${p.number + 1}`}: ${p.text}`}
              onPress={() => onJump(i)}
              style={[styles.sheetStep, here && { backgroundColor: theme.backgroundSelected }]}>
              <ThemedText type="smallBold" style={[styles.sheetNo, { color: here ? theme.tint : theme.textSecondary }]}>
                {p.index + 1}
              </ThemedText>
              <ThemedText
                style={[styles.flex, done && styles.struck, here && styles.bold]}
                themeColor={done ? 'textSecondary' : 'text'}>
                {p.text}
              </ThemedText>
            </Pressable>
          );
        })}
      </View>
    ) : null;
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable accessibilityLabel="Close the recipe" onPress={onClose} style={styles.scrim} />
      <View pointerEvents="box-none" style={styles.sheetAnchor}>
        <View accessibilityViewIsModal style={[styles.sheet, { backgroundColor: theme.backgroundElement, borderColor: theme.border, paddingBottom: insets.bottom + Spacing.three }]}>
          <View style={[styles.grab, { backgroundColor: theme.border }]} />
          <ScrollView contentContainerStyle={styles.sheetBody}>
            {cast ? <CookSceneView scene="reading" cast={cast} height={96} /> : null}
            <View style={styles.sheetHead}>
              <ThemedText type="smallBold" style={styles.sheetTitle} accessibilityRole="header">
                Whole recipe
              </ThemedText>
              <Pressable accessibilityRole="button" onPress={onClose} hitSlop={8}>
                <ThemedText type="smallBold" themeColor="tint">
                  {backLabel}
                </ThemedText>
              </Pressable>
            </View>
            <ThemedText type="small" themeColor="textSecondary">
              {ingredients.join(' · ')}
            </ThemedText>
            {section('Mise en place', prep)}
            {section('Cooking', cook)}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

/** Asked when leaving partway through. */
export function LeaveDialog({
  visible,
  cast,
  stepLabel,
  timers,
  onStay,
  onLeave,
}: {
  visible: boolean;
  cast: CookCast | null;
  stepLabel: string;
  timers: number;
  onStay: () => void;
  onLeave: () => void;
}) {
  const theme = useTheme();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onStay}>
      <Pressable accessibilityLabel="Keep cooking" onPress={onStay} style={styles.scrim} />
      <View pointerEvents="box-none" style={styles.dialogAnchor}>
        <View accessibilityViewIsModal style={[styles.dialog, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
          {cast ? <CookSceneView scene="leaving" cast={cast} /> : null}
          <ThemedText style={styles.dialogTitle} accessibilityRole="header">
            Leave cook mode?
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            You&apos;re on {stepLabel}
            {timers ? `, and ${timers === 1 ? 'a timer is' : `${timers} timers are`} still running` : ''}. The recipe will offer to pick up where you left off.
          </ThemedText>
          <View style={styles.dialogButtons}>
            <BigButton title="Keep cooking" onPress={onStay} flex />
          </View>
          <View style={styles.dialogButtons}>
            <BigButton title="Leave for now" kind="secondary" onPress={onLeave} flex />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bold: { fontWeight: 700 },
  struck: { textDecorationLine: 'line-through' },
  iconButton: { width: 44, height: 44, borderRadius: 22, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  pill: { height: 44, borderRadius: 22, borderWidth: 1.5, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14 },
  bigButton: { height: 60, borderRadius: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.two, paddingHorizontal: Spacing.three },
  backButton: { minWidth: 104 },
  bigButtonText: { fontSize: 18, lineHeight: 24, fontWeight: 700 },
  footer: { borderTopWidth: 1, paddingTop: Spacing.two + 4, paddingHorizontal: Spacing.three, alignItems: 'center' },
  footerRow: { flexDirection: 'row', gap: Spacing.two + 2, width: '100%', maxWidth: 640 },
  progress: { flexDirection: 'row', gap: Spacing.two + 2 },
  bar: { flexDirection: 'row', gap: 3 },
  segment: { flex: 1, height: 6, borderRadius: 3 },
  phaseWord: { fontSize: 11, lineHeight: 16, fontWeight: 700, letterSpacing: 1, marginTop: 4 },
  timers: { gap: Spacing.two },
  timerRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  timerPill: { height: 40, borderRadius: 20, borderWidth: 1.5, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14 },
  clock: { fontVariant: ['tabular-nums'] },
  smallButton: { height: 36, borderRadius: 18, borderWidth: 1.5, paddingHorizontal: 14, justifyContent: 'center' },
  next: { borderRadius: 18, borderWidth: 1.5, borderStyle: 'dashed', paddingVertical: 14, paddingHorizontal: 16, gap: 4 },
  nextLabel: { fontSize: 11, lineHeight: 14, fontWeight: 700, letterSpacing: 1.2 },
  nextText: { fontSize: 19, lineHeight: 25, fontWeight: 500 },
  scrim: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(20, 12, 10, 0.45)' },
  sheetAnchor: { flex: 1, justifyContent: 'flex-end', alignItems: 'center' },
  sheet: { width: '100%', maxWidth: 640, maxHeight: '85%', borderTopLeftRadius: 26, borderTopRightRadius: 26, borderWidth: 1, paddingTop: Spacing.two },
  grab: { width: 40, height: 5, borderRadius: 3, alignSelf: 'center', marginBottom: Spacing.two },
  sheetBody: { paddingHorizontal: Spacing.four, gap: Spacing.three, paddingBottom: Spacing.three },
  sheetHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sheetTitle: { fontSize: 18 },
  sheetSection: { gap: 2 },
  sheetStep: { flexDirection: 'row', gap: Spacing.two + 4, paddingVertical: 6, paddingHorizontal: Spacing.two, borderRadius: 12 },
  sheetNo: { width: 18 },
  dialogAnchor: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: Spacing.four },
  dialog: { width: '100%', maxWidth: 420, borderRadius: 24, borderWidth: 1, padding: Spacing.three, gap: Spacing.three },
  dialogTitle: { fontSize: 24, lineHeight: 30, fontWeight: 700 },
  dialogButtons: { flexDirection: 'row' },
});
