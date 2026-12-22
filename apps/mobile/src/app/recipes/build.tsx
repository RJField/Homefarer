import {
  formatIngredient, fyiText, GUESS_LABEL, guessStage, type BuildIdea, type BuildRecipeInput, type BuildStart, type BuildTurnInput,
  type BuiltRecipe, type PersonConflict,
} from '@homefarer/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { GuessScene } from '@/components/guess-scene';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chip, ErrorText, Loading, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { track } from '@/lib/analytics';
import { api } from '@/lib/api';
import { setDraft } from '@/lib/draft';
import { minutesLabel } from '@/lib/format';
import { keys, useIngredientCategories, useIsOnline, useMe } from '@/lib/queries';
import { RequireSession } from '@/lib/session';

/**
 * "Let's build a recipe": a guessing game. The cook starts out puzzled, asks a question at a time and gets warmer
 * with each answer, until it has three ideas. The person picks the dish, sees the whole recipe, can ask for changes,
 * and adds it to their recipes. It's one person's conversation, and it's gone once the screen closes.
 */
export default function BuildRecipeScreen() {
  return (
    <RequireSession>
      <BuildRecipe />
    </RequireSession>
  );
}

const OPENING = 'What are you hungry for?';
const STARTS: { start: BuildStart; title: string; hint: string }[] = [
  { start: 'have', title: 'Cook with what we have', hint: 'Starts from your staples' },
  { start: 'craving', title: 'I have a craving', hint: "Let's find out what it is" },
  { start: 'surprise', title: 'Surprise me', hint: 'Three quick questions at most' },
];

type Talk = {
  phase: 'start' | 'kitchen' | 'ask' | 'ideas' | 'recipe';
  start: BuildStart;
  have: string[];
  turns: { question: string; answer: string }[];
  passed: string[];
  /** Questions answered since the start, or since the last ideas. */
  asked: number;
  closeness: number;
  question: { text: string; options: string[] } | null;
  ideas: BuildIdea[];
  headsUp: PersonConflict[];
  idea: BuildIdea | null;
  recipe: BuiltRecipe | null;
};
const NEW: Talk = {
  phase: 'start', start: 'craving', have: [], turns: [], passed: [], asked: 0, closeness: 0, question: null, ideas: [], headsUp: [], idea: null, recipe: null,
};

function BuildRecipe() {
  const me = useMe();
  const online = useIsOnline();
  // Starting over (or leaving) forgets the conversation, answers still on their way included.
  const [round, setRound] = useState(0);
  if (me.isPending) return <Loading />;
  if (me.data && !me.data.ai) return <AiOff />;
  return <Game key={round} online={online} onStartOver={() => setRound((r) => r + 1)} />;
}

function AiOff() {
  const me = useMe();
  const canTurnOn = me.data?.aiAvailable && me.data.households[0]?.role === 'owner';
  return (
    <Screen>
      <Card>
        <ThemedText type="smallBold">The cook needs AI</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          Building a recipe needs AI, and it&apos;s turned off{me.data?.aiAvailable ? ' for your household' : ' on this server'}.
          {me.data?.aiAvailable && !canTurnOn ? ' Only the household owner can turn it on, in Household.' : ''}
        </ThemedText>
        {canTurnOn ? <Button kind="secondary" title="Turn on AI in Household" onPress={() => router.push('/household')} /> : null}
      </Card>
    </Screen>
  );
}

