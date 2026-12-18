import type {
  Avatar,
  ChoreRepeat,
  ChoreStatus,
  CreateChore,
  MealChoreRole,
  MealChoreSettings,
  UpdateChore,
  MealTimes,
  CreateListItem,
  CreateChat,
  CreateMeal,
  DietaryConflict,
  DietaryNeeds,
  SendChatMessage,
  MealSlot,
  UpdateMeal,
  CreateShoppingList,
  CreateShareLink,
  CreateEvent,
  OwnEventInput,
  UpdateEvent,
  RecipeDraft,
  RecipeIngredient,
  RecipeInput,
  Role,
  StartShoppingTrip,
  TripRequestInput,
  UpdateListItem,
  Visibility,
} from '@homefarer/shared';
import { Platform } from 'react-native';

import { sessionCookie } from './auth';
import type { ImportedDraft } from './draft';
import { serverUrl } from './server';

/** A file from the document picker: a File on the web, a uri on phones. */
export interface PickedFile {
  uri: string;
  name: string;
  file?: File;
}

export interface ChatSummary {
  id: string;
  /** 'trip': one shopping trip's chat, which the whole household reads. */
  kind: 'household' | 'group' | 'direct' | 'trip';
  title: string;
  members: { userId: string; name: string }[];
  lastMessage: { body: string; authorName: string | null; hasAttachment: boolean; createdAt: string } | null;
  unread: number;
  lastMessageAt: string;
  /** Set once the chat is done with, such as a finished shopping trip's: read-only, found under Archived. */
  archivedAt: string | null;
  createdAt: string;
}

export interface ChatMessage {
  id: string;
  authorId: string | null;
  authorName: string | null;
  body: string;
  attachment:
    | { type: 'recipe' | 'list'; id: string; title: string | null; visible: boolean }
    | { type: 'meal_proposal'; id: string; title: string | null; visible: boolean; proposal?: MealProposal }
    | { type: 'shopping_trip'; id: string; title: string | null; visible: boolean; trip?: ShoppingTrip }
    /** One item ticked off on a shopping trip; the message text says which. */
    | { type: 'shopping_tick'; id: string; title: null; visible: boolean }
    /** "Can you also get...?" asked of someone out shopping. */
    | { type: 'trip_request'; id: string; title: string | null; visible: boolean; request?: TripRequest }
    | null;
  createdAt: string;
}

export type MealVote = 'yes' | 'meh' | 'no';

/** A meal suggested in the household chat, waiting for the person who suggested it to decide. */
export interface MealProposal {
  id: string;
  title: string;
  day: string;
  slot: MealSlot;
  servings: number;
  recipeId: string | null;
  status: 'open' | 'accepted' | 'cancelled';
  proposedBy: { id: string; name: string };
  mine: boolean;
  votes: { userId: string; name: string; choice: MealVote }[];
  myVote: MealVote | null;
}

/** Someone out shopping, as this person sees it: only the lists they can open are named. */
export interface ShoppingTrip {
  id: string;
  householdId: string;
  shopper: { userId: string; name: string };
  chatId: string;
  /** The shopper let the household know. */
  announce: boolean;
  lists: { id: string; name: string; visibility: Visibility; total: number; done: number }[];
  /** Lists on the trip this person can't open, such as the shopper's own. */
  otherLists: number;
  total: number;
  done: number;
  /** The last thing in the basket on this trip, on lists this person can open. */
  lastTicked: { text: string; at: string; byShopper: boolean } | null;
  /** Late additions still waiting for the shopper. */
  requests: TripRequest[];
  startedAt: string;
  endedAt: string | null;
}

