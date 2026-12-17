/**
 * Tag ideas for a recipe, read from its text with simple rules. Runs on the
 * phone as the person types, so it works offline and with AI off. The server
 * can add AI ideas on top (see the server's recipe tag route).
 */

export interface TagSource {
  title: string;
  /** Ingredient names, such as "red lentils". Notes may be included. */
  ingredients: string[];
  /** Prep and cooking steps. */
  steps: string[];
  prepMinutes?: number | null;
  cookMinutes?: number | null;
}

/** Most tag ideas offered at once. */
export const MAX_TAG_SUGGESTIONS = 8;

/** How tags are stored: trimmed, lower case, single spaces. */
export function normalizeTag(tag: string): string {
  return tag.trim().toLowerCase().replace(/\s+/g, " ").slice(0, 50);
}

// Words are matched whole, with an optional plural "s" or "es".
const pattern = (words: string[]) =>
  new RegExp(`\\b(?:${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})(?:e?s)?\\b`, "i");

const MEAT = ["chicken", "beef", "pork", "lamb", "mutton", "veal", "venison", "duck", "turkey", "goose", "rabbit",
  "bacon", "ham", "pancetta", "prosciutto", "chorizo", "salami", "pepperoni", "sausage", "mince", "steak", "brisket",
  "gelatine", "gelatin", "lard", "suet", "anchovy", "anchovies", "bone broth"];
const FISH = ["fish", "salmon", "tuna", "cod", "haddock", "trout", "mackerel", "sardine", "sea bass", "halibut",
  "pollock", "tilapia", "fish sauce"];
const SEAFOOD = ["prawn", "shrimp", "crab", "lobster", "mussel", "clam", "oyster", "scallop", "squid", "calamari",
  "octopus"];
const DAIRY = ["milk", "butter", "cream", "cheese", "yoghurt", "yogurt", "ghee", "parmesan", "mozzarella", "cheddar",
  "feta", "ricotta", "mascarpone", "creme fraiche", "crème fraîche", "buttermilk", "halloumi", "paneer", "whey"];
const OTHER_ANIMAL = ["egg", "eggs", "honey", "mayonnaise", "mayo"];
// Plant foods whose names contain an animal word.
const PLANT_LOOKALIKES = pattern(["coconut milk", "coconut cream", "almond milk", "oat milk", "soy milk", "soya milk",
  "rice milk", "peanut butter", "almond butter", "nut butter", "cashew butter", "butter bean", "butternut",
  "cocoa butter", "vegan butter", "vegan cheese", "vegan mayo", "eggplant", "egg-free", "vegetable stock",
  "vegetable broth", "cream of tartar", "vegan mince", "veggie mince", "soy mince", "soya mince", "quorn",
  "vegan sausage", "veggie sausage", "vegetarian sausage", "plant-based"]);

interface Rule {
  tag: string;
  /** Words in the title that point to the tag. */
  title?: string[];
  /** Words in the ingredients that point to the tag. */
  ingredients?: string[];
  /** Words in the steps that point to the tag. */
  steps?: string[];
}

