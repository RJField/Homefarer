import { cookPages, defaultSlot, formatIngredient, ovenInPrep, householdCast, MEAL_SLOTS, plansDay, stapleIndexes, unansweredNames, type MealSlot, type Visibility } from '@homefarer/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { Link, router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { ConflictNotes } from '@/components/dietary';
import { NutritionCard } from '@/components/nutrition-card';
import { RecipeHeader } from '@/components/recipe-header';
import { SettingsSection, ShareLinkCard } from '@/components/share-link-card';
import { StaplesSheet } from '@/components/staples-sheet';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chip, ErrorText, Loading, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api, type Recipe } from '@/lib/api';
import { downloadCookbook } from '@/lib/cookbook';
import { clearProgress, loadProgress, type CookProgress } from '@/lib/cook-progress';
import { addDays, longDay, shortDay, SLOT_LABEL, today } from '@/lib/dates';
import { minutesLabel } from '@/lib/format';
import { keys, useIngredientCategories, useIsOnline, useMe, useMealTimes, useRecipe } from '@/lib/queries';
import { RequireSession } from '@/lib/session';

export default function RecipeScreen() {
  return (
    <RequireSession>
      <RecipeDetail />
    </RequireSession>
  );
}

function RecipeDetail() {
  // staples=1: just saved, so ask about its new ingredients straight away.
  const { id, staples: justSaved } = useLocalSearchParams<{ id: string; staples?: string }>();
  // Null until decided: opens by itself after a save, once, if there's anything to ask.
  const [asking, setAsking] = useState<boolean | null>(null);
  const recipe = useRecipe(id);
  const me = useMe();
  const [servings, setServings] = useState<number | null>(null);
  // Null until the person taps an ingredient: until then, the household's staples are struck off.
  const [picked, setPicked] = useState<number[] | null>(null);
  const categories = useIngredientCategories(Boolean(me.data?.households.length));

  if (recipe.isPending) return <Loading />;
  if (!recipe.data) {
    return (
      <Screen>
        <ErrorText error={recipe.error ?? 'Recipe not found'} />
      </Screen>
    );
  }
  const r = recipe.data;
  const serves = servings ?? r.servings;
  const factor = serves / r.servings;
  const isOwner = r.ownerId === me.data?.user.id;
  const household = me.data?.households.find((h) => h.id === r.householdId) ?? me.data?.households[0];
  const canManage = isOwner || (r.visibility === 'household' && household?.role !== 'child');
  const staples = stapleIndexes(categories.data ?? [], r.ingredients);
  const have = picked ?? staples;
  const setHave = setPicked;
  const buyStaples = staples.filter((i) => !have.includes(i));
  // Asking is for the household's owner, who changes staples; worked out here so opening a recipe never calls the AI.
  const toAsk = household?.role === 'owner' && categories.data ? unansweredNames(categories.data, r.ingredients.map((i) => i.name)).length : 0;
  const sheetOpen = asking ?? (justSaved === '1' && toAsk > 0);
  const ingredientNames = r.ingredients.map((i) => i.name);
  // Turning the oven on shows in the mise en place, wherever the recipe put it.
  const method = ovenInPrep(r);
  const cast = household
    ? householdCast(household.members, household.pets)
    : me.data
      ? householdCast([{ userId: me.data.user.id, name: me.data.user.name, avatar: me.data.user.avatar }])
      : [];

  return (
    <Screen>
      <Stack.Screen options={{ title: r.title }} />
      <RecipeHeader
        recipeId={r.id}
        title={r.title}
        kicker={[household?.name, r.tags[0]].filter(Boolean).join(' · ') || null}
        facts={
          [minutesLabel(r), r.prepMinutes ? `prep ${r.prepMinutes} min` : null, r.tags.slice(0, 4).join(', ') || null]
            .filter(Boolean)
            .join(' · ') || null
        }
        ingredients={ingredientNames}
        cast={cast}
        cookId={r.ownerId}
      />
      {r.steps.length || r.prepSteps.length ? <StartCooking recipe={r} servings={serves} /> : null}
      {r.imageUrl ? <Image source={{ uri: r.imageUrl }} style={styles.image} contentFit="cover" /> : null}
      {r.description ? <ThemedText>{r.description}</ThemedText> : null}

      <Card>
        <View style={styles.servingsRow}>
          <ThemedText type="smallBold" style={styles.flex}>
            Ingredients
          </ThemedText>
          <Stepper value={serves} onChange={setServings} />
        </View>
        <ThemedText type="small" themeColor="textSecondary">
          {staples.length
            ? 'Staples are struck through: they stay off the grocery list, and the weekly check-in asks about them. Tap anything to change that.'
            : 'Tap anything you already have, so it stays off the grocery list.'}
        </ThemedText>
        <Ingredients recipe={r} factor={factor} have={have} staples={staples} onToggle={(i) => setHave(have.includes(i) ? have.filter((h) => h !== i) : [...have, i])} />
        {toAsk > 0 ? (
          <Pressable accessibilityRole="button" onPress={() => setAsking(true)}>
            <ThemedText type="smallBold" themeColor="tint">
              {toAsk === 1 ? '1 ingredient to check for staples' : `${toAsk} ingredients to check for staples`}
            </ThemedText>
          </Pressable>
        ) : null}
      </Card>
      <StaplesSheet recipeId={r.id} visible={sheetOpen} onClose={() => setAsking(false)} />

      {/* What's in a serving, estimated from the ingredients on the device. */}
      <NutritionCard ingredients={r.ingredients} servings={r.servings} />

      {r.conflicts?.length ? (
        <Card>
          <ThemedText type="smallBold">Dietary needs in your family</ThemedText>
          <ConflictNotes conflicts={r.conflicts} />
        </Card>
      ) : null}

      <AddToPlan recipe={r} servings={serves} skip={have} buyStaples={buyStaples} householdName={household?.name ?? null} />

      {method.prepSteps.length ? <MiseEnPlace steps={method.prepSteps} scaledFrom={serves === r.servings ? null : r.servings} /> : null}

      {method.steps.length ? (
        <Card>
          <ThemedText type="smallBold">Cooking</ThemedText>
          {method.steps.map((s, n) => (
            <View key={n} style={styles.step}>
              <ThemedText type="smallBold" style={styles.stepNo}>
                {n + 1}
              </ThemedText>
              <ThemedText style={styles.flex}>{s}</ThemedText>
            </View>
          ))}
        </Card>
      ) : null}

      {r.sourceUrl ? (
        <Pressable onPress={() => Linking.openURL(r.sourceUrl!)}>
          <ThemedText type="small" themeColor="textSecondary">
            Source: {new URL(r.sourceUrl).hostname}
          </ThemedText>
        </Pressable>
      ) : null}

      <View style={styles.row}>
        {canManage ? (
          <Link href={{ pathname: '/recipes/edit', params: { id: r.id } }} asChild>
            <Button kind="secondary" title="Edit" onPress={() => {}} style={styles.flex} />
          </Link>
        ) : null}
        <Button kind="secondary" title="Download PDF" onPress={() => downloadCookbook([r.id])} style={styles.flex} />
      </View>
      {canManage ? (
        <SettingsSection title="Recipe settings" type="recipe" id={r.id}>
          {isOwner && household ? <Sharing recipe={r} householdId={household.id} householdName={household.name} /> : null}
          <ShareLinkCard type="recipe" id={r.id} />
          <DeleteRecipe id={r.id} />
        </SettingsSection>
      ) : null}
    </Screen>
  );
}

