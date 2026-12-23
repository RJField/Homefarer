import type { Aisle } from "./aisles";
import type { HouseholdAiMode, HouseholdAiPolicy } from "./household-ai";
/**
 * What the server sends back, as the app receives it (JSON: times are ISO
 * strings). One copy for both sides: the app reads these types, and
 * apps/server/src/api-contract.ts checks that each route's reply matches
 * them, so a change on one side that the other doesn't follow fails the
 * type check.
 *
 * Fields marked optional may be missing from older servers, since people
 * run their own.
 */
import type { Avatar } from "./avatar";
import type { ChoreRepeat, ChoreStatus, MealChoreRole, MealChoreSettings } from "./chores";
import type { DietaryConflict, DietaryNeeds } from "./dietary";
import type { MealTimes } from "./meal-times";
import type { PlanCycle } from "./plan-cycle";
import type { MealSlot, RecipeIngredient } from "./schemas";
import type { Role, Visibility } from "./sharing";
import type { EventHelper, TextSettings } from "./texts";

export interface ChatSummary {
  id: string;
  /** 'trip': one shopping trip's chat, which the whole household reads. */
  kind: "household" | "group" | "direct" | "trip";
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
    | { type: "recipe" | "list"; id: string; title: string | null; visible: boolean }
    | { type: "meal_proposal"; id: string; title: string | null; visible: boolean; proposal?: MealProposal }
    | { type: "shopping_trip"; id: string; title: string | null; visible: boolean; trip?: ShoppingTrip }
    /** One item ticked off on a shopping trip; the message text says which. */
    | { type: "shopping_tick"; id: string; title: null; visible: boolean }
    /** "Can you also get...?" asked of someone out shopping. */
    | { type: "trip_request"; id: string; title: string | null; visible: boolean; request?: TripRequest }
    | null;
  createdAt: string;
}

export type MealVote = "yes" | "meh" | "no";