// Order matters: earlier rules are offered first.
const RULES: Rule[] = [
  // Main ingredient
  { tag: "chicken", title: ["chicken"], ingredients: ["chicken"] },
  { tag: "beef", title: ["beef", "steak", "brisket"], ingredients: ["beef", "steak", "brisket"] },
  { tag: "pork", title: ["pork", "bacon", "ham", "chorizo"], ingredients: ["pork", "pork belly", "pork shoulder"] },
  { tag: "lamb", title: ["lamb"], ingredients: ["lamb"] },
  { tag: "fish", title: FISH.filter((w) => w !== "fish sauce"), ingredients: FISH.filter((w) => w !== "fish sauce") },
  { tag: "seafood", title: SEAFOOD, ingredients: SEAFOOD },
  // Kind of dish
  { tag: "pasta", title: ["pasta", "spaghetti", "penne", "lasagne", "lasagna", "linguine", "tagliatelle", "fusilli",
    "rigatoni", "macaroni", "gnocchi", "carbonara", "bolognese", "orzo", "ravioli"],
    ingredients: ["pasta", "spaghetti", "penne", "lasagne sheet", "linguine", "tagliatelle", "fusilli", "rigatoni",
    "macaroni", "orzo", "farfalle", "pappardelle"] },
  { tag: "noodles", title: ["noodle", "ramen", "pad thai", "udon", "soba", "lo mein", "chow mein"],
    ingredients: ["noodle", "udon", "soba"] },
  { tag: "rice", title: ["rice", "risotto", "paella", "biryani", "pilaf", "pilau", "fried rice"] },
  { tag: "soup", title: ["soup", "broth", "chowder", "bisque", "gazpacho", "minestrone", "ramen", "pho"] },
  { tag: "stew", title: ["stew", "casserole", "tagine", "goulash", "chilli", "chili", "ragu", "ragù"] },
  { tag: "curry", title: ["curry", "korma", "masala", "vindaloo", "dal", "dhal", "daal", "jalfrezi", "rendang"] },
  { tag: "salad", title: ["salad", "slaw", "coleslaw", "tabbouleh"] },
  { tag: "pizza", title: ["pizza", "flatbread", "calzone"] },
  { tag: "sandwich", title: ["sandwich", "burger", "wrap", "toastie", "panini", "sub"] },
  { tag: "pie", title: ["pie", "quiche", "tart", "pasty", "galette"] },
  { tag: "stir-fry", title: ["stir-fry", "stir fry", "stir-fried", "stirfry"], steps: ["stir-fry", "stir fry", "wok"] },
  { tag: "roast", title: ["roast", "roasted"] },
  { tag: "bread", title: ["bread", "loaf", "focaccia", "sourdough", "bun", "bagel", "naan", "brioche", "challah"] },
  { tag: "baking", title: ["cake", "muffin", "cookie", "biscuit", "brownie", "scone", "cupcake", "bread",
    "loaf", "focaccia", "tart"] },
  { tag: "dessert", title: ["cake", "cookie", "biscuit", "brownie", "pudding", "crumble", "cheesecake", "ice cream",
    "sorbet", "mousse", "tiramisu", "trifle", "pavlova", "meringue", "fudge", "cupcake", "custard", "panna cotta",
    "dessert", "doughnut", "donut", "flapjack", "tart tatin"] },
  { tag: "breakfast", title: ["breakfast", "pancake", "waffle", "porridge", "oatmeal", "granola", "omelette",
    "omelet", "scrambled", "french toast", "muesli", "frittata", "shakshuka", "smoothie", "overnight oats", "brunch"] },
  { tag: "snack", title: ["snack", "dip", "hummus", "houmous", "guacamole", "energy ball", "crisps", "popcorn"] },
  { tag: "drink", title: ["smoothie", "lemonade", "cocktail", "mocktail", "tea", "latte", "hot chocolate", "punch"] },
  { tag: "sauce", title: ["sauce", "pesto", "dressing", "gravy", "salsa", "chutney", "relish", "marinade"] },
  // Cuisine
  { tag: "italian", title: ["risotto", "lasagne", "lasagna", "carbonara", "bolognese", "pesto", "gnocchi", "focaccia",
    "tiramisu", "italian", "parmigiana", "arrabbiata", "puttanesca", "minestrone", "bruschetta", "ossobuco"] },
  { tag: "mexican", title: ["taco", "burrito", "enchilada", "quesadilla", "fajita", "nachos", "mexican", "tostada",
    "chilli con carne", "chili con carne", "guacamole", "salsa"], ingredients: ["tortilla", "chipotle"] },
  { tag: "indian", title: ["curry", "korma", "masala", "vindaloo", "dal", "dhal", "daal", "biryani", "tandoori",
    "paneer", "naan", "pakora", "samosa", "bhaji", "indian", "jalfrezi", "saag", "chana"],
    ingredients: ["garam masala", "paneer", "ghee", "curry leaves"] },
  { tag: "thai", title: ["thai", "pad thai", "green curry", "red curry", "tom yum", "massaman", "larb"],
    ingredients: ["lemongrass", "galangal", "kaffir lime", "thai basil"] },
  { tag: "chinese", title: ["chinese", "kung pao", "sweet and sour", "chow mein", "lo mein", "dumpling", "bao",
    "char siu", "mapo", "dim sum", "szechuan", "sichuan"], ingredients: ["shaoxing", "hoisin", "five spice",
    "sichuan pepper"] },
  { tag: "japanese", title: ["japanese", "teriyaki", "sushi", "ramen", "udon", "miso", "katsu", "tempura", "yakitori",
    "donburi", "gyoza", "okonomiyaki"], ingredients: ["miso", "mirin", "dashi", "nori", "sake", "panko"] },
  { tag: "middle eastern", title: ["shakshuka", "falafel", "hummus", "houmous", "tabbouleh", "shawarma", "kofta",
    "fattoush", "baba ganoush", "tagine"], ingredients: ["tahini", "sumac", "za'atar", "zaatar", "harissa"] },
  { tag: "french", title: ["french", "gratin", "coq au vin", "bourguignon", "ratatouille", "quiche", "crêpe", "crepe",
    "soufflé", "souffle", "cassoulet", "croque", "tarte", "confit"] },
  { tag: "greek", title: ["greek", "moussaka", "souvlaki", "tzatziki", "spanakopita", "gyros"] },
  { tag: "spanish", title: ["paella", "tapas", "spanish", "patatas bravas", "tortilla española", "gazpacho", "churros"] },
  // How it's cooked
  { tag: "slow cooker", title: ["slow cooker", "slow-cooker", "crockpot", "crock pot"],
    steps: ["slow cooker", "slow-cooker", "crockpot", "crock pot"] },
  { tag: "one pot", title: ["one pot", "one-pot", "one pan", "one-pan", "traybake", "sheet pan", "sheet-pan"] },
  { tag: "bbq", title: ["bbq", "barbecue", "barbecued", "grilled", "kebab", "skewer"],
    steps: ["barbecue", "bbq", "on the grill"] },
  { tag: "air fryer", title: ["air fryer", "air-fryer", "air fried", "air-fried"], steps: ["air fryer", "air-fryer"] },
  { tag: "no-bake", title: ["no-bake", "no bake"] },
];

