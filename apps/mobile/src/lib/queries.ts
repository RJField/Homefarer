import {
  addAmounts, aisleKey, ALL_MEAL_TIMES, amountIn, cycleStart, DEFAULT_PLAN_CYCLE, type MealTimes, type PlanCycle, type Unit, lineToJoin, type Aisle, type Amount,
} from '@homefarer/shared';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import {
  focusManager,
  onlineManager,
  QueryClient,
  useMutation,
  useMutationState,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import * as Crypto from 'expo-crypto';
import * as Network from 'expo-network';
import { useSyncExternalStore } from 'react';
import { AppState, Platform } from 'react-native';

import { api, type ListItem, type ShoppingList, type ShoppingListSummary, type Sharing } from './api';
import { today } from './dates';

/**
 * Data layer. Lists are cached on the device, so they open without a
 * connection. Item edits made offline are queued, shown straight away, kept
 * across app restarts and sent when the connection is back.
 */

const DAY = 24 * 60 * 60 * 1000;

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 5_000, gcTime: 7 * DAY, retry: 1 },
    mutations: { gcTime: 7 * DAY },
  },
});

export const persister = createAsyncStoragePersister({ storage: AsyncStorage, key: 'homefarer-cache' });

/**
 * The version of what's kept on the device. A cache saved under another one is thrown away when the app opens, so an
 * update never shows answers shaped the old way (a chore's one `assigneeId` read as its list of people crashed the whole
 * app into a blank screen). Change it whenever a change to the server's answers would break screens reading old ones.
 */
export const CACHE_VERSION = '2026-12-19-chore-people';

// Browsers report connectivity themselves; on phones ask expo-network.
if (Platform.OS !== 'web') {
  onlineManager.setEventListener((setOnline) => {
    const sub = Network.addNetworkStateListener((state) => setOnline(state.isConnected !== false));
    return () => sub.remove();
  });
  focusManager.setEventListener((setFocused) => {
    const sub = AppState.addEventListener('change', (state) => setFocused(state === 'active'));
    return () => sub.remove();
  });
}

export const keys = {
  me: ['me'] as const,
  recipes: ['recipes'] as const,
  recipe: (id: string) => ['recipes', id] as const,
  lists: ['lists'] as const,
  words: ['words'] as const,
  ingredientCategories: ['ingredientCategories'] as const,
  staplesToConfirm: ['staplesToConfirm'] as const,
  staplesToConfirmFor: (recipeId: string | null) => ['staplesToConfirm', recipeId ?? 'all'] as const,
  list: (id: string) => ['lists', id] as const,
  archivedLists: ['lists', 'archived'] as const,
  plan: ['plan'] as const,
  events: ['events'] as const,
  eventRange: (from: string, to: string) => ['events', from, to] as const,
  event: (id: string) => ['events', 'one', id] as const,
  // Under 'events', so the live update for an answer refreshes them too.
  textRequests: (eventId: string) => ['events', 'textRequests', eventId] as const,
  textContacts: ['textContacts'] as const,
  calendar: ['calendar'] as const,
  ownRange: (from: string, to: string) => ['events', 'own', from, to] as const,
  ownEvent: (id: string) => ['events', 'own', 'one', id] as const,
  checkins: ['checkin'] as const,
  chats: ['chats'] as const,
  trips: ['trips'] as const,
  trip: (id: string) => ['trips', id] as const,
  chat: (id: string) => ['chats', id] as const,
  archivedChats: (q: string) => ['archivedChats', q] as const,
  checkin: (week: string) => ['checkin', week] as const,
  planRange: (from: string, to: string) => ['plan', from, to] as const,
  // Under 'plan', so a change to the plan asks again (the server answers from its cache when nothing changed).
  nuggets: (from: string) => ['plan', 'nuggets', from] as const,
  // Under 'plan' too: another meal planned or moved changes what's worth swapping to.
  mealSwaps: ['plan', 'swaps'] as const,
  swapsFor: (id: string) => ['plan', 'swaps', id] as const,
  proposals: ['mealProposals'] as const,
  chores: ['chores'] as const,
  choreList: (today: string) => ['chores', 'all', today] as const,
  chore: (id: string) => ['chores', 'one', id] as const,
  choreDays: (from: string, to: string) => ['chores', 'days', from, to] as const,
  choreDay: (id: string, day: string) => ['chores', 'day', id, day] as const,
};

