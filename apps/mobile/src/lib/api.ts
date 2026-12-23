import type {
  BuildRecipeInput,
  BuildTurn,
  BuildTurnInput,
  BuiltRecipe,
  HouseholdAiMode,
  ServerCheck,
  ServerStatus,
  HouseholdAiSettings,
  ManagedModel,
  SelfAiInput,
  ChapterPlan,
  CookbookRequest,
  Avatar,
  ChoreStatus,
  CreateChore,
  MealChoreSettings,
  UpdateChore,
  MealTimes,
  PastMeal,
  PlanCycle,
  ClearedPastMeals,
  CreateListItem,
  CreateChat,
  CreateMeal,
  DietaryNeeds,
  SendChatMessage,
  UpdateMeal,
  CreateShoppingList,
  CreateShareLink,
  CreateEvent,
  OwnEventInput,
  UpdateEvent,
  RecipeDraft,
  RecipeInput,
  StartShoppingTrip,
  TripRequestInput,
  UpdateListItem,
  CalendarStatus,
  ChatSummary,
  ChatThread,
  Checkin,
  Chore,
  ChoreDay,
  ChoreDayDetail,
  DietNuggets,
  FamilyEvent,
  HouseholdInsights,
  HouseholdPet,
  InvitationPreview,
  IpTimeline,
  PersonTimeline,
  WaitingInvitations,
  IngredientCategoryEntry,
  StaplesToConfirm,
  LetterReading,
  ListItem,
  Me,
  Meal,
  MealProposal,
  MealSwaps,
  MealVote,
  NotificationSettings,
  OwnEvent,
  PublicShare,
  PushDevice,
  Recipe,
  RecipeSummary,
  SavedRecipe,
  ShareLink,
  Aisle,
  Sharing,
  ShoppingList,
  ShoppingListSummary,
  ShoppingTrip,
  TripRequest,
  VisitorReport,
  CreateContact,
  CreateTextRequest,
  MyTextPhone,
  TextSettings,
  OutsideContact,
  TextRequest,
} from '@homefarer/shared';
import { Platform } from 'react-native';

import { telemetryHeaders } from './analytics';
import { sessionCookie } from './auth';
import { fromDay } from './dates';
import type { ImportedDraft } from './draft';
import { serverUrl } from './server';

/** A file from the document picker: a File on the web, a uri on phones. */
export interface PickedFile {
  uri: string;
  name: string;
  file?: File;
}

// What the server sends back. One copy, in the shared package, for the server and the app.
export type {
  CalendarStatus,
  ChatMessage,
  ChatSummary,
  ChatThread,
  Checkin,
  CheckinMessage,
  Chore,
  ChoreComment,
  ChoreDay,
  ChoreDayDetail,
  DietNuggets,
  FamilyEvent,
  Household,
  HouseholdMember,
  HouseholdPet,
  IngredientCategoryEntry,
  StaplesToConfirm,
  ItemSource,
  ListItem,
  Me,
  Meal,
  MealChoreSlot,
  Grocery,
  MealProposal,
  MealSwaps,
  MealVote,
  ShoppedFor,
  SwapEffect,
  SwapOption,
  NotificationSettings,
  OwnEvent,
  PastMeal,
  PersonConflict,
  PublicShare,
  PushDevice,
  Recipe,
  RecipeSummary,
  SavedRecipe,
  ShareLink,
  Sharing,
  ShoppingList,
  ShoppingListSummary,
  ShoppingTrip,
  TripRequest,
} from '@homefarer/shared';

/** When the day began on this device, as an instant. */
function since(day: string): string {
  return fromDay(day).toISOString();
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    /** What went wrong, for the few answers the app treats differently, such as "ai_off". */
    readonly code?: string,
    /** The whole answer, for the few that say more than what went wrong, such as what a meal has been shopped for. */
    readonly body?: unknown,
  ) {
    super(message);
  }
}