/** A meal suggested in the household chat, waiting for the person who suggested it to decide. */
export interface MealProposal {
  id: string;
  title: string;
  day: string;
  slot: MealSlot;
  servings: number;
  recipeId: string | null;
  status: "open" | "accepted" | "cancelled";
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
  /** Shopping only for the meals planned on these days; null for every meal. Counts here leave the other days' lines out. */
  days?: string[] | null;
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
  status: "open" | "added" | "declined" | "withdrawn";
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

/** One planned meal from before today that still has groceries on a list, and what it put there. */
export interface PastMeal {
  mealId: string;
  title: string;
  day: string;
  slot: MealSlot;
  recipeId: string | null;
  listId: string;
  listName: string;
  items: {
    itemId: string;
    text: string;
    /** What this meal added to the line. */
    quantity: number | null;
    unit: string | null;
    /** Whether the whole line goes; false when something else (another meal, someone typing it in) keeps part of it. */
    goes: boolean;
  }[];
}

/** What clearing past meals took off: lines removed, and lines that went down but stay for something else. */
export interface ClearedPastMeals {
  meals: number;
  removed: number;
  reduced: number;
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

/** What the household says about an ingredient, for every recipe: it's a staple, or it isn't and isn't asked about again. */
export interface IngredientCategoryEntry {
  key: string;
  name: string;
  category: "staple" | "not_staple";
}

/**
 * The "staples in this recipe" sheet: ingredients the household hasn't
 * answered for yet, each with the answer it starts on. With AI, the answer is
 * the AI's pick where it was confident and null where it wasn't; without AI,
 * every row starts on not_staple. A person always confirms.
 */
export interface StaplesToConfirm {
  /** Whether this person may answer (only the household's owner changes staples). */
  canAnswer: boolean;
  /** Staples the recipe uses that the household already keeps. */
  known: string[];
  rows: { key: string; name: string; answer: "staple" | "not_staple" | null }[];
  /** How many more unanswered names there are past these rows (only when reviewing every recipe). */
  more: number;
  suggestedWith: "ai" | "none";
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

/** An amount of something, as a shopping list names it. */
export interface Grocery {
  text: string;
  quantity: number | null;
  unit: string | null;
}

/** What swapping a planned meal would do to its shopping list. */
export interface SwapEffect {
  /** Things that aren't on the list yet. */
  adds: Grocery[];
  /** Things only the meal now planned needs, which would come off. */
  drops: Grocery[];
  /** Things that stay on the list, with a different amount. */
  changes: string[];
  /** Things already bought for this meal that the swap uses too. */
  usesBought: string[];
}

export interface SwapOption {
  recipeId: string;
  title: string;
  /** Prep and cooking together; null when the recipe doesn't say. */
  minutes: number | null;
  /** The last day before this meal it was planned, and the next day after it within a week. */
  lastDay: string | null;
  nextDay: string | null;
  conflicts: PersonConflict[];
  effect: SwapEffect;
  /** Whether it's worth suggesting; the rest can still be searched for. */
  suggested: boolean;
}

/** What a planned meal could be swapped for, best first. */
export interface MealSwaps {
  current: Pick<SwapOption, "minutes" | "lastDay" | "nextDay">;
  /** What has already been bought for the meal. */
  bought: Grocery[];
  options: SwapOption[];
  /** The effect of a meal without a recipe, such as ordering in. */
  withoutRecipe: SwapEffect;
}

/** Why a meal wasn't taken off the plan: these were already bought for it. Sent with a 409. */
export interface ShoppedFor {
  error: string;
  shoppedFor: Grocery[];
}

/** A meal's chore slot: the chore behind it, and who does it (empty: nobody yet). */
export interface MealChoreSlot {
  choreId: string;
  assigneeIds: string[];
}

/** Three short notes about the next 7 days of meals, for Home. */
export interface DietNuggets {
  from: string;
  to: string;
  nuggets: { emoji: string; text: string }[];
  /** "ai" when the AI wrote them, "facts" when they're simple facts from the rules. */
  source: "ai" | "facts";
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
  /** People outside the household asked by text to help with it. */
  helpers?: EventHelper[];
}

export interface ShareLink {
  id: string;
  expiresAt: string | null;
  createdAt: string;
}

/** What someone outside the household sees when they open a link. No names, no ids. */
export type PublicShare =
  | {
      type: "recipe";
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
      type: "list";
      expiresAt: string | null;
      list: { name: string; items: { text: string; quantity: number | null; unit: string | null; checked: boolean }[] };
    };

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
  /** Where the household's AI text goes, for everyone to see. */
  aiSource?: { mode: HouseholdAiMode; label: string };
  /** With AI on, the Home assistant may look through the recipes each person can see. */
  aiRecipes: boolean;
  /** With AI on, the language imported recipes are translated into (see recipe-language.ts). Null keeps each recipe's own language. */
  recipeLanguage?: string | null;
  /** Which meals the household plans: days of the week and breakfast, lunch, dinner. */
  mealTimes: MealTimes;
  /** Whether planned meals need a cook, and someone to clean up after. */
  mealChores?: MealChoreSettings;
  /** How often, and from which day, planning starts over: a new check-in, and the grocery list reset. */
  planCycle: PlanCycle;
}

export interface Me {
  user: { id: string; name: string; email: string; avatar: Avatar | null; dietary: DietaryNeeds };
  households: Household[];
  /** Whether AI is on for this person: the server has one and their household hasn't turned it off. */
  ai: boolean;
  /** Whether there's an AI to use: Homefarer's, or the household's own. */
  aiAvailable: boolean;
  /** What the server offers: its own AI, and whether households may bring theirs (see household-ai.ts). */
  aiSetup?: { managed: boolean; policy: HouseholdAiPolicy };
  /** Whether this person may see the server's visitor analytics (ANALYTICS_ADMINS). */
  analyticsAdmin?: boolean;
  /** Whether this person turned detailed analytics off for themselves. */
  analyticsOptOut?: boolean;
  /** Whether this person runs the server (SERVER_ADMINS, or else the first account): they see its setup. */
  serverAdmin?: boolean;
  /** What texts can be used for now: asking people outside the household, and members answering Homefarer. */
  texts?: { outside: boolean; members: boolean };
}

/** How each part of the server is set up, for whoever runs it (GET /api/admin/server). Never includes a secret. */
export interface ServerStatus {
  version: string;
  publicUrl: string;
  https: boolean;
  signUps: 'open' | 'invite';
  /** SERVER_ADMINS, or null when it's unset and the first account runs the server. */
  admins: string[] | null;
  email: { configured: boolean; from: string | null };
  google: { configured: boolean; redirectUri: string; origin: string };
  apple: { configured: boolean; returnUrl: string };
  ai: { provider: 'off' | 'anthropic' | 'openai-compatible'; model: string | null; limitPerHour: number };
  texts: { provider: 'off' | 'android' | 'twilio'; incomingUrl: string; limitPerDay: number; pictureDays: number; settings: TextSettings };
  push: { keys: 'environment' | 'generated'; subject: string | null };
  backups: { dir: string | null; hour: number; keepDays: number; keepWeeks: number; latest: { name: string; at: string } | null };
  analytics: 'off' | 'on' | 'detailed';
}

/** The result of a test from the server page: it worked, or why it didn't. */
export interface ServerCheck {
  ok: boolean;
  message: string;
}

/**
 * What an invite link shows before anyone signs in: enough to know it's the
 * right invite, nothing more. The address it was sent to comes masked.
 */
export interface InvitationPreview {
  householdName: string;
  inviterName: string;
  role: Role;
  /** The invited address with most of its first part hidden, such as "r•••@example.com". */
  emailHint: string;
  /** pending: can still be used. expired: past its 7 days. used: accepted, turned down or withdrawn. */
  status: "pending" | "expired" | "used";
}

/** An invite waiting for the signed-in person, found by their (verified) email address. */
export interface WaitingInvitation {
  id: string;
  householdName: string;
  inviterName: string;
  role: Role;
  expiresAt: string;
}

/** Invites waiting for the signed-in person. Only looked up once their email address is verified. */
export interface WaitingInvitations {
  emailVerified: boolean;
  invitations: WaitingInvitation[];
}

export interface ShoppingListSummary {
  id: string;
  name: string;
  kind: "personal" | "household" | "store";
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
  /** When the list was archived, or null while it's in use. */
  archivedAt: string | null;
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
  /** What someone changed the amount by, on top of what the sources add up to. Below zero for less. */
  adjustQuantity?: number | null;
  adjustUnit?: string | null;
  /** The aisle the household moved this to; null or missing goes by the built-in words. */
  aisle?: Aisle | null;
}

export interface ItemSource {
  source: "manual" | "recipe" | "meal_plan" | "chat";
  /**
   * Recipe or meal title; null when it's someone's recipe you can't open.
   * For chat: "Home" when asked on the Home screen, null for the weekly check-in.
   */
  label: string | null;
  recipeId: string | null;
  day: string | null;
  slot: "breakfast" | "lunch" | "dinner" | null;
  quantity: number | null;
  unit: string | null;
  addedBy: string | null;
  addedByName: string | null;
}

export interface ShoppingList extends Omit<ShoppingListSummary, "openItems" | "checkedItems" | "preview" | "lastAdded"> {
  sharedWith: string[];
  items: ListItem[];
  /** What the coming meals on this list use that was left off because it's at home. Missing from older servers. */
  atHome?: string[];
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

export interface Recipe extends Omit<RecipeSummary, "ingredients"> {
  sourceUrl: string | null;
  ingredients: RecipeIngredient[];
  prepSteps: string[];
  steps: string[];
  sharedWith: string[];
  /** Who in the family it clashes with. */
  conflicts: PersonConflict[];
}

/** A recipe as saving or sharing it answers: without the family clashes, which opening it works out. */
export type SavedRecipe = Omit<Recipe, "conflicts">;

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
  /** Who does it: one person, several who share it, or nobody yet (empty). */
  assigneeIds: string[];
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
  /** Who does this time: its own people if they were picked, else the chore's usual people. Empty: nobody. */
  assigneeIds: string[];
  /** Who usually does the chore. */
  usualAssigneeIds: string[];
  /** This time has its own people (or nobody), not the usual ones. */
  reassigned: boolean;
  /** It's a repeating chore, so single times can be handed to someone else. */
  repeats: boolean;
  status: ChoreStatus;
  statusBy: string | null;
  statusAt: string | null;
  /** How many comments it has. */
  comments: number;
  /** The viewer may set its status: they're on it, nobody is, or they're an adult. One tick counts for everyone on it. */
  canSetStatus: boolean;
}

export interface ChoreComment {
  id: string;
  authorId: string | null;
  body: string;
  createdAt: string;
  mine: boolean;
}

export interface ChoreDayDetail extends Omit<ChoreDay, "comments"> {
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

/**
 * Household insights: what the household has been doing, counted from its
 * own data in the app. Only what the viewer can see is counted, so a private
 * list or meal never shows up in someone else's numbers.
 */
export interface HouseholdInsights {
  householdId: string;
  /** The first and last day counted, inclusive (YYYY-MM-DD). */
  from: string;
  to: string;
  totals: {
    mealsPlanned: number;
    /** Different recipes on the plan. */
    recipesCooked: number;
    recipesAdded: number;
    itemsAdded: number;
    itemsTicked: number;
    trips: number;
    /** Average shopping trip, in minutes, for trips that ended. Null without any. */
    tripMinutes: number | null;
    choresDone: number;
  };
  /** One row per week (weeks start on Monday), oldest first, every week in the range included. */
  weeks: { week: string; meals: number; itemsTicked: number; choresDone: number; trips: number }[];
  /** Most planned recipes, most first. */
  topRecipes: { recipeId: string | null; title: string; times: number }[];
  /** Most added groceries, by name, most first. */
  topItems: { name: string; times: number }[];
  /** Planned meals per slot. */
  slots: { slot: "breakfast" | "lunch" | "dinner"; meals: number }[];
  /** Where list items came from: typed in, a recipe, the plan or a chat. */
  itemSources: { source: "manual" | "recipe" | "meal_plan" | "chat"; items: number }[];
  /** Shopping trips per weekday, 0 Monday to 6 Sunday. */
  tripDays: number[];
  /** Each household member's part, by user id. */
  people: {
    userId: string;
    mealsCooked: number;
    itemsAdded: number;
    itemsTicked: number;
    trips: number;
    choresDone: number;
  }[];
}

/**
 * Visitor analytics for whoever runs the server: anonymous, first-party
 * counts of visits and feature use. Visitors are counted per day from a hash
 * that changes daily, so a visitor can't be followed from one day to the next;
 * signed-in people are counted by a pseudonymous key, never by name.
 */
export interface VisitorReport {
  enabled: boolean;
  /** "detailed" fills in the sessions, retention, funnel, flows, errors and people below. */
  mode: "off" | "on" | "detailed";
  days: number;
  retentionDays: number;
  summary: {
    /** Unique visitors, added up day by day. */
    visitors: number;
    pageviews: number;
    /** Visitors who saw only one screen that day, as a share of visitors (0 to 1). */
    bounceRate: number | null;
    /** Different signed-in people in the period. */
    signedInPeople: number;
    apiCalls: number;
    /** API calls that failed on the server (5xx), as a share (0 to 1). */
    errorRate: number | null;
  };
  /** Signed-in people active in the last 1, 7 and 30 days. */
  active: { day: number; week: number; month: number };
  daily: { day: string; visitors: number; pageviews: number; people: number; apiCalls: number }[];
  /** For the last 24 hours only (days = 1): hour by hour, each hour's start as an instant. Empty otherwise. */
  hourly: { hour: string; visitors: number; pageviews: number; people: number; apiCalls: number }[];
  pages: { path: string; views: number; visitors: number }[];
  entryPages: { path: string; visitors: number }[];
  referrers: { host: string; visitors: number }[];
  browsers: { name: string; visitors: number }[];
  systems: { name: string; visitors: number }[];
  devices: { name: string; visitors: number }[];
  features: { route: string; /** A plain name for the route, if it has one. */ label: string | null; calls: number; people: number; errors: number; p95Ms: number | null }[];
  /** Visits per hour of the day (UTC), 0 to 23. */
  hours: number[];
  /** Named actions the app reported, most first. */
  events: { name: string; count: number; people: number; visitors: number }[];
  /** Average time on each screen, longest total first. */
  screenTime: { path: string; views: number; avgMs: number; totalMs: number }[];
  platforms: { name: string; visitors: number }[];
  appVersions: { name: string; visitors: number }[];
  countries: { name: string; visitors: number }[];
  /** Client errors, grouped by message, most first. */
  errors: { message: string; count: number; people: number; lastAt: string; path: string | null; stack: string | null }[];
  /** Detailed mode only: sittings in the app. */
  sessions: { count: number; avgMs: number | null; avgScreens: number | null; newVisitors: number; returningVisitors: number };
  /** Detailed mode only: from one screen to the next, most common first. */
  flows: { from: string; to: string; count: number }[];
  /** Detailed mode only: how many signed-in people reached each step at any time in the period. */
  funnel: { step: string; people: number }[];
  /**
   * Detailed mode only: people grouped by the week they were first seen, and
   * the share of them active in each later week (week 0 is always 1).
   */
  retention: { week: string; people: number; weeks: number[] }[];
  /** Detailed mode only: signed-in people, most recently active first. */
  people: {
    userId: string;
    name: string;
    email: string;
    firstAt: string;
    lastAt: string;
    sessions: number;
    screens: number;
    actions: number;
    apiCalls: number;
    errors: number;
    platform: string | null;
    /** The address they were last seen from, and how many different ones in the period. */
    ip: string | null;
    ips: number;
  }[];
  /** Detailed mode only: the IP addresses visits and calls came from, most recently seen first. */
  ips: { ip: string; visitors: number; people: number; screens: number; apiCalls: number; firstAt: string; lastAt: string }[];
}

/** Detailed mode only: one person's recent activity, newest first. */
export interface PersonTimeline {
  userId: string;
  name: string;
  email: string;
  optedOut: boolean;
  events: ActivityEvent[];
}

/** Detailed mode only: everything recorded from one IP address, signed in or not, newest first. */
export interface IpTimeline {
  ip: string;
  /** The signed-in people seen from it in the period. */
  people: { userId: string; name: string; email: string }[];
  events: (ActivityEvent & { userId: string | null })[];
}

/** One recorded screen, action, error, screen time or API call. */
export interface ActivityEvent {
  at: string;
  kind: "page" | "event" | "error" | "timing" | "api";
  path: string;
  name: string | null;
  props: Record<string, string | number | boolean> | null;
  status: number | null;
  durationMs: number | null;
  session: string | null;
  platform: string | null;
  device: string | null;
  browser: string | null;
  os: string | null;
  appVersion: string | null;
  country: string | null;
  ip: string | null;
}

/** GET /api/public/server-info: what the phone apps check before moving to a server. */
export interface ServerInfo {
  app: "homefarer";
  version: string;
  /** The address the server is set up for (PUBLIC_URL). */
  publicUrl: string;
}

/** An ingredient the AI gave the household's own name on import: "scallions" became "spring onions". */
export interface RenamedIngredient {
  from: string;
  to: string;
}