export const useMe = () => useQuery({ queryKey: keys.me, queryFn: api.me });

/**
 * Which meals this person plans: their household's choice, or everything
 * without a household (or before /api/me has loaded, or from an older server).
 */
export function useMealTimes(): MealTimes {
  const me = useMe();
  return me.data?.households[0]?.mealTimes ?? ALL_MEAL_TIMES;
}

/** How often, and from which day, the household's planning starts over. Every Monday until the owner changes it. */
export function usePlanCycle(): PlanCycle {
  const me = useMe();
  return me.data?.households[0]?.planCycle ?? DEFAULT_PLAN_CYCLE;
}

/** The first day of the planning cycle today is in: the week the check-in is for. */
export function useCycleStart(): string {
  return cycleStart(usePlanCycle(), today());
}

/** Groceries still on lists for meals planned before today, grouped by meal. With `listId`, only that list. */
export const usePastMeals = (listId?: string) =>
  useQuery({ queryKey: ['pastMeals', listId ?? 'all', today()], queryFn: () => api.pastMeals(today(), listId) });

export function useClearPastMeals(listId?: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.clearPastMeals(today(), listId),
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: keys.lists }),
        qc.invalidateQueries({ queryKey: ['pastMeals'] }),
      ]),
  });
}
export const useHouseholdWords = () => useQuery({ queryKey: keys.words, queryFn: api.words, staleTime: 5 * 60_000 });
/** The household's staples and other ingredient categories. Kept on the device, so recipes know them offline. */
export const useIngredientCategories = (enabled = true) =>
  useQuery({ queryKey: keys.ingredientCategories, queryFn: api.ingredientCategories, enabled, staleTime: 5 * 60_000 });
/** The "staples in this recipe" sheet for one recipe, or for every recipe with null. May wait on the AI. */
export const useStaplesToConfirm = (recipeId: string | null, enabled = true) =>
  useQuery({
    queryKey: keys.staplesToConfirmFor(recipeId),
    queryFn: () => api.staplesToConfirm(recipeId ?? undefined),
    enabled,
    staleTime: 5 * 60_000,
  });
/** How many ingredients across every recipe the household hasn't answered for, for the Review staples card. */
export const useStaplesLeftToReview = (enabled = true) =>
  useQuery({ queryKey: [...keys.staplesToConfirm, 'left'], queryFn: api.staplesLeftToReview, enabled, staleTime: 5 * 60_000 });
export const useLists = () => useQuery({ queryKey: keys.lists, queryFn: api.lists });
/** Lists put away once they were done, most recently archived first. */
export const useArchivedLists = () => useQuery({ queryKey: keys.archivedLists, queryFn: api.archivedLists });
/** Shopping trips going on in the household. */
export const useTrips = () => useQuery({ queryKey: keys.trips, queryFn: api.trips });
export const useTrip = (id: string) => useQuery({ queryKey: keys.trip(id), queryFn: () => api.trip(id) });
export const useChats = () => useQuery({ queryKey: keys.chats, queryFn: api.chats });
export const useArchivedChats = (q: string) => useQuery({ queryKey: keys.archivedChats(q), queryFn: () => api.archivedChats(q) });
export const useChat = (id: string) => useQuery({ queryKey: keys.chat(id), queryFn: () => api.chat(id) });
export const useCheckin = (week: string) => useQuery({ queryKey: keys.checkin(week), queryFn: () => api.checkin(week) });
export const usePeekCheckin = (week: string) =>
  useQuery({ queryKey: [...keys.checkin(week), 'peek'], queryFn: () => api.peekCheckin(week) });
