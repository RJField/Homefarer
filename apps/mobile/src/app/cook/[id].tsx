import {
  cookCast,
  cookPages,
  householdCast,
  stepIngredients,
  stepScene,
  stepTimer,
  timerName,
  whoCooks,
  type CookPage,
} from '@homefarer/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Vibration, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  BigButton,
  Footer,
  IconButton,
  ICONS,
  LeaveDialog,
  PillButton,
  Progress,
  RecipeSheet,
  scaledIngredient,
  Timers,
  UpNext,
} from '@/components/cook-mode';
import { CookSceneView } from '@/components/cook-scene';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { ErrorText, Loading, Screen } from '@/components/ui';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useAndroidBack } from '@/hooks/use-android-back';
import { useTheme } from '@/hooks/use-theme';
import { track } from '@/lib/analytics';
import { api, type Recipe } from '@/lib/api';
import { clearProgress, loadProgress, saveProgress, timeLeft, type CookProgress, type CookTimer } from '@/lib/cook-progress';
import { SLOT_LABEL, today } from '@/lib/dates';
import { keys, useIsOnline, useLists, useMe, useMealPlan, useRecipe } from '@/lib/queries';
import { RequireSession } from '@/lib/session';

/**
 * Cook mode: a recipe one step at a time, big enough to read from across the
 * kitchen. First a check that everything's out, then the mise en place one
 * step at a time, a pause, the cooking, and the meal. Tap anywhere on a step
 * for the next one; the screen stays on until you leave.
 */
export default function CookScreen() {
  return (
    <RequireSession>
      <Stack.Screen options={{ headerShown: false, title: 'Cook mode' }} />
      <CookLoader />
    </RequireSession>
  );
}

function CookLoader() {
  // resume=1: pick up where they left off. servings: how many the recipe page was set to.
  const { id, servings, resume } = useLocalSearchParams<{ id: string; servings?: string; resume?: string }>();
  const recipe = useRecipe(id);
  // Undefined while reading what was saved; null when starting afresh.
  const [saved, setSaved] = useState<CookProgress | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    if (resume === '1') loadProgress(id).then((p) => live && setSaved(p));
    else clearProgress(id).then(() => live && setSaved(null));
    return () => {
      live = false;
    };
  }, [id, resume]);

  if (recipe.isPending || saved === undefined) return <Loading />;
  if (!recipe.data) {
    return (
      <Screen>
        <ErrorText error={recipe.error ?? 'Recipe not found'} />
      </Screen>
    );
  }
  const asked = Number(servings);
  const start: Omit<CookProgress, 'savedAt'> = saved ?? {
    page: 0,
    servings: Number.isFinite(asked) && asked > 0 ? asked : recipe.data.servings,
    have: [],
    timers: [],
  };
  return <CookMode recipe={recipe.data} start={start} />;
}

/** Stays awake while cook mode is open. Some browsers can't; that's fine. */
function useScreenOn() {
  useEffect(() => {
    activateKeepAwakeAsync('cook-mode').catch(() => undefined);
    return () => {
      deactivateKeepAwake('cook-mode').catch(() => undefined);
    };
  }, []);
}

/** The time, every second while any timer is counting. */
function useNow(ticking: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!ticking) return;
    // Straight away too: the time may be old from before anything was counting.
    const first = setTimeout(() => setNow(Date.now()), 0);
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      clearTimeout(first);
      clearInterval(tick);
    };
  }, [ticking]);
  return now;
}

const BUZZ = [0, 500, 250, 500, 250, 500];

