/**
 * Checks, when the server is type-checked, that what each route sends back
 * matches the types the app reads (packages/shared/src/api-types.ts). Nothing
 * here runs. Hono works out each route's reply type, JSON included (a Date
 * arrives as a string), and each line below fails the type check when that
 * reply no longer fits.
 *
 * Adding a route the app uses? Add its line here.
 */
import type {
  Avatar, BuildTurn, BuiltRecipe, CalendarStatus, ChatSummary, ChatThread, Checkin, ClearedPastMeals, Chore, ChoreDay, ChoreDayDetail, DietaryNeeds,
  DietNuggets, FamilyEvent, InvitationPreview, WaitingInvitations, HouseholdPet, IngredientCategoryEntry, LetterReading, ListItem, StaplesToConfirm, Me, Meal, MealChoreSettings,
  MealProposal, MealSwaps, MealTimes, NotificationSettings, OwnEvent, PastMeal, PlanCycle, PublicShare, PushDevice, Recipe, RecipeSummary,
  SavedRecipe, ServerCheck, ServerStatus, ShareLink, ShoppingList, ShoppingListSummary, ShoppingTrip, TripRequest,
  MyTextPhone, OutsideContact, TextRequest, TextSettings,
} from "@homefarer/shared";
import type { Hono } from "hono";
import type { hc, InferResponseType } from "hono/client";
import type { calendar } from "./routes/calendar";
import type { chats } from "./routes/chats";
import type { checkins } from "./routes/checkins";
import type { chores } from "./routes/chores";
import type { events } from "./routes/events";
import type { household } from "./routes/household";
import type { myInvitations, publicInvitations } from "./routes/invitations";
import type { ingredients } from "./routes/ingredients";
import type { letters } from "./routes/letters";
import type { lists } from "./routes/lists";
import type { me } from "./routes/me";
import type { mealPlan } from "./routes/meal-plan";
import type { mealProposals } from "./routes/meal-proposals";
import type { pets } from "./routes/pets";
import type { push } from "./routes/push";
import type { recipeBuilder } from "./routes/recipe-builder";
import type { recipes } from "./routes/recipes";
import type { adminServer } from "./routes/server";
import type { publicShares, shares } from "./routes/shares";
import type { myTexts, textRequests } from "./routes/texts";
import type { trips } from "./routes/trips";
import type { words } from "./routes/words";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Client<T extends Hono<any, any, any>> = ReturnType<typeof hc<T>>;
/** A route's successful replies: everything but its `{ error }` answers. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Reply<E> = Exclude<InferResponseType<E extends (...args: any[]) => any ? E : never>, { error: unknown }>;
/** Fails to compile unless the route's reply fits what the app expects. */
type Sends<Route extends Expected, Expected> = Route;

type Lists = Client<typeof lists>;
type Recipes = Client<typeof recipes>;
type MealPlan = Client<typeof mealPlan>;
type Proposals = Client<typeof mealProposals>;
type Chats = Client<typeof chats>;
type Trips = Client<typeof trips>;
type Chores = Client<typeof chores>;
type Events = Client<typeof events>;
type Calendar = Client<typeof calendar>;
type Checkins = Client<typeof checkins>;
type Push = Client<typeof push>;
type Shares = Client<typeof shares>;
type Household = Client<typeof household>;
type Pets = Client<typeof pets>;
type MeRoutes = Client<typeof me>;
type TextRequests = Client<typeof textRequests>;
type MyTexts = Client<typeof myTexts>;