export const useMealPlan = (from: string, to: string) =>
  useQuery({ queryKey: keys.planRange(from, to), queryFn: () => api.mealPlan(from, to) });
/** What a planned meal could be swapped for. Asked again on every visit, since the list it's compared with moves on. */
export const useMealSwaps = (id: string) =>
  useQuery({ queryKey: keys.swapsFor(id), queryFn: () => api.mealSwaps(id), staleTime: 0 });
export const useDietNuggets = (from: string) =>
  useQuery({ queryKey: keys.nuggets(from), queryFn: () => api.dietNuggets(from), staleTime: 30 * 60_000 });
export const useEvents = (from: string, to: string) =>
  useQuery({ queryKey: keys.eventRange(from, to), queryFn: () => api.events(from, to) });
/** Who was asked by text to help with an event, and what they said. */
export const useTextRequests = (eventId: string) =>
  useQuery({ queryKey: keys.textRequests(eventId), queryFn: () => api.textRequests(eventId) });
/** People outside the household an adult can text. Their numbers aren't kept on the device. */
export const useTextContacts = () => useQuery({ queryKey: keys.textContacts, queryFn: api.textContacts, gcTime: 60_000 });
export const useCalendarStatus = () => useQuery({ queryKey: keys.calendar, queryFn: api.calendarStatus });
/** The person's own Google events for the days, when they turned that on. Not kept offline: Google is the source. */
export const useOwnEvents = (from: string, to: string, enabled: boolean) =>
  useQuery({ queryKey: keys.ownRange(from, to), queryFn: () => api.ownEvents(from, to), enabled, gcTime: 60_000 });
/** Meal suggestions waiting for a decision. They change with the household chat, which refreshes them. */
export const useOpenProposals = () => useQuery({ queryKey: keys.proposals, queryFn: api.openMealProposals });
/** The household's chores, soonest first. */
export const useChores = (today: string) => useQuery({ queryKey: keys.choreList(today), queryFn: () => api.chores(today) });
/** Every time a chore comes up in the days, everyone's. */
export const useChoreDays = (from: string, to: string) =>
  useQuery({ queryKey: keys.choreDays(from, to), queryFn: () => api.choreDays(from, to) });
export const useRecipes = () => useQuery({ queryKey: keys.recipes, queryFn: api.recipes });
export const useRecipe = (id: string | undefined) =>
  useQuery({ queryKey: keys.recipe(id ?? ''), queryFn: () => api.recipe(id!), enabled: Boolean(id) });

/** One list with its items. Live updates refresh it; a slow poll covers a dropped connection. */
export const useList = (id: string) =>
  useQuery({ queryKey: keys.list(id), queryFn: () => api.list(id), refetchInterval: 30_000 });

export function useIsOnline(): boolean {
  return useSyncExternalStore(
    (cb) => onlineManager.subscribe(cb),
    () => onlineManager.isOnline(),
    () => true,
  );
}

/** Item edits waiting to reach the server. */
export function usePendingEdits(): number {
  return useMutationState({ filters: { mutationKey: ['item'], status: 'pending' } }).length;
}

export function useCreateList() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.createList,
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.lists }),
  });
}

export function useDeleteList() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.deleteList,
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.lists }),
  });
}

/** Archives a list, or brings it back. The Lists tab, the archive and the list itself all refresh. */
export function useArchiveList() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, archived }: { id: string; archived: boolean }) => api.setListArchived(id, archived),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.lists }),
  });
}

export function useSetSharing(listId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (sharing: Sharing) => api.setSharing(listId, sharing),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.lists }),
  });
}

