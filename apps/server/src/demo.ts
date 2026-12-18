/**
 * Fills an empty Homefarer with a sample household to click around in:
 * three people, a dog and a cat with avatars, recipes, shopping lists, a
 * week's meal plan, family events, chores and chats. Everything goes through the real API, so it follows the same
 * rules as the app. Run once: `pnpm demo` (or, with Docker,
 * `docker compose exec server pnpm demo`).
 */
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";

import { app } from "./app";
import { db } from "./db";
import { member, user } from "./db/schema";
import { env } from "./env";

const PASSWORD = "homefarer demo";
const people = [
  { key: "robin", name: "Robin", email: "robin@demo.test", role: "owner" },
  { key: "sam", name: "Sam", email: "sam@demo.test", role: "adult" },
  { key: "alex", name: "Alex", email: "alex@demo.test", role: "child" },
] as const;
type Key = (typeof people)[number]["key"];

const origin = new URL(env.PUBLIC_URL).origin;
const cookies = new Map<Key, string>();
const ids = new Map<Key, string>();

async function call<T = unknown>(who: Key | null, method: string, path: string, body?: unknown): Promise<T> {
  const res = await app.request(path, {
    method,
    headers: { "Content-Type": "application/json", Origin: origin, ...(who ? { Cookie: cookies.get(who)! } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${method} ${path} failed: ${res.status} ${await res.text()}`);
  return (res.status === 204 ? undefined : await res.json()) as T;
}

async function signUp(p: (typeof people)[number]) {
  const res = await app.request("/api/auth/sign-up/email", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: origin },
    body: JSON.stringify({ name: p.name, email: p.email, password: PASSWORD }),
  });
  if (!res.ok) throw new Error(`sign-up failed for ${p.name}: ${res.status} ${await res.text()}`);
  cookies.set(p.key, res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; "));
  ids.set(p.key, ((await res.json()) as { user: { id: string } }).user.id);
}

/** A day this week, Monday = 0, as YYYY-MM-DD. */
function day(offset: number): string {
  const now = new Date();
  const monday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - ((now.getUTCDay() + 6) % 7)));
  monday.setUTCDate(monday.getUTCDate() + offset);
  return monday.toISOString().slice(0, 10);
}

async function main() {
  const existing = await db.query.user.findFirst({ where: eq(user.email, people[0].email) });
  if (existing) {
    console.log("The demo household is already here. Sign in with the accounts below.");
    printAccounts();
    return;
  }

  for (const p of people) await signUp(p);
  const home = await call<{ id: string }>("robin", "POST", "/api/auth/organization/create", { name: "Field family", slug: `field-family-${randomUUID().slice(0, 8)}` });
  for (const p of people.slice(1)) {
    await db.insert(member).values({ id: randomUUID(), organizationId: home.id, userId: ids.get(p.key)!, role: p.role, createdAt: new Date() });
  }
  const householdId = home.id;

  // Avatars and pets. Alex keeps the default look, to show what a new member gets.
  await call("robin", "PUT", "/api/me/avatar", {
    kind: "adult",
    colors: { base: "#E0A97E", hair: "#3B2A22", top: "#4F7CF0", bottom: "#2E3A59" },
    hairStyle: "short",
  });
  await call("sam", "PUT", "/api/me/avatar", {
    kind: "adult",
    colors: { base: "#F2C6A0", hair: "#A0522D", top: "#E8865A", bottom: "#4A6FA5" },
    hairStyle: "bun",
  });
  const biscuit = await call<{ id: string }>("robin", "POST", "/api/pets", { householdId, name: "Biscuit" });
  await call("robin", "PUT", `/api/pets/${biscuit.id}/avatar`, {
    kind: "dog",
    dogShape: "doberman",
    colors: { base: "#26211F", hair: "#B5652A", top: "#E2524A", bottom: "#2E3A59" },
  });
  const pepper = await call<{ id: string }>("sam", "POST", "/api/pets", { householdId, name: "Pepper" });
  await call("sam", "PUT", `/api/pets/${pepper.id}/avatar`, {
    kind: "cat",
    colors: { base: "#E9A15B", hair: "#FFFFFF", top: "#6DAA6B", bottom: "#2E3A59" },
  });

  // Dietary needs, so the plan shows who a meal clashes with.
  await call("sam", "PUT", "/api/me/dietary", { groups: [{ key: "gluten", strict: true }], ingredients: [{ name: "coriander", strict: false }] });
  await call("alex", "PUT", "/api/me/dietary", { groups: [{ key: "vegetarian", strict: false }], ingredients: [{ name: "mushrooms", strict: false }] });

  // Recipes, with mise en place first.
  const shared = { householdId, visibility: "household" };
  const pasta = await call<{ id: string }>("robin", "POST", "/api/recipes", {
    ...shared,
    title: "Weeknight tomato pasta",
    description: "Pantry pasta for busy evenings.",
    servings: 4,
    prepMinutes: 10,
    cookMinutes: 20,
    tags: ["quick", "vegetarian"],
    ingredients: [
      { quantity: 400, unit: "g", name: "spaghetti" },
      { quantity: 2, unit: "tbsp", name: "olive oil" },
      { quantity: 3, unit: "piece", name: "garlic cloves", note: "thinly sliced" },
      { quantity: 800, unit: "g", name: "canned tomatoes" },
      { quantity: 1, unit: "piece", name: "basil bunch" },
      { quantity: 50, unit: "g", name: "parmesan", note: "grated" },
    ],
    prepSteps: ["Slice the garlic.", "Pick the basil leaves.", "Grate the parmesan.", "Put a large pot of salted water on to boil."],
    steps: [
      "Warm the oil and garlic in a wide pan until the garlic just turns golden.",
      "Add the tomatoes, crush them with a spoon and simmer for 15 minutes.",
      "Cook the spaghetti until al dente, then toss it with the sauce and a splash of pasta water.",
      "Serve with basil and parmesan.",
    ],
  });
  const curry = await call<{ id: string }>("sam", "POST", "/api/recipes", {
    ...shared,
    title: "Chickpea and spinach curry",
    servings: 4,
    prepMinutes: 15,
    cookMinutes: 25,
    tags: ["vegan", "batch cooking"],
    ingredients: [
      { quantity: 1, unit: "piece", name: "onion", note: "diced" },
      { quantity: 2, unit: "tbsp", name: "curry paste" },
      { quantity: 800, unit: "g", name: "chickpeas", note: "drained" },
      { quantity: 400, unit: "ml", name: "coconut milk" },
      { quantity: 200, unit: "g", name: "spinach" },
      { quantity: 300, unit: "g", name: "rice" },
    ],
    prepSteps: ["Dice the onion.", "Drain and rinse the chickpeas.", "Rinse the rice."],
    steps: [
      "Cook the rice.",
      "Soften the onion, then stir in the curry paste for a minute.",
      "Add chickpeas and coconut milk and simmer for 15 minutes.",
      "Stir in the spinach until it wilts.",
    ],
  });
  const pancakes = await call<{ id: string }>("alex", "POST", "/api/recipes", {
    ...shared,
    title: "Saturday pancakes",
    servings: 4,
    prepMinutes: 10,
    cookMinutes: 20,
    tags: ["breakfast", "kids cook"],
    ingredients: [
      { quantity: 200, unit: "g", name: "flour" },
      { quantity: 2, unit: "piece", name: "eggs" },
      { quantity: 300, unit: "ml", name: "milk" },
      { quantity: 1, unit: "tbsp", name: "sugar" },
      { quantity: 1, unit: "tsp", name: "baking powder" },
    ],
    prepSteps: ["Measure the flour, sugar and baking powder into a bowl.", "Crack the eggs into the milk."],
    steps: ["Whisk everything into a smooth batter.", "Cook ladlefuls in a hot buttered pan, flipping once."],
  });
  await call("robin", "POST", "/api/recipes", {
    title: "Grandma's apple cake (secret)",
    servings: 8,
    ingredients: [{ quantity: 4, unit: "piece", name: "apples" }],
    steps: ["Robin's private recipe: only Robin can see it."],
  });

  // What's at home. Planned meals leave it off the grocery list.
  const fromToday = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
  const pantry: object[] = [
    { name: "Spaghetti", quantity: 500, unit: "g" },
    { name: "Olive oil", staple: true },
    { name: "Garlic", staple: true },
    { name: "Salt", staple: true },
    { name: "Rice", quantity: 1, unit: "kg", staple: true },
    { name: "Spinach", quantity: 200, unit: "g", useBy: fromToday(1) },
    { name: "Eggs", quantity: 6, useBy: fromToday(9) },
    { name: "Flour", quantity: 1, unit: "kg" },
    { name: "Greek yoghurt", quantity: 500, unit: "g", useBy: fromToday(0) },
  ];
  for (const item of pantry) await call("robin", "POST", "/api/pantry", item);
  const milk = await call<{ id: string }>("sam", "POST", "/api/pantry", { name: "Milk", staple: true });

  // A week of meals, and the groceries for it.
  const meals: [number, "breakfast" | "dinner", { recipeId?: string; title?: string }][] = [
    [0, "dinner", { recipeId: pasta.id }],
    [1, "dinner", { recipeId: curry.id }],
    [2, "dinner", { title: "Leftovers" }],
    [4, "dinner", { title: "Pizza night" }],
  ];
  // Planned meals put their ingredients on the household's grocery list by themselves.
  const groceries = await call<{ id: string }>("robin", "POST", "/api/lists", { name: "Weekly groceries", kind: "household", householdId, visibility: "household" });
  for (const [offset, slot, what] of meals) await call("robin", "POST", "/api/meal-plan", { day: day(offset), slot, servings: 4, fromPantry: true, ...what });
  // The milk ran out: it's a staple, so it goes on the list by itself.
  await call("sam", "POST", `/api/pantry/${milk.id}/used-up`);
  for (const text of ["Coffee", "Dish soap"]) await call("sam", "POST", `/api/lists/${groceries.id}/items`, { text });
  await call("alex", "POST", `/api/lists/${groceries.id}/items`, { text: "Strawberries" });
  const hardware = await call<{ id: string }>("robin", "POST", "/api/lists", { name: "Hardware store", kind: "store" });
  for (const text of ["Picture hooks", "AA batteries"]) await call("robin", "POST", `/api/lists/${hardware.id}/items`, { text });

  // The family calendar, including a surprise Alex can't see.
  await call("sam", "POST", "/api/events", { title: "Football practice", day: day(1), startTime: "16:30", endTime: "18:00", location: "Riverside fields" });
  await call("robin", "POST", "/api/events", { title: "Dentist (Alex)", day: day(3), startTime: "09:15", location: "Main Street Dental" });
  await call("robin", "POST", "/api/events", {
    title: "Plan Alex's surprise party",
    day: day(5),
    startTime: "20:00",
    visibility: "members",
    sharedWith: [ids.get("sam")!],
    notes: "Only Robin and Sam can see this.",
  });

  // Chores and maintenance, picked by hand.
  const id = (k: Key) => ids.get(k)!;
  const weekly = (...weekDays: number[]) => ({ every: 1, unit: "week", weekDays });
  const bins = await call<{ id: string }>("robin", "POST", "/api/chores", { title: "Bins out", startDay: day(0), time: "19:00", repeat: weekly(2), assigneeId: id("alex") });
  await call("robin", "POST", "/api/chores", { title: "Walk", startDay: day(0), time: "07:30", repeat: { every: 1, unit: "day" }, assigneeId: id("sam"), petId: biscuit.id });
  await call("robin", "POST", "/api/chores", { title: "Clean the litter tray", startDay: day(0), repeat: { every: 2, unit: "day" }, assigneeId: id("robin"), petId: pepper.id });
  await call("robin", "POST", "/api/chores", { title: "Hoover downstairs", startDay: day(0), repeat: weekly(3, 6), assigneeId: id("robin") });
  await call("sam", "POST", "/api/chores", { title: "Water the plants", startDay: day(0), repeat: weekly(1, 4), assigneeId: id("alex") });
  await call("robin", "POST", "/api/chores", { title: "Flea treatment", startDay: day(4), repeat: { every: 1, unit: "month" }, petId: biscuit.id, notes: "The tube is in the hall cupboard." });
  await call("sam", "POST", "/api/chores", { title: "Clean the gutters", startDay: day(12), repeat: { every: 6, unit: "month" }, assigneeId: id("sam") });
  await call("alex", "PUT", `/api/chores/${bins.id}/days/${day(1)}`, { status: "done" });
  await call("alex", "POST", `/api/chores/${bins.id}/days/${day(1)}/comments`, { body: "Recycling was full, put the boxes next to it." });

  // Chats.
  const householdChat = (await call<{ id: string; kind: string }[]>("robin", "GET", "/api/chats")).find((c) => c.kind === "household");
  const say = (who: Key, chatId: string, body: string, attachment?: { type: "recipe" | "list"; id: string }) =>
    call(who, "POST", `/api/chats/${chatId}/messages`, { id: randomUUID(), body, ...(attachment ? { attachment } : {}) });
  await say("robin", householdChat!.id, "Meal plan for the week is up. Groceries are on the shared list.", { type: "list", id: groceries.id });
  // Meal suggestions: everyone votes, the person who suggested it decides.
  const pancakeIdea = await call<{ id: string }>("alex", "POST", "/api/meal-proposals", { recipeId: pancakes.id, day: day(5), slot: "breakfast", servings: 4 });
  await call("sam", "POST", `/api/meal-proposals/${pancakeIdea.id}/vote`, { choice: "yes" });
  await call("robin", "POST", `/api/meal-proposals/${pancakeIdea.id}/vote`, { choice: "yes" });
  await call("alex", "POST", `/api/meal-proposals/${pancakeIdea.id}/accept`);
  const curryAgain = await call<{ id: string }>("robin", "POST", "/api/meal-proposals", { recipeId: curry.id, day: day(7), slot: "dinner", servings: 4 });
  await call("sam", "POST", `/api/meal-proposals/${curryAgain.id}/vote`, { choice: "yes" });
  await call("alex", "POST", `/api/meal-proposals/${curryAgain.id}/vote`, { choice: "meh" });
  const direct = await call<{ id: string }>("robin", "POST", "/api/chats", { memberIds: [ids.get("sam")!] });
  await say("robin", direct.id, "Shall we start planning Alex's party? I put a reminder in the calendar, just for us.");

  console.log("Demo household ready.");
  printAccounts();
}

function printAccounts() {
  console.log(`\nOpen ${env.PUBLIC_URL} and sign in as any of them (password: "${PASSWORD}"):`);
  for (const p of people) console.log(`  ${p.name.padEnd(6)} ${p.email.padEnd(17)} ${p.role}`);
  console.log("\nTry signing in as Alex, the child, and see what's hidden.");
}

await main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
