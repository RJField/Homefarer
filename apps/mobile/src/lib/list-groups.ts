import { addAmounts, AISLES, aisleOf, formatAmount, ingredientKey, UNITS, type Amount } from '@homefarer/shared';

import type { ItemSource, ListItem } from './api';
import { shortDay, SLOT_LABEL } from './dates';

/**
 * How a shopping list is laid out: by store aisle, by what put each item there (a meal, a recipe, an ask), or by who
 * wanted it. Whatever the grouping, the group header says the source once, so the rows only need an amount and a name.
 */
export type ListGrouping = 'aisle' | 'recipe' | 'person';

export const GROUPINGS: { id: ListGrouping; label: string }[] = [
  { id: 'aisle', label: 'Aisle' },
  { id: 'recipe', label: 'Recipe' },
  { id: 'person', label: 'Person' },
];

export interface ListRow {
  item: ListItem;
  /** The same thing in amounts that don't add up ("300 g" and "2"): kept as lines of their own, shown and ticked as one. */
  also?: ListItem[];
  /** What each meal needs of it, "Curry 2 · Soup 1", when that's not already said by the group. */
  detail?: string;
  /** The amount for this group: one meal's share when grouped by recipe or person, the whole line by aisle. */
  amount: string;
  /** Who asked for or typed it in, shown as faces on rows in the "Asked for" and "Added" groups. */
  people: string[];
}

export interface ListGroup {
  key: string;
  title: string;
  /** "Tue 15 dinner · planned by you", "Weekly check-in and Home": what the rows below have in common. */
  detail: string;
  kind: 'aisle' | 'meal' | 'recipe' | 'ask' | 'added' | 'person';
  /** The person a "person" group is for; null for everyone else's groups. */
  personId: string | null;
  rows: ListRow[];
}

/** The sources that put an item on the list, or one standing in for a line typed in before it synced. */
function sourcesOf(item: ListItem): ItemSource[] {
  if (item.sources && item.sources.length > 0) return item.sources;
  return [
    {
      source: 'manual',
      label: null,
      recipeId: null,
      day: null,
      slot: null,
      quantity: item.quantity,
      unit: item.unit,
      addedBy: item.addedBy,
      addedByName: null,
    },
  ];
}

export function personName(s: ItemSource, myId: string | null): string {
  if (s.addedBy && s.addedBy === myId) return 'you';
  return s.addedByName?.split(' ')[0] ?? 'someone';
}

/** "you", "you and Sam", "Sam, Alex and you": everyone named once. */
export function joinPeople(names: string[]): string {
  const unique = [...new Set(names)];
  return unique.length <= 1 ? (unique[0] ?? 'someone') : `${unique.slice(0, -1).join(', ')} and ${unique.at(-1)}`;
}

/** "Curry", "Weekly check-in", "Asked on Home" or "Typed in": what put this amount on the list. */
export function sourceTitle(s: ItemSource): string {
  if (s.source === 'chat') return s.label === 'Home' ? 'Asked on Home' : 'Weekly check-in';
  if (s.source === 'manual') return 'Typed in';
  return s.label ?? 'A recipe';
}

/** "Tue 15 dinner", or "Tomorrow lunch". */
export function mealWhen(s: Pick<ItemSource, 'day' | 'slot'>): string {
  if (!s.day) return '';
  return `${shortDay(s.day)}${s.slot ? ` ${SLOT_LABEL[s.slot].toLowerCase()}` : ''}`;
}

/** When and who, such as "Mon 14 dinner · planned by Sam". */
export function sourceDetail(s: ItemSource, myId: string | null): string {
  const who = personName(s, myId);
  const verb = s.source === 'meal_plan' ? 'planned' : s.source === 'chat' ? 'asked for' : 'added';
  const when = mealWhen(s);
  return `${when ? `${when} · ` : ''}${verb} by ${who}`;
}