function CookMode({ recipe, start }: { recipe: Recipe; start: Omit<CookProgress, 'savedAt'> }) {
  useScreenOn();
  const insets = useSafeAreaInsets();
  const me = useMe();
  const day = today();
  const plan = useMealPlan(day, day);
  const pages = useMemo(() => cookPages(recipe), [recipe]);
  const [page, setPage] = useState(Math.min(start.page, pages.length - 1));
  const [have, setHave] = useState<number[]>(start.have);
  const [timers, setTimers] = useState<CookTimer[]>(start.timers);
  const [sheet, setSheet] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const servings = start.servings;
  const factor = servings / recipe.servings;
  const at = pages[page]!;
  const steps = pages.filter((p): p is Extract<CookPage, { kind: 'step' }> => p.kind === 'step');
  // Counted from the pages, which have the oven in the prep (see ovenInPrep).
  const prepCount = steps.filter((p) => p.phase === 'prep').length;
  const cookCount = steps.filter((p) => p.phase === 'cook').length;

  // Today's meal of this recipe, if it's on the plan: who's cooking it, and its chore to tick off at the end.
  const meal = plan.data?.find((m) => m.recipeId === recipe.id) ?? null;
  const household = me.data?.households.find((h) => h.id === recipe.householdId) ?? me.data?.households[0];
  const myId = me.data?.user.id ?? '';
  const cast = useMemo(() => {
    if (!me.data) return null;
    const everyone = household
      ? householdCast(household.members, household.pets)
      : householdCast([{ userId: me.data.user.id, name: me.data.user.name, avatar: me.data.user.avatar }]);
    const cook = whoCooks(meal, everyone.map((m) => m.id), me.data.user.id);
    return cookCast(everyone, cook, recipe.id) ?? cookCast(everyone, me.data.user.id, recipe.id);
  }, [me.data, household, meal, recipe.id]);

  // Kept on the device as it changes, so leaving or the app closing never loses the place.
  useEffect(() => {
    if (at.kind === 'done') clearProgress(recipe.id);
    else saveProgress(recipe.id, { page, servings, have, timers });
  }, [recipe.id, page, servings, have, timers, at.kind]);

  const counting = timers.some((t) => t.endsAt !== null);
  const now = useNow(counting);
  // Buzz once for each timer as it goes off.
  const buzzed = useRef(new Set<string>());
  useEffect(() => {
    for (const t of timers) {
      if (timeLeft(t, now) <= 0 && !buzzed.current.has(t.id)) {
        buzzed.current.add(t.id);
        Vibration.vibrate(BUZZ);
      }
    }
  }, [timers, now]);

  useEffect(() => {
    track('cook_mode', { step: 'open', resumed: start.page > 0 });
    // Once, when cook mode opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const go = (to: number) => setPage(Math.max(0, Math.min(pages.length - 1, to)));
  const next = () => go(page + 1);
  const back = () => go(page - 1);
  const leave = () => {
    track('cook_mode', { step: 'leave', page });
    setLeaving(false);
    if (router.canGoBack()) router.back();
    else router.replace({ pathname: '/recipes/[id]', params: { id: recipe.id } });
  };
  // Partway through, check first; at the start or the end there's nothing to lose.
  const askToLeave = () => (at.kind === 'check' || at.kind === 'done' ? leave() : setLeaving(true));
  useAndroidBack(at.kind !== 'check' && at.kind !== 'done', () => setLeaving(true));

  const startTimer = (seconds: number, label: string, step: number) =>
    setTimers((ts) => {
      // Named after what's cooking, so it's clear which one went off.
      const name = timerName(steps[step]?.text ?? '', recipe.ingredients, step, ts.map((t) => t.name ?? ''));
      return [...ts, { id: `${step}-${Date.now()}`, label, name, step, endsAt: Date.now() + seconds * 1000, left: null }];
    });

  const stepLabel = at.kind === 'step' ? `step ${at.number + 1} of ${steps.length}` : 'the break between prep and cooking';
  const subtitle =
    at.kind === 'check' ? `Serves ${servings}` : at.kind === 'step' ? `Step ${at.number + 1} of ${steps.length}` : at.kind === 'break' ? 'Prep done' : 'Done';
  const ingredientLines = recipe.ingredients.map((ing) => scaledIngredient(ing, factor));

  return (
    <ThemedView style={[styles.fill, { paddingTop: insets.top }]}>
      <View style={styles.column}>
        <View style={styles.topBar}>
          <IconButton icon={ICONS.close} label="Leave cook mode" onPress={askToLeave} />
          <View style={styles.titleBox}>
            <ThemedText type="smallBold" numberOfLines={1}>
              {recipe.title}
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary" style={styles.subtitle}>
              {subtitle}
            </ThemedText>
          </View>
          <PillButton icon={ICONS.book} label="Recipe" accessibilityLabel="Show the whole recipe" onPress={() => setSheet(true)} />
        </View>
        {at.kind !== 'check' ? <Progress prep={prepCount} cook={cookCount} at={at} /> : null}
        <Timers timers={timers} now={now} onChange={setTimers} stepText={(n) => steps[n]?.text} />
      </View>

      {at.kind === 'check' ? (
        <CheckPage
          recipe={recipe}
          servings={servings}
          lines={ingredientLines}
          have={have}
          setHave={setHave}
          cast={cast}
          onStart={next}
          firstPhase={prepCount ? 'prep' : 'cook'}
        />
      ) : at.kind === 'step' ? (
        <StepPage
          page={at}
          nextPage={pages[page + 1]}
          recipe={recipe}
          factor={factor}
          cast={cast}
          timerRunning={timers.some((t) => t.step === at.number)}
          onTimer={startTimer}
          onNext={next}
          onBack={back}
        />
      ) : at.kind === 'break' ? (
        <BreakPage recipe={recipe} cookSteps={cookCount} firstStep={steps.find((p) => p.phase === 'cook')?.text ?? ''} cast={cast} onNext={next} onBack={back} />
      ) : (
        <DonePage
          recipe={recipe}
          servings={servings}
          cast={cast}
          meal={meal}
          myId={myId}
          onBack={back}
          onFinish={() => {
            track('cook_mode', { step: 'finish' });
            leave();
          }}
        />
      )}

      <RecipeSheet
        visible={sheet}
        onClose={() => setSheet(false)}
        cast={cast}
        ingredients={ingredientLines}
        pages={pages}
        at={page}
        onJump={(to) => {
          go(to);
          setSheet(false);
        }}
      />
      <LeaveDialog
        visible={leaving}
        cast={cast}
        stepLabel={stepLabel}
        timers={timers.filter((t) => timeLeft(t, now) > 0).length}
        onStay={() => setLeaving(false)}
        onLeave={leave}
      />
    </ThemedView>
  );
}

type Cast = ReturnType<typeof cookCast>;

/** "Got everything?": the ingredients to tick off, with a way to put what's missing on the grocery list. */
function CheckPage({
  recipe,
  servings,
  lines,
  have,
  setHave,
  cast,
  onStart,
  firstPhase,
}: {
  recipe: Recipe;
  servings: number;
  lines: string[];
  have: number[];
  setHave: (have: number[]) => void;
  cast: Cast;
  onStart: () => void;
  firstPhase: 'prep' | 'cook';
}) {
  const theme = useTheme();
  const qc = useQueryClient();
  const online = useIsOnline();
  const lists = useLists();
  const missing = recipe.ingredients.length - have.length;
  // The household's grocery list for a household recipe, or your own.
  const open = (lists.data ?? []).filter((l) => !l.archivedAt && l.kind !== 'store');
  const list =
    open.find((l) => l.kind === 'household' && l.householdId === recipe.householdId) ?? open.find((l) => l.kind === 'personal') ?? open[0] ?? null;
  const add = useMutation({
    mutationFn: () => api.recipeToList(recipe.id, { listId: list!.id, servings, skip: have }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.lists }),
  });
  const verb = firstPhase === 'prep' ? 'start prep' : 'start cooking';
  const startLabel = missing === 0 ? `Everything's here, ${verb}` : `${verb.charAt(0).toUpperCase()}${verb.slice(1)} with ${missing} missing`;

  return (
    <>
      <ScrollView style={styles.fill} contentContainerStyle={styles.page}>
        {cast ? <CookSceneView scene="gather" cast={cast} /> : null}
        <ThemedText style={styles.heading} accessibilityRole="header">
          Got everything?
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          Tick what&apos;s in front of you. Anything left over can go on the grocery list.
        </ThemedText>
        <View>
          {recipe.ingredients.map((ing, i) => {
            const ticked = have.includes(i);
            const [amount, ...name] = splitAmount(lines[i]!, ing.quantity !== null);
            return (
              <Pressable
                key={i}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: ticked }}
                accessibilityLabel={lines[i]}
                onPress={() => setHave(ticked ? have.filter((h) => h !== i) : [...have, i])}
                style={[styles.ingredient, { borderBottomColor: theme.border }]}>
                <View style={[styles.box, { borderColor: ticked ? theme.tint : theme.textSecondary }, ticked && { backgroundColor: theme.tint }]}>
                  {ticked ? <ThemedText style={[styles.tick, { color: theme.onTint }]}>✓</ThemedText> : null}
                </View>
                {amount ? <ThemedText style={[styles.amount, ticked && { color: theme.textSecondary }]}>{amount}</ThemedText> : null}
                <ThemedText style={[styles.ingredientName, styles.flex]} themeColor={ticked ? 'textSecondary' : 'text'}>
                  {name.join(' ')}
                  {ing.note ? <ThemedText themeColor="textSecondary">, {ing.note}</ThemedText> : null}
                </ThemedText>
              </Pressable>
            );
          })}
        </View>
        {missing > 0 ? (
          <Pressable accessibilityRole="button" onPress={() => setHave(recipe.ingredients.map((_, i) => i))} hitSlop={8}>
            <ThemedText type="smallBold" themeColor="tint">
              ✓ Tick all
            </ThemedText>
          </Pressable>
        ) : null}
        {add.data ? (
          <ThemedText type="small" themeColor="textSecondary">
            Added to {list?.name}.{add.data.merged ? ` ${add.data.merged} were already on it.` : ''}
          </ThemedText>
        ) : null}
        <ErrorText error={add.error} />
      </ScrollView>
      <Footer>
        <View style={styles.flex}>
          <View style={styles.row}>
            <BigButton title={startLabel} onPress={onStart} flex />
          </View>
          {missing > 0 && list && !add.data ? (
            <Pressable accessibilityRole="button" onPress={() => add.mutate()} disabled={!online || add.isPending} style={styles.addMissing}>
              <ThemedText type="smallBold" themeColor="textSecondary" style={!online ? styles.faded : null}>
                {add.isPending ? 'Adding…' : `Add the ${missing} missing to ${list.name}`}
              </ThemedText>
            </Pressable>
          ) : null}
        </View>
      </Footer>
    </>
  );
}

