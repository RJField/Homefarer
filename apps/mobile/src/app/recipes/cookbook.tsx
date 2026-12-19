import {
  autoChapters, COOKBOOK_COVER_INFO, COOKBOOK_COVERS, COOKBOOK_PALETTE_INFO, COOKBOOK_PALETTES, coverCast, defaultCookbookTitle,
  householdCast, LEFTOVER_CHAPTER, MAX_CHAPTERS, namesLabel, settleChapters,
  type ChapterPlan, type CookbookCover, type CookbookPaletteName, type CookbookRequest,
} from '@homefarer/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';

import { CookbookCoverPreview } from '@/components/cookbook-cover';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chip, ErrorText, Loading, Screen, TextField } from '@/components/ui';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api } from '@/lib/api';
import { downloadCookbook, downloadCookbookPdf, downloadCookbookPrint } from '@/lib/cookbook';
import { useMe, useRecipes } from '@/lib/queries';
import { RequireSession } from '@/lib/session';

export default function CookbookScreen() {
  return (
    <RequireSession>
      <Cookbook />
    </RequireSession>
  );
}

/** How the recipes are split into chapters. "ai" asks the household's AI; its answer can then be changed like your own. */
type Mode = 'meal' | 'tags' | 'ai' | 'custom' | 'none';
const MODES: { mode: Mode; label: string }[] = [
  { mode: 'meal', label: 'By kind of dish' },
  { mode: 'tags', label: 'By tag' },
  { mode: 'ai', label: 'Let AI suggest' },
  { mode: 'custom', label: 'My own' },
  { mode: 'none', label: 'No chapters' },
];