/** Something the family asked the shopper for once the trip started. Nothing goes on the list until the shopper adds it. */
export interface TripRequest {
  id: string;
  tripId: string;
  text: string;
  quantity: number | null;
  unit: string | null;
  /** "2 l oat milk" */
  label: string;
  status: 'open' | 'added' | 'declined' | 'withdrawn';
  requestedBy: { id: string; name: string };
  shopper: { id: string; name: string };
  /** This person asked, so they can take it back. */
  mine: boolean;
  /** This person is the shopper, so they decide. */
  toDecide: boolean;
  tripOver: boolean;
  createdAt: string;
  decidedAt: string | null;
}

export interface NotificationSettings {
  shoppingTrips: boolean;
}

export interface ChatThread extends ChatSummary {
  messages: ChatMessage[];
  hasMore: boolean;
}

/** An event in the person's own Google calendar. Read live from Google, shown only to them. */
export interface OwnEvent {
  id: string;
  title: string;
  day: string;
  endDay: string | null;
  startTime: string | null;
  endTime: string | null;
  location: string | null;
  notes: string | null;
  canEdit: boolean;
  recurring: boolean;
  link: string | null;
}

export interface CalendarStatus {
  ownScope: string;
  ownCalendars: boolean;
  available: boolean;
  scope: string;
  connected: boolean;
  timeZone: string | null;
  lastError: string | null;
  slotTimes: Record<MealSlot, { start: string; minutes: number; label: string }>;
}

export interface CheckinMessage {
  id: string;
  /** Null for the app's own replies. */
  authorId: string | null;
  authorName: string | null;
  body: string;
  added: { text: string; quantity: number | null; unit: string | null }[];
  createdAt: string;
}

export interface Checkin {
  id: string;
  weekStart: string;
  list: { id: string; name: string } | null;
  /** Whether the server has AI on, so the check-in can hold a real conversation. */
  ai: boolean;
  members: { userId: string; name: string; answered: boolean }[];
  messages: CheckinMessage[];
  /** Staples this week's meals use: they stay off the list, so the household confirms they're stocked. Absent from older servers. */
  staples?: {
    items: { key: string; name: string; meals: string[]; onList: boolean }[];
    checkedBy: string | null;
    checkedAt: string | null;
  };
}

/** What the household says about an ingredient, for every recipe. For now: it's a staple. */
export interface IngredientCategoryEntry {
  key: string;
  name: string;
  category: 'staple';
}

export interface Meal {
  id: string;
  day: string;
  slot: MealSlot;
  title: string;
  servings: number;
  /** Null when there is no recipe, or it isn't shared with you. */
  recipeId: string | null;
  shared: boolean;
  listedAt: string | null;
  listId: string | null;
  ownerId: string;
  /** Whose dietary needs the meal clashes with: everyone it's planned for. */
  conflicts: PersonConflict[];
  /** Who cooks it: the meal's cooking chore. Null when the household doesn't make one (or an older server). */
  cook?: MealChoreSlot | null;
  /** Who cleans up after, when the household wants that as a chore too. */
  cleanUp?: MealChoreSlot | null;
}

/** A meal's chore slot: the chore behind it, and who does it (null: nobody yet). */
export interface MealChoreSlot {
  choreId: string;
  assigneeId: string | null;
}

/** Three short notes about the next 7 days of meals, for Home. */
export interface DietNuggets {
  from: string;
  to: string;
  nuggets: { emoji: string; text: string }[];
  /** "ai" when the AI wrote them, "facts" when they're simple facts from the rules. */
  source: 'ai' | 'facts';
  /** How many meals they're about. */
  meals: number;
}

/** A clash between a meal or recipe and one person's dietary needs. */
export interface PersonConflict extends DietaryConflict {
  userId: string;
  name: string;
}

export interface FamilyEvent {
  id: string;
  title: string;
  day: string;
  endDay: string | null;
  startTime: string | null;
  endTime: string | null;
  location: string | null;
  notes: string | null;
  visibility: Visibility;
  sharedWith: string[];
  ownerId: string;
  canEdit: boolean;
  canManage: boolean;
}