// ---- Item edits: queued offline, replayed after restarts ----------------------------------
//
// Queued edits are stored without their functions, so each kind is registered
// here by key. Every edit is safe to send twice: new items carry an id chosen
// on the device, ticks send the wanted state rather than "toggle", and
// deleting a missing item is not an error.
//
// A list's edits run one at a time, in the order they were made (their
// scope). Otherwise a replay after being offline sends them all at once: a
// tick could reach the server before the item it ticks, and every edit would
// finish while the others still look pending, so the list never refetched.

/** Runs a list's item edits one after another; kept with queued edits across restarts. */
export const listScope = (listId: string) => ({ id: `list-items:${listId}` });

type AddVars = { listId: string; item: { id: string; text: string; quantity: number | null; unit: Unit | null } };
type TickVars = { listId: string; itemId: string; checked: boolean };
type AmountVars = { listId: string; itemId: string; amount: Amount };
type AisleVars = { listId: string; itemId: string; aisle: Aisle };
type DeleteVars = { listId: string; itemId: string };

function updateList(listId: string, change: (list: ShoppingList) => ShoppingList) {
  const list = queryClient.getQueryData<ShoppingList>(keys.list(listId));
  if (list) queryClient.setQueryData(keys.list(listId), change(list));
}

/** Keeps the Lists tab's counts in step with an edit before the server answers. `ticked` moves items into the basket. */
function adjustOpenCount(listId: string, delta: number, ticked = 0) {
  const lists = queryClient.getQueryData<ShoppingListSummary[]>(keys.lists);
  if (lists) {
    queryClient.setQueryData(
      keys.lists,
      lists.map((l) =>
        l.id === listId
          ? { ...l, openItems: Math.max(0, l.openItems + delta), checkedItems: Math.max(0, (l.checkedItems ?? 0) + ticked) }
          : l,
      ),
    );
  }
}

async function settle(listId: string) {
  // Refetch only once the last queued edit for the list is through, so a refetch
  // doesn't briefly undo edits still waiting.
  const pending = queryClient.isMutating({
    predicate: (m) => m.options.mutationKey?.[0] === 'item' && m.options.mutationKey?.[2] === listId,
  });
  if (pending <= 1) {
    await queryClient.invalidateQueries({ queryKey: keys.list(listId) });
    await queryClient.invalidateQueries({ queryKey: keys.lists, exact: true });
    await queryClient.invalidateQueries({ queryKey: keys.trips });
  }
}

queryClient.setMutationDefaults(['item', 'add'], {
  mutationFn: ({ listId, item }: AddVars) => api.addItem(listId, item),
  onMutate: async ({ listId, item }: AddVars) => {
    await queryClient.cancelQueries({ queryKey: keys.list(listId) });
    // The server does the same: what adds up with a line still to buy joins it.
    const line = lineToJoin(item, queryClient.getQueryData<ShoppingList>(keys.list(listId))?.items ?? []);
    if (line) {
      const [there, more] = [amountIn(line.quantity, line.unit), amountIn(item.quantity, item.unit)];
      const total = there && more ? addAmounts(there, more) : (there ?? more);
      updateList(listId, (l) => ({ ...l, items: l.items.map((i) => (i.id === line.id && total ? { ...i, ...total } : i)) }));
      return;
    }
    updateList(listId, (l) => ({ ...l, items: [...l.items, { ...item, checked: false, addedBy: null }] }));
    adjustOpenCount(listId, 1);
  },
  onSettled: (_d, _e, { listId }: AddVars) => settle(listId),
});

queryClient.setMutationDefaults(['item', 'tick'], {
  mutationFn: ({ listId, itemId, checked }: TickVars) => api.updateItem(listId, itemId, { checked }),
  onMutate: async ({ listId, itemId, checked }: TickVars) => {
    await queryClient.cancelQueries({ queryKey: keys.list(listId) });
    updateList(listId, (l) => ({
      ...l,
      items: l.items.map((i) => (i.id === itemId ? { ...i, checked, checkedBy: undefined, checkedAt: checked ? new Date().toISOString() : null } : i)),
    }));
    adjustOpenCount(listId, checked ? -1 : 1, checked ? 1 : -1);
  },
  onSettled: (_d, _e, { listId }: TickVars) => settle(listId),
});