/** What a few sources add up to, such as "3 tbsp"; empty when one has no amount or the units don't add. */
export function totalOf(parts: ItemSource[]): string {
  let total: { quantity: number; unit: string | null } | null = null;
  for (const p of parts) {
    if (p.quantity === null) return '';
    const next = { quantity: p.quantity, unit: p.unit };
    if (!total) total = next;
    else if (total.unit === next.unit) total = { quantity: total.quantity + next.quantity, unit: total.unit };
    else if (total.unit && next.unit && total.unit in UNITS && next.unit in UNITS) {
      const sum: Amount | null = addAmounts(total as Amount, next as Amount);
      if (!sum) return '';
      total = sum;
    } else return '';
  }
  return total ? formatAmount(total.quantity, total.unit) : '';
}

/** Which recipe group a source belongs to: one per recipe, however many times it's planned. */
function recipeKey(s: ItemSource): string {
  if (s.source === 'chat') return 'ask';
  if (s.source === 'manual') return 'added';
  return `recipe:${s.recipeId ?? s.label ?? ''}`;
}

/** The amount a group's sources add to an item, falling back to the item's own when it's the item's only group. */
function shareOf(item: ListItem, parts: ItemSource[], onlyGroup: boolean): string {
  const total = totalOf(parts);
  if (total) return total;
  return onlyGroup ? formatAmount(item.quantity, item.unit) : '';
}

const isMine = (s: ItemSource, myId: string | null) => !!myId && s.addedBy === myId;

/** Everything behind a row: its line, and any others for the same thing. */
export const rowItems = (row: Pick<ListRow, 'item' | 'also'>): ListItem[] => [row.item, ...(row.also ?? [])];

/**
 * What each recipe needs of an item, a recipe planned twice added up: "Curry 2 · Soup 1". Amounts typed in or asked
 * for are named too when a recipe shares the line, so the parts always make the whole. Empty when no recipe does.
 */
export function neededFor(items: ListItem[]): string {
  const groups = groupSources(items.flatMap((i) => i.sources ?? []));
  if (!groups.some((g) => g.parts.some((p) => p.source === 'meal_plan' || p.source === 'recipe'))) return '';
  return groups
    .map((g) => {
      // Different units for one recipe: each on its own, "300 g + 2".
      const amount = g.total || [...new Set(g.parts.map((p) => formatAmount(p.quantity, p.unit)).filter(Boolean))].join(' + ');
      return groups.length > 1 && amount ? `${g.title} ${amount}` : g.title;
    })
    .join(' · ');
}

/** What's in the basket, the last thing ticked off first, so a mistaken tick is easy to find and undo. */
export function lastTickedFirst(items: ListItem[]): ListItem[] {
  return [...items].sort((a, b) => (b.checkedAt ?? '').localeCompare(a.checkedAt ?? ''));
}

/** Where to find it: where the household moved it to, or else the built-in guess. */
export const aisleFor = (item: ListItem) => item.aisle ?? aisleOf(item.text, item.unit);

/** "+400 g by hand": what someone changed the amount by. */
export function changedBy(items: ListItem[]): string {
  return items
    .flatMap((i) => {
      if (!i.adjustQuantity) return [];
      const [by, unit] = [Math.abs(i.adjustQuantity), i.adjustUnit ?? null];
      // "400 g" reads better than "0.4 kg".
      const small = by < 1 && (unit === 'kg' ? 'g' : unit === 'l' ? 'ml' : null);
      return [`${i.adjustQuantity > 0 ? '+' : '−'}${small ? formatAmount(Math.round(by * 1000), small) : formatAmount(by, unit)} by hand`];
    })
    .join(' · ');
}

/** One row per thing: lines of the same name whose units don't add up share a row, "300 g + 2". */
export function oneRowEach(items: ListItem[]): ListRow[] {
  const rows = new Map<string, ListItem[]>();
  for (const item of items) {
    // A can of tomatoes is found in another aisle than fresh ones, so they don't share a row.
    const key = `${ingredientKey(item.text)}|${aisleFor(item)}`;
    rows.set(key, [...(rows.get(key) ?? []), item]);
  }
  return [...rows.values()].map(([item, ...also]) => ({
    item: item!,
    ...(also.length ? { also } : {}),
    amount: [item!, ...also].map((i) => formatAmount(i.quantity, i.unit)).filter(Boolean).join(' + '),
    detail: [neededFor([item!, ...also]), changedBy([item!, ...also])].filter(Boolean).join(' · '),
    people: [],
  }));
}