function Game({ online, onStartOver }: { online: boolean; onStartOver: () => void }) {
  const [talk, setTalk] = useState<Talk>(NEW);
  // Each answer can be taken back.
  const [before, setBefore] = useState<Talk[]>([]);

  const turn = useMutation({
    mutationFn: ({ next, guessNow }: { next: Talk; guessNow?: boolean }) => {
      const body: BuildTurnInput = { start: next.start, have: next.have, turns: next.turns, passed: next.passed, asked: next.asked, guessNow };
      return api.buildTurn(body);
    },
    onSuccess: (reply, { next }) => {
      setBefore((b) => [...b, talk]);
      setTalk({
        ...next,
        phase: reply.ideas.length ? 'ideas' : 'ask',
        // Only ever warmer, until the ideas weren't it.
        closeness: Math.max(reply.closeness, next.asked > 0 ? next.closeness : 0),
        question: reply.question,
        ideas: reply.ideas,
        headsUp: reply.headsUp,
      });
      if (reply.ideas.length) track('recipe_build', { step: 'ideas', questions: next.turns.length });
    },
  });
  const write = useMutation({
    mutationFn: ({ idea, change }: { idea: BuildIdea; change?: string }) => {
      const body: BuildRecipeInput = {
        start: talk.start, have: talk.have, turns: talk.turns,
        idea: { title: idea.title, pitch: idea.pitch, ingredients: idea.ingredients },
        ...(change && talk.recipe ? { change, current: withoutConflicts(talk.recipe) } : {}),
      };
      return api.buildRecipe(body);
    },
    onSuccess: (recipe, { idea }) => {
      setBefore((b) => [...b, talk]);
      setTalk({ ...talk, phase: 'recipe', idea, recipe });
    },
  });

  const busy = turn.isPending || write.isPending;
  const go = (next: Talk, guessNow?: boolean) => {
    if (busy) return;
    write.reset();
    turn.mutate({ next, guessNow });
  };
  const begin = (start: BuildStart, said?: string) => {
    track('recipe_build', { step: 'start', from: said ? 'typed' : start });
    if (start === 'have') {
      setBefore([talk]);
      setTalk({ ...talk, start, phase: 'kitchen', closeness: 15 });
    } else go({ ...talk, start, ...(said ? { turns: [{ question: OPENING, answer: said }], asked: 1 } : {}) });
  };
  const answer = (said: string) =>
    go({ ...talk, turns: [...talk.turns, { question: talk.question?.text ?? '', answer: said }], asked: talk.asked + 1 });
  const notIt = () =>
    go({
      ...talk,
      passed: [...talk.passed, ...talk.ideas.map((i) => i.title)],
      turns: [...talk.turns, { question: `Is it ${talk.ideas.map((i) => i.title).join(', or ')}?`, answer: 'None of these' }],
      asked: 0,
      closeness: 0,
    });
  const back = () => {
    turn.reset();
    write.reset();
    setTalk(before.at(-1) ?? NEW);
    setBefore((b) => b.slice(0, -1));
  };

  const stage = talk.phase === 'ideas' ? 'got_it' : guessStage(talk.closeness);
  const error = turn.error ?? write.error;
  const retry = () => (turn.error && turn.variables ? turn.mutate(turn.variables) : write.variables ? write.mutate(write.variables) : undefined);

  const footer = (
    <>
      {error ? (
        <Card>
          <ErrorText error={error} />
          <Button kind="secondary" title="Try again" onPress={retry} />
        </Card>
      ) : null}
      {online ? null : (
        <ThemedText type="small" themeColor="textSecondary">
          You&apos;re offline. The cook needs a connection to think.
        </ThemedText>
      )}
      {before.length && !busy ? (
        <View style={styles.links}>
          <TextLink title="Go back a step" onPress={back} />
          <TextLink title="Start over" onPress={onStartOver} />
        </View>
      ) : null}
    </>
  );

  if (talk.phase === 'recipe' && talk.recipe && talk.idea) {
    const idea = talk.idea;
    return (
      <Screen key={`recipe-${before.length}`}>
        <Recipe recipe={talk.recipe} changing={write.isPending} disabled={!online || busy} onChange={(change) => write.mutate({ idea, change })} />
        {footer}
      </Screen>
    );
  }

  return (
    // A new page for each part, so each starts at the top.
    <Screen key={talk.phase}>
      <GuessScene stage={stage} />
      <Meter closeness={talk.phase === 'ideas' ? 100 : talk.closeness} label={write.isPending ? 'Writing it down…' : turn.isPending ? 'Thinking…' : GUESS_LABEL[stage]} />
      {talk.phase === 'ask' || talk.phase === 'ideas'
        ? talk.headsUp.map((c) => <Fyi key={`${c.userId}-${c.label}`} conflict={c} about="answer" />)
        : null}

      {talk.phase === 'start' ? (
        <>
          <Say text={`Hmm, ${OPENING.charAt(0).toLowerCase()}${OPENING.slice(1)}`} />
          {STARTS.map((s) => (
            <Option key={s.start} title={s.title} hint={s.hint} disabled={busy || !online} onPress={() => begin(s.start)} />
          ))}
          <SayField placeholder="Or just tell me…" disabled={busy || !online} onSend={(t) => begin('craving', t)} />
        </>
      ) : null}

      {talk.phase === 'kitchen' ? <Kitchen busy={busy} disabled={!online} onDone={(have) => go({ ...talk, have })} /> : null}

      {talk.phase === 'ask' && talk.question ? (
        <>
          <Say text={talk.question.text} />
          {talk.question.options.map((o) => (
            <Option key={o} title={o} disabled={busy || !online} onPress={() => answer(o)} />
          ))}
          <SayField key={talk.question.text} placeholder="Something else…" disabled={busy || !online} onSend={answer} />
          <Button kind="secondary" title="Just guess already" disabled={busy || !online} onPress={() => go(talk, true)} />
        </>
      ) : null}

      {talk.phase === 'ideas' ? (
        <>
          <Say text="I think you're craving…" hint="Tap the one you want, and I'll write the recipe." />
          {talk.ideas.map((i, n) => (
            <Idea
              key={i.title}
              idea={i}
              best={n === 0}
              fromKitchen={talk.start === 'have'}
              picked={write.isPending && write.variables?.idea.title === i.title}
              disabled={busy || !online}
              onPress={() => write.mutate({ idea: i })}
            />
          ))}
          <Button kind="secondary" title="None of these, keep guessing" disabled={busy || !online} onPress={notIt} />
        </>
      ) : null}
      {footer}
    </Screen>
  );
}

