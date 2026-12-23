import { addAmounts, amountIn, findDuplicate, formatAmount, lineToJoin, parseQuickEntry, spellingSuggestion, tidyEntry } from '@homefarer/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Chip } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { api, type ListItem } from '@/lib/api';
import { keys, useAddItem, useHouseholdWords } from '@/lib/queries';

type Entry = ReturnType<typeof parseQuickEntry>;

type Prompt =
  | { kind: 'spelling'; entry: Entry; fix: string }
  | { kind: 'duplicate'; entry: Entry; existing: ListItem; add: string };

const show = (e: { text: string; quantity: number | null; unit: string | null }) =>
  [formatAmount(e.quantity, e.unit), e.text].filter(Boolean).join(' ');

/** "Make it 5" when what was typed adds up with what's there; otherwise it's just added. */
function addLabel(entry: Entry, items: ListItem[]): string {
  const line = lineToJoin(entry, items);
  const [there, more] = line ? [amountIn(line.quantity, line.unit), amountIn(entry.quantity, entry.unit)] : [];
  const total = there && more ? addAmounts(there, more) : (more ?? null);
  return line && total ? `Make it ${formatAmount(total.quantity, total.unit)}` : 'Add anyway';
}

/** Words in `typed` that `fix` changed: what the person wants kept as their own. */
function changedWords(typed: string, fix: string): string[] {
  const a = typed.toLowerCase().match(/\p{L}+/gu) ?? [];
  const b = fix.toLowerCase().match(/\p{L}+/gu) ?? [];
  return a.filter((w, i) => w !== b[i]);
}

/**
 * Adding to a list by hand, with a quick check first: stray symbols are
 * dropped, a likely spelling mistake gets a "did you mean", and something
 * already on the list is pointed out. Works without AI and offline (the
 * household's own words come from the last time the app was online).
 */
export function useCheckedAdd(listId: string, items: ListItem[] | undefined) {
  const add = useAddItem(listId);
  const words = useHouseholdWords();
  const qc = useQueryClient();
  const [prompt, setPrompt] = useState<Prompt | null>(null);

  /** Adds the entry, or asks first. Returns what was added, or null. */
  function run(entry: Entry, opts: { spelling: boolean; duplicate: boolean }): string | null {
    if (opts.spelling) {
      const known = [...(words.data ?? []), ...(items ?? []).map((i) => i.text)];
      const fix = spellingSuggestion(entry.text, known);
      if (fix) {
        setPrompt({ kind: 'spelling', entry, fix });
        return null;
      }
    }
    if (opts.duplicate) {
      const existing = findDuplicate(entry.text, items ?? []);
      if (existing) {
        setPrompt({ kind: 'duplicate', entry, existing, add: addLabel(entry, items ?? []) });
        return null;
      }
    }
    add.add(entry);
    setPrompt(null);
    return show(entry);
  }

  return {
    prompt,
    /** Checks and adds what was typed. Returns what was added, or null when it asked or there was nothing. */
    submit(raw: string): string | null {
      const tidy = tidyEntry(raw);
      if (!tidy) return null;
      return run(parseQuickEntry(tidy), { spelling: true, duplicate: true });
    },
    takeFix(): string | null {
      if (prompt?.kind !== 'spelling') return null;
      return run({ ...prompt.entry, text: prompt.fix }, { spelling: false, duplicate: true });
    },
    /** Keeps the spelling as typed, and remembers the new words for the household. */
    keepAsTyped(): string | null {
      if (prompt?.kind !== 'spelling') return null;
      const mine = changedWords(prompt.entry.text, prompt.fix).filter((w) => w.length >= 2);
      if (mine.length > 0) {
        qc.setQueryData<string[]>(keys.words, (old) => [...new Set([...(old ?? []), ...mine])].sort());
        api.addWords(mine).catch(() => {});
      }
      return run(prompt.entry, { spelling: false, duplicate: true });
    },
    addAnyway(): string | null {
      if (prompt?.kind !== 'duplicate') return null;
      return run(prompt.entry, { spelling: false, duplicate: false });
    },
    dismiss: () => setPrompt(null),
  };
}

/** The question the check asks, with its answers as chips. */
export function EntryPrompt({ check, onAdded }: { check: ReturnType<typeof useCheckedAdd>; onAdded?: (what: string) => void }) {
  const p = check.prompt;
  if (!p) return null;
  const done = (what: string | null) => what && onAdded?.(what);
  return (
    <View style={styles.prompt} accessibilityLiveRegion="polite">
      {p.kind === 'spelling' ? (
        <>
          <ThemedText type="small">Did you mean &quot;{p.fix}&quot;?</ThemedText>
          <View style={styles.chips}>
            <Chip role="button" selected label={`Use "${p.fix}"`} onPress={() => done(check.takeFix())} />
            <Chip role="button" selected={false} label={`Keep "${p.entry.text}"`} onPress={() => done(check.keepAsTyped())} />
          </View>
        </>
      ) : (
        <>
          <ThemedText type="small">&quot;{show(p.existing)}&quot; is already on the list.</ThemedText>
          <View style={styles.chips}>
            <Chip role="button" selected={false} label={p.add} onPress={() => done(check.addAnyway())} />
            <Chip role="button" selected label="Leave it" onPress={check.dismiss} />
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  prompt: { gap: Spacing.one },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
});