export interface ShareLink {
  id: string;
  expiresAt: string | null;
  createdAt: string;
}

/** What someone outside the household sees when they open a link. No names, no ids. */
export type PublicShare =
  | {
      type: 'recipe';
      expiresAt: string | null;
      recipe: {
        title: string;
        description: string | null;
        servings: number;
        prepMinutes: number | null;
        cookMinutes: number | null;
        tags: string[];
        sourceUrl: string | null;
        ingredients: RecipeIngredient[];
        prepSteps: string[];
        steps: string[];
      };
    }
  | {
      type: 'list';
      expiresAt: string | null;
      list: { name: string; items: { text: string; quantity: number | null; unit: string | null; checked: boolean }[] };
    };

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

function authHeaders(): Record<string, string> {
  return Platform.OS === 'web' ? {} : { Cookie: sessionCookie() };
}

async function raw(path: string, init: { method?: string; body?: unknown } = {}): Promise<Response> {
  const res = await fetch(`${serverUrl()}${path}`, {
    method: init.method ?? 'GET',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    credentials: Platform.OS === 'web' ? 'include' : 'omit',
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: unknown };
    throw new ApiError(res.status, typeof body.error === 'string' ? body.error : `Request failed (${res.status})`);
  }
  return res;
}

async function request<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await raw(path, init);
  // 202 and 204 replies (like the test notification) have no body to parse.
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}


export interface HouseholdMember {
  userId: string;
  name: string;
  role: Role;
  /** Their own avatar, or null until they make one. */
  avatar: Avatar | null;
  /** Diets, allergies and ingredients they avoid. */
  dietary: DietaryNeeds;
}

/** A pet: a name and an avatar, no account. */
export interface HouseholdPet {
  id: string;
  name: string;
  avatar: Avatar | null;
}

export interface Household {
  id: string;
  name: string;
  role: Role;
  members: HouseholdMember[];
  pets: HouseholdPet[];
  /** The household lets the app use AI (the owner can turn it off). */
  aiEnabled: boolean;
  /** With AI on, the Home assistant may look through the recipes each person can see. */
  aiRecipes: boolean;
  /** Which meals the household plans: days of the week and breakfast, lunch, dinner. */
  mealTimes: MealTimes;
  /** Whether planned meals need a cook, and someone to clean up after. */
  mealChores?: MealChoreSettings;
}

export interface Me {
  user: { id: string; name: string; email: string; avatar: Avatar | null; dietary: DietaryNeeds };
  households: Household[];
  /** Whether AI is on for this person: the server has one and their household hasn't turned it off. */
  ai: boolean;
  /** Whether the server has an AI set up at all. */
  aiAvailable: boolean;
}

export interface ShoppingListSummary {
  id: string;
  name: string;
  kind: 'personal' | 'household' | 'store';
  ownerId: string;
  householdId: string | null;
  visibility: Visibility;
  openItems: number;
  /** Ticked off but still on the list. */
  checkedItems: number;
  /** A few open items, newest first. */
  preview: string[];
  /** Who added the newest open item, and when. */
  lastAdded: { name: string | null; at: string } | null;
  updatedAt: string;
}

export interface ListItem {
  id: string;
  text: string;
  quantity: number | null;
  unit: string | null;
  checked: boolean;
  addedBy: string | null;
  /** Who ticked it and when; missing on edits still waiting to be sent. */
  checkedBy?: string | null;
  checkedAt?: string | null;
  /** Where the line came from: each recipe, meal or check-in that added to it. Missing on lines not yet synced. */
  sources?: ItemSource[];
}

export interface AssistantTurn {
  from: 'person' | 'homefarer';
  text: string;
  /** Recipes the assistant named in this reply, to open. Not sent back. */
  recipes?: { id: string; title: string }[];
}