/** How many recipe lines the rows were added up from: an onion in three recipes is three. */
export function recipeLines(items: ListItem[]): number {
  return items.flatMap((i) => i.sources ?? []).filter((s) => s.source === 'meal_plan' || s.source === 'recipe').length;
}

/** Each thing once under its store aisle, in the order most shops are walked, with its whole amount and what it's for. */
function byAisle(items: ListItem[]): ListGroup[] {
  const groups = new Map<string, ListRow[]>();
  for (const row of oneRowEach(items)) {
    const aisle = aisleFor(row.item);
    groups.set(aisle, [...(groups.get(aisle) ?? []), row]);
  }
  return AISLES.filter((a) => groups.has(a)).map((a) => ({
    key: `aisle:${a}`,
    title: a,
    detail: '',
    kind: 'aisle',
    personId: null,
    rows: groups.get(a)!,
  }));
}

/**
 * One group per meal or recipe, then what people asked for, then what was typed in. An item two meals need shows
 * under both, each with its own share, so the aisle view is where the amounts are added up.
 */
function byRecipe(items: ListItem[], myId: string | null, onlyMine: boolean): ListGroup[] {
  const groups = new Map<string, { parts: ItemSource[]; rows: ListRow[] }>();
  for (const item of items) {
    const sources = sourcesOf(item).filter((s) => !onlyMine || isMine(s, myId));
    const mine = new Map<string, ItemSource[]>();
    for (const s of sources) mine.set(recipeKey(s), [...(mine.get(recipeKey(s)) ?? []), s]);
    for (const [key, parts] of mine) {
      const g = groups.get(key) ?? { parts: [], rows: [] };
      g.parts.push(...parts);
      const people = key === 'ask' || key === 'added' ? [...new Set(parts.map((p) => p.addedBy).filter((p): p is string => !!p))] : [];
      g.rows.push({ item, amount: shareOf(item, parts, mine.size === 1 && sourcesOf(item).length === sources.length), people });
      groups.set(key, g);
    }
  }

  const out: (ListGroup & { first: string })[] = [];
  for (const [key, { parts, rows }] of groups) {
    if (key === 'ask') {
      const where = [...new Set(parts.map((p) => (p.label === 'Home' ? 'Home' : 'Weekly check-in')))].sort().reverse();
      out.push({ key, title: 'Asked for', detail: where.join(' and '), kind: 'ask', personId: null, rows, first: '\uffff1' });
    } else if (key === 'added') {
      out.push({ key, title: 'Added', detail: 'Typed into the list', kind: 'added', personId: null, rows, first: '\uffff2' });
    } else {
      const planned = parts.filter((p) => p.source === 'meal_plan' && p.day);
      const meals = [...new Map(planned.map((p) => [`${p.day}|${p.slot ?? ''}`, p])).values()].sort((a, b) =>
        `${a.day}${a.slot}`.localeCompare(`${b.day}${b.slot}`),
      );
      const who = joinPeople(parts.map((p) => personName(p, myId)));
      const detail = meals.length
        ? `${meals.slice(0, 2).map(mealWhen).join(', ')}${meals.length > 2 ? ` +${meals.length - 2}` : ''} · planned by ${who}`
        : `Added by ${who}`;
      out.push({
        key,
        title: parts[0]!.label ?? 'A recipe',
        detail,
        kind: meals.length ? 'meal' : 'recipe',
        personId: null,
        rows,
        first: meals[0]?.day ?? '\uffff0',
      });
    }
  }
  return out.sort((a, b) => a.first.localeCompare(b.first) || a.title.localeCompare(b.title)).map(({ first: _, ...g }) => g);
}