function withoutConflicts({ conflicts: _, ...draft }: BuiltRecipe) {
  return draft;
}

/** How warm the cook is getting. */
function Meter({ closeness, label }: { closeness: number; label: string }) {
  const theme = useTheme();
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={label} accessibilityValue={{ min: 0, max: 100, now: closeness }} style={styles.meter}>
      <ThemedText type="smallBold" themeColor="tint">
        {label}
      </ThemedText>
      <View style={[styles.track, { backgroundColor: theme.border }]}>
        <View style={[styles.fill, { backgroundColor: theme.accent, width: `${Math.max(5, closeness)}%` }]} />
      </View>
    </View>
  );
}

function Say({ text, hint }: { text: string; hint?: string }) {
  return (
    <View accessibilityLiveRegion="polite">
      <ThemedText style={styles.say} accessibilityRole="header">
        {text}
      </ThemedText>
      {hint ? (
        <ThemedText type="small" themeColor="textSecondary">
          {hint}
        </ThemedText>
      ) : null}
    </View>
  );
}

function Option({ title, hint, disabled, onPress }: { title: string; hint?: string; disabled: boolean; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.option, { backgroundColor: pressed ? theme.backgroundSelected : theme.backgroundElement, borderColor: theme.border, opacity: disabled ? 0.5 : 1 }]}>
      <ThemedText style={styles.optionTitle}>{title}</ThemedText>
      {hint ? (
        <ThemedText type="small" themeColor="textSecondary">
          {hint}
        </ThemedText>
      ) : null}
    </Pressable>
  );
}