queryClient.setMutationDefaults(['item', 'amount'], {
  mutationFn: ({ listId, itemId, amount }: AmountVars) => api.updateItem(listId, itemId, amount),
  onMutate: async ({ listId, itemId, amount }: AmountVars) => {
    await queryClient.cancelQueries({ queryKey: keys.list(listId) });
    updateList(listId, (l) => ({ ...l, items: l.items.map((i) => (i.id === itemId ? { ...i, ...amount } : i)) }));
  },
  onSettled: (_d, _e, { listId }: AmountVars) => settle(listId),
});

queryClient.setMutationDefaults(['item', 'aisle'], {
  mutationFn: ({ listId, itemId, aisle }: AisleVars) => api.moveItem(listId, itemId, aisle),
  onMutate: async ({ listId, itemId, aisle }: AisleVars) => {
    await queryClient.cancelQueries({ queryKey: keys.list(listId) });
    updateList(listId, (l) => {
      const moved = l.items.find((i) => i.id === itemId);
      const key = moved && aisleKey(moved.text, moved.unit);
      return { ...l, items: l.items.map((i) => (aisleKey(i.text, i.unit) === key ? { ...i, aisle } : i)) };
    });
  },
  onSettled: (_d, _e, { listId }: AisleVars) => settle(listId),
});

queryClient.setMutationDefaults(['item', 'delete'], {
  mutationFn: ({ listId, itemId }: DeleteVars) => api.deleteItem(listId, itemId),
  onMutate: async ({ listId, itemId }: DeleteVars) => {
    await queryClient.cancelQueries({ queryKey: keys.list(listId) });
    const wasOpen = queryClient
      .getQueryData<ShoppingList>(keys.list(listId))
      ?.items.some((i) => i.id === itemId && !i.checked);
    updateList(listId, (l) => ({ ...l, items: l.items.filter((i) => i.id !== itemId) }));
    if (wasOpen) adjustOpenCount(listId, -1);
  },
  onSettled: (_d, _e, { listId }: DeleteVars) => settle(listId),
});

export function useAddItem(listId: string) {
  const m = useMutation<ListItem, Error, AddVars>({ mutationKey: ['item', 'add', listId], scope: listScope(listId) });
  return {
    ...m,
    add: (item: Omit<AddVars['item'], 'id'>) => m.mutate({ listId, item: { ...item, id: newId() } }),
  };
}

export function useTickItem(listId: string) {
  const m = useMutation<ListItem, Error, TickVars>({ mutationKey: ['item', 'tick', listId], scope: listScope(listId) });
  return (item: ListItem) => m.mutate({ listId, itemId: item.id, checked: !item.checked });
}

/** Sets how much of something to buy. */
export function useSetAmount(listId: string) {
  const m = useMutation<ListItem, Error, AmountVars>({ mutationKey: ['item', 'amount', listId], scope: listScope(listId) });
  return (item: ListItem, amount: Amount) => m.mutate({ listId, itemId: item.id, amount });
}

/** Moves something to another aisle, for all the household's lists. */
export function useMoveItem(listId: string) {
  const m = useMutation<{ aisle: Aisle }, Error, AisleVars>({ mutationKey: ['item', 'aisle', listId], scope: listScope(listId) });
  return (item: ListItem, aisle: Aisle) => m.mutate({ listId, itemId: item.id, aisle });
}

export function useDeleteItem(listId: string) {
  const m = useMutation<void, Error, DeleteVars>({ mutationKey: ['item', 'delete', listId], scope: listScope(listId) });
  return (itemId: string) => m.mutate({ listId, itemId });
}

export function newId(): string {
  return Crypto.randomUUID();
}