/** "400 g spaghetti" to ["400 g", "spaghetti"], so amounts line up in a column. */
function splitAmount(line: string, hasAmount: boolean): string[] {
  if (!hasAmount) return ['', line];
  const m = line.match(/^(\S+(?:\s(?:g|kg|ml|l|tsp|tbsp|cup|oz|lb|fl oz|pinch))?)\s(.*)$/);
  return m ? [m[1]!, m[2]!] : ['', line];
}

/** Long steps get a smaller size, so they still fit without scrolling. */
function stepSize(text: string): { fontSize: number; lineHeight: number } {
  const size = text.length <= 50 ? 34 : text.length <= 110 ? 30 : text.length <= 180 ? 26 : 22;
  return { fontSize: size, lineHeight: Math.round(size * 1.2) };
}

function StepPage({
  page,
  nextPage,
  recipe,
  factor,
  cast,
  timerRunning,
  onTimer,
  onNext,
  onBack,
}: {
  page: Extract<CookPage, { kind: 'step' }>;
  nextPage: CookPage | undefined;
  recipe: Recipe;
  factor: number;
  cast: Cast;
  timerRunning: boolean;
  onTimer: (seconds: number, label: string, step: number) => void;
  onNext: () => void;
  onBack: () => void;
}) {
  const theme = useTheme();
  const timer = stepTimer(page.text);
  const used = stepIngredients(page.text, recipe.ingredients);
  const last = page.index === page.of - 1;
  const phase = `${page.phase === 'prep' ? 'MISE EN PLACE' : 'COOKING'} · ${page.index + 1} OF ${page.of}${last && page.phase === 'cook' ? ' · LAST STEP' : ''}`;
  const upNext =
    nextPage?.kind === 'step'
      ? { label: 'UP NEXT', text: nextPage.text }
      : nextPage?.kind === 'break'
        ? { label: 'THEN', text: 'All prepped. Time to cook.' }
        : { label: 'THEN', text: "That's everything. Time to eat." };
  const nextLabel = nextPage?.kind === 'done' ? 'Finish' : nextPage?.kind === 'break' ? 'Prep done' : 'Next step';

  return (
    <>
      <ScrollView style={styles.fill} contentContainerStyle={styles.grow}>
        {/* Tap anywhere on the step for the next one: hands are often messy. */}
        <Pressable accessibilityRole="button" accessibilityHint="Goes to the next step" onPress={onNext} style={[styles.page, styles.grow]}>
          {cast ? <CookSceneView scene={stepScene(page.text, page.phase)} cast={cast} /> : null}
          <ThemedText style={[styles.phase, { color: theme.tint }]}>{phase}</ThemedText>
          <ThemedText style={[styles.step, stepSize(page.text)]} accessibilityRole="header">
            {page.text}
          </ThemedText>
          {used.length || timer ? (
            <View style={styles.chips}>
              {timer ? (
                <Pressable
                  accessibilityRole="button"
                  disabled={timerRunning}
                  onPress={() => onTimer(timer.seconds, timer.label, page.number)}
                  style={({ pressed }) => [styles.timerButton, { backgroundColor: theme.tint, opacity: timerRunning ? 0.5 : pressed ? 0.85 : 1 }]}>
                  <ThemedText style={[styles.timerText, { color: theme.onTint }]}>
                    {timerRunning ? `${timer.label} timer running` : `Start ${timer.label} timer`}
                  </ThemedText>
                </Pressable>
              ) : null}
              {used.map((i) => (
                <View key={i} style={[styles.chip, { borderColor: theme.border, backgroundColor: theme.backgroundElement }]}>
                  <ThemedText type="small">{scaledIngredient(recipe.ingredients[i]!, factor)}</ThemedText>
                </View>
              ))}
            </View>
          ) : null}
          <View style={styles.push} />
          <UpNext label={upNext.label} text={upNext.text} />
        </Pressable>
      </ScrollView>
      <Footer>
        <BigButton title="‹ Back" kind="secondary" onPress={onBack} />
        <BigButton title={`${nextLabel} ›`} onPress={onNext} flex />
      </Footer>
    </>
  );
}