/** Their own words, instead of an answer to tap. */
function SayField({ placeholder, send = 'Send', disabled, busy, onSend }: { placeholder: string; send?: string; disabled: boolean; busy?: boolean; onSend: (text: string) => void }) {
  const theme = useTheme();
  const [text, setText] = useState('');
  const ready = Boolean(text.trim()) && !disabled;
  const submit = () => {
    if (!ready) return;
    onSend(text.trim());
    setText('');
  };
  return (
    <View style={[styles.field, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
      <TextInput
        value={text}
        onChangeText={setText}
        onSubmitEditing={submit}
        submitBehavior="submit"
        maxLength={400}
        placeholder={placeholder}
        placeholderTextColor={theme.textSecondary}
        accessibilityLabel={placeholder}
        returnKeyType="send"
        style={[styles.input, { color: theme.text }]}
      />
      <Button title={send} onPress={submit} disabled={!ready} busy={busy} style={styles.send} />
    </View>
  );
}

/** Someone's dietary needs clash with this: worth knowing, never in the way. */
function Fyi({ conflict, about }: { conflict: PersonConflict; about: 'answer' | 'dish' }) {
  const theme = useTheme();
  const me = useMe();
  return (
    <View style={[styles.fyi, { backgroundColor: theme.backgroundSelected }]}>
      <View style={[styles.badge, { backgroundColor: theme.accent }]}>
        <ThemedText style={[styles.badgeText, { color: theme.onAccent }]}>FYI</ThemedText>
      </View>
      <ThemedText type="small" style={styles.flex}>
        {fyiText(conflict, me.data?.user.id, about)}
      </ThemedText>
    </View>
  );
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** What's in the kitchen: the household's staples, minus what's run out, plus whatever else there is. */
function Kitchen({ busy, disabled, onDone }: { busy: boolean; disabled: boolean; onDone: (have: string[]) => void }) {
  const me = useMe();
  const categories = useIngredientCategories(Boolean(me.data?.households.length));
  const staples = (categories.data ?? []).filter((c) => c.category === 'staple').map((c) => c.name);
  const [out, setOut] = useState<string[]>([]);
  const [extra, setExtra] = useState<string[]>([]);
  const add = (text: string) => {
    const names = text.split(/[,;\n]|\s(?:and|und)\s/).map((n) => n.trim().slice(0, 100)).filter(Boolean);
    setExtra((e) => names.reduce((all, n) => ([...all, ...staples].some((x) => same(x, n)) ? all : [...all, n]), e));
    // Typing a staple that was tapped off puts it back.
    setOut((o) => o.filter((s) => !names.some((n) => same(n, s))));
  };
  const chips = (children: ReactNode) => <View style={styles.chips}>{children}</View>;
  return (
    <>
      <Say text="What else is in the kitchen?" hint="Fresh things, leftovers, anything that needs using up." />
      <SayField placeholder="Bacon, half a cabbage, cream…" send="Add" disabled={busy} onSend={add} />
      {extra.length
        ? chips(extra.map((n) => <Chip key={n} role="button" label={`${n} ✕`} accessibilityLabel={`Remove ${n}`} selected onPress={() => setExtra(extra.filter((x) => x !== n))} />))
        : null}
      <Button title="That's what we have" busy={busy} disabled={disabled} onPress={() => onDone([...extra, ...staples.filter((s) => !out.includes(s))])} />
      {staples.length ? (
        <Card>
          <ThemedText type="smallBold">Your staples</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            Tap anything you&apos;ve run out of.
          </ThemedText>
          {chips(
            staples.map((s) => (
              <Chip key={s} role="checkbox" label={s} selected={!out.includes(s)} onPress={() => setOut(out.includes(s) ? out.filter((o) => o !== s) : [...out, s])} />
            )),
          )}
        </Card>
      ) : null}
    </>
  );
}

function Idea({ idea, best, fromKitchen, picked, disabled, onPress }: { idea: BuildIdea; best: boolean; fromKitchen: boolean; picked: boolean; disabled: boolean; onPress: () => void }) {
  const theme = useTheme();
  const facts = [
    idea.minutes ? `${idea.minutes} min` : null,
    fromKitchen ? (idea.missing.length ? `you'd need ${idea.missing.join(', ')}` : 'you have everything') : null,
  ].filter(Boolean);
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.idea,
        { backgroundColor: pressed || picked ? theme.backgroundSelected : theme.backgroundElement, borderColor: best || picked ? theme.tint : theme.border, opacity: disabled && !picked ? 0.5 : 1 },
        best && styles.best,
      ]}>
      <ThemedText style={styles.optionTitle}>{idea.title}</ThemedText>
      {idea.pitch ? <ThemedText type="small">{idea.pitch}</ThemedText> : null}
      {facts.length ? (
        <ThemedText type="smallBold" themeColor="tint">
          {facts.join(' · ')}
        </ThemedText>
      ) : null}
      {idea.conflicts.map((c) => (
        <Fyi key={`${c.userId}-${c.label}`} conflict={c} about="dish" />
      ))}
    </Pressable>
  );
}