async function authHeaders(): Promise<Record<string, string>> {
  return Platform.OS === 'web' ? {} : { Cookie: await sessionCookie() };
}

type RequestInit = { method?: string; body?: unknown; /** Give up after this long, with a plain message. */ timeoutMs?: number };

async function raw(path: string, init: RequestInit = {}): Promise<Response> {
  const abort = init.timeoutMs ? new AbortController() : null;
  const timer = abort ? setTimeout(() => abort.abort(), init.timeoutMs) : null;
  let res: Response;
  try {
    res = await fetch(`${serverUrl()}${path}`, {
      method: init.method ?? 'GET',
      headers: { 'Content-Type': 'application/json', ...(await authHeaders()), ...telemetryHeaders() },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      credentials: Platform.OS === 'web' ? 'include' : 'omit',
      signal: abort?.signal,
    });
  } catch (e) {
    if (abort?.signal.aborted) throw new ApiError(0, 'No answer from the server in time. Try again.');
    throw e;
  } finally {
    if (timer) clearTimeout(timer);
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: unknown };
    throw new ApiError(res.status, typeof body.error === 'string' ? body.error : `Request failed (${res.status})`, undefined, body);
  }
  return res;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await raw(path, init);
  // 202 and 204 replies (like the test notification) have no body to parse.
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

/** Sends photos of pages, in order, to be read. */
async function sendPages<T>(path: string, pages: { uri: string }[], fields: Record<string, string> = {}): Promise<T> {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.append(name, value);
  for (const [n, page] of pages.entries()) {
    const name = `page-${n + 1}.jpg`;
    if (Platform.OS === 'web') form.append('page', new File([await (await fetch(page.uri)).blob()], name, { type: 'image/jpeg' }));
    // React Native's FormData takes a file by its uri.
    else form.append('page', { uri: page.uri, name, type: 'image/jpeg' } as unknown as Blob);
  }
  const res = await fetch(`${serverUrl()}${path}`, {
    method: 'POST',
    headers: await authHeaders(),
    body: form,
    credentials: Platform.OS === 'web' ? 'include' : 'omit',
  });
  const body = (await res.json().catch(() => ({}))) as T & { error?: unknown; code?: unknown };
  if (!res.ok) {
    throw new ApiError(
      res.status,
      typeof body.error === 'string' ? body.error : `Upload failed (${res.status})`,
      typeof body.code === 'string' ? body.code : undefined,
    );
  }
  return body;
}

export interface AssistantTurn {
  from: 'person' | 'homefarer';
  text: string;
  /** Recipes the assistant named in this reply, to open. Not sent back. */
  recipes?: { id: string; title: string }[];
}


