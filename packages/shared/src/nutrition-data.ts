/**
 * A small food table for estimating what's in a recipe, without AI and
 * without calling anyone: every number is here, on the household's own
 * server. Values are per 100 g of the food as it goes into the pot (raw
 * meat, dry pasta, cooked tinned beans), rounded from public-domain
 * reference data (USDA FoodData Central). They are typical values, good for
 * a weekly picture, not for a label.
 *
 * Each food has the names it goes by, a food group, and how to turn a recipe
 * amount into grams: the weight of one piece ("2 onions") and, for liquids
 * and powders measured in spoons and cups, grams per millilitre.
 */

export const FOOD_GROUPS = [
  "veg", "fruit", "legume", "wholegrain", "grain", "potato", "nuts-seeds", "plant-protein", "dairy", "egg", "fish",
  "poultry", "red-meat", "processed-meat", "fat-oil", "sweet", "alcohol", "herb-spice", "sauce", "other",
] as const;
export type FoodGroup = (typeof FOOD_GROUPS)[number];

/** Per 100 g. Salt is salt, not sodium (sodium × 2.5). */
export interface Nutrients {
  kcal: number;
  protein: number;
  carbs: number;
  sugar: number;
  fat: number;
  satFat: number;
  fibre: number;
  salt: number;
}

export const NUTRIENT_KEYS = ["kcal", "protein", "carbs", "sugar", "fat", "satFat", "fibre", "salt"] as const satisfies readonly (keyof Nutrients)[];

export interface Food {
  /** The first name is the one shown ("chickpeas"); the rest are other words for it. */
  names: string[];
  group: FoodGroup;
  per100g: Nutrients;
  /** Grams in one piece, clove, can or bunch, for amounts without a weight. */
  each?: number;
  /** Grams per millilitre, for spoons and cups. 1 when missing. */
  density?: number;
}

type Row = [kcal: number, protein: number, carbs: number, sugar: number, fat: number, satFat: number, fibre: number, salt: number];

function food(names: string | string[], group: FoodGroup, n: Row, extra: { each?: number; density?: number } = {}): Food {
  const [kcal, protein, carbs, sugar, fat, satFat, fibre, salt] = n;
  return { names: Array.isArray(names) ? names : [names], group, per100g: { kcal, protein, carbs, sugar, fat, satFat, fibre, salt }, ...extra };
}