/** The recipe as it would be saved, to change, check over or add. */
function Recipe({ recipe, changing, disabled, onChange }: { recipe: BuiltRecipe; changing: boolean; disabled: boolean; onChange: (change: string) => void }) {
  const qc = useQueryClient();
  const me = useMe();
  const household = me.data?.households[0];
  const [share, setShare] = useState(true);
  const save = useMutation({
    mutationFn: () =>
      api.createRecipe({ ...withoutConflicts(recipe), householdId: household?.id ?? null, visibility: share && household ? 'household' : 'private' }),
    onSuccess: async (saved) => {
      track('recipe_build', { step: 'save' });
      await qc.invalidateQueries({ queryKey: keys.recipes });
      // Like any import, the recipe page then asks about ingredients that could be staples.
      router.dismissTo({ pathname: '/recipes/[id]', params: { id: saved.id, staples: '1' } });
    },
  });
  const off = disabled || save.isPending;
  const facts = [minutesLabel(recipe), recipe.prepMinutes ? `prep ${recipe.prepMinutes} min` : null, `serves ${recipe.servings}`, 'made with AI'].filter(Boolean);
  return (
    <>
      <View>
        <ThemedText style={styles.title} accessibilityRole="header">
          {recipe.title}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {facts.join(' · ')}
        </ThemedText>
      </View>
      {recipe.description ? <ThemedText>{recipe.description}</ThemedText> : null}
      {recipe.conflicts.map((c) => (
        <Fyi key={`${c.userId}-${c.label}`} conflict={c} about="dish" />
      ))}
      <Button title="Add to my recipes" onPress={() => save.mutate()} busy={save.isPending} disabled={off} />
      {household ? (
        <View style={styles.chips}>
          <Chip label={`Share with ${household.name}`} selected={share} onPress={() => setShare(true)} />
          <Chip label="Just me" selected={!share} onPress={() => setShare(false)} />
        </View>
      ) : null}
      <ErrorText error={save.error} />

      <Card>
        <ThemedText type="smallBold">Ingredients</ThemedText>
        {recipe.ingredients.map((ing, i) => (
          <View key={i}>
            {ing.group && ing.group !== recipe.ingredients[i - 1]?.group ? (
              <ThemedText type="small" themeColor="textSecondary" style={styles.group}>
                {ing.group}
              </ThemedText>
            ) : null}
            <ThemedText>
              {formatIngredient(ing)}
              {ing.note ? <ThemedText themeColor="textSecondary">, {ing.note}</ThemedText> : null}
            </ThemedText>
          </View>
        ))}
      </Card>
      <Steps title="Mise en place" steps={recipe.prepSteps} />
      <Steps title="Cooking" steps={recipe.steps} />

      <ThemedText type="smallBold">Not quite right?</ThemedText>
      <SayField placeholder="Less rich, no oven, for two…" send="Change" disabled={off} busy={changing} onSend={onChange} />
      {changing ? (
        <ThemedText type="small" themeColor="textSecondary" accessibilityLiveRegion="polite">
          Rewriting the recipe…
        </ThemedText>
      ) : null}
      <Button
        kind="secondary"
        title="Edit it myself first"
        disabled={off}
        onPress={() => {
          setDraft(withoutConflicts(recipe));
          router.push('/recipes/edit');
        }}
      />
    </>
  );
}

function Steps({ title, steps }: { title: string; steps: string[] }) {
  if (steps.length === 0) return null;
  return (
    <Card>
      <ThemedText type="smallBold">{title}</ThemedText>
      {steps.map((s, n) => (
        <View key={n} style={styles.step}>
          <ThemedText type="smallBold" style={styles.stepNo}>
            {n + 1}
          </ThemedText>
          <ThemedText style={styles.flex}>{s}</ThemedText>
        </View>
      ))}
    </Card>
  );
}

function TextLink({ title, onPress }: { title: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} hitSlop={8} style={styles.link}>
      <ThemedText type="smallBold" themeColor="tint">
        {title}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  meter: { gap: Spacing.one },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 4 },
  say: { fontSize: 20, lineHeight: 26, fontWeight: 700 },
  option: { minHeight: 52, justifyContent: 'center', borderWidth: 1, borderRadius: 16, paddingHorizontal: Spacing.three, paddingVertical: 12 },
  optionTitle: { fontSize: 16, lineHeight: 22, fontWeight: 700 },
  field: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 14, paddingLeft: Spacing.three, paddingRight: 6, minHeight: 56 },
  input: { flex: 1, minWidth: 0, minHeight: 44, fontSize: 16 },
  send: { borderRadius: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  fyi: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 12, paddingHorizontal: 12, paddingVertical: Spacing.two },
  badge: { borderRadius: 6, paddingHorizontal: 7 },
  badgeText: { fontSize: 12, lineHeight: 20, fontWeight: 700 },
  idea: { borderWidth: 1, borderRadius: 16, padding: 14, gap: Spacing.one },
  best: { borderWidth: 2, padding: 13 },
  title: { fontSize: 24, lineHeight: 30, fontWeight: 700 },
  group: { marginTop: Spacing.two },
  step: { flexDirection: 'row', gap: Spacing.three, paddingVertical: Spacing.one },
  stepNo: { width: 20 },
  links: { flexDirection: 'row', justifyContent: 'space-between' },
  link: { minHeight: 44, justifyContent: 'center' },
});