/**
 * Opens cook mode with the servings set above. Left partway through, it offers to pick up there instead (kept on the
 * device for half a day), or to start over.
 */
function StartCooking({ recipe, servings }: { recipe: Recipe; servings: number }) {
  const [saved, setSaved] = useState<CookProgress | null>(null);
  // Read again whenever the page comes back into view, such as on leaving cook mode.
  useFocusEffect(
    useCallback(() => {
      let live = true;
      loadProgress(recipe.id).then((p) => live && setSaved(p));
      return () => {
        live = false;
      };
    }, [recipe.id]),
  );
  const open = (resume: boolean) =>
    router.push({ pathname: '/cook/[id]', params: { id: recipe.id, servings: String(servings), ...(resume ? { resume: '1' } : {}) } });
  const pages = cookPages(recipe);
  const at = saved ? pages[saved.page] : undefined;
  const steps = pages.filter((p) => p.kind === 'step').length;
  if (saved && saved.page > 0) {
    return (
      <View style={styles.cookRow}>
        <Button title={at?.kind === 'step' ? `Pick up at step ${at.number + 1} of ${steps}` : 'Pick up cooking'} onPress={() => open(true)} style={styles.flex} />
        <Button
          kind="secondary"
          title="Start over"
          onPress={() => {
            clearProgress(recipe.id);
            setSaved(null);
            open(false);
          }}
        />
      </View>
    );
  }
  return <Button title={`Start cooking · serves ${servings}`} onPress={() => open(false)} style={styles.cookButton} />;
}