/** Between the prep and the cooking: a moment to cheer. */
function BreakPage({
  recipe,
  cookSteps: steps,
  firstStep,
  cast,
  onNext,
  onBack,
}: {
  recipe: Recipe;
  cookSteps: number;
  firstStep: string;
  cast: Cast;
  onNext: () => void;
  onBack: () => void;
}) {
  return (
    <>
      <ScrollView style={styles.fill} contentContainerStyle={styles.grow}>
        <Pressable accessibilityRole="button" accessibilityHint="Starts the cooking" onPress={onNext} style={[styles.page, styles.grow]}>
          {cast ? <CookSceneView scene="prepped" cast={cast} /> : null}
          <View style={styles.centre}>
            <ThemedText style={[styles.heading, styles.centred]} accessibilityRole="header">
              All prepped.{'\n'}Time to cook.
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary" style={styles.centred}>
              {steps === 1 ? '1 cooking step' : `${steps} cooking steps`}
              {recipe.cookMinutes ? `, about ${recipe.cookMinutes} minutes` : ''}.
            </ThemedText>
          </View>
          <View style={styles.push} />
          <UpNext label="FIRST UP" text={firstStep} />
        </Pressable>
      </ScrollView>
      <Footer>
        <BigButton title="‹ Back" kind="secondary" onPress={onBack} />
        <BigButton title="Start cooking ›" onPress={onNext} flex />
      </Footer>
    </>
  );
}