function Cookbook() {
  const params = useLocalSearchParams<{ ids?: string }>();
  const picked = useMemo(() => (params.ids ? params.ids.split(',').filter(Boolean) : null), [params.ids]);
  const recipes = useRecipes();
  const me = useMe();
  const theme = useTheme();
  const { width: screen } = useWindowDimensions();
  const household = me.data?.households[0];

  const inBook = useMemo(() => {
    const all = recipes.data ?? [];
    return picked ? all.filter((r) => picked.includes(r.id)) : all;
  }, [recipes.data, picked]);
  const chapterInput = useMemo(() => inBook.map((r) => ({ id: r.id, title: r.title, tags: r.tags, ingredients: r.ingredients })), [inBook]);
  const ingredients = useMemo(() => inBook.map((r) => r.ingredients), [inBook]);
  const cast = useMemo(() => {
    if (household) return householdCast(household.members, household.pets);
    const user = me.data?.user;
    return user ? householdCast([{ userId: user.id, name: user.name, avatar: user.avatar }]) : [];
  }, [household, me.data?.user]);

  const [cover, setCover] = useState<CookbookCover>('stove');
  const [palette, setPalette] = useState<CookbookPaletteName>('field');
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [left, setLeft] = useState<string[]>([]); // who is left off the cover
  const [mode, setMode] = useState<Mode>('meal');
  const [plan, setPlan] = useState<ChapterPlan[]>([]);
  const [aiNote, setAiNote] = useState<string | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [zipBusy, setZipBusy] = useState(false);
  const [printBusy, setPrintBusy] = useState(false);

  const shownTitle = title.trim() || defaultCookbookTitle(household?.name ?? null);
  const onCover = useMemo(() => coverCast(cast, cast.filter((m) => !left.includes(m.id)).map((m) => m.id)), [cast, left]);
  const seed = household?.id ?? me.data?.user.id ?? 'cookbook';

  const chapters = useMemo(() => {
    if (mode === 'ai' || mode === 'custom') return settleChapters(plan, chapterInput);
    return autoChapters(chapterInput, mode);
  }, [mode, plan, chapterInput]);
  const titleOf = useMemo(() => new Map(inBook.map((r) => [r.id, r.title])), [inBook]);

  async function choose(next: Mode) {
    setAiNote(null);
    if (next === 'custom') setPlan(chapters); // start from what's showing
    if (next === 'ai') {
      setMode('ai');
      setAiBusy(true);
      try {
        const answer = await api.cookbookChapters(picked ?? undefined);
        setPlan(answer.chapters);
        setAiNote(answer.suggestedWith === 'ai' ? null : "AI isn't on for your household, so these are sorted by kind of dish.");
      } catch (e) {
        setAiNote(e instanceof Error ? e.message : String(e));
      } finally {
        setAiBusy(false);
      }
      return;
    }
    setMode(next);
  }

  /** The book as one PDF, or with `print` the files for a print shop. */
  async function make(print = false) {
    const setWorking = print ? setPrintBusy : setBusy;
    setWorking(true);
    setError(null);
    const custom = mode === 'ai' || mode === 'custom';
    const request: CookbookRequest = {
      ids: picked ?? undefined,
      title: title.trim() || undefined,
      subtitle: subtitle.trim() || undefined,
      cover,
      palette,
      chapters: custom ? 'custom' : mode,
      plan: custom ? chapters : undefined,
      castIds: left.length ? onCover.map((m) => m.id) : undefined,
    };
    try {
      await (print ? downloadCookbookPrint : downloadCookbookPdf)(request);
    } catch (e) {
      setError(e);
    } finally {
      setWorking(false);
    }
  }

  if (recipes.isPending || me.isPending) return <Screen><Loading /></Screen>;
  if (!inBook.length) {
    return (
      <Screen>
        <Card>
          <ThemedText type="smallBold">No recipes to bind yet</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">Add a recipe or two first, then come back to make your cookbook.</ThemedText>
        </Card>
      </Screen>
    );
  }

  const content = Math.min(screen, MaxContentWidth) - Spacing.four * 2;
  const big = Math.min(300, content * 0.72);
  const thumb = 112;
  const kicker = household?.name && !shownTitle.toLowerCase().includes(household.name.toLowerCase())
    ? household.name
    : new Date().toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });

  return (
    <Screen>
      <View style={styles.hero}>
        <View style={[styles.shadow, { shadowColor: '#000' }]}>
          <CookbookCoverPreview
            cover={cover}
            palette={palette}
            cast={onCover}
            ingredients={ingredients}
            seed={seed}
            title={shownTitle}
            subtitle={subtitle.trim() || undefined}
            kicker={kicker}
            plaque={namesLabel(onCover.map((m) => m.name))}
            width={big}
          />
        </View>
        <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
          {inBook.length} {inBook.length === 1 ? 'recipe' : 'recipes'}
          {mode === 'none' ? '' : ` in ${chapters.length} ${chapters.length === 1 ? 'chapter' : 'chapters'}`}, each on its own page with an
          estimate of what's in a serving, plus contents with calories, a page for everyone in the household, and a back cover.
        </ThemedText>
      </View>

      <Section title="Cover">
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.covers}>
          {COOKBOOK_COVERS.map((c) => (
            <Pressable
              key={c}
              accessibilityRole="radio"
              accessibilityState={{ checked: cover === c }}
              accessibilityLabel={COOKBOOK_COVER_INFO[c].label}
              onPress={() => setCover(c)}
              style={[styles.coverChoice, { borderColor: cover === c ? theme.tint : 'transparent' }]}>
              <CookbookCoverPreview cover={c} palette={palette} cast={onCover} ingredients={ingredients} seed={seed} title={shownTitle} width={thumb} />
              <ThemedText type="small" style={[styles.center, { width: thumb }]} numberOfLines={2}>
                {COOKBOOK_COVER_INFO[c].label}
              </ThemedText>
            </Pressable>
          ))}
        </ScrollView>
        <ThemedText type="small" themeColor="textSecondary">{COOKBOOK_COVER_INFO[cover].description}</ThemedText>
      </Section>

      <Section title="Colours">
        <View style={styles.wrap}>
          {COOKBOOK_PALETTES.map((name) => {
            const p = COOKBOOK_PALETTE_INFO[name];
            const on = palette === name;
            return (
              <Pressable
                key={name}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                accessibilityLabel={p.label}
                onPress={() => setPalette(name)}
                style={[styles.swatchRow, { borderColor: on ? theme.tint : theme.border, backgroundColor: on ? theme.backgroundSelected : 'transparent' }]}>
                <View style={[styles.swatch, { backgroundColor: p.wallTop }]}>
                  <View style={[styles.swatchFloor, { backgroundColor: p.floor }]} />
                  <View style={[styles.swatchDot, { backgroundColor: p.accent }]} />
                </View>
                <ThemedText type="small">{p.label}</ThemedText>
              </Pressable>
            );
          })}
        </View>
      </Section>

      {cover !== 'wreath' && cast.length > 1 ? (
        <Section title="Who's on the cover">
          <View style={styles.wrap}>
            {cast.map((m) => (
              <Chip
                key={m.id}
                role="checkbox"
                label={m.name}
                selected={!left.includes(m.id)}
                onPress={() =>
                  setLeft(left.includes(m.id) ? left.filter((id) => id !== m.id) : left.length + 1 < cast.length ? [...left, m.id] : left)
                }
              />
            ))}
          </View>
          <ThemedText type="small" themeColor="textSecondary">
            Everyone is on the &ldquo;By&rdquo; page and the back cover either way.
          </ThemedText>
        </Section>
      ) : null}

      <Section title="Title">
        <TextField placeholder={defaultCookbookTitle(household?.name ?? null)} value={title} onChangeText={setTitle} maxLength={80} />
        <TextField placeholder="A line underneath, like “Christmas 2026”" value={subtitle} onChangeText={setSubtitle} maxLength={120} />
      </Section>

      <Section title="Chapters">
        <View style={styles.wrap}>
          {MODES.filter((m) => m.mode !== 'ai' || me.data?.ai).map((m) => (
            <Chip key={m.mode} label={m.label} selected={mode === m.mode} onPress={() => choose(m.mode)} />
          ))}
        </View>
        {aiBusy ? <Loading /> : null}
        {aiNote ? <ThemedText type="small" themeColor="textSecondary">{aiNote}</ThemedText> : null}
        {mode === 'custom' ? (
          <ChapterEditor plan={chapters} titles={titleOf} onChange={setPlan} />
        ) : mode !== 'none' && !aiBusy ? (
          <>
            {chapters.map((c, i) => (
              <View key={`${c.title}-${i}`} style={styles.chapter}>
                <ThemedText type="smallBold">
                  <ThemedText type="smallBold" themeColor="tint">{String(i + 1).padStart(2, '0')}  </ThemedText>
                  {c.title}
                </ThemedText>
                <ThemedText type="small" themeColor="textSecondary" numberOfLines={2}>
                  {c.recipeIds.map((id) => titleOf.get(id)).join(' · ')}
                </ThemedText>
              </View>
            ))}
            {mode === 'ai' ? <Button kind="secondary" title="Change these chapters" onPress={() => choose('custom')} /> : null}
          </>
        ) : null}
      </Section>

      <Button title="Make the cookbook" onPress={() => make()} busy={busy} />
      <Button kind="secondary" title="Files for a print shop" onPress={() => make(true)} busy={printBusy} />
      <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
        A5 pages with bleed and a cover with its spine, ready to upload to Lulu, Blurb and the like.
      </ThemedText>
      <ErrorText error={error} />
      <Pressable
        accessibilityRole="button"
        disabled={zipBusy}
        onPress={async () => {
          setZipBusy(true);
          try {
            await downloadCookbook(picked ?? undefined);
          } catch (e) {
            setError(e);
          } finally {
            setZipBusy(false);
          }
        }}>
        <ThemedText type="small" themeColor="textSecondary" style={[styles.center, styles.link]}>
          {zipBusy ? 'Making the zip…' : 'Or download a zip with one PDF per recipe'}
        </ThemedText>
      </Pressable>
      <Button kind="secondary" title="Done" onPress={() => (router.canGoBack() ? router.back() : router.replace('/recipes'))} />
    </Screen>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card style={styles.section}>
      <ThemedText type="smallBold">{title}</ThemedText>
      {children}
    </Card>
  );
}