function Stepper({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <View style={styles.stepper}>
      <Button kind="secondary" title="−" onPress={() => onChange(Math.max(1, value - 1))} style={styles.stepBtn} />
      <ThemedText type="small" style={styles.serves}>
        Serves {value}
      </ThemedText>
      <Button kind="secondary" title="+" onPress={() => onChange(Math.min(100, value + 1))} style={styles.stepBtn} />
    </View>
  );
}

function Ingredients({
  recipe, factor, have, staples, onToggle,
}: { recipe: Recipe; factor: number; have: number[]; staples: number[]; onToggle: (i: number) => void }) {
  return (
    <View>
      {recipe.ingredients.map((ing, i) => {
        // A group's heading goes above its first ingredient.
        const previous = i > 0 ? recipe.ingredients[i - 1]!.group : null;
        const heading = ing.group && ing.group !== previous ? ing.group : null;
        const scaled = ing.quantity === null ? null : Math.round(ing.quantity * factor * 100) / 100;
        const struck = have.includes(i);
        return (
          <View key={i}>
            {heading ? (
              <ThemedText type="small" themeColor="textSecondary" style={styles.group}>
                {heading}
              </ThemedText>
            ) : null}
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: struck }}
              onPress={() => onToggle(i)}
              style={styles.ingredientRow}>
              <ThemedText style={[styles.ingredient, styles.flex, struck && styles.struck]} themeColor={struck ? 'textSecondary' : 'text'}>
                {formatIngredient({ ...ing, quantity: scaled })}
                {ing.note ? <ThemedText themeColor="textSecondary">, {ing.note}</ThemedText> : null}
              </ThemedText>
              {staples.includes(i) ? (
                <ThemedText type="small" themeColor={struck ? 'tint' : 'textSecondary'}>
                  {struck ? 'staple' : 'staple, buying'}
                </ThemedText>
              ) : null}
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}

/** The prep, ticked off as you go. Ticks live on this screen only. */
function MiseEnPlace({ steps, scaledFrom }: { steps: string[]; scaledFrom: number | null }) {
  const theme = useTheme();
  const [done, setDone] = useState<number[]>([]);
  return (
    <Card>
      <ThemedText type="smallBold">Mise en place</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        Do all of this before you start cooking.
        {scaledFrom ? ` Amounts here are for ${scaledFrom}; use the ingredient amounts above.` : ''}
      </ThemedText>
      {steps.map((s, i) => {
        const ticked = done.includes(i);
        return (
          <Pressable
            key={i}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: ticked }}
            onPress={() => setDone(ticked ? done.filter((d) => d !== i) : [...done, i])}
            style={styles.miseRow}>
            <View style={[styles.box, { borderColor: ticked ? theme.tint : theme.textSecondary }, ticked && { backgroundColor: theme.tint }]}>
              {ticked ? <ThemedText style={{ color: theme.onTint, fontWeight: 700, fontSize: 13 }}>✓</ThemedText> : null}
            </View>
            <ThemedText style={[styles.flex, ticked && styles.struck]} themeColor={ticked ? 'textSecondary' : 'text'}>
              {s}
            </ThemedText>
          </Pressable>
        );
      })}
      {done.length === steps.length ? <ThemedText type="small">All prepped. Time to cook.</ThemedText> : null}
    </Card>
  );
}

/**
 * Puts the recipe on the meal plan for a day and slot. In a household it's
 * suggested in the household chat first: everyone votes, and the person who
 * suggested it decides. Once it's on the plan, its ingredients go on the grocery list.
 */
function AddToPlan({
  recipe, servings, skip, buyStaples, householdName,
}: { recipe: Recipe; servings: number; skip: number[]; buyStaples: number[]; householdName: string | null }) {
  const qc = useQueryClient();
  const online = useIsOnline();
  const times = useMealTimes();
  // The next two weeks, only the days the household plans.
  const days = Array.from({ length: 14 }, (_, i) => addDays(today(), i)).filter((d) => plansDay(times, d));
  const slots = MEAL_SLOTS.filter((s) => times.slots.includes(s));
  const [day, setDay] = useState(days[0]!);
  const [slot, setSlot] = useState<MealSlot>(defaultSlot(times));
  const meal = { recipeId: recipe.id, day, slot, servings, skip, buyStaples };
  const suggest = useMutation({
    mutationFn: () => api.suggestMeal(meal),
    onSuccess: ({ chatId }) => router.push({ pathname: '/chats/[id]', params: { id: chatId } }),
  });
  // Without a household, or to keep it to yourself, the meal goes straight on your own plan.
  const plan = useMutation({
    mutationFn: () => api.planMeal({ ...meal, shared: !householdName }),
    onSuccess: () => Promise.all([qc.invalidateQueries({ queryKey: keys.plan }), qc.invalidateQueries({ queryKey: keys.lists })]),
  });
  const when = `${shortDay(day)} · ${SLOT_LABEL[slot]} · serves ${servings}`;

  return (
    <Card>
      <ThemedText type="smallBold">{householdName ? 'Suggest for the meal plan' : 'Add to the meal plan'}</ThemedText>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dayChips}>
        {days.map((d) => (
          <Chip key={d} label={shortDay(d)} selected={d === day} onPress={() => setDay(d)} />
        ))}
      </ScrollView>
      <View style={styles.chips}>
        {slots.map((s) => (
          <Chip key={s} label={SLOT_LABEL[s]} selected={s === slot} onPress={() => setSlot(s)} />
        ))}
      </View>
      {householdName ? (
        <>
          <Button title={`Suggest for ${when}`} onPress={() => suggest.mutate()} busy={suggest.isPending} disabled={!online} />
          <ThemedText type="small" themeColor="textSecondary">
            It goes to the {householdName} chat. Everyone can vote yes, meh or no, and you decide whether it goes on the plan.
          </ThemedText>
          <Button kind="secondary" title="Just for me, add it now" onPress={() => plan.mutate()} busy={plan.isPending} disabled={!online} />
        </>
      ) : (
        <Button title={`Add to ${when}`} onPress={() => plan.mutate()} busy={plan.isPending} disabled={!online} />
      )}
      {plan.data ? (
        <Link href="/plan" asChild>
          <Pressable>
            <ThemedText type="small" themeColor="textSecondary">
              Planned for {longDay(plan.data.day)}.{skip.length ? ` ${skip.length} ${skip.length === 1 ? 'thing' : 'things'} at home won't go on the list.` : ''} Open the meal plan ›
            </ThemedText>
          </Pressable>
        </Link>
      ) : !householdName ? (
        <ThemedText type="small" themeColor="textSecondary">
          The ingredients go on your grocery list as soon as it's planned.
        </ThemedText>
      ) : null}
      <ErrorText error={suggest.error ?? plan.error} />
    </Card>
  );
}