export interface ItemSource {
  source: 'manual' | 'recipe' | 'meal_plan' | 'chat';
  /**
   * Recipe or meal title; null when it's someone's recipe you can't open.
   * For chat: "Home" when asked on the Home screen, null for the weekly check-in.
   */
  label: string | null;
  recipeId: string | null;
  day: string | null;
  slot: 'breakfast' | 'lunch' | 'dinner' | null;
  quantity: number | null;
  unit: string | null;
  addedBy: string | null;
  addedByName: string | null;
}

export interface ShoppingList extends Omit<ShoppingListSummary, 'openItems' | 'checkedItems' | 'preview' | 'lastAdded'> {
  sharedWith: string[];
  items: ListItem[];
}

export interface Sharing {
  householdId: string | null;
  visibility: Visibility;
  sharedWith: string[];
}

export interface RecipeSummary {
  id: string;
  title: string;
  servings: number;
  prepMinutes: number | null;
  cookMinutes: number | null;
  tags: string[];
  imageUrl: string | null;
  ownerId: string;
  householdId: string | null;
  visibility: Visibility;
  description: string | null;
  /** Ingredient names, in order, for search. The full recipe has the amounts. */
  ingredients: string[];
}

export interface Recipe extends Omit<RecipeSummary, 'ingredients'> {
  sourceUrl: string | null;
  ingredients: RecipeIngredient[];
  prepSteps: string[];
  steps: string[];
  sharedWith: string[];
  /** Who in the family it clashes with. */
  conflicts: PersonConflict[];
}

/** A chore the household set up. Everyone at home sees them all. */
export interface Chore {
  id: string;
  title: string;
  notes: string | null;
  startDay: string;
  /** "HH:MM", or null for any time that day. */
  time: string | null;
  /** Null: it happens once. */
  repeat: ChoreRepeat | null;
  assigneeId: string | null;
  petId: string | null;
  /** For a meal's cooking or clean-up slot: the meal. */
  mealId: string | null;
  mealRole: MealChoreRole | null;
  /** The next time it comes up, today included; null once a one-off chore is past. */
  nextDay: string | null;
  /** The viewer can change it (the owner and adults). */
  canManage: boolean;
}

/** One time a chore comes up, and how it went. */
export interface ChoreDay {
  choreId: string;
  day: string;
  title: string;
  time: string | null;
  petId: string | null;
  mealId: string | null;
  mealRole: MealChoreRole | null;
  /** Who does this time: its own person if one was picked, else the chore's usual person. */
  assigneeId: string | null;
  /** Who usually does the chore. */
  usualAssigneeId: string | null;
  /** This time has its own person (or nobody), not the usual one. */
  reassigned: boolean;
  /** It's a repeating chore, so single times can be handed to someone else. */
  repeats: boolean;
  status: ChoreStatus;
  statusBy: string | null;
  statusAt: string | null;
  /** How many comments it has. */
  comments: number;
  /** The viewer may set its status: it's theirs, nobody's, or they're an adult. */
  canSetStatus: boolean;
}

export interface ChoreComment {
  id: string;
  authorId: string | null;
  body: string;
  createdAt: string;
  mine: boolean;
}

export interface ChoreDayDetail extends Omit<ChoreDay, 'comments'> {
  notes: string | null;
  repeat: ChoreRepeat | null;
  startDay: string;
  comments: ChoreComment[];
}

export interface PushDevice {
  id: string;
  device: string | null;
  createdAt: string;
}