export const FOODS: Food[] = [
  // ---- Vegetables ----
  food(["onion", "red onion", "white onion", "yellow onion", "shallot", "zwiebel", "zwiebeln"], "veg", [40, 1.1, 9.3, 4.2, 0.1, 0, 1.7, 0], { each: 150 }),
  food(["spring onion", "scallion", "green onion"], "veg", [32, 1.8, 7.3, 2.3, 0.2, 0, 2.6, 0], { each: 15 }),
  food(["leek", "lauch"], "veg", [61, 1.5, 14, 3.9, 0.3, 0, 1.8, 0.05], { each: 200 }),
  food(["garlic", "garlic clove", "knoblauch"], "veg", [149, 6.4, 33, 1, 0.5, 0.1, 2.1, 0.04], { each: 5 }),
  food(["carrot", "karotte", "karotten", "mohre", "mohren"], "veg", [41, 0.9, 9.6, 4.7, 0.2, 0, 2.8, 0.17], { each: 70 }),
  food(["celery", "celery stalk"], "veg", [16, 0.7, 3, 1.3, 0.2, 0, 1.6, 0.2], { each: 40 }),
  food(["celeriac"], "veg", [42, 1.5, 9.2, 1.6, 0.3, 0.1, 1.8, 0.25], { each: 600 }),
  food(["tomato", "cherry tomato", "plum tomato", "tomate", "tomaten"], "veg", [18, 0.9, 3.9, 2.6, 0.2, 0, 1.2, 0.01], { each: 120 }),
  food(["chopped tomato", "tinned tomato", "canned tomato", "crushed tomato", "passata", "tomato puree", "diced tomato"], "veg", [32, 1.6, 7.3, 4.4, 0.3, 0, 1.9, 0.07], { each: 400 }),
  food(["tomato paste", "tomatenmark"], "veg", [82, 4.3, 19, 12, 0.5, 0.1, 4.1, 0.15], { density: 1.1 }),
  food(["bell pepper", "red pepper", "green pepper", "yellow pepper", "pepper", "capsicum", "paprika schote"], "veg", [31, 1, 6, 4.2, 0.3, 0, 2.1, 0.01], { each: 160 }),
  food(["chilli", "chili", "chile", "jalapeno", "red chilli", "green chilli"], "veg", [40, 1.9, 8.8, 5.3, 0.4, 0, 1.5, 0.02], { each: 15 }),
  food(["courgette", "zucchini", "zucchino"], "veg", [17, 1.2, 3.1, 2.5, 0.3, 0.1, 1, 0.02], { each: 200 }),
  food(["aubergine", "eggplant"], "veg", [25, 1, 5.9, 3.5, 0.2, 0, 3, 0], { each: 300 }),
  food(["mushroom", "chestnut mushroom", "button mushroom", "portobello", "shiitake", "champignon", "pilz"], "veg", [22, 3.1, 3.3, 2, 0.3, 0, 1, 0.01], { each: 20 }),
  food(["spinach", "baby spinach", "spinat"], "veg", [23, 2.9, 3.6, 0.4, 0.4, 0.1, 2.2, 0.2], { each: 30 }),
  food(["kale", "cavolo nero", "grunkohl"], "veg", [49, 4.3, 8.8, 2.3, 0.9, 0.1, 3.6, 0.1], { each: 200 }),
  food(["broccoli", "tenderstem"], "veg", [34, 2.8, 6.6, 1.7, 0.4, 0, 2.6, 0.08], { each: 350 }),
  food(["cauliflower", "blumenkohl"], "veg", [25, 1.9, 5, 1.9, 0.3, 0.1, 2, 0.08], { each: 600 }),
  food(["cabbage", "red cabbage", "savoy cabbage", "white cabbage", "kohl", "rotkohl", "sauerkraut"], "veg", [25, 1.3, 5.8, 3.2, 0.1, 0, 2.5, 0.05], { each: 900 }),
  food(["brussels sprout", "sprout"], "veg", [43, 3.4, 9, 2.2, 0.3, 0.1, 3.8, 0.06], { each: 15 }),
  food(["pak choi", "bok choy"], "veg", [13, 1.5, 2.2, 1.2, 0.2, 0, 1, 0.16], { each: 150 }),
  food(["lettuce", "salad leaves", "rocket", "arugula", "romaine", "little gem", "iceberg", "mixed leaves", "salat"], "veg", [15, 1.4, 2.9, 0.8, 0.2, 0, 1.3, 0.07], { each: 100 }),
  food(["cucumber", "gurke"], "veg", [15, 0.7, 3.6, 1.7, 0.1, 0, 0.5, 0.01], { each: 300 }),
  food(["green bean", "french bean", "runner bean", "string bean", "fine bean", "grune bohne"], "veg", [31, 1.8, 7, 3.3, 0.2, 0, 2.7, 0.02]),
  food(["pea", "garden pea", "frozen pea", "petit pois", "sugar snap", "mangetout", "erbse"], "veg", [81, 5.4, 14, 5.7, 0.4, 0.1, 5.1, 0.01]),
  food(["sweetcorn", "corn", "corn on the cob", "mais"], "veg", [86, 3.3, 19, 6.3, 1.4, 0.3, 2, 0.04], { each: 250 }),
  food(["asparagus", "spargel"], "veg", [20, 2.2, 3.9, 1.9, 0.1, 0, 2.1, 0.01], { each: 20 }),
  food(["beetroot", "beet", "rote bete"], "veg", [43, 1.6, 9.6, 6.8, 0.2, 0, 2.8, 0.2], { each: 150 }),
  food(["butternut squash", "squash", "pumpkin", "kurbis", "hokkaido"], "veg", [45, 1, 12, 2.2, 0.1, 0, 2, 0.01], { each: 1000 }),
  food(["sweet potato", "susskartoffel"], "veg", [86, 1.6, 20, 4.2, 0.1, 0, 3, 0.14], { each: 250 }),
  food(["parsnip", "pastinake"], "veg", [75, 1.2, 18, 4.8, 0.3, 0, 4.9, 0.02], { each: 150 }),
  food(["radish", "radieschen"], "veg", [16, 0.7, 3.4, 1.9, 0.1, 0, 1.6, 0.1], { each: 10 }),
  food(["fennel", "fenchel"], "veg", [31, 1.2, 7.3, 3.9, 0.2, 0, 3.1, 0.13], { each: 250 }),
  food(["artichoke"], "veg", [47, 3.3, 11, 1, 0.2, 0, 5.4, 0.24], { each: 120 }),
  food(["olive", "kalamata olive", "black olive", "green olive"], "veg", [115, 0.8, 6, 0, 11, 1.4, 3.2, 2.2], { each: 4 }),
  food(["avocado"], "fruit", [160, 2, 8.5, 0.7, 15, 2.1, 6.7, 0.02], { each: 150 }),
  food(["ginger", "ingwer"], "herb-spice", [80, 1.8, 18, 1.7, 0.8, 0.2, 2, 0.03], { each: 15 }),

  // ---- Potatoes ----
  food(["potato", "new potato", "baby potato", "floury potato", "waxy potato", "kartoffel", "kartoffeln"], "potato", [77, 2, 17, 0.8, 0.1, 0, 2.2, 0.02], { each: 170 }),
  food(["chips", "fries", "oven chips", "pommes"], "potato", [150, 2.4, 24, 0.3, 4.5, 0.6, 2.2, 0.1]),
  food(["gnocchi"], "potato", [133, 3, 29, 0.5, 0.4, 0.1, 1.6, 1]),

  // ---- Fruit ----
  food(["apple", "apfel"], "fruit", [52, 0.3, 14, 10, 0.2, 0, 2.4, 0], { each: 180 }),
  food(["pear", "birne"], "fruit", [57, 0.4, 15, 10, 0.1, 0, 3.1, 0], { each: 180 }),
  food(["banana", "banane"], "fruit", [89, 1.1, 23, 12, 0.3, 0.1, 2.6, 0], { each: 120 }),
  food(["lemon", "lemon juice", "lemon zest", "zitrone"], "fruit", [29, 1.1, 9.3, 2.5, 0.3, 0, 2.8, 0], { each: 100 }),
  food(["lime", "lime juice", "limette"], "fruit", [30, 0.7, 11, 1.7, 0.2, 0, 2.8, 0], { each: 60 }),
  food(["orange", "orange juice", "clementine", "satsuma", "mandarin"], "fruit", [47, 0.9, 12, 9.4, 0.1, 0, 2.4, 0], { each: 140 }),
  food(["strawberry", "erdbeere"], "fruit", [32, 0.7, 7.7, 4.9, 0.3, 0, 2, 0], { each: 12 }),
  food(["raspberry", "himbeere"], "fruit", [52, 1.2, 12, 4.4, 0.7, 0, 6.5, 0]),
  food(["blueberry", "heidelbeere"], "fruit", [57, 0.7, 14, 10, 0.3, 0, 2.4, 0]),
  food(["berry", "mixed berry", "frozen berry", "blackberry", "beeren"], "fruit", [45, 1, 10, 5.5, 0.4, 0, 5, 0]),
  food(["grape", "traube"], "fruit", [69, 0.7, 18, 16, 0.2, 0.1, 0.9, 0]),
  food(["mango"], "fruit", [60, 0.8, 15, 14, 0.4, 0.1, 1.6, 0], { each: 300 }),
  food(["pineapple", "ananas"], "fruit", [50, 0.5, 13, 10, 0.1, 0, 1.4, 0]),
  food(["peach", "nectarine", "pfirsich"], "fruit", [39, 0.9, 9.5, 8.4, 0.3, 0, 1.5, 0], { each: 150 }),
  food(["cherry", "kirsche"], "fruit", [63, 1.1, 16, 13, 0.2, 0, 2.1, 0]),
  food(["plum", "pflaume"], "fruit", [46, 0.7, 11, 9.9, 0.3, 0, 1.4, 0], { each: 65 }),
  food(["raisin", "sultana", "rosine"], "fruit", [299, 3.1, 79, 59, 0.5, 0.1, 3.7, 0.03]),
  food(["date", "medjool date", "dattel"], "fruit", [282, 2.5, 75, 63, 0.4, 0, 8, 0], { each: 8 }),
  food(["dried apricot", "apricot", "aprikose"], "fruit", [241, 3.4, 63, 53, 0.5, 0, 7.3, 0.03], { each: 8 }),
  food(["pomegranate", "pomegranate seed", "granatapfel"], "fruit", [83, 1.7, 19, 14, 1.2, 0.1, 4, 0]),
  food(["coconut", "desiccated coconut"], "nuts-seeds", [354, 3.3, 15, 6.2, 33, 30, 9, 0.05]),

  // ---- Legumes ----
  food(["chickpea", "garbanzo", "kichererbse", "kichererbsen"], "legume", [139, 7, 19, 0.5, 2.5, 0.3, 6.5, 0.6], { each: 240 }),
  food(["lentil", "red lentil", "green lentil", "puy lentil", "brown lentil", "linse", "linsen", "dal", "dhal"], "legume", [116, 9, 20, 1.8, 0.4, 0.1, 7.9, 0.01], { each: 240 }),
  food(["dried lentil", "dry lentil"], "legume", [352, 25, 60, 2, 1.1, 0.2, 11, 0.02]),
  food(["kidney bean", "black bean", "pinto bean", "borlotti bean", "cannellini bean", "butter bean", "haricot bean", "white bean", "bean", "mixed bean", "bohne", "kidneybohne"], "legume", [127, 8.7, 22, 0.3, 0.5, 0.1, 6.4, 0.6], { each: 240 }),
  food(["baked bean"], "legume", [94, 4.8, 15, 5, 0.4, 0.1, 3.8, 0.6], { each: 415 }),
  food(["edamame", "soybean"], "legume", [121, 12, 8.9, 2.2, 5.2, 0.6, 5.2, 0.02]),
  food(["split pea"], "legume", [118, 8.3, 21, 2.9, 0.4, 0.1, 8.3, 0.01]),
  food(["hummus"], "legume", [166, 7.9, 14, 0.3, 9.6, 1.4, 6, 0.95], { density: 1.1 }),

  // ---- Grains ----
  food(["brown rice", "wholegrain rice", "wild rice", "vollkornreis"], "wholegrain", [367, 7.5, 76, 0.9, 3.2, 0.6, 3.4, 0], { density: 0.85 }),
  food(["rice", "basmati", "basmati rice", "jasmine rice", "long grain rice", "white rice", "risotto rice", "arborio", "sushi rice", "reis"], "grain", [360, 6.6, 79, 0.1, 0.6, 0.2, 1, 0], { density: 0.85 }),
  food(["wholewheat pasta", "whole wheat pasta", "wholemeal pasta", "vollkornnudel"], "wholegrain", [348, 14, 66, 3.2, 2.5, 0.4, 9, 0.02]),
  food(["pasta", "spaghetti", "penne", "fusilli", "rigatoni", "linguine", "tagliatelle", "fettuccine", "macaroni", "orzo", "farfalle", "conchiglie", "lasagne sheet", "lasagna sheet", "lasagne", "lasagna", "nudel", "nudeln"], "grain", [371, 13, 75, 2.7, 1.5, 0.3, 3.2, 0.01]),
  food(["fresh pasta", "tortellini", "ravioli"], "grain", [270, 11, 46, 2, 4.5, 1.8, 2, 0.6]),
  food(["noodle", "egg noodle", "rice noodle", "udon", "ramen", "soba", "glass noodle"], "grain", [350, 10, 73, 2, 2, 0.4, 2.5, 0.3]),
  food(["couscous"], "grain", [376, 13, 77, 0.5, 0.6, 0.1, 5, 0.03], { density: 0.75 }),
  food(["bulgur", "bulgur wheat", "freekeh"], "wholegrain", [342, 12, 76, 0.4, 1.3, 0.2, 12, 0.04], { density: 0.75 }),
  food(["quinoa"], "wholegrain", [368, 14, 64, 0, 6.1, 0.7, 7, 0.01], { density: 0.8 }),
  food(["pearl barley", "barley", "farro", "spelt", "dinkel", "graupen"], "wholegrain", [352, 9.9, 78, 0.8, 1.2, 0.2, 15, 0.02], { density: 0.8 }),
  food(["oat", "rolled oat", "porridge oat", "oatmeal", "haferflocken"], "wholegrain", [389, 17, 66, 1, 6.9, 1.2, 10, 0.01], { density: 0.4 }),
  food(["granola", "muesli", "musli"], "wholegrain", [450, 10, 64, 24, 17, 4, 7, 0.1], { density: 0.45 }),
  food(["polenta", "cornmeal"], "grain", [370, 8, 79, 0.6, 1.8, 0.3, 4, 0], { density: 0.7 }),
  food(["flour", "plain flour", "all purpose flour", "self raising flour", "bread flour", "mehl"], "grain", [364, 10, 76, 0.3, 1, 0.2, 2.7, 0], { density: 0.53 }),
  food(["wholemeal flour", "whole wheat flour", "rye flour", "vollkornmehl"], "wholegrain", [340, 13, 72, 0.4, 2.5, 0.4, 11, 0], { density: 0.53 }),
  food(["cornflour", "cornstarch", "starch"], "grain", [381, 0.3, 91, 0, 0.1, 0, 0.9, 0.02], { density: 0.6 }),
  food(["bread", "white bread", "baguette", "ciabatta", "sourdough", "bread roll", "roll", "brot", "brotchen"], "grain", [265, 9, 49, 5, 3.2, 0.7, 2.7, 1.2], { each: 40 }),
  food(["wholemeal bread", "wholegrain bread", "rye bread", "brown bread", "seeded bread", "vollkornbrot"], "wholegrain", [247, 13, 41, 6, 3.4, 0.7, 7, 1.1], { each: 40 }),
  food(["tortilla", "wrap", "flatbread", "pitta", "pita", "naan", "chapati"], "grain", [310, 8.5, 52, 2.5, 7.5, 2.5, 3, 1.2], { each: 60 }),
  food(["breadcrumb", "panko", "semmelbrosel"], "grain", [395, 13, 72, 6, 5.3, 1.2, 4.5, 1.8], { density: 0.45 }),
  food(["puff pastry", "shortcrust pastry", "pastry", "filo", "phyllo", "blatterteig"], "grain", [550, 7, 45, 1, 38, 18, 1.5, 0.9]),
  food(["pizza dough", "dough"], "grain", [250, 7, 48, 2, 3, 0.5, 2, 1.2]),

  // ---- Nuts and seeds ----
  food(["almond", "ground almond", "flaked almond", "mandel"], "nuts-seeds", [579, 21, 22, 4.4, 50, 3.8, 12, 0], { density: 0.5 }),
  food(["walnut", "walnuss"], "nuts-seeds", [654, 15, 14, 2.6, 65, 6.1, 6.7, 0], { density: 0.45 }),
  food(["cashew"], "nuts-seeds", [553, 18, 30, 5.9, 44, 7.8, 3.3, 0.03], { density: 0.55 }),
  food(["peanut", "erdnuss"], "nuts-seeds", [567, 26, 16, 4.7, 49, 6.3, 8.5, 0.05], { density: 0.6 }),
  food(["peanut butter", "almond butter", "nut butter"], "nuts-seeds", [588, 25, 20, 9, 50, 10, 6, 1.1], { density: 1.1 }),
  food(["hazelnut", "haselnuss"], "nuts-seeds", [628, 15, 17, 4.3, 61, 4.5, 9.7, 0], { density: 0.5 }),
  food(["pistachio", "pecan", "pine nut", "macadamia", "brazil nut", "mixed nut", "nut"], "nuts-seeds", [600, 16, 18, 5, 55, 5.5, 8, 0], { density: 0.5 }),
  food(["sesame", "sesame seed", "tahini", "sesam"], "nuts-seeds", [595, 18, 23, 0.5, 52, 7.3, 9.3, 0.1], { density: 0.6 }),
  food(["chia", "chia seed", "flaxseed", "linseed", "leinsamen"], "nuts-seeds", [500, 18, 35, 1, 36, 3.5, 30, 0.05], { density: 0.6 }),
  food(["sunflower seed", "pumpkin seed", "pepita", "seed", "mixed seed"], "nuts-seeds", [575, 25, 15, 1.5, 49, 6.5, 7, 0.02], { density: 0.55 }),

  // ---- Plant protein ----
  food(["tofu", "firm tofu", "silken tofu"], "plant-protein", [144, 17, 2.8, 0.6, 8.7, 1.3, 2.3, 0.03], { each: 280 }),
  food(["tempeh"], "plant-protein", [192, 20, 7.6, 0, 11, 2.5, 5, 0.02]),
  food(["seitan"], "plant-protein", [370, 75, 14, 0, 1.9, 0.3, 0.6, 0.07]),
  food(["quorn", "mycoprotein", "veggie mince", "plant based mince", "vegan mince", "veggie burger", "bean burger", "vegan burger", "falafel"], "plant-protein", [105, 14, 4.5, 0.6, 2.6, 0.6, 5.5, 0.3]),

  // ---- Dairy ----
  food(["milk", "whole milk", "semi skimmed milk", "skimmed milk", "milch"], "dairy", [55, 3.4, 4.8, 4.8, 2.5, 1.6, 0, 0.1], { density: 1.03 }),
  food(["oat milk", "soy milk", "almond milk", "plant milk", "hafermilch"], "dairy", [45, 1.5, 6, 3.5, 1.5, 0.2, 0.8, 0.1], { density: 1.03 }),
  food(["coconut milk", "coconut cream", "kokosmilch"], "fat-oil", [197, 2, 3, 2, 21, 18, 0, 0.04], { each: 400, density: 1 }),
  food(["butter", "unsalted butter", "salted butter"], "fat-oil", [717, 0.9, 0.1, 0.1, 81, 51, 0, 0.6], { density: 0.96, each: 250 }),
  food(["ghee", "clarified butter", "butterschmalz"], "fat-oil", [880, 0.3, 0, 0, 99, 62, 0, 0], { density: 0.9 }),
  food(["double cream", "heavy cream", "whipping cream", "cream", "single cream", "sahne"], "dairy", [340, 2, 3, 3, 35, 22, 0, 0.07], { density: 1 }),
  food(["sour cream", "creme fraiche", "schmand", "smetana"], "dairy", [200, 2.4, 4, 3, 19, 12, 0, 0.1], { density: 1 }),
  food(["yogurt", "yoghurt", "greek yogurt", "natural yogurt", "plain yogurt", "skyr", "quark", "joghurt"], "dairy", [80, 6, 4.5, 4.5, 4.5, 3, 0, 0.1], { density: 1.05 }),
  food(["cheddar", "cheese", "gruyere", "emmental", "gouda", "comte", "manchego", "kase"], "dairy", [404, 25, 1.3, 0.5, 33, 19, 0, 1.6], { density: 0.4 }),
  food(["parmesan", "parmigiano", "pecorino", "grana padano"], "dairy", [420, 35, 3.2, 0.8, 29, 17, 0, 1.6], { density: 0.4 }),
  food(["mozzarella", "burrata"], "dairy", [280, 22, 2.2, 1, 20, 13, 0, 0.6], { each: 125 }),
  food(["feta", "halloumi", "goat cheese", "goats cheese"], "dairy", [290, 17, 2, 1, 23, 15, 0, 2.7], { each: 200 }),
  food(["ricotta", "cottage cheese"], "dairy", [150, 11, 3.5, 0.3, 10, 6.5, 0, 0.2]),
  food(["mascarpone", "cream cheese", "frischkase"], "dairy", [370, 5, 4, 3.5, 37, 24, 0, 0.6]),
  food(["paneer"], "dairy", [320, 21, 3.5, 2, 25, 16, 0, 0.05]),
  food(["ice cream"], "sweet", [207, 3.5, 24, 21, 11, 7, 0.7, 0.2], { density: 0.55 }),

  // ---- Eggs ----
  food(["egg", "eggs", "egg yolk", "egg white", "free range egg", "ei", "eier"], "egg", [143, 13, 0.7, 0.4, 9.5, 3.1, 0, 0.35], { each: 55 }),

  // ---- Fish ----
  food(["salmon", "salmon fillet", "smoked salmon", "lachs"], "fish", [208, 20, 0, 0, 13, 3.1, 0, 0.15], { each: 130 }),
  food(["tuna", "tinned tuna", "tuna steak", "thunfisch"], "fish", [116, 26, 0, 0, 1, 0.3, 0, 0.8], { each: 145 }),
  food(["cod", "haddock", "pollock", "hake", "white fish", "sea bass", "bream", "tilapia", "plaice", "sole", "halibut", "fish fillet", "fish", "kabeljau"], "fish", [82, 18, 0, 0, 0.7, 0.1, 0, 0.2], { each: 140 }),
  food(["mackerel", "sardine", "herring", "trout", "anchovy", "makrele", "forelle"], "fish", [205, 19, 0, 0, 14, 3.3, 0, 0.3], { each: 120 }),
  food(["prawn", "shrimp", "king prawn", "garnele"], "fish", [85, 20, 0.2, 0, 0.5, 0.1, 0, 0.6], { each: 15 }),
  food(["mussel", "clam", "scallop", "squid", "calamari", "crab", "lobster", "octopus", "seafood"], "fish", [86, 15, 3.7, 0, 1.5, 0.3, 0, 0.7]),
  food(["fish finger", "fish stick", "fish cake", "breaded fish"], "fish", [220, 13, 18, 1.5, 10, 1, 1, 0.8], { each: 28 }),

  // ---- Poultry ----
  food(["chicken breast", "chicken", "chicken fillet", "chicken mince", "hahnchenbrust", "hahnchen", "huhn"], "poultry", [120, 23, 0, 0, 2.6, 0.6, 0, 0.15], { each: 170 }),
  food(["chicken thigh", "chicken leg", "chicken drumstick", "chicken wing", "whole chicken"], "poultry", [177, 18, 0, 0, 11, 3, 0, 0.2], { each: 120 }),
  food(["turkey", "turkey breast", "turkey mince", "pute"], "poultry", [114, 24, 0, 0, 1.5, 0.4, 0, 0.15], { each: 150 }),
  food(["duck", "duck breast", "ente"], "poultry", [200, 19, 0, 0, 13, 4, 0, 0.2], { each: 200 }),

  // ---- Red meat ----
  food(["beef mince", "minced beef", "ground beef", "mince", "hackfleisch", "rinderhack", "hack"], "red-meat", [250, 17, 0, 0, 20, 8, 0, 0.17]),
  food(["beef", "steak", "sirloin", "rump steak", "braising steak", "stewing beef", "brisket", "beef chuck", "oxtail", "burger", "hamburger", "cheeseburger", "meatball", "frikadelle", "rindfleisch"], "red-meat", [190, 21, 0, 0, 12, 4.8, 0, 0.15], { each: 220 }),
  food(["lamb", "lamb mince", "lamb shoulder", "lamb leg", "lamb chop", "lammfleisch"], "red-meat", [282, 17, 0, 0, 23, 10, 0, 0.18], { each: 110 }),
  food(["pork", "pork loin", "pork chop", "pork shoulder", "pork belly", "pork mince", "pork tenderloin", "schweinefleisch"], "red-meat", [240, 18, 0, 0, 18, 6.5, 0, 0.15], { each: 180 }),
  food(["venison", "veal", "goat", "kalb"], "red-meat", [140, 22, 0, 0, 5, 2, 0, 0.18]),

  // ---- Processed meat ----
  food(["bacon", "streaky bacon", "back bacon", "lardon", "pancetta", "speck"], "processed-meat", [417, 13, 1.4, 0, 40, 14, 0, 3], { each: 25 }),
  food(["ham", "prosciutto", "parma ham", "serrano", "schinken"], "processed-meat", [145, 21, 1.5, 1, 6, 2, 0, 2.6], { each: 15 }),
  food(["sausage", "chipolata", "bratwurst", "frankfurter", "hot dog", "wurst", "wurstchen"], "processed-meat", [301, 12, 4, 1, 27, 10, 0.5, 1.8], { each: 65 }),
  food(["chorizo", "salami", "pepperoni", "nduja"], "processed-meat", [455, 24, 2, 1, 38, 14, 0, 3.8]),

  // ---- Fats and oils ----
  food(["olive oil", "extra virgin olive oil", "olivenol"], "fat-oil", [884, 0, 0, 0, 100, 14, 0, 0], { density: 0.91 }),
  food(["oil", "vegetable oil", "sunflower oil", "rapeseed oil", "canola oil", "groundnut oil", "neutral oil", "cooking oil", "ol"], "fat-oil", [884, 0, 0, 0, 100, 8, 0, 0], { density: 0.92 }),
  food(["sesame oil"], "fat-oil", [884, 0, 0, 0, 100, 14, 0, 0], { density: 0.92 }),
  food(["coconut oil"], "fat-oil", [892, 0, 0, 0, 99, 82, 0, 0], { density: 0.92 }),
  food(["mayonnaise", "mayo", "aioli"], "sauce", [680, 1, 0.6, 0.6, 75, 6, 0, 1.6], { density: 0.95 }),

  // ---- Sweet things ----
  food(["sugar", "caster sugar", "granulated sugar", "brown sugar", "icing sugar", "demerara", "zucker"], "sweet", [387, 0, 100, 100, 0, 0, 0, 0], { density: 0.85 }),
  food(["honey", "maple syrup", "golden syrup", "agave", "syrup", "honig"], "sweet", [304, 0.3, 82, 82, 0, 0, 0, 0], { density: 1.4 }),
  food(["chocolate", "dark chocolate", "milk chocolate", "chocolate chip", "schokolade"], "sweet", [546, 4.9, 61, 48, 31, 19, 7, 0.06]),
  food(["cocoa", "cocoa powder", "kakao"], "sweet", [228, 20, 58, 1.8, 14, 8, 33, 0.05], { density: 0.4 }),
  food(["jam", "marmalade", "konfiture"], "sweet", [250, 0.4, 62, 49, 0.1, 0, 1, 0.05], { density: 1.3 }),
  food(["biscuit", "cookie", "digestive", "keks"], "sweet", [480, 6, 65, 25, 21, 10, 3, 0.8], { each: 15 }),
  food(["cake", "sponge", "brownie", "muffin", "kuchen"], "sweet", [400, 5, 55, 35, 18, 8, 1.5, 0.6]),
  food(["condensed milk", "dulce de leche", "caramel"], "sweet", [321, 7.9, 54, 54, 8.7, 5.5, 0, 0.3], { density: 1.3 }),
  food(["custard"], "sweet", [120, 3, 17, 12, 4, 2.5, 0, 0.15], { density: 1.05 }),
  food(["marshmallow", "sweets", "candy", "gummy"], "sweet", [330, 2, 80, 60, 0.2, 0, 0, 0.1]),

  // ---- Alcohol ----
  food(["red wine", "white wine", "wine", "rose wine", "wein", "rotwein", "weisswein"], "alcohol", [85, 0.1, 2.6, 0.6, 0, 0, 0, 0.01], { density: 0.99 }),
  food(["beer", "ale", "stout", "lager", "bier"], "alcohol", [43, 0.5, 3.6, 0, 0, 0, 0, 0.01], { density: 1 }),
  food(["sherry", "port", "marsala", "mirin", "sake", "vermouth"], "alcohol", [140, 0.2, 12, 8, 0, 0, 0, 0.01], { density: 1 }),
  food(["rum", "brandy", "whisky", "whiskey", "vodka", "gin", "cognac", "bourbon", "liqueur"], "alcohol", [231, 0, 0, 0, 0, 0, 0, 0], { density: 0.95 }),

  // ---- Sauces and condiments ----
  food(["soy sauce", "tamari", "shoyu", "sojasosse"], "sauce", [53, 8, 4.9, 0.4, 0.6, 0.1, 0.8, 14], { density: 1.15 }),
  food(["fish sauce"], "sauce", [35, 5, 3.6, 3.6, 0, 0, 0, 23], { density: 1.2 }),
  food(["oyster sauce", "hoisin", "hoisin sauce"], "sauce", [180, 2, 38, 28, 2, 0.3, 1, 6], { density: 1.2 }),
  food(["ketchup", "tomato ketchup", "bbq sauce", "barbecue sauce", "sweet chilli sauce"], "sauce", [112, 1.2, 26, 22, 0.1, 0, 0.3, 2.3], { density: 1.15 }),
  food(["mustard", "dijon mustard", "wholegrain mustard", "senf"], "sauce", [66, 4, 5.3, 2.9, 3.3, 0.2, 3.3, 2.8], { density: 1.05 }),
  food(["pesto", "green pesto", "basil pesto", "red pesto"], "sauce", [450, 5, 6, 3, 45, 6, 2, 2], { density: 1 }),
  food(["curry paste", "red curry paste", "green curry paste", "harissa", "miso", "gochujang", "chilli paste"], "sauce", [140, 4, 18, 8, 5, 0.5, 4, 8], { density: 1.1 }),
  food(["worcestershire sauce", "worcestershire", "hot sauce", "sriracha", "tabasco", "vinegar", "balsamic", "balsamic vinegar", "red wine vinegar", "rice vinegar", "cider vinegar", "essig"], "sauce", [40, 0.3, 8, 6, 0, 0, 0, 2], { density: 1.05 }),
  food(["stock", "broth", "chicken stock", "beef stock", "vegetable stock", "veg stock", "bouillon", "bruhe"], "sauce", [5, 0.5, 0.4, 0.2, 0.2, 0.1, 0, 0.8], { density: 1 }),
  food(["stock cube", "bouillon cube", "stock pot"], "sauce", [250, 10, 25, 5, 12, 6, 0, 50], { each: 10 }),
  food(["gravy", "gravy granule"], "sauce", [40, 1, 5, 1, 1.5, 0.5, 0, 1], { density: 1 }),
  food(["tomato sauce", "pasta sauce", "marinara"], "sauce", [50, 1.5, 8, 6, 1.5, 0.2, 1.5, 0.9], { density: 1.05 }),

  // ---- Herbs and spices ----
  food(["salt", "salt and pepper", "sea salt", "table salt", "kosher salt", "flaky salt", "salz"], "other", [0, 0, 0, 0, 0, 0, 0, 100], { density: 1.2 }),
  food(["black pepper", "ground pepper", "peppercorn", "white pepper", "pfeffer"], "herb-spice", [251, 10, 64, 0.6, 3.3, 1.4, 25, 0.05], { density: 0.5 }),
  food(["basil", "parsley", "coriander", "cilantro", "mint", "dill", "chive", "tarragon", "fresh herb", "basilikum", "petersilie", "koriander", "schnittlauch"], "herb-spice", [30, 3, 5, 0.5, 0.7, 0, 3, 0.05], { each: 30, density: 0.15 }),
  food(["thyme", "rosemary", "oregano", "sage", "bay leaf", "marjoram", "herbes de provence", "mixed herb", "italian seasoning", "thymian", "rosmarin", "lorbeerblatt"], "herb-spice", [270, 9, 60, 3, 6, 2, 37, 0.1], { each: 1, density: 0.35 }),
  food(["cumin", "coriander seed", "ground coriander", "paprika", "smoked paprika", "turmeric", "garam masala", "curry powder", "chilli powder", "chilli flake", "cayenne", "cinnamon", "nutmeg", "cardamom", "star anise", "allspice", "five spice", "fennel seed", "mustard seed", "ras el hanout", "za atar", "sumac", "kreuzkummel", "zimt", "kurkuma"], "herb-spice", [330, 12, 55, 3, 12, 1.5, 30, 0.1], { each: 1, density: 0.5 }),
  food(["vanilla", "vanilla extract", "vanilla pod"], "herb-spice", [288, 0.1, 13, 13, 0.1, 0, 0, 0.02], { each: 2, density: 0.9 }),
  food(["baking powder", "baking soda", "bicarbonate of soda", "yeast", "dried yeast", "backpulver", "hefe"], "other", [100, 5, 25, 0, 1, 0, 2, 25], { each: 7, density: 0.9 }),
  food(["water", "ice", "boiling water", "cold water", "wasser"], "other", [0, 0, 0, 0, 0, 0, 0, 0], { density: 1 }),
  food(["gelatine", "gelatin", "agar"], "other", [335, 86, 0, 0, 0, 0, 0, 0.5], { each: 2 }),
];