function Sharing({ recipe, householdId, householdName }: { recipe: Recipe; householdId: string; householdName: string }) {
  const qc = useQueryClient();
  const set = useMutation({
    mutationFn: (visibility: Visibility) => api.setRecipeSharing(recipe.id, { householdId, visibility, sharedWith: [] }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.recipes }),
  });
  return (
    <Card>
      <ThemedText type="smallBold">Who can see this recipe</ThemedText>
      <View style={styles.chips}>
        <Chip label="Only me" selected={recipe.visibility === 'private'} onPress={() => set.mutate('private')} />
        <Chip label={`Everyone in ${householdName}`} selected={recipe.visibility === 'household'} onPress={() => set.mutate('household')} />
      </View>
      <ErrorText error={set.error} />
    </Card>
  );
}

function DeleteRecipe({ id }: { id: string }) {
  const qc = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const remove = useMutation({
    mutationFn: () => api.deleteRecipe(id),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: keys.recipes });
      router.back();
    },
  });
  if (!confirming) return <Button kind="danger" title="Delete recipe" onPress={() => setConfirming(true)} />;
  return (
    <Card>
      <ThemedText type="small">Delete this recipe? This can't be undone.</ThemedText>
      <View style={styles.row}>
        <Button kind="secondary" title="Keep it" onPress={() => setConfirming(false)} style={styles.flex} />
        <Button kind="danger" title="Delete" onPress={() => remove.mutate()} busy={remove.isPending} style={styles.flex} />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  ingredientRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  cookButton: { minHeight: 56 },
  cookRow: { flexDirection: 'row', gap: Spacing.two },
  flex: { flex: 1 },
  row: { flexDirection: 'row', gap: Spacing.two },
  image: { width: '100%', aspectRatio: 16 / 9, borderRadius: Spacing.three },
  servingsRow: { flexDirection: 'row', alignItems: 'center' },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  stepBtn: { minHeight: 32, minWidth: 36, paddingHorizontal: Spacing.two },
  serves: { minWidth: 64, textAlign: 'center' },
  group: { marginTop: Spacing.two },
  ingredient: { paddingVertical: Spacing.one },
  struck: { textDecorationLine: 'line-through' },
  step: { flexDirection: 'row', gap: Spacing.three, paddingVertical: Spacing.one },
  stepNo: { width: 20 },
  miseRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.three, paddingVertical: Spacing.one },
  box: { width: 20, height: 20, marginTop: 2, borderRadius: 5, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  dayChips: { flexDirection: 'row', gap: Spacing.two },
});
