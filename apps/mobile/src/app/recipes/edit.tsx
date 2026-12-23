import { buildMiseEnPlace, MAX_TAG_SUGGESTIONS, normalizeTag, suggestTags, type RecipeDraft } from '@homefarer/shared';
import { useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { NameIdeas, RenamedNames } from '@/components/ingredient-names';
import { PhotoCheck } from '@/components/photo-check';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chip, ErrorText, Loading, Screen, TextField } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { api } from '@/lib/api';
import { pendingDraft, setDraft, type ImportedDraft } from '@/lib/draft';
import { keys, useMe, useRecipe } from '@/lib/queries';
import { discardPhotos } from '@/lib/recipe-photos';
import { changedLine, ingredientsToText, linesToList, renameInSteps, renameLine, textToIngredients } from '@/lib/recipe-text';
import { RequireSession } from '@/lib/session';

/** Check-and-save screen, for an imported recipe, a new one, or editing (?id=…). */
export default function EditRecipeScreen() {
  return (
    <RequireSession>
      <EditRecipe />
    </RequireSession>
  );
}

const EMPTY: RecipeDraft = {
  title: '', description: null, servings: 4, prepMinutes: null, cookMinutes: null, ingredients: [], prepSteps: [],
  steps: [], tags: [], sourceUrl: null, imageUrl: null,
};

function EditRecipe() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const existing = useRecipe(id);
  const [draft] = useState(() => (id ? null : (pendingDraft() ?? EMPTY)));
  if (id && existing.isPending) return <Loading />;
  const start = id ? existing.data : draft;
  if (!start) return <ErrorText error={existing.error ?? 'Recipe not found'} />;
  return <Form id={id} start={start} />;
}