/**
 * Your own chapters: rename them, put them in order, and move recipes between them. Tap a recipe to pick it up,
 * then "Move here" on the chapter it belongs in.
 */
function ChapterEditor({ plan, titles, onChange }: { plan: ChapterPlan[]; titles: Map<string, string>; onChange: (plan: ChapterPlan[]) => void }) {
  const theme = useTheme();
  const [holding, setHolding] = useState<string | null>(null);

  const update = (i: number, change: Partial<ChapterPlan>) => onChange(plan.map((c, j) => (j === i ? { ...c, ...change } : c)));
  const swap = (i: number, j: number) => {
    const next = [...plan];
    [next[i], next[j]] = [next[j]!, next[i]!];
    onChange(next);
  };
  const moveTo = (target: number) => {
    if (!holding) return;
    onChange(plan.map((c, j) => ({ ...c, recipeIds: j === target ? [...c.recipeIds.filter((id) => id !== holding), holding] : c.recipeIds.filter((id) => id !== holding) })));
    setHolding(null);
  };

  return (
    <View style={styles.editor}>
      <ThemedText type="small" themeColor="textSecondary">
        {holding ? `Moving “${titles.get(holding)}”: tap “Move here” on its new chapter.` : 'Tap a recipe to move it to another chapter. Empty chapters are left out.'}
      </ThemedText>
      {plan.map((c, i) => (
        <View key={i} style={[styles.editChapter, { borderColor: theme.border }]}>
          <View style={styles.row}>
            <ThemedText type="smallBold" themeColor="tint">{String(i + 1).padStart(2, '0')}</ThemedText>
            <View style={styles.flex}>
              <TextField value={c.title} onChangeText={(t) => update(i, { title: t })} maxLength={60} accessibilityLabel={`Chapter ${i + 1} title`} />
            </View>
          </View>
          <View style={styles.wrap}>
            {i > 0 ? <Chip role="button" label="Move up" selected={false} onPress={() => swap(i, i - 1)} /> : null}
            {i < plan.length - 1 ? <Chip role="button" label="Move down" selected={false} onPress={() => swap(i, i + 1)} /> : null}
            {holding && !c.recipeIds.includes(holding) ? <Chip role="button" label="Move here" selected onPress={() => moveTo(i)} /> : null}
          </View>
          {c.recipeIds.map((id) => (
            <Pressable
              key={id}
              accessibilityRole="button"
              accessibilityState={{ selected: holding === id }}
              onPress={() => setHolding(holding === id ? null : id)}
              style={[styles.recipe, { backgroundColor: holding === id ? theme.backgroundSelected : 'transparent' }]}>
              <ThemedText type="small">{titles.get(id)}</ThemedText>
            </Pressable>
          ))}
        </View>
      ))}
      {plan.length < MAX_CHAPTERS ? (
        <Button
          kind="secondary"
          title={holding ? 'Move to a new chapter' : 'Add a chapter'}
          onPress={() => {
            const fresh = { title: `Chapter ${plan.length + 1}`, recipeIds: holding ? [holding] : [] };
            onChange([...plan.map((c) => ({ ...c, recipeIds: c.recipeIds.filter((id) => id !== holding) })).filter((c) => c.recipeIds.length || c.title !== LEFTOVER_CHAPTER), fresh]);
            setHolding(null);
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', gap: Spacing.three, paddingVertical: Spacing.two },
  shadow: { shadowOpacity: 0.25, shadowRadius: 14, shadowOffset: { width: 0, height: 8 }, elevation: 8, borderRadius: 6 },
  center: { textAlign: 'center' },
  section: { gap: Spacing.three },
  covers: { gap: Spacing.three, paddingVertical: Spacing.one },
  coverChoice: { borderWidth: 2, borderRadius: 9, padding: 3, gap: Spacing.one },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  swatchRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, borderWidth: 1, borderRadius: 999, paddingVertical: 4, paddingLeft: 4, paddingRight: 12 },
  swatch: { width: 26, height: 26, borderRadius: 13, overflow: 'hidden', justifyContent: 'flex-end' },
  swatchFloor: { height: 9 },
  swatchDot: { position: 'absolute', top: 6, left: 9, width: 8, height: 8, borderRadius: 4 },
  chapter: { gap: 2 },
  editor: { gap: Spacing.three },
  editChapter: { borderWidth: 1, borderRadius: 12, padding: Spacing.three, gap: Spacing.two },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  flex: { flex: 1 },
  recipe: { paddingVertical: 6, paddingHorizontal: Spacing.two, borderRadius: 8 },
  link: { textDecorationLine: 'underline', paddingVertical: Spacing.two },
});