export const api = {
  me: () => request<Me>('/api/me'),
  /** The household's own words, which the spelling check on lists accepts. */
  words: () => request<string[]>('/api/words'),
  addWords: (words: string[]) => request<void>('/api/words', { method: 'POST', body: { words } }),
  removeWord: (word: string) => request<void>(`/api/words/${encodeURIComponent(word)}`, { method: 'DELETE' }),
  /** The Home screen's add box, as a chat with the assistant. Needs AI on. */
  askAssistant: (listId: string, message: string, history: AssistantTurn[]) =>
    request<{ reply: string; changed: boolean; recipes: { id: string; title: string }[] }>(`/api/lists/${listId}/assistant`, {
      method: 'POST',
      body: { message, history: history.map(({ from, text }) => ({ from, text })) },
    }),
  setHouseholdAi: (householdId: string, aiEnabled: boolean) =>
    request<{ aiEnabled: boolean }>(`/api/household/${householdId}/settings`, { method: 'PUT', body: { aiEnabled } }),
  /** Whether the Home assistant may look through recipes. */
  setHouseholdAiRecipes: (householdId: string, aiRecipes: boolean) =>
    request<{ aiRecipes: boolean }>(`/api/household/${householdId}/settings`, { method: 'PUT', body: { aiRecipes } }),
  setMealTimes: (householdId: string, mealTimes: MealTimes) =>
    request<{ mealTimes: MealTimes }>(`/api/household/${householdId}/settings`, { method: 'PUT', body: { mealTimes } }),
  addPet: (householdId: string, name: string) =>
    request<HouseholdPet>('/api/pets', { method: 'POST', body: { householdId, name } }),
  removePet: (id: string) => request<void>(`/api/pets/${id}`, { method: 'DELETE' }),
  setMyDietary: (needs: DietaryNeeds) => request<{ dietary: DietaryNeeds }>('/api/me/dietary', { method: 'PUT', body: needs }),
  setMyAvatar: (avatar: Avatar) => request<{ avatar: Avatar }>('/api/me/avatar', { method: 'PUT', body: avatar }),
  setPetAvatar: (id: string, avatar: Avatar) =>
    request<{ avatar: Avatar }>(`/api/pets/${id}/avatar`, { method: 'PUT', body: avatar }),
  removeMember: (householdId: string, userId: string) =>
    request<void>(`/api/household/${householdId}/members/${userId}`, { method: 'DELETE' }),
  /** The household's ingredient categories, such as its staples. */
  ingredientCategories: () => request<IngredientCategoryEntry[]>('/api/ingredients'),
  addStaples: (names: string[]) =>
    request<IngredientCategoryEntry[]>('/api/ingredients', { method: 'POST', body: { names, category: 'staple' } }),
  removeIngredientCategory: (key: string) => request<void>(`/api/ingredients/${encodeURIComponent(key)}`, { method: 'DELETE' }),
  lists: () => request<ShoppingListSummary[]>('/api/lists'),
  list: (id: string) => request<ShoppingList>(`/api/lists/${id}`),
  createList: (body: Partial<CreateShoppingList> & { name: string }) =>
    request<ShoppingListSummary>('/api/lists', { method: 'POST', body }),
  deleteList: (id: string) => request<void>(`/api/lists/${id}`, { method: 'DELETE' }),
  setSharing: (id: string, body: Sharing) => request<ShoppingListSummary>(`/api/lists/${id}/sharing`, { method: 'PUT', body }),
  addItem: (listId: string, body: Partial<CreateListItem> & { text: string }) =>
    request<ListItem>(`/api/lists/${listId}/items`, { method: 'POST', body }),
  updateItem: (listId: string, itemId: string, body: UpdateListItem) =>
    request<ListItem>(`/api/lists/${listId}/items/${itemId}`, { method: 'PATCH', body }),
  deleteItem: (listId: string, itemId: string) =>
    request<void>(`/api/lists/${listId}/items/${itemId}`, { method: 'DELETE' }),

  recipes: () => request<RecipeSummary[]>('/api/recipes'),
  recipe: (id: string) => request<Recipe>(`/api/recipes/${id}`),
  importRecipeUrl: (url: string) => request<ImportedDraft>('/api/recipes/import/url', { method: 'POST', body: { url } }),
  importRecipePdf: async (file: PickedFile): Promise<ImportedDraft> => {
    const form = new FormData();
    if (file.file) form.append('file', file.file);
    // React Native's FormData takes a file by its uri.
    else form.append('file', { uri: file.uri, name: file.name, type: 'application/pdf' } as unknown as Blob);
    const res = await fetch(`${serverUrl()}/api/recipes/import/pdf`, {
      method: 'POST',
      headers: authHeaders(),
      body: form,
      credentials: Platform.OS === 'web' ? 'include' : 'omit',
    });
    const body = (await res.json().catch(() => ({}))) as ImportedDraft & { error?: unknown };
    if (!res.ok) throw new ApiError(res.status, typeof body.error === 'string' ? body.error : `Upload failed (${res.status})`);
    return body;
  },
  createRecipe: (body: Partial<RecipeInput> & { title: string }) =>
    request<Recipe>('/api/recipes', { method: 'POST', body }),
  updateRecipe: (id: string, body: RecipeDraft) => request<Recipe>(`/api/recipes/${id}`, { method: 'PUT', body }),
  suggestTags: (body: {
    title: string;
    ingredients: string[];
    steps: string[];
    prepMinutes: number | null;
    cookMinutes: number | null;
    tags: string[];
  }) => request<{ tags: string[]; suggestedWith: 'ai' | 'rules' }>('/api/recipes/suggest-tags', { method: 'POST', body }),
  deleteRecipe: (id: string) => request<void>(`/api/recipes/${id}`, { method: 'DELETE' }),
  setRecipeSharing: (id: string, body: Sharing) =>
    request<Recipe>(`/api/recipes/${id}/sharing`, { method: 'PUT', body }),
  pushKey: () => request<{ publicKey: string }>('/api/push/key'),
  pushDevices: () => request<PushDevice[]>('/api/push/subscriptions'),
  addPushDevice: (body: { endpoint: string; keys: { p256dh: string; auth: string }; device: string }) =>
    request<{ id: string }>('/api/push/subscriptions', { method: 'POST', body }),
  removeThisPushDevice: (endpoint: string) => request<void>('/api/push/subscriptions/remove', { method: 'POST', body: { endpoint } }),
  removePushDevice: (id: string) => request<void>(`/api/push/subscriptions/${id}`, { method: 'DELETE' }),
  testPush: () => request<void>('/api/push/test', { method: 'POST' }),
  notificationSettings: () => request<NotificationSettings>('/api/push/settings'),
  setNotificationSettings: (body: NotificationSettings) =>
    request<NotificationSettings>('/api/push/settings', { method: 'PUT', body }),
  trips: () => request<ShoppingTrip[]>('/api/trips'),
  trip: (id: string) => request<ShoppingTrip>(`/api/trips/${id}`),
  startTrip: (body: StartShoppingTrip) => request<ShoppingTrip>('/api/trips', { method: 'POST', body }),
  finishTrip: (id: string) => request<ShoppingTrip>(`/api/trips/${id}/finish`, { method: 'POST' }),
  askShopper: (tripId: string, body: TripRequestInput) => request<TripRequest>(`/api/trips/${tripId}/requests`, { method: 'POST', body }),
  decideRequest: (r: Pick<TripRequest, 'id' | 'tripId'>, action: 'add' | 'decline' | 'withdraw') =>
    request<TripRequest>(`/api/trips/${r.tripId}/requests/${r.id}/${action}`, { method: 'POST' }),
  chats: () => request<ChatSummary[]>('/api/chats'),
  chat: (id: string) => request<ChatThread>(`/api/chats/${id}`),
  archivedChats: (q: string) => request<ChatSummary[]>(`/api/chats/archived${q ? `?q=${encodeURIComponent(q)}` : ''}`),
  startChat: (body: CreateChat) => request<ChatSummary>('/api/chats', { method: 'POST', body }),
  sendChatMessage: (chatId: string, body: SendChatMessage) =>
    request<{ id: string }>(`/api/chats/${chatId}/messages`, { method: 'POST', body }),
  markChatRead: (id: string) => request<void>(`/api/chats/${id}/read`, { method: 'POST' }),
  calendarStatus: () => request<CalendarStatus>('/api/calendar'),
  enableOwnCalendars: () => request<{ ownCalendars: boolean }>('/api/calendar/own/enable', { method: 'POST' }),
  disableOwnCalendars: () => request<{ ownCalendars: boolean }>('/api/calendar/own/disable', { method: 'POST' }),
  pullCalendar: () => request<{ changed: number }>('/api/calendar/pull', { method: 'POST' }),
  ownEvents: (from: string, to: string) => request<OwnEvent[]>(`/api/calendar/own/events?from=${from}&to=${to}`),
  ownEvent: (id: string) => request<OwnEvent>(`/api/calendar/own/events/${encodeURIComponent(id)}`),
  createOwnEvent: (body: OwnEventInput) => request<OwnEvent>('/api/calendar/own/events', { method: 'POST', body }),
  updateOwnEvent: (id: string, body: OwnEventInput) =>
    request<OwnEvent>(`/api/calendar/own/events/${encodeURIComponent(id)}`, { method: 'PUT', body }),
  removeOwnEvent: (id: string) => request<void>(`/api/calendar/own/events/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  enableCalendar: (timeZone: string, today: string) =>
    request<{ connected: boolean; meals?: number }>('/api/calendar/enable', { method: 'POST', body: { timeZone, today } }),
  disableCalendar: () => request<{ connected: boolean }>('/api/calendar/disable', { method: 'POST' }),
  checkin: (week: string) => request<Checkin>(`/api/checkins/current?week=${week}`),
  /** This week's check-in if it has started, without starting it. */
  peekCheckin: (week: string) => request<Checkin | null>(`/api/checkins/current?week=${week}&create=0`),
  /** Answers "are this week's staples stocked?": keys of the ones running low, or none. */
  checkStaples: (id: string, low: string[]) => request<Checkin>(`/api/checkins/${id}/staples`, { method: 'POST', body: { low } }),
  sayInCheckin: (id: string, body: string) => request<Checkin>(`/api/checkins/${id}/messages`, { method: 'POST', body: { body } }),
  mealPlan: (from: string, to: string) => request<Meal[]>(`/api/meal-plan?from=${from}&to=${to}`),
  /** Notes on the 7 days from `from`. */
  dietNuggets: (from: string) => request<DietNuggets>(`/api/meal-plan/nuggets?from=${from}`),
  planMeal: (body: CreateMeal) => request<Meal>('/api/meal-plan', { method: 'POST', body }),
  suggestMeal: (body: CreateMeal) => request<{ id: string; chatId: string }>('/api/meal-proposals', { method: 'POST', body }),
  /** Meal suggestions still waiting for a decision, in the person's households. */
  openMealProposals: () => request<MealProposal[]>('/api/meal-proposals'),
  voteMeal: (id: string, choice: MealVote | null) => request<MealProposal>(`/api/meal-proposals/${id}/vote`, { method: 'POST', body: { choice } }),
  acceptMeal: (id: string) => request<MealProposal>(`/api/meal-proposals/${id}/accept`, { method: 'POST' }),
  cancelMeal: (id: string) => request<MealProposal>(`/api/meal-proposals/${id}/cancel`, { method: 'POST' }),
  updateMeal: (id: string, body: UpdateMeal) => request<Meal>(`/api/meal-plan/${id}`, { method: 'PATCH', body }),
  removeMeal: (id: string) => request<void>(`/api/meal-plan/${id}`, { method: 'DELETE' }),
  recipeToList: (id: string, body: { listId: string; servings: number; skip: number[] }) =>
    request<{ added: number; merged: number }>(`/api/recipes/${id}/to-list`, { method: 'POST', body }),
  /** Address of the cookbook zip: all recipes, or the ones picked. */
  cookbookPath: (ids?: string[]) => `/api/recipes/export${ids?.length ? `?ids=${ids.join(',')}` : ''}`,
  cookbookBlob: async (ids?: string[]) => (await raw(api.cookbookPath(ids))).blob(),
  events: (from: string, to: string) => request<FamilyEvent[]>(`/api/events?from=${from}&to=${to}`),
  event: (id: string) => request<FamilyEvent>(`/api/events/${id}`),
  createEvent: (body: CreateEvent) => request<FamilyEvent>('/api/events', { method: 'POST', body }),
  updateEvent: (id: string, body: UpdateEvent) => request<FamilyEvent>(`/api/events/${id}`, { method: 'PATCH', body }),
  removeEvent: (id: string) => request<void>(`/api/events/${id}`, { method: 'DELETE' }),
  chores: (today: string) => request<Chore[]>(`/api/chores?today=${today}`),
  chore: (id: string, today: string) => request<Chore>(`/api/chores/${id}?today=${today}`),
  choreDays: (from: string, to: string) => request<ChoreDay[]>(`/api/chores/days?from=${from}&to=${to}`),
  createChore: (body: CreateChore) => request<Chore>('/api/chores', { method: 'POST', body }),
  updateChore: (id: string, body: UpdateChore) => request<Chore>(`/api/chores/${id}`, { method: 'PATCH', body }),
  /** "I'll do it": take a chore nobody has yet. */
  takeChore: (id: string) => request<Chore>(`/api/chores/${id}/take`, { method: 'POST' }),
  letGoOfChore: (id: string) => request<Chore>(`/api/chores/${id}/let-go`, { method: 'POST' }),
  /** Who does one time of a repeating chore; null leaves that time with nobody. */
  setChoreDayAssignee: (id: string, day: string, assigneeId: string | null) =>
    request<ChoreDayDetail>(`/api/chores/${id}/days/${day}/assignee`, { method: 'PUT', body: { assigneeId } }),
  setMealChores: (householdId: string, mealChores: MealChoreSettings) =>
    request<{ mealChores: MealChoreSettings }>(`/api/household/${householdId}/settings`, { method: 'PUT', body: { mealChores } }),
  removeChore: (id: string) => request<void>(`/api/chores/${id}`, { method: 'DELETE' }),
  choreDay: (id: string, day: string) => request<ChoreDayDetail>(`/api/chores/${id}/days/${day}`),
  setChoreStatus: (id: string, day: string, status: ChoreStatus) =>
    request<ChoreDayDetail>(`/api/chores/${id}/days/${day}`, { method: 'PUT', body: { status } }),
  addChoreComment: (id: string, day: string, body: string) =>
    request<ChoreDayDetail>(`/api/chores/${id}/days/${day}/comments`, { method: 'POST', body: { body } }),
  removeChoreComment: (id: string, day: string, commentId: string) =>
    request<void>(`/api/chores/${id}/days/${day}/comments/${commentId}`, { method: 'DELETE' }),
  shareLinks: (type: 'recipe' | 'list', id: string) =>
    request<ShareLink[]>(`/api/shares?type=${type}&id=${encodeURIComponent(id)}`),
  createShareLink: (body: CreateShareLink) =>
    request<{ id: string; expiresAt: string | null; url: string }>('/api/shares', { method: 'POST', body }),
  revokeShareLink: (id: string) => request<void>(`/api/shares/${id}`, { method: 'DELETE' }),
  /** Opened without the session cookie: a link works the same signed in or out. */
  openShareLink: async (token: string): Promise<PublicShare> => {
    const res = await fetch(`${serverUrl()}/api/public/shares/${encodeURIComponent(token)}`, { credentials: 'omit' });
    const body = (await res.json().catch(() => ({}))) as PublicShare & { error?: unknown };
    if (!res.ok) throw new ApiError(res.status, typeof body.error === 'string' ? body.error : "This link doesn't work");
    return body;
  },
};
