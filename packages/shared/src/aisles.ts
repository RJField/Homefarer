import { ingredientKey } from "./ingredients";
import { parseUnit } from "./units";

/**
 * Store sections for the shopping trip view, in the order most shops are
 * walked. Words are matched against the item's singular form (see
 * ingredientKey), last word first, so "oat milk" lands in dairy by "milk" and
 * "dishwasher tab" in household by "dishwasher". English and German words,
 * like the rest of the ingredient reader. Anything unknown goes under "Other".
 */
export const AISLES = [
  "Fruit and veg",
  "Bakery",
  "Meat and fish",
  "Dairy and eggs",
  "Pantry",
  "Frozen",
  "Drinks",
  "Household",
  "Other",
] as const;
export type Aisle = (typeof AISLES)[number];

export const AISLE_WORDS: Record<Exclude<Aisle, "Other">, string[]> = {
  "Fruit and veg": [
    "apple", "banana", "orange", "lemon", "lime", "grape", "strawberry", "raspberry", "blueberry", "berry", "pear", "peach",
    "plum", "cherry", "melon", "watermelon", "mango", "pineapple", "kiwi", "avocado", "tomato", "potato", "onion", "shallot",
    "garlic", "ginger", "carrot", "celery", "cucumber", "courgette", "zucchini", "aubergine", "eggplant", "pepper", "chili",
    "chilli", "lettuce", "salad", "spinach", "kale", "rocket", "arugula", "cabbage", "broccoli", "cauliflower", "leek",
    "mushroom", "pea", "bean sprout", "corn", "sweetcorn", "squash", "pumpkin", "beetroot", "radish", "fennel", "asparagus",
    "herb", "basil", "parsley", "coriander", "cilantro", "mint", "dill", "chive", "rosemary", "thyme", "spring onion",
    "scallion", "fruit", "veg", "vegetable",
    "apfel", "äpfel", "banane", "zitrone", "tomate", "kartoffel", "zwiebel", "knoblauch", "karotte", "möhre", "gurke",
    "paprika", "salat", "spinat", "kohl", "pilz", "champignon", "petersilie", "schnittlauch", "obst", "gemüse",
  ],
  Bakery: [
    "bread", "loaf", "sourdough", "baguette", "roll", "bun", "bagel", "croissant", "pitta", "pita", "wrap", "tortilla",
    "naan", "brioche", "muffin", "crumpet",
    "brot", "brötchen", "semmel", "brezel",
  ],
  "Meat and fish": [
    "chicken", "beef", "pork", "lamb", "mince", "steak", "bacon", "ham", "sausage", "chorizo", "salami", "turkey", "duck",
    "fish", "salmon", "tuna", "cod", "haddock", "prawn", "shrimp", "mussel", "anchovy",
    "hähnchen", "huhn", "rind", "schwein", "hackfleisch", "speck", "schinken", "wurst", "fisch", "lachs",
  ],
  "Dairy and eggs": [
    "milk", "cream", "butter", "cheese", "cheddar", "parmesan", "mozzarella", "feta", "ricotta", "mascarpone", "halloumi",
    "yoghurt", "yogurt", "egg", "crème fraîche", "creme fraiche", "custard",
    "milch", "sahne", "käse", "joghurt", "quark", "ei", "eier",
  ],
  Pantry: [
    "flour", "sugar", "salt", "rice", "pasta", "spaghetti", "penne", "noodle", "lentil", "chickpea", "bean", "oat", "cereal",
    "granola", "oil", "vinegar", "stock", "broth", "sauce", "ketchup", "mayonnaise", "mustard", "honey", "jam", "peanut butter",
    "spice", "cumin", "paprika powder", "cinnamon", "baking powder", "yeast", "chocolate", "biscuit", "cracker", "crisp", "nut",
    "almond", "tin", "can", "passata", "paste", "curry paste", "tomato paste", "tomato puree", "canned tomato", "tinned tomato", "crushed tomato", "chopped tomato", "coconut milk", "soy sauce", "couscous", "quinoa", "cocoa", "coffee", "tea",
    "mehl", "zucker", "reis", "nudel", "linse", "öl", "essig", "brühe", "senf", "honig", "marmelade", "kaffee", "tee",
  ],
  Frozen: ["frozen", "ice cream", "ice", "fish finger", "tiefkühl", "eis"],
  Drinks: ["water", "juice", "beer", "wine", "soda", "lemonade", "cola", "squash drink", "wasser", "saft", "bier", "wein"],
  Household: [
    "dishwasher", "washing up", "detergent", "laundry", "softener", "bleach", "toilet", "kitchen roll", "paper towel",
    "tissue", "bin bag", "foil", "cling film", "sponge", "soap", "shampoo", "conditioner", "toothpaste", "toothbrush",
    "deodorant", "nappy", "diaper", "battery", "light bulb", "cleaner", "dog food", "cat food", "pet food",
    "spülmittel", "waschmittel", "klopapier", "toilettenpapier", "seife", "zahnpasta", "batterie",
  ],
};

// Longest phrases first, so "coconut milk" wins over "milk" and "peanut butter" over "butter".
const PHRASES = Object.entries(AISLE_WORDS)
  .flatMap(([aisle, words]) => words.map((w) => ({ aisle: aisle as Aisle, phrase: ingredientKey(w) })))
  .sort((a, b) => b.phrase.length - a.phrase.length);

const CANNED = ["can", "jar", "dose"];
const isCanned = (unit: string | null) => CANNED.includes(parseUnit(unit ?? "") ?? "");

/** What a household's own aisle for something is kept under. Canned tomatoes and fresh ones each have theirs. */
export const aisleKey = (text: string, unit: string | null): string => `${isCanned(unit) ? "can " : ""}${ingredientKey(text)}`;

/** The store section an item is most likely in. Canned tomatoes aren't with the fresh ones, so the unit helps. */
export function aisleOf(text: string, unit: string | null = null): Aisle {
  if (isCanned(unit)) return "Pantry";
  const key = ` ${ingredientKey(text)} `;
  const lower = ` ${text.trim().toLowerCase()} `;
  for (const { aisle, phrase } of PHRASES) {
    if (key.includes(` ${phrase} `) || lower.includes(` ${phrase} `)) return aisle;
  }
  return "Other";
}