function Form({ id, start }: { id?: string; start: ImportedDraft }) {
  const qc = useQueryClient();
  const me = useMe();
  const household = me.data?.households[0];
  const [title, setTitle] = useState(start.title);
  const [servings, setServings] = useState(String(start.servings));
  const [prep, setPrep] = useState(start.prepMinutes ? String(start.prepMinutes) : '');
  const [cook, setCook] = useState(start.cookMinutes ? String(start.cookMinutes) : '');
  const [ingredients, setIngredients] = useState(ingredientsToText(start.ingredients));
  /** The ingredient line being typed on, for name ideas; -1 for none. */
  const [typingLine, setTypingLine] = useState(-1);
  const [mise, setMise] = useState(start.prepSteps.join('\n'));
  const [steps, setSteps] = useState(start.steps.join('\n'));
  const [tags, setTags] = useState(start.tags.join(', '));
  const [share, setShare] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  // Photos of a recipe are never kept: saving (or leaving) deletes them from the device.
  useEffect(() => (start.photos ? discardPhotos : undefined), [start.photos]);

  const names = useMemo(() => textToIngredients(ingredients, start.ingredients).map((i) => i.name), [ingredients, start.ingredients]);

  /** Changes a name the AI chose back to the recipe's own, or the other way round, in the steps too. */
  function swapName(was: string, now: string) {
    setIngredients(renameLine(ingredients, was, now, start.ingredients));
    // With another ingredient under the same name, there's no telling which one a step means.
    if (names.filter((n) => n === was).length > 1) return;
    setMise(renameInSteps(mise, was, now));
    setSteps(renameInSteps(steps, was, now));
  }

  async function save() {
    setBusy(true);
    setError(null);
    const parsed = textToIngredients(ingredients, start.ingredients);
    const body: RecipeDraft = {
      title: title.trim(),
      description: start.description,
      servings: Math.max(1, parseInt(servings, 10) || 4),
      prepMinutes: parseInt(prep, 10) || null,
      cookMinutes: parseInt(cook, 10) || null,
      ingredients: parsed,
      // Never save a recipe without its mise en place.
      prepSteps: linesToList(mise).length ? linesToList(mise) : buildMiseEnPlace(parsed),
      steps: linesToList(steps),
      tags: splitTags(tags),
      sourceUrl: start.sourceUrl,
      imageUrl: start.imageUrl,
    };
    try {
      const saved = id
        ? await api.updateRecipe(id, body)
        : await api.createRecipe({
            ...body,
            householdId: household?.id ?? null,
            visibility: share && household ? 'household' : 'private',
          });
      if (!id) setDraft(null);
      await qc.invalidateQueries({ queryKey: keys.recipes });
      // The recipe page then asks about any ingredients the household hasn't said are staples or not.
      router.dismissTo({ pathname: '/recipes/[id]', params: { id: saved.id, staples: '1' } });
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      {start.importedWith ? (
        <ThemedText type="small" themeColor="textSecondary">
          {start.sourceUrl
            ? `Imported from ${new URL(start.sourceUrl).hostname}`
            : start.photos
              ? `Read from your ${start.photos.pages === 1 ? 'photo' : `${start.photos.pages} photos`} by AI`
              : 'Imported from your PDF'}
          {start.importedWith === 'ai' ? ', with the prep moved up front' : ''}. Check it over, then save.
        </ThemedText>
      ) : null}
      {start.photos ? <PhotoCheck draft={start} photos={start.photos} /> : null}
      {start.renamed?.length ? <RenamedNames renamed={start.renamed} names={names} onSwap={swapName} /> : null}
      {start.notice ? <ErrorText error={new Error(start.notice)} /> : null}
      <Card>
        <TextField label="Title" value={title} onChangeText={setTitle} />
        <View style={styles.row}>
          <View style={styles.flex}>
            <TextField label="Serves" value={servings} onChangeText={setServings} keyboardType="number-pad" />
          </View>
          <View style={styles.flex}>
            <TextField label="Prep (min)" value={prep} onChangeText={setPrep} keyboardType="number-pad" />
          </View>
          <View style={styles.flex}>
            <TextField label="Cook (min)" value={cook} onChangeText={setCook} keyboardType="number-pad" />
          </View>
        </View>
        <TextField label="Tags, separated by commas" value={tags} onChangeText={setTags} />
        <TagIdeas
          title={title}
          ingredients={ingredients}
          mise={mise}
          steps={steps}
          prep={prep}
          cook={cook}
          tags={tags}
          ai={me.data?.ai ?? false}
          askAiNow={Boolean(start.title)}
          onAdd={(tag) => setTags((t) => (t.trim() ? `${t.trim().replace(/,$/, '')}, ${tag}` : tag))}
        />
      </Card>

      <Card>
        <ThemedText type="smallBold">Ingredients</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          One per line, like "200 g butter, softened". A line ending in ":" starts a group.
        </ThemedText>
        <TextField
          multiline
          value={ingredients}
          onChangeText={(text) => {
            setTypingLine(changedLine(ingredients, text));
            setIngredients(text);
          }}
          style={styles.area}
        />
        <NameIdeas
          text={ingredients}
          line={typingLine}
          onPick={(text) => {
            setIngredients(text);
            setTypingLine(-1);
          }}
        />
      </Card>

      <Card>
        <ThemedText type="smallBold">Mise en place</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          Everything to wash, chop, measure and set out before you start cooking. One step per line.
        </ThemedText>
        <TextField multiline value={mise} onChangeText={setMise} style={styles.area} />
        <Button
          kind="secondary"
          title="Rebuild from ingredients"
          onPress={() => setMise(buildMiseEnPlace(textToIngredients(ingredients, start.ingredients)).join('\n'))}
        />
      </Card>

      <Card>
        <ThemedText type="smallBold">Cooking steps</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          One step per line. Use the prepared ingredients from the mise en place.
        </ThemedText>
        <TextField multiline value={steps} onChangeText={setSteps} style={styles.area} />
      </Card>

      {!id && household ? (
        <View style={styles.chips}>
          <Chip label={`Share with ${household.name}`} selected={share} onPress={() => setShare(true)} />
          <Chip label="Just me" selected={!share} onPress={() => setShare(false)} />
        </View>
      ) : null}
      <ErrorText error={error} />
      <Button title="Save recipe" onPress={save} busy={busy} disabled={!title.trim()} />
    </Screen>
  );
}

const splitTags = (text: string) => [...new Set(text.split(',').map(normalizeTag).filter(Boolean))];

/**
 * Tag ideas under the tags field. The rules run here as the recipe changes;
 * with AI on, the server's ideas are asked for once (and again on request)
 * and shown first. Tapping one adds it to the tags.
 */
function TagIdeas(props: {
  title: string;
  ingredients: string;
  mise: string;
  steps: string;
  prep: string;
  cook: string;
  tags: string;
  ai: boolean;
  /** Ask the AI straight away, for an imported or existing recipe that already has its text. */
  askAiNow: boolean;
  onAdd: (tag: string) => void;
}) {
  const { title, ingredients, mise, steps, prep, cook, tags, ai, askAiNow, onAdd } = props;
  const [fromAi, setFromAi] = useState<string[]>([]);
  const [asking, setAsking] = useState(false);
  const [aiFailed, setAiFailed] = useState(false);
  const asked = useRef(false);

  const recipe = useMemo(
    () => ({
      title: title.trim(),
      ingredients: textToIngredients(ingredients).map((i) => i.name),
      steps: [...linesToList(mise), ...linesToList(steps)],
      prepMinutes: parseInt(prep, 10) || null,
      cookMinutes: parseInt(cook, 10) || null,
    }),
    [title, ingredients, mise, steps, prep, cook],
  );
  const have = useMemo(() => splitTags(tags), [tags]);
  const ideas = useMemo(() => {
    const ruled = suggestTags(recipe, have);
    return [...new Set([...fromAi, ...ruled])].filter((t) => !have.includes(t)).slice(0, MAX_TAG_SUGGESTIONS);
  }, [recipe, have, fromAi]);

  async function askAi() {
    asked.current = true;
    setAsking(true);
    setAiFailed(false);
    try {
      const answer = await api.suggestTags({ ...recipe, tags: have });
      if (answer.suggestedWith === 'ai') setFromAi(answer.tags);
      else setAiFailed(true);
    } catch {
      setAiFailed(true);
    } finally {
      setAsking(false);
    }
  }

  useEffect(() => {
    if (ai && askAiNow && !asked.current) void askAi();
    // Only once, when we learn the server has an AI; askAi is left out on purpose.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ai, askAiNow]);

  if (ideas.length === 0 && !ai) return null;
  return (
    <View style={styles.ideas}>
      <ThemedText type="small" themeColor="textSecondary">
        {ideas.length > 0 ? 'Suggested tags, tap to add' : 'No tag ideas yet'}
      </ThemedText>
      {ideas.length > 0 ? (
        <View style={styles.chips}>
          {ideas.map((tag) => (
            <Chip
              key={tag}
              label={`+ ${tag}`}
              accessibilityLabel={`Add tag ${tag}`}
              role="button"
              selected={false}
              onPress={() => onAdd(tag)}
            />
          ))}
        </View>
      ) : null}
      {ai ? (
        <Button
          kind="secondary"
          title={fromAi.length > 0 ? 'Ask AI again' : 'Ask AI for tag ideas'}
          onPress={askAi}
          busy={asking}
          disabled={!title.trim()}
        />
      ) : null}
      {aiFailed ? (
        <ThemedText type="small" themeColor="textSecondary">
          The AI couldn&apos;t suggest tags just now. These come from simple rules.
        </ThemedText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  ideas: { gap: Spacing.two },
  flex: { flex: 1 },
  row: { flexDirection: 'row', gap: Spacing.two },
  area: { minHeight: 140, paddingVertical: Spacing.two, textAlignVertical: 'top' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
});