/** "2 meals · 1 ask": what one person put on the list. */
function personSummary(parts: ItemSource[]): string {
  const meals = new Set(parts.filter((p) => p.source === 'meal_plan' || p.source === 'recipe').map(recipeKey)).size;
  const asks = parts.filter((p) => p.source === 'chat').length;
  const typed = parts.filter((p) => p.source === 'manual').length;
  return [
    meals ? `${meals} ${meals === 1 ? 'recipe' : 'recipes'}` : '',
    asks ? `${asks} ${asks === 1 ? 'ask' : 'asks'}` : '',
    typed ? `${typed} typed in` : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

/** One group per person who planned, asked for or typed in something: you first, then everyone else by name. */
function byPerson(items: ListItem[], myId: string | null, onlyMine: boolean): ListGroup[] {
  const groups = new Map<string, { name: string; parts: ItemSource[]; rows: ListRow[] }>();
  for (const item of items) {
    const all = sourcesOf(item);
    const people = new Map<string, ItemSource[]>();
    for (const s of all) {
      const id = s.addedBy ?? '';
      if (onlyMine && id !== myId) continue;
      people.set(id, [...(people.get(id) ?? []), s]);
    }
    for (const [id, parts] of people) {
      const g = groups.get(id) ?? { name: '', parts: [], rows: [] };
      g.name = id === myId ? 'You' : (parts[0]!.addedByName?.split(' ')[0] ?? g.name);
      g.parts.push(...parts);
      g.rows.push({ item, amount: shareOf(item, parts, people.size === 1 && parts.length === all.length), people: [] });
      groups.set(id, g);
    }
  }
  const order = (id: string, name: string) => (id === myId ? '0' : id ? `1${name}` : '2');
  return [...groups.entries()]
    .sort(([a, ga], [b, gb]) => order(a, ga.name).localeCompare(order(b, gb.name)))
    .map(([id, g]) => ({
      key: `person:${id}`,
      title: g.name || 'Someone',
      detail: personSummary(g.parts),
      kind: 'person',
      personId: id || null,
      rows: g.rows,
    }));
}

/** The open items of a list, grouped for the list screen. */
export function groupList(items: ListItem[], grouping: ListGrouping, myId: string | null, onlyMine: boolean): ListGroup[] {
  if (grouping === 'recipe') return byRecipe(items, myId, onlyMine);
  if (grouping === 'person') return byPerson(items, myId, onlyMine);
  const shown = onlyMine ? items.filter((i) => sourcesOf(i).some((s) => isMine(s, myId))) : items;
  return byAisle(shown);
}

export interface SourceGroup {
  key: string;
  title: string;
  /** What this recipe adds in all, such as "3 tbsp"; empty when the units differ. */
  total: string;
  parts: ItemSource[];
}

/** For an item's details: one group per recipe (or check-in, or typed in), so a recipe planned twice reads as one. */
export function groupSources(sources: ItemSource[]): SourceGroup[] {
  const groups = new Map<string, SourceGroup>();
  for (const s of sources) {
    const key = `${s.source === 'meal_plan' ? 'recipe' : s.source}:${s.recipeId ?? s.label ?? ''}`;
    const g = groups.get(key) ?? { key, title: sourceTitle(s), total: '', parts: [] };
    g.parts.push(s);
    groups.set(key, g);
  }
  for (const g of groups.values()) g.total = totalOf(g.parts);
  return [...groups.values()];
}

/**
 * The lines under a source, one per person and meal. Repeats without an amount ("bananas" asked for twice) become
 * one line, and amounts show only when there are some to show.
 */
export function partRows(parts: ItemSource[], myId: string | null): { detail: string; amount: string }[] {
  const rows: { detail: string; amount: string; times: number }[] = [];
  const showAmounts = parts.length > 1 && parts.some((p) => p.quantity !== null);
  for (const p of parts) {
    const detail = sourceDetail(p, myId);
    const amount = showAmounts ? formatAmount(p.quantity, p.unit) : '';
    const same = !amount ? rows.find((r) => r.detail === detail && !r.amount) : undefined;
    if (same) same.times++;
    else rows.push({ detail, amount, times: 1 });
  }
  return rows.map((r) => ({ detail: r.times > 1 ? `${r.detail} (${r.times} times)` : r.detail, amount: r.amount }));
}