export type Contract = [
  Sends<Reply<MeRoutes["index"]["$get"]>, Me>,
  Sends<Reply<MeRoutes["dietary"]["$put"]>, { dietary: DietaryNeeds }>,
  Sends<Reply<Client<typeof adminServer>["index"]["$get"]>, ServerStatus>,
  Sends<Reply<Client<typeof adminServer>["texts"]["$put"]>, TextSettings>,
  Sends<Reply<Client<typeof adminServer>["test-email"]["$post"]>, ServerCheck>,
  Sends<Reply<Client<typeof adminServer>["test-ai"]["$post"]>, ServerCheck>,
  Sends<Reply<MeRoutes["avatar"]["$put"]>, { avatar: Avatar }>,
  Sends<Reply<Client<typeof myInvitations>["index"]["$get"]>, WaitingInvitations>,
  Sends<Reply<Client<typeof publicInvitations>[":id"]["$get"]>, InvitationPreview>,
  Sends<Reply<Client<typeof words>["index"]["$get"]>, string[]>,
  Sends<Reply<Client<typeof ingredients>["index"]["$get"]>, IngredientCategoryEntry[]>,
  Sends<Reply<Client<typeof ingredients>["index"]["$post"]>, IngredientCategoryEntry[]>,
  Sends<Reply<Client<typeof ingredients>["to-confirm"]["$get"]>, StaplesToConfirm>,
  Sends<Reply<Client<typeof ingredients>["answers"]["$post"]>, IngredientCategoryEntry[]>,
  Sends<Reply<Household[":householdId"]["settings"]["$put"]>, { aiEnabled?: boolean; aiRecipes?: boolean; recipeLanguage?: string | null; mealTimes?: MealTimes; mealChores?: MealChoreSettings; planCycle?: PlanCycle }>,
  Sends<Reply<Pets["index"]["$post"]>, HouseholdPet>,
  Sends<Reply<Pets[":id"]["avatar"]["$put"]>, { avatar: Avatar }>,

  Sends<Reply<Lists["index"]["$get"]>, ShoppingListSummary[]>,
  Sends<Reply<Lists["archived"]["$get"]>, ShoppingListSummary[]>,
  Sends<Reply<Lists[":id"]["archived"]["$put"]>, Omit<ShoppingListSummary, "openItems" | "checkedItems" | "preview" | "lastAdded">>,
  Sends<Reply<Lists["index"]["$post"]>, Omit<ShoppingListSummary, "openItems" | "checkedItems" | "preview" | "lastAdded">>,
  Sends<Reply<Lists[":id"]["$get"]>, ShoppingList>,
  Sends<Reply<Lists["past-meals"]["$get"]>, PastMeal[]>,
  Sends<Reply<Lists["past-meals"]["clear"]["$post"]>, ClearedPastMeals>,
  Sends<Reply<Lists[":id"]["items"]["$post"]>, ListItem>,
  Sends<Reply<Lists[":id"]["items"][":itemId"]["$patch"]>, ListItem>,
  Sends<Reply<Lists[":id"]["assistant"]["$post"]>, { reply: string; changed: boolean; recipes: { id: string; title: string }[] }>,

  Sends<Reply<Recipes["index"]["$get"]>, RecipeSummary[]>,
  Sends<Reply<Recipes["index"]["$post"]>, SavedRecipe>,
  Sends<Reply<Recipes[":id"]["$get"]>, Recipe>,
  Sends<Reply<Recipes[":id"]["$put"]>, SavedRecipe>,
  Sends<Reply<Recipes[":id"]["sharing"]["$put"]>, SavedRecipe>,
  Sends<Reply<Recipes[":id"]["to-list"]["$post"]>, { added: number; merged: number }>,
  Sends<Reply<Recipes["suggest-tags"]["$post"]>, { tags: string[]; suggestedWith: "ai" | "rules" }>,
  Sends<Reply<Client<typeof recipeBuilder>["turn"]["$post"]>, BuildTurn>,
  Sends<Reply<Client<typeof recipeBuilder>["recipe"]["$post"]>, BuiltRecipe>,

  Sends<Reply<MealPlan["index"]["$get"]>, Meal[]>,
  Sends<Reply<MealPlan["index"]["$post"]>, Meal>,
  Sends<Reply<MealPlan[":id"]["$patch"]>, Meal>,
  Sends<Reply<MealPlan[":id"]["swaps"]["$get"]>, MealSwaps>,
  Sends<Reply<MealPlan["nuggets"]["$get"]>, DietNuggets>,
  Sends<Reply<Proposals["index"]["$get"]>, MealProposal[]>,
  Sends<Reply<Proposals["index"]["$post"]>, { id: string; chatId: string }>,
  Sends<Reply<Proposals[":id"]["vote"]["$post"]>, MealProposal>,
  Sends<Reply<Proposals[":id"]["accept"]["$post"]>, MealProposal>,
  Sends<Reply<Proposals[":id"]["cancel"]["$post"]>, MealProposal>,

  Sends<Reply<Chats["index"]["$get"]>, ChatSummary[]>,
  Sends<Reply<Chats["archived"]["$get"]>, ChatSummary[]>,
  Sends<Reply<Chats["index"]["$post"]>, ChatSummary>,
  Sends<Reply<Chats[":id"]["$get"]>, ChatThread>,
  Sends<Reply<Chats[":id"]["messages"]["$post"]>, { id: string }>,

  Sends<Reply<Trips["index"]["$get"]>, ShoppingTrip[]>,
  Sends<Reply<Trips["index"]["$post"]>, ShoppingTrip>,
  Sends<Reply<Trips[":id"]["$get"]>, ShoppingTrip>,
  Sends<Reply<Trips[":id"]["finish"]["$post"]>, ShoppingTrip>,
  Sends<Reply<Trips[":id"]["requests"]["$post"]>, TripRequest>,
  Sends<Reply<Trips[":id"]["requests"][":requestId"][":action{add|decline|withdraw}"]["$post"]>, TripRequest>,

  Sends<Reply<Client<typeof letters>["read"]["photos"]["$post"]>, LetterReading>,

  Sends<Reply<Chores["index"]["$get"]>, Chore[]>,
  Sends<Reply<Chores["index"]["$post"]>, Chore>,
  Sends<Reply<Chores[":id"]["$get"]>, Chore>,
  Sends<Reply<Chores[":id"]["$patch"]>, Chore>,
  Sends<Reply<Chores[":id"]["take"]["$post"]>, Chore>,
  Sends<Reply<Chores[":id"]["let-go"]["$post"]>, Chore>,
  Sends<Reply<Chores["days"]["$get"]>, ChoreDay[]>,
  Sends<Reply<Chores[":id"]["days"][":day"]["$get"]>, ChoreDayDetail>,
  Sends<Reply<Chores[":id"]["days"][":day"]["$put"]>, ChoreDayDetail>,
  Sends<Reply<Chores[":id"]["days"][":day"]["assignee"]["$put"]>, ChoreDayDetail>,
  Sends<Reply<Chores[":id"]["days"][":day"]["comments"]["$post"]>, ChoreDayDetail>,

  Sends<Reply<Events["index"]["$get"]>, FamilyEvent[]>,
  Sends<Reply<Events["index"]["$post"]>, FamilyEvent>,
  Sends<Reply<Events[":id"]["$get"]>, FamilyEvent>,
  Sends<Reply<Events[":id"]["$patch"]>, FamilyEvent>,

  Sends<Reply<Calendar["index"]["$get"]>, CalendarStatus>,
  Sends<Reply<Calendar["enable"]["$post"]>, { connected: boolean; meals?: number }>,
  Sends<Reply<Calendar["disable"]["$post"]>, { connected: boolean }>,
  Sends<Reply<Calendar["own"]["enable"]["$post"]>, { ownCalendars: boolean }>,
  Sends<Reply<Calendar["own"]["disable"]["$post"]>, { ownCalendars: boolean }>,
  Sends<Reply<Calendar["pull"]["$post"]>, { changed: number }>,
  Sends<Reply<Calendar["own"]["events"]["$get"]>, OwnEvent[]>,
  Sends<Reply<Calendar["own"]["events"]["$post"]>, OwnEvent>,
  Sends<Reply<Calendar["own"]["events"][":id"]["$get"]>, OwnEvent>,
  Sends<Reply<Calendar["own"]["events"][":id"]["$put"]>, OwnEvent>,

  Sends<Reply<Checkins["current"]["$get"]>, Checkin | null>,
  Sends<Reply<Checkins[":id"]["messages"]["$post"]>, Checkin>,
  Sends<Reply<Checkins[":id"]["staples"]["$post"]>, Checkin>,

  Sends<Reply<TextRequests["contacts"]["$get"]>, OutsideContact[]>,
  Sends<Reply<TextRequests["contacts"]["$post"]>, OutsideContact>,
  Sends<Reply<TextRequests["index"]["$get"]>, TextRequest[]>,
  Sends<Reply<TextRequests["index"]["$post"]>, TextRequest[]>,
  Sends<Reply<TextRequests[":id"]["messages"]["$post"]>, TextRequest[]>,
  Sends<Reply<TextRequests[":id"]["cancel"]["$post"]>, TextRequest[]>,
  Sends<Reply<MyTexts["index"]["$get"]>, MyTextPhone>,
  Sends<Reply<MyTexts["index"]["$post"]>, MyTextPhone>,
  Sends<Reply<MyTexts["verify"]["$post"]>, MyTextPhone>,
  Sends<Reply<MyTexts["index"]["$put"]>, MyTextPhone>,

  Sends<Reply<Push["key"]["$get"]>, { publicKey: string }>,
  Sends<Reply<Push["subscriptions"]["$get"]>, PushDevice[]>,
  Sends<Reply<Push["subscriptions"]["$post"]>, { id: string }>,
  Sends<Reply<Push["settings"]["$get"]>, NotificationSettings>,
  Sends<Reply<Push["settings"]["$put"]>, NotificationSettings>,

  Sends<Reply<Shares["index"]["$get"]>, ShareLink[]>,
  Sends<Reply<Shares["index"]["$post"]>, { id: string; expiresAt: string | null; url: string }>,
  Sends<Reply<Client<typeof publicShares>[":token"]["$get"]>, PublicShare>,
];