/** The meal's ready: tick off the cooking chore, or just finish. */
function DonePage({
  recipe,
  servings,
  cast,
  meal,
  myId,
  onBack,
  onFinish,
}: {
  recipe: Recipe;
  servings: number;
  cast: Cast;
  meal: { day: string; slot: keyof typeof SLOT_LABEL; cook?: { choreId: string; assigneeIds: string[] } | null } | null;
  myId: string;
  onBack: () => void;
  onFinish: () => void;
}) {
  const qc = useQueryClient();
  const online = useIsOnline();
  const chore = meal?.cook ?? null;
  const cooked = useMutation({
    mutationFn: () => api.setChoreStatus(chore!.choreId, meal!.day, 'done'),
    onSuccess: async () => {
      await Promise.all([qc.invalidateQueries({ queryKey: keys.chores }), qc.invalidateQueries({ queryKey: keys.plan })]);
      onFinish();
    },
  });
  const ready = meal ? `${SLOT_LABEL[meal.slot]}'s ready.` : 'Time to eat.';
  return (
    <>
      <ScrollView style={styles.fill} contentContainerStyle={[styles.page, styles.grow]}>
        {cast ? <CookSceneView scene="dinner" cast={cast} /> : null}
        <View style={styles.centre}>
          <ThemedText style={[styles.heading, styles.centred]} accessibilityRole="header">
            {ready}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary" style={styles.centred}>
            {recipe.title} for {servings}.
            {chore && !chore.assigneeIds.includes(myId) && chore.assigneeIds.length ? ' Marking it cooked ticks off the cooking chore for whoever had it.' : ''}
          </ThemedText>
        </View>
        <ErrorText error={cooked.error} />
      </ScrollView>
      <Footer>
        <BigButton title="‹ Back" kind="secondary" onPress={onBack} />
        {chore ? (
          <BigButton title="Mark as cooked" icon={ICONS.check} onPress={() => cooked.mutate()} disabled={!online || cooked.isPending} flex />
        ) : (
          <BigButton title="Finish" icon={ICONS.check} onPress={onFinish} flex />
        )}
      </Footer>
    </>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  flex: { flex: 1 },
  row: { flexDirection: 'row' },
  grow: { flexGrow: 1 },
  push: { flexGrow: 1, minHeight: Spacing.three },
  faded: { opacity: 0.5 },
  column: { width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center', paddingHorizontal: Spacing.three, gap: Spacing.two, paddingBottom: Spacing.two },
  topBar: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two + 2, paddingTop: Spacing.two },
  titleBox: { flex: 1, minWidth: 0 },
  subtitle: { fontSize: 12, lineHeight: 16 },
  page: { width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center', paddingHorizontal: Spacing.three + 4, paddingTop: Spacing.two, paddingBottom: Spacing.three, gap: Spacing.three },
  heading: { fontSize: 28, lineHeight: 33, fontWeight: 700 },
  centre: { gap: Spacing.two, marginTop: Spacing.two },
  centred: { textAlign: 'center' },
  phase: { fontSize: 12, lineHeight: 16, fontWeight: 700, letterSpacing: 1.4 },
  step: { fontWeight: 600, letterSpacing: -0.3 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, alignItems: 'center' },
  chip: { borderWidth: 1.5, borderRadius: 999, paddingVertical: 7, paddingHorizontal: 13 },
  timerButton: { height: 48, borderRadius: 16, paddingHorizontal: 18, justifyContent: 'center' },
  timerText: { fontSize: 16, lineHeight: 22, fontWeight: 700 },
  ingredient: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 13, borderBottomWidth: 1 },
  box: { width: 28, height: 28, borderRadius: 8, borderWidth: 2.5, alignItems: 'center', justifyContent: 'center' },
  tick: { fontSize: 16, lineHeight: 20, fontWeight: 800 },
  amount: { fontSize: 18, lineHeight: 24, fontWeight: 700, minWidth: 72 },
  ingredientName: { fontSize: 18, lineHeight: 24 },
  addMissing: { alignItems: 'center', paddingTop: Spacing.two },
});
