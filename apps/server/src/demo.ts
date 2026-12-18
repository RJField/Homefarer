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

  // The demo family joins without invitations, whatever SIGN_UPS says.
  env.SIGN_UPS = "open";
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
    pattern: "waves",
    glasses: true,
  });
  await call("sam", "PUT", "/api/me/avatar", {
    kind: "adult",
    colors: { base: "#F2C6A0", hair: "#A0522D", top: "#E8865A", bottom: "#4A6FA5" },
    hairStyle: "bun",
    pattern: "flowers",
  });
  const biscuit = await call<{ id: string }>("robin", "POST", "/api/pets", { householdId, name: "Biscuit" });
  await call("robin", "PUT", `/api/pets/${biscuit.id}/avatar`, {
    kind: "dog",
    dogShape: "doberman",
    colors: { base: "#26211F", hair: "#B5652A", top: "#E2524A", bottom: "#2E3A59" },
  });
  const pepper = await call<{ id: string }>("robin", "POST", "/api/pets", { householdId, name: "Pepper" });
  await call("robin", "PUT", `/api/pets/${pepper.id}/avatar`, {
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
  await call("alex", "POST", "/api/recipes", {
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

  const lasagne = await call<{ id: string }>("robin", "POST", "/api/recipes", {
    ...shared,
    title: "Family lasagne",
    description: "Friday night favourite. Make it in the afternoon and bake it when everyone's home.",
    servings: 4,
    prepMinutes: 30,
    cookMinutes: 45,
    tags: ["comfort food", "oven"],
    ingredients: [
      { quantity: 1, unit: "piece", name: "onion", note: "finely chopped" },
      { quantity: 2, unit: "piece", name: "carrots", note: "finely chopped" },
      { quantity: 2, unit: "piece", name: "garlic cloves", note: "crushed" },
      { quantity: 500, unit: "g", name: "beef mince" },
      { quantity: 800, unit: "g", name: "canned tomatoes" },
      { quantity: 250, unit: "g", name: "lasagne sheets" },
      { quantity: 50, unit: "g", name: "butter" },
      { quantity: 50, unit: "g", name: "flour" },
      { quantity: 600, unit: "ml", name: "milk" },
      { quantity: 125, unit: "g", name: "mozzarella", note: "torn" },
      { quantity: 50, unit: "g", name: "parmesan", note: "grated" },
    ],
    prepSteps: ["Chop the onion and carrots.", "Crush the garlic.", "Tear the mozzarella and grate the parmesan.", "Heat the oven to 190°C."],
    steps: [
      "Brown the mince, then add the onion, carrots and garlic and soften for 5 minutes.",
      "Add the tomatoes and simmer for 20 minutes.",
      "Melt the butter, stir in the flour, then whisk in the milk until the sauce thickens.",
      "Layer meat sauce, lasagne sheets and white sauce, three times over.",
      "Top with mozzarella and parmesan and bake for 45 minutes.",
    ],
  });
  const tacos = await call<{ id: string }>("alex", "POST", "/api/recipes", {
    ...shared,
    title: "Crispy fish tacos",
    servings: 4,
    prepMinutes: 15,
    cookMinutes: 15,
    tags: ["quick", "kids cook"],
    ingredients: [
      { quantity: 400, unit: "g", name: "white fish fillets", note: "cut into strips" },
      { quantity: 8, unit: "piece", name: "corn tortillas" },
      { quantity: 0.25, unit: "piece", name: "red cabbage", note: "shredded" },
      { quantity: 2, unit: "piece", name: "limes" },
      { quantity: 1, unit: "piece", name: "avocado" },
      { quantity: 150, unit: "g", name: "sour cream" },
    ],
    prepSteps: ["Cut the fish into strips.", "Shred the cabbage.", "Slice the avocado and cut the limes into wedges."],
    steps: ["Fry the fish in a hot pan until crisp, 3 minutes a side.", "Warm the tortillas.", "Fill with cabbage, fish and avocado, and finish with sour cream and lime."],
  });
  const traybake = await call<{ id: string }>("sam", "POST", "/api/recipes", {
    ...shared,
    title: "Lemon chicken traybake",
    servings: 4,
    prepMinutes: 15,
    cookMinutes: 40,
    tags: ["one pan", "gluten-free"],
    ingredients: [
      { quantity: 8, unit: "piece", name: "chicken thighs" },
      { quantity: 750, unit: "g", name: "new potatoes", note: "halved" },
      { quantity: 2, unit: "piece", name: "red onions", note: "cut into wedges" },
      { quantity: 1, unit: "piece", name: "lemon", note: "quartered" },
      { quantity: 3, unit: "tbsp", name: "olive oil" },
      { quantity: 200, unit: "g", name: "green beans" },
    ],
    prepSteps: ["Halve the potatoes.", "Cut the onions into wedges and quarter the lemon.", "Heat the oven to 200°C."],
    steps: ["Toss everything but the beans with the oil and season.", "Roast for 30 minutes.", "Add the beans and roast for 10 more."],
  });

  // Staples the family always keeps: planned meals leave them off the list, and the check-in asks about them.
  await call("robin", "POST", "/api/ingredients", { names: ["Salt", "Olive oil", "Garlic", "Rice", "Flour", "Sugar", "Baking powder"] });

  // The family plans dinners only, every day.
  await call("robin", "PUT", `/api/household/${householdId}/settings`, { mealTimes: { days: [1, 2, 3, 4, 5, 6, 7], slots: ["dinner"] } });

  // A well-planned week: dinner on six nights, lasagne tonight, and one night left for a suggestion.
  const today = (new Date().getUTCDay() + 6) % 7;
  const open = today === 6 ? 5 : 6;
  const rotation = [{ recipeId: pasta.id }, { recipeId: curry.id }, { recipeId: traybake.id }, { recipeId: tacos.id }, { title: "Pizza night" }];
  const meals: [number, "dinner", { recipeId?: string; title?: string }][] = [];
  for (let d = 0; d < 7; d++) {
    if (d === open) continue;
    meals.push([d, "dinner", d === today ? { recipeId: lasagne.id } : rotation.shift()!]);
  }
  // Planned meals put their ingredients on the household's grocery list by themselves.
  const groceries = await call<{ id: string }>("robin", "POST", "/api/lists", { name: "Weekly groceries", kind: "household", householdId, visibility: "household" });
  for (const [offset, slot, what] of meals) await call("robin", "POST", "/api/meal-plan", { day: day(offset), slot, servings: 4, ...what });
  for (const text of ["Coffee", "Dish soap"]) await call("sam", "POST", `/api/lists/${groceries.id}/items`, { text });

  // Health goals in the Kitchen: Robin's balanced week with a Saturday cheat day, and Sam's heart-friendly goals,
  // both shared with the household so whoever cooks can see them. Pizza night is Robin's treat.
  const { applyPreset, NO_DIET_GOALS } = await import("@homefarer/shared");
  await call("robin", "PUT", "/api/health/goals", {
    ...applyPreset(NO_DIET_GOALS, "balanced"),
    cheat: { days: [6], treats: 1, skipTargets: false },
    share: "household",
  });
  await call("sam", "PUT", "/api/health/goals", { ...applyPreset(NO_DIET_GOALS, "heart"), share: "household" });
  const week = await call<{ id: string; title: string }[]>("robin", "GET", `/api/meal-plan?from=${day(0)}&to=${day(6)}`);
  const pizza = week.find((m) => m.title === "Pizza night");
  if (pizza) await call("robin", "PUT", `/api/health/marks/${pizza.id}`, { mark: "treat" });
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
  const walk = await call<{ id: string }>("robin", "POST", "/api/chores", { title: "Walk", startDay: day(0), time: "07:30", repeat: { every: 1, unit: "day" }, assigneeId: id("sam"), petId: biscuit.id });
  await call("robin", "POST", "/api/chores", { title: "Clean the litter tray", startDay: day(0), repeat: { every: 2, unit: "day" }, assigneeId: id("robin"), petId: pepper.id });
  const hoover = await call<{ id: string }>("robin", "POST", "/api/chores", { title: "Hoover downstairs", startDay: day(0), repeat: weekly(3, 6), assigneeId: id("robin") });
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
  // A meal suggestion for the open night: everyone votes, the person who suggested it decides.
  const curryAgain = await call<{ id: string }>("robin", "POST", "/api/meal-proposals", { recipeId: curry.id, day: day(open), slot: "dinner", servings: 4 });
  await call("sam", "POST", `/api/meal-proposals/${curryAgain.id}/vote`, { choice: "yes" });
  await call("alex", "POST", `/api/meal-proposals/${curryAgain.id}/vote`, { choice: "meh" });
  const direct = await call<{ id: string }>("robin", "POST", "/api/chats", { memberIds: [ids.get("sam")!] });
  await say("robin", direct.id, "Shall we start planning Alex's party? I put a reminder in the calendar, just for us.");
  await say("sam", direct.id, "Yes! I'll ask about the climbing wall for Saturday.");
  await say("alex", householdChat!.id, "Can I make the tacos? I'll do the cabbage 🌮");
  await say("sam", householdChat!.id, "I'll grab lasagne sheets on the way home tonight.", { type: "recipe", id: lasagne.id });


  // Who cooks: whoever planned a meal cooks it, so Robin has most of them; Robin hands tonight's lasagne to Sam.
  const planned = await call<{ id: string; day: string; slot: string; cook: { choreId: string } | null }[]>("robin", "GET", `/api/meal-plan?from=${day(0)}&to=${day(6)}`);
  const tonight = planned.find((m) => m.day === day(today) && m.slot === "dinner")?.cook?.choreId;
  if (tonight) await call("robin", "PATCH", `/api/chores/${tonight}`, { assigneeId: id("sam") });

  // Robin hands this week's Saturday hoover to Sam; the rest stay Robin's.
  await call("robin", "PUT", `/api/chores/${hoover.id}/days/${day(5)}/assignee`, { assigneeId: id("sam") });

  // Earlier this week mostly went well: everyone ticked off their chores, except Sam's walk yesterday.
  for (const p of people) {
    if (today === 0) break;
    const days = await call<{ choreId: string; day: string; assigneeId: string | null; status: string }[]>(p.key, "GET", `/api/chores/days?from=${day(Math.max(0, today - 6))}&to=${day(today - 1)}`);
    for (const d of days) {
      if (d.assigneeId !== id(p.key) || d.status === "done") continue;
      if (d.choreId === walk.id && d.day === day(today - 1)) continue;
      await call(p.key, "PUT", `/api/chores/${d.choreId}/days/${d.day}`, { status: "done" });
    }
  }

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