const rules = RULES.map((r) => ({
  tag: r.tag,
  title: r.title && pattern(r.title),
  ingredients: r.ingredients && pattern(r.ingredients),
  steps: r.steps && pattern(r.steps),
}));
const meat = pattern(MEAT);
const fishOrSeafood = pattern([...FISH, ...SEAFOOD]);
const dairyOrEgg = pattern([...DAIRY, ...OTHER_ANIMAL]);

/** Strips plant foods that only look like animal ones, such as "coconut milk" or "butternut squash". */
const plain = (text: string) => text.replace(new RegExp(PLANT_LOOKALIKES.source, "gi"), " ");

/**
 * Tag ideas for a recipe, best first, leaving out any it already has.
 * Diet tags are only offered when there are enough ingredients to judge by.
 */
export function suggestTags(recipe: TagSource, existing: string[] = []): string[] {
  const have = new Set(existing.map(normalizeTag));
  const title = recipe.title;
  const ingredients = recipe.ingredients.join("\n");
  const steps = recipe.steps.join("\n");
  const out: string[] = [];
  const add = (tag: string) => {
    if (!have.has(tag) && !out.includes(tag)) out.push(tag);
  };

  // Diet first: it's what people filter by most.
  const named = recipe.ingredients.filter((i) => i.trim());
  if (named.length >= 3) {
    const animal = plain(`${title}\n${ingredients}`);
    const hasMeat = meat.test(animal) || fishOrSeafood.test(animal);
    if (!hasMeat) {
      if (!dairyOrEgg.test(animal)) add("vegan");
      add("vegetarian");
    }
  }

  for (const r of rules) {
    if (r.title?.test(title) || r.ingredients?.test(ingredients) || r.steps?.test(steps)) add(r.tag);
  }

  const total = (recipe.prepMinutes ?? 0) + (recipe.cookMinutes ?? 0);
  if (total > 0 && total <= 30) add("quick");

  return out.slice(0, MAX_TAG_SUGGESTIONS);
}