export const api = {
  me: () => request<Me>('/api/me'),
  /** How the server is set up. Only for whoever runs it (SERVER_ADMINS, or the first account). */
  serverStatus: () => request<ServerStatus>('/api/admin/server'),
  testServerEmail: () => request<ServerCheck>('/api/admin/server/test-email', { method: 'POST' }),
  testServerAi: () => request<ServerCheck>('/api/admin/server/test-ai', { method: 'POST' }),
  /** Turn detailed usage analytics off (or back on) for yourself. */
  setAnalyticsOptOut: (optOut: boolean) => request<{ optOut: boolean }>('/api/me/analytics', { method: 'PUT', body: { optOut } }),
  /** One person's recent activity, for the people in ANALYTICS_ADMINS (detailed mode). */
  personTimeline: (userId: string, days: number) =>
    request<PersonTimeline>(`/api/admin/analytics/people/${encodeURIComponent(userId)}?days=${days}`),
  /** Everything from one IP address, for the people in ANALYTICS_ADMINS (detailed mode). */
  ipTimeline: (ip: string, days: number) => request<IpTimeline>(`/api/admin/analytics/ip?ip=${encodeURIComponent(ip)}&days=${days}`),
  /** What the household has been up to over the last few weeks, to the given day. */
  insights: (householdId: string, to: string, weeks: number) =>
    request<HouseholdInsights>(`/api/insights?household=${encodeURIComponent(householdId)}&to=${to}&weeks=${weeks}`),
  /** The server's visitor analytics. Only for the people it names in ANALYTICS_ADMINS. */
  visitorReport: (days: number) => request<VisitorReport>(`/api/admin/analytics?days=${days}`),
  /** Invites waiting for you, when your email address is verified (Google or Apple sign-in). */
  myInvitations: () => request<WaitingInvitations>('/api/me/invitations'),
  /** What an invite link is for, before signing in. Sends no cookies. */
  invitationPreview: async (id: string): Promise<InvitationPreview> => {
    const res = await fetch(`${serverUrl()}/api/public/invitations/${encodeURIComponent(id)}`, { credentials: 'omit' });
    const body = (await res.json().catch(() => ({}))) as InvitationPreview & { error?: string };
    if (!res.ok) throw new ApiError(res.status, body.error ?? `Request failed (${res.status})`);
    return body;
  },
  /** The household's own words, which the spelling check on lists accepts. */
  words: () => request<string[]>('/api/words'),
  addWords: (words: string[]) => request<void>('/api/words', { method: 'POST', body: { words } }),
  removeWord: (word: string) => request<void>(`/api/words/${encodeURIComponent(word)}`, { method: 'DELETE' }),
  /** The Home screen's add box, as a chat with the assistant. Needs AI on. */
  askAssistant: (listId: string, message: string, history: AssistantTurn[], today: string) =>
    request<{ reply: string; changed: boolean; choresChanged: boolean; recipes: { id: string; title: string }[] }>(`/api/lists/${listId}/assistant`, {
      method: 'POST',
      // Today on this device, so "starting Monday" means the family's Monday.
      body: { message, history: history.map(({ from, text }) => ({ from, text })), today },
      // The server gives the AI 45 seconds, then answers by the rules; past this the request is lost.
      timeoutMs: 75_000,
    }),
  /** The household's advanced AI settings (owner only). The key itself never comes back. */
  householdAiSettings: (householdId: string) => request<HouseholdAiSettings>(`/api/household/${householdId}/ai`),
  setHouseholdAiMode: (householdId: string, mode: HouseholdAiMode) =>
    request<HouseholdAiSettings>(`/api/household/${householdId}/ai/mode`, { method: 'PUT', body: { mode } }),
  setManagedModel: (householdId: string, model: ManagedModel) =>
    request<HouseholdAiSettings>(`/api/household/${householdId}/ai/managed`, { method: 'PUT', body: { model } }),
  /** Checks the connection with one small question, then saves it and switches to it. */
  saveSelfAi: (householdId: string, input: SelfAiInput) =>
    request<HouseholdAiSettings>(`/api/household/${householdId}/ai/self`, { method: 'PUT', body: input }),
  forgetSelfAi: (householdId: string) =>
    request<HouseholdAiSettings>(`/api/household/${householdId}/ai/self`, { method: 'DELETE' }),
  /** Where to sign in to OpenRouter to link the household's account. */
  linkOpenRouter: (householdId: string, model: string, returnTo: string) =>
    request<{ url: string }>(`/api/household/${householdId}/ai/openrouter`, { method: 'POST', body: { model, returnTo } }),
  setHouseholdAi: (householdId: string, aiEnabled: boolean) =>
    request<{ aiEnabled: boolean }>(`/api/household/${householdId}/settings`, { method: 'PUT', body: { aiEnabled } }),
  /** Whether the Home assistant may look through recipes. */
  setHouseholdAiRecipes: (householdId: string, aiRecipes: boolean) =>
    request<{ aiRecipes: boolean }>(`/api/household/${householdId}/settings`, { method: 'PUT', body: { aiRecipes } }),
  /** The language AI imports recipes into: a code from RECIPE_LANGUAGES, or null to keep each recipe's own. */
  setHouseholdRecipeLanguage: (householdId: string, recipeLanguage: string | null) =>
    request<{ recipeLanguage: string | null }>(`/api/household/${householdId}/settings`, { method: 'PUT', body: { recipeLanguage } }),
  setPlanCycle: (householdId: string, planCycle: PlanCycle) =>
    request<{ planCycle: PlanCycle }>(`/api/household/${householdId}/settings`, { method: 'PUT', body: { planCycle } }),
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
  /** Everything the server holds about you, as a JSON file. */
  myDataPath: '/api/me/export',
  myDataBlob: async () => (await raw(api.myDataPath)).blob(),
  /** Deletes your account for good. `password` is needed when the account has one. */
  deleteAccount: (email: string, password?: string) =>
    request<void>('/api/me', { method: 'DELETE', body: { email, password: password || undefined } }),
  /** The household's ingredient categories, such as its staples. */
  ingredientCategories: () => request<IngredientCategoryEntry[]>('/api/ingredients'),
  addStaples: (names: string[]) =>
    request<IngredientCategoryEntry[]>('/api/ingredients', { method: 'POST', body: { names, category: 'staple' } }),
  removeIngredientCategory: (key: string) => request<void>(`/api/ingredients/${encodeURIComponent(key)}`, { method: 'DELETE' }),
  /** Ingredients the household hasn't said are staples or not: one recipe's, or every recipe's without an id. */
  staplesToConfirm: (recipeId?: string) =>
    request<StaplesToConfirm>(`/api/ingredients/to-confirm${recipeId ? `?recipeId=${encodeURIComponent(recipeId)}` : ''}`),
  /** How many ingredients across every recipe are still to answer, without asking the AI. */
  staplesLeftToReview: async () => {
    const sheet = await request<StaplesToConfirm>('/api/ingredients/to-confirm?ai=0');
    return sheet.rows.length + sheet.more;
  },
  answerStaples: (answers: { staple: string[]; notStaple: string[] }) =>
    request<IngredientCategoryEntry[]>('/api/ingredients/answers', { method: 'POST', body: answers }),
  lists: () => request<ShoppingListSummary[]>('/api/lists'),
  archivedLists: () => request<ShoppingListSummary[]>('/api/lists/archived'),
  setListArchived: (id: string, archived: boolean) =>
    request<ShoppingListSummary>(`/api/lists/${id}/archived`, { method: 'PUT', body: { archived } }),
  list: (id: string) => request<ShoppingList>(`/api/lists/${id}`),
  createList: (body: Partial<CreateShoppingList> & { name: string }) =>
    request<ShoppingListSummary>('/api/lists', { method: 'POST', body }),
  deleteList: (id: string) => request<void>(`/api/lists/${id}`, { method: 'DELETE' }),
  /** Groceries still on lists for meals planned before today, by meal; with `listId`, only that list. */
  pastMeals: (today: string, listId?: string) =>
    request<PastMeal[]>(`/api/lists/past-meals?today=${today}${listId ? `&list=${listId}` : ''}`),
  clearPastMeals: (today: string, listId?: string) =>
    request<ClearedPastMeals>('/api/lists/past-meals/clear', { method: 'POST', body: { today, listId } }),
  setSharing: (id: string, body: Sharing) => request<ShoppingListSummary>(`/api/lists/${id}/sharing`, { method: 'PUT', body }),
  addItem: (listId: string, body: Partial<CreateListItem> & { text: string }) =>
    request<ListItem>(`/api/lists/${listId}/items`, { method: 'POST', body }),
  updateItem: (listId: string, itemId: string, body: UpdateListItem) =>
    request<ListItem>(`/api/lists/${listId}/items/${itemId}`, { method: 'PATCH', body }),
  moveItem: (listId: string, itemId: string, aisle: Aisle) =>
    request<{ aisle: Aisle }>(`/api/lists/${listId}/items/${itemId}/aisle`, { method: 'PUT', body: { aisle } }),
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
      headers: await authHeaders(),
      body: form,
      credentials: Platform.OS === 'web' ? 'include' : 'omit',
    });
    const body = (await res.json().catch(() => ({}))) as ImportedDraft & { error?: unknown };
    if (!res.ok) throw new ApiError(res.status, typeof body.error === 'string' ? body.error : `Upload failed (${res.status})`);
    return body;
  },
  /** Reads a recipe from photos of its pages, in order. The photos aren't kept on the server. */
  importRecipePhotos: (pages: { uri: string }[]) => sendPages<ImportedDraft>('/api/recipes/import/photos', pages),
  /** Reads a letter into chores and events to check. Nothing is saved, and the photos aren't kept on the server. */
  readLetterPhotos: (pages: { uri: string }[], today: string) => sendPages<LetterReading>('/api/letters/read/photos', pages, { today }),
  /** "Let's build a recipe": the cook's next question, or its ideas. Nothing is saved. */
  buildTurn: (body: BuildTurnInput) => request<BuildTurn>('/api/recipe-builder/turn', { method: 'POST', body }),
  /** The recipe for the dish picked, or the same one with a change made. Not saved until createRecipe. */
  buildRecipe: (body: BuildRecipeInput) => request<BuiltRecipe>('/api/recipe-builder/recipe', { method: 'POST', body }),
  createRecipe: (body: Partial<RecipeInput> & { title: string }) =>
    request<SavedRecipe>('/api/recipes', { method: 'POST', body }),
  updateRecipe: (id: string, body: RecipeDraft) => request<SavedRecipe>(`/api/recipes/${id}`, { method: 'PUT', body }),
  suggestTags: (body: {
    title: string;
    ingredients: string[];
    steps: string[];
    prepMinutes: number | null;
    cookMinutes: number | null;
    tags: string[];
  }) => request<{ tags: string[]; suggestedWith: 'ai' | 'rules' }>('/api/recipes/suggest-tags', { method: 'POST', body }),
  /** What the household calls its ingredients, most used first. */
  ingredientNames: () => request<string[]>('/api/recipes/ingredient-names'),
  deleteRecipe: (id: string) => request<void>(`/api/recipes/${id}`, { method: 'DELETE' }),
  setRecipeSharing: (id: string, body: Sharing) =>
    request<SavedRecipe>(`/api/recipes/${id}/sharing`, { method: 'PUT', body }),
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
  /**
   * The planning cycle's check-in, started on first open. `week` is the cycle's first day; `since` tells the server
   * when that day began here, so the first person in a new cycle clears what was ticked off before it.
   */
  checkin: (week: string) => request<Checkin>(`/api/checkins/current?week=${week}&since=${encodeURIComponent(since(week))}`),
  /** This cycle's check-in if it has started, without starting it. Opening the app in a new cycle still resets the lists. */
  peekCheckin: (week: string) =>
    request<Checkin | null>(`/api/checkins/current?week=${week}&since=${encodeURIComponent(since(week))}&create=0`),
  /** Answers "are this week's staples stocked?": keys of the ones running low, or none. */
  checkStaples: (id: string, low: string[]) => request<Checkin>(`/api/checkins/${id}/staples`, { method: 'POST', body: { low } }),
  sayInCheckin: (id: string, body: string) => request<Checkin>(`/api/checkins/${id}/messages`, { method: 'POST', body: { body }, timeoutMs: 75_000 }),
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
  /** Takes a meal off the plan. With `unlessShopped`, one that's been shopped for stays, and the error (409) says what was bought. */
  removeMeal: (id: string, unlessShopped = false) =>
    request<void>(`/api/meal-plan/${id}${unlessShopped ? '?unlessShopped=1' : ''}`, { method: 'DELETE' }),
  /** What a planned meal could be swapped for, and what each would do to the grocery list. */
  mealSwaps: (id: string) => request<MealSwaps>(`/api/meal-plan/${id}/swaps`),
  recipeToList: (id: string, body: { listId: string; servings: number; skip: number[] }) =>
    request<{ added: number; merged: number }>(`/api/recipes/${id}/to-list`, { method: 'POST', body }),
  /** Address of the cookbook zip: all recipes, or the ones picked. */
  cookbookPath: (ids?: string[]) => `/api/recipes/export${ids?.length ? `?ids=${ids.join(',')}` : ''}`,
  cookbookBlob: async (ids?: string[]) => (await raw(api.cookbookPath(ids))).blob(),
  /** The cookbook as one PDF, with its cover, chapters and contents. */
  cookbookPdf: async (body: CookbookRequest) => (await raw('/api/recipes/cookbook', { method: 'POST', body })).arrayBuffer(),
  /** The files for a print-on-demand printer, zipped: inside pages and cover, with bleed. */
  cookbookPrint: async (body: CookbookRequest) => (await raw('/api/recipes/cookbook', { method: 'POST', body: { ...body, print: true } })).arrayBuffer(),
  /** Chapter ideas for the cookbook: from the household's AI when it's on, otherwise by kind of dish. */
  cookbookChapters: (ids?: string[]) =>
    request<{ chapters: ChapterPlan[]; suggestedWith: 'ai' | 'rules' }>('/api/recipes/cookbook/chapters', { method: 'POST', body: { ids } }),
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
  /** Who does one time of a repeating chore: one person, several, or nobody (empty). */
  setChoreDayAssignees: (id: string, day: string, assigneeIds: string[]) =>
    request<ChoreDayDetail>(`/api/chores/${id}/days/${day}/assignee`, { method: 'PUT', body: { assigneeIds } }),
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
  /** People outside the household an adult can ask for help by text. */
  textContacts: () => request<OutsideContact[]>('/api/text-requests/contacts'),
  addTextContact: (body: CreateContact) => request<OutsideContact>('/api/text-requests/contacts', { method: 'POST', body }),
  removeTextContact: (id: string) => request<void>(`/api/text-requests/contacts/${id}`, { method: 'DELETE' }),
  /** Who was asked to help with an event, and what was said. Asking, replying and calling off answer with the same. */
  textRequests: (eventId: string) => request<TextRequest[]>(`/api/text-requests?eventId=${eventId}`),
  askHelper: (body: CreateTextRequest) => request<TextRequest[]>('/api/text-requests', { method: 'POST', body }),
  replyToHelper: (id: string, body: string) => request<TextRequest[]>(`/api/text-requests/${id}/messages`, { method: 'POST', body: { body } }),
  callOffHelper: (id: string) => request<TextRequest[]>(`/api/text-requests/${id}/cancel`, { method: 'POST' }),
  /** Your own phone, for answering Homefarer by text. */
  /** A picture someone texted back. A browser sends the sign-in cookie itself. */
  textPicture: async (id: string) => ({ uri: `${serverUrl()}/api/text-requests/pictures/${id}`, ...(Platform.OS === 'web' ? {} : { headers: await authHeaders() }) }),
  setServerTexts: (change: Partial<TextSettings>) => request<TextSettings>('/api/admin/server/texts', { method: 'PUT', body: change }),
  myTextPhone: () => request<MyTextPhone>('/api/me/texts'),
  linkTextPhone: (phone: string, timeZone: string) => request<MyTextPhone>('/api/me/texts', { method: 'POST', body: { phone, timeZone } }),
  verifyTextPhone: (code: string) => request<MyTextPhone>('/api/me/texts/verify', { method: 'POST', body: { code: code.trim() } }),
  setCheckinTexts: (checkin: boolean) => request<MyTextPhone>('/api/me/texts', { method: 'PUT', body: { checkin } }),
  unlinkTextPhone: () => request<void>('/api/me/texts', { method: 'DELETE' }),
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
