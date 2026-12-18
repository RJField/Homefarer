"""
Builds src/nutrition-data.ts: the food table behind recipe nutrition estimates.

Source: USDA National Nutrient Database for Standard Reference, Legacy
Release (SR28, the data FoodData Central serves as "SR Legacy"). It is a work
of the US government and in the public domain. Every food below names the SR
food it uses, by its exact description; the table keeps the NDB number, so
any value can be checked at https://fdc.nal.usda.gov.

A few everyday foods aren't in SR28 (halloumi, mascarpone, oat milk, curry
paste and the like). Those carry typical values from the nutrition labels of
common products, rounded, and say so with `source: "label"`.

What it takes from SR28, per 100 g: energy (208), protein (203), carbohydrate
(205), total sugars (269), fat (204), saturated fat (606), fibre (291) and
sodium (307, as salt: sodium x 2.5). Grams per millilitre come from the
food's cup, tablespoon or teaspoon weight, and grams per piece from the
household measure named in the list ("medium", "clove", "fillet").

Usage: download SR28 (sr28asc.zip, the ASCII files) and unzip it into a
folder, then run
  python3 scripts/build-food-table.py <sr28 folder> src/nutrition-data.ts
"""
import json
import sys

# ---- The foods ----------------------------------------------------------------------------
#
# (names, group, sr, each)
#   names: "shown name|other names|German names". Matching is on whole words,
#     singular or plural, longest name first, so "olive oil" beats "oil".
#   sr: the SR28 description, exactly; or a dict for a label food:
#     {"label": [kcal, protein, carbs, sugar, fat, satFat, fibre, salt], "density": g/ml}.
#   each: grams in one piece, as a number, or a word to find in SR28's household
#     measures ("medium", "clove"), or None.

F = []
def food(names, group, sr, each=None, density=None):
    F.append((names, group, sr, each, density))

V = "veg"
# ---- Vegetables ----
food("onion|red onion|white onion|yellow onion|brown onion|zwiebel|zwiebeln", V, "Onions, raw", "medium")
food("shallot|schalotte|schalotten", V, "Shallots, raw", 25)
food("spring onion|scallion|green onion|salad onion|fruhlingszwiebel|fruhlingszwiebeln", V, "Onions, spring or scallions (includes tops and bulb), raw", "medium")
food("leek|lauch", V, "Leeks, (bulb and lower leaf-portion), raw", "leek")
food("garlic|garlic clove|knoblauch|knoblauchzehe", V, "Garlic, raw", "clove")
food("carrot|karotte|karotten|mohre|mohren", V, "Carrots, raw", "medium")
food("celery|celery stalk|celery stick|stangensellerie", V, "Celery, raw", "stalk, medium")
food("celeriac|knollensellerie|sellerie", V, "Celeriac, raw", 500)
food("tomato|cherry tomato|plum tomato|vine tomato|tomate|tomaten", V, "Tomatoes, red, ripe, raw, year round average", "medium whole")
food("chopped tomato|tinned tomato|canned tomato|crushed tomato|diced tomato|whole peeled tomato|plum tomato in juice|dosentomate|dosentomaten|gehackte tomate", V, "Tomatoes, red, ripe, canned, packed in tomato juice", 400)
food("passata|tomato puree|tomato passata", V, "Tomato products, canned, puree, without salt added", None)
food("tomato paste|tomato concentrate|tomatenmark", V, "Tomato products, canned, paste, without salt added", None)
food("sun dried tomato|sundried tomato", V, "Tomatoes, sun-dried, packed in oil, drained", "piece")
food("bell pepper|red pepper|yellow pepper|orange pepper|sweet pepper|capsicum|rote paprika|gelbe paprika|paprikaschote", V, "Peppers, sweet, red, raw", "medium")
food("green pepper|green bell pepper", V, "Peppers, sweet, green, raw", "medium")
food("chilli|chili|chile|red chilli|fresh chilli|bird eye chilli|chilischote", V, "Peppers, hot chili, red, raw", "pepper")
food("green chilli|green chili", V, "Peppers, hot chili, green, raw", "pepper")
food("jalapeno", V, "Peppers, jalapeno, raw", "pepper")
food("courgette|zucchini|zucchino", V, "Squash, summer, zucchini, includes skin, raw", "medium")
food("aubergine|eggplant|melanzani", V, "Eggplant, raw", "eggplant")
food("mushroom|button mushroom|chestnut mushroom|white mushroom|champignon|champignons|pilz|pilze", V, "Mushrooms, white, raw", "medium")
food("shiitake|shiitake mushroom", V, "Mushrooms, shiitake, raw", "piece")
food("portobello|portobello mushroom|portabella", V, "Mushrooms, portabella, raw", "piece")
food("spinach|baby spinach|spinat", V, "Spinach, raw", 30)
food("frozen spinach", V, "Spinach, frozen, chopped or leaf, unprepared", None)
food("kale|cavolo nero|curly kale|grunkohl", V, "Kale, raw", 200)
food("broccoli|tenderstem|tenderstem broccoli|brokkoli", V, "Broccoli, raw", "stalk")
food("cauliflower|blumenkohl", V, "Cauliflower, raw", "head medium")
food("cabbage|white cabbage|green cabbage|pointed cabbage|weisskohl|kohl", V, "Cabbage, raw", "head, medium")
food("red cabbage|rotkohl|blaukraut", V, "Cabbage, red, raw", "head, medium")
food("savoy cabbage|wirsing", V, "Cabbage, savoy, raw", 900)
food("sauerkraut", V, "Sauerkraut, canned, solids and liquids", None)
food("brussels sprout|sprout|rosenkohl", V, "Brussels sprouts, raw", "sprout")
food("pak choi|bok choy|pak choy", V, "Cabbage, chinese (pak-choi), raw", "head")
food("lettuce|romaine|cos lettuce|little gem|salad leaves|mixed leaves|mixed salad|salat|kopfsalat", V, "Lettuce, cos or romaine, raw", 150)
food("iceberg|iceberg lettuce", V, "Lettuce, iceberg (includes crisphead types), raw", "head, medium")
food("rocket|arugula|rucola", V, "Arugula, raw", 70)
food("cucumber|gurke|salatgurke", V, "Cucumber, with peel, raw", "cucumber")
food("green bean|french bean|fine bean|runner bean|string bean|haricot vert|grune bohne|grune bohnen|brechbohne", V, "Beans, snap, green, raw", None)
food("pea|garden pea|frozen pea|petit pois|erbse|erbsen", V, "Peas, green, frozen, unprepared", None)
food("sugar snap|sugar snap pea|mangetout|snow pea|zuckerschote", V, "Peas, edible-podded, raw", None)
food("sweetcorn|corn|corn kernel|mais", V, "Corn, sweet, yellow, canned, whole kernel, drained solids", 200)
food("corn on the cob|corn cob|maiskolben", V, "Corn, sweet, yellow, raw", "ear, medium")
food("asparagus|spargel", V, "Asparagus, raw", "spear, medium")
food("beetroot|beet|rote bete|rote beete", V, "Beets, raw", "beet")
food("butternut squash|squash|butternut|kurbis", V, "Squash, winter, butternut, raw", 1000)
food("pumpkin|hokkaido", V, "Pumpkin, raw", 1500)
food("sweet potato|susskartoffel", V, "Sweet potato, raw, unprepared", "sweetpotato")
food("parsnip|pastinake", V, "Parsnips, raw", 170)
food("radish|radieschen|rettich", V, "Radishes, raw", "medium")
food("fennel|fennel bulb|fenchel", V, "Fennel, bulb, raw", "bulb")
food("artichoke|artichoke heart|artischocke", V, "Artichokes, (globe or french), raw", "artichoke, medium")
food("olive|black olive|kalamata olive", V, "Olives, ripe, canned (small-extra large)", "large")
food("green olive", V, "Olives, pickled, canned or bottled, green", "olive")
food("caper|kaper|kapern", V, "Capers, canned", None)
food("gherkin|pickle|dill pickle|cornichon|gewurzgurke", V, "Pickles, cucumber, dill or kosher dill", 35)
food("okra", V, "Okra, raw", None)
food("turnip|swede|rutabaga|steckrube", V, "Turnips, raw", "medium")
food("watercress|cress|kresse", V, "Watercress, raw", None)
food("bean sprout|beansprout|mung bean sprout|sojasprossen", V, "Mung beans, mature seeds, sprouted, raw", None)
food("mixed vegetable|frozen vegetable|stir fry vegetable", V, "Vegetables, mixed, frozen, unprepared", None)
food("seaweed|nori|kelp|wakame", V, "Seaweed, laver, raw", 3)

# ---- Potatoes ----
P = "potato"
food("potato|new potato|baby potato|floury potato|waxy potato|maris piper|baking potato|kartoffel|kartoffeln", P, "Potatoes, flesh and skin, raw", "medium")
food("chips|fries|oven chips|french fries|pommes|pommes frites", P, "Potatoes, french fried, all types, salt not added in processing, frozen, as purchased", None)
food("gnocchi", P, {"label": [133, 3.3, 29, 0.5, 0.3, 0.1, 1.6, 0.9]})

# ---- Fruit ----
R = "fruit"
food("avocado", R, "Avocados, raw, all commercial varieties", "avocado")
food("apple|apfel", R, "Apples, raw, with skin", "medium")
food("pear|birne", R, "Pears, raw", "medium")
food("banana|banane", R, "Bananas, raw", "medium")
food("lemon|zitrone", R, "Lemons, raw, without peel", "fruit")
food("lemon juice|zitronensaft", R, "Lemon juice, raw", "lemon yields")
food("lemon zest|lemon peel|zitronenschale", R, "Lemon peel, raw", "tsp")
food("lime|limette", R, "Limes, raw", "fruit")
food("lime juice|limettensaft", R, "Lime juice, raw", "lime yields")
food("orange|clementine|satsuma|mandarin|tangerine|blood orange", R, "Oranges, raw, all commercial varieties", "fruit")
food("orange juice|orangensaft", R, "Orange juice, raw", None)
food("orange zest", R, "Orange peel, raw", "tsp")
food("strawberry|erdbeere|erdbeeren", R, "Strawberries, raw", "medium")
food("raspberry|himbeere|himbeeren", R, "Raspberries, raw", None)
food("blueberry|heidelbeere|heidelbeeren|blaubeere|blaubeeren", R, "Blueberries, raw", None)
food("blackberry|brombeere|brombeeren", R, "Blackberries, raw", None)
food("berry|mixed berry|frozen berry|summer fruit|beeren", R, "Raspberries, raw", None)
food("cranberry|preiselbeere", R, "Cranberries, raw", None)
food("dried cranberry|craisin", R, "Cranberries, dried, sweetened", None)
food("grape|traube|trauben", R, "Grapes, red or green (European type, such as Thompson seedless), raw", "grape")
food("mango", R, "Mangos, raw", "fruit without refuse")
food("pineapple|ananas", R, "Pineapple, raw, all varieties", None)
food("peach|pfirsich", R, "Peaches, yellow, raw", "medium")
food("nectarine|nektarine", R, "Nectarines, raw", "medium")
food("apricot|aprikose|aprikosen", R, "Apricots, raw", "apricot")
food("cherry|kirsche|kirschen", R, "Cherries, sweet, raw", "cherry")
food("plum|pflaume|pflaumen|zwetschge", R, "Plums, raw", "fruit")
food("kiwi|kiwifruit", R, "Kiwifruit, green, raw", "fruit")
food("melon|cantaloupe|honeydew", R, "Melons, cantaloupe, raw", None)
food("watermelon|wassermelone", R, "Watermelon, raw", None)
food("grapefruit", R, "Grapefruit, raw, white, Florida", None)
food("rhubarb|rhabarber", R, "Rhubarb, raw", "stalk")
food("pomegranate|pomegranate seed|granatapfel", R, "Pomegranates, raw", "pomegranate")
food("papaya", R, "Papayas, raw", None)
food("raisin|sultana|currant|rosine|rosinen", R, "Raisins, seedless", None)
food("date|medjool date|dattel|datteln", R, "Dates, medjool", "date, pitted")
food("dried apricot|getrocknete aprikose", R, "Apricots, dried, sulfured, uncooked", "half")
food("dried fig|fig|feige|feigen", R, "Figs, dried, uncooked", "fig")
food("prune|dried plum|backpflaume", R, "Plums, dried (prunes), uncooked", "prune")

# ---- Pulses ----
L = "legume"
food("chickpea|garbanzo|garbanzo bean|kichererbse|kichererbsen", L, "Chickpeas (garbanzo beans, bengal gram), mature seeds, canned, drained solids", 240)
food("dried chickpea", L, "Chickpeas (garbanzo beans, bengal gram), mature seeds, raw", None)
food("lentil|green lentil|brown lentil|puy lentil|beluga lentil|cooked lentil|linse|linsen", L, "Lentils, mature seeds, cooked, boiled, without salt", 240)
food("red lentil|split red lentil|rote linsen|rote linse", L, "Lentils, pink or red, raw", None)
food("dried lentil|dry lentil|dal|dhal", L, "Lentils, raw", None)
food("kidney bean|red kidney bean|kidneybohne|kidneybohnen", L, "Beans, kidney, red, mature seeds, canned, drained solids", 240)
food("black bean|schwarze bohne|schwarze bohnen", L, "Beans, black, mature seeds, canned, low sodium", 240)
food("cannellini bean|white bean|haricot bean|navy bean|weisse bohne|weisse bohnen", L, "Beans, white, mature seeds, canned", 240)
food("butter bean|lima bean", L, "Lima beans, large, mature seeds, canned", 240)
food("pinto bean|borlotti bean|bean|mixed bean|bohne|bohnen", L, "Beans, pinto, mature seeds, canned, drained solids, rinsed in tap water", 240)
food("baked bean", L, "Beans, baked, canned, plain or vegetarian", 415)
food("edamame|soybean|soya bean", L, "Edamame, frozen, unprepared", None)
food("split pea|yellow split pea|schalerbse", L, "Peas, green, split, mature seeds, raw", None)
food("hummus|houmous", L, "Hummus, commercial", None)
food("falafel", L, "Falafel, home-prepared", "patty")

# ---- Grains ----
W = "wholegrain"
G = "grain"
food("brown rice|wholegrain rice|vollkornreis", W, "Rice, brown, long-grain, raw", None)
food("wild rice|wildreis", W, "Wild rice, raw", None)
food("rice|white rice|long grain rice|basmati|basmati rice|jasmine rice|reis|basmatireis", G, "Rice, white, long-grain, regular, raw, enriched", None)
food("risotto rice|arborio|arborio rice|carnaroli|paella rice|pudding rice|risottoreis|milchreis", G, "Rice, white, medium-grain, raw, unenriched", None)
food("sushi rice|sticky rice|glutinous rice|short grain rice", G, "Rice, white, glutinous, unenriched, uncooked", None)
food("pasta|spaghetti|penne|fusilli|rigatoni|linguine|tagliatelle|fettuccine|macaroni|orzo|farfalle|conchiglie|lasagne|lasagna|lasagne sheet|lasagna sheet|pappardelle|nudel|nudeln|spatzle", G, "Pasta, dry, unenriched", None)
food("wholewheat pasta|whole wheat pasta|wholemeal pasta|vollkornnudel|vollkornnudeln|vollkornpasta", W, "Pasta, whole-wheat, dry", None)
food("fresh pasta|fresh egg pasta|frische pasta", G, "Pasta, fresh-refrigerated, plain, as purchased", None)
food("tortellini|ravioli|filled pasta", G, "Tortellini, pasta with cheese filling, fresh-refrigerated, as purchased", None)
food("egg noodle|noodle|eiernudel", G, "Noodles, egg, dry, unenriched", None)
food("rice noodle|rice vermicelli|reisnudel|reisnudeln", G, "Rice noodles, dry", None)
food("soba|soba noodle|buckwheat noodle", W, "Noodles, japanese, soba, dry", None)
food("udon|udon noodle|ramen|ramen noodle|chow mein noodle", G, "Noodles, chinese, chow mein", None)
food("glass noodle|cellophane noodle|glasnudel|glasnudeln", G, "Noodles, chinese, cellophane or long rice (mung beans), dehydrated", None)
food("couscous", G, "Couscous, dry", None)
food("bulgur|bulgur wheat|bulghur", W, "Bulgur, dry", None)
food("quinoa", W, "Quinoa, uncooked", None)
food("pearl barley|barley|graupen", W, "Barley, pearled, raw", None)
food("spelt|farro|dinkel", W, "Spelt, uncooked", None)
food("millet|hirse", W, "Millet, raw", None)
food("buckwheat|buchweizen", W, "Buckwheat", None)
food("oat|rolled oat|porridge oat|oatmeal|jumbo oat|haferflocken", W, "Cereals, oats, regular and quick, not fortified, dry", None)
food("granola|muesli|musli", W, "Cereals ready-to-eat, granola, homemade", None)
food("polenta|cornmeal|maize meal|grits|maisgriess", G, "Cornmeal, degermed, enriched, yellow", None)
food("semolina|griess|hartweizengriess", G, "Semolina, enriched", None)
food("flour|plain flour|all purpose flour|self raising flour|bread flour|strong flour|00 flour|mehl|weizenmehl", G, "Wheat flour, white, all-purpose, enriched, bleached", None)
food("wholemeal flour|whole wheat flour|wholegrain flour|vollkornmehl", W, "Wheat flour, whole-grain", None)
food("rye flour|roggenmehl", W, "Rye flour, medium", None)
food("cornflour|cornstarch|corn starch|starch|starke|speisestarke|maisstarke", G, "Cornstarch", None)
food("bread|white bread|sandwich bread|toast|brot|toastbrot", G, "Bread, white, commercially prepared (includes soft bread crumbs)", "slice")
food("baguette|ciabatta|sourdough|french bread|bread roll|roll|brotchen|semmel", G, "Bread, french or vienna (includes sourdough)", "slice")
food("wholemeal bread|wholegrain bread|whole wheat bread|brown bread|seeded bread|vollkornbrot", W, "Bread, whole-wheat, commercially prepared", "slice")
food("rye bread|pumpernickel|roggenbrot", W, "Bread, rye", "slice")
food("tortilla|wrap|flour tortilla|flatbread|fajita wrap", G, "Tortillas, ready-to-bake or -fry, flour, refrigerated", "tortilla")
food("pitta|pita|pitta bread|pita bread", G, "Bread, pita, white, enriched", "pita, large")
food("naan|naan bread", G, "Bread, naan, plain, commercially prepared, refrigerated", "piece")
food("breadcrumb|panko|semmelbrosel|paniermehl", G, "Bread crumbs, dry, grated, plain", None)
food("puff pastry|blatterteig", G, "Puff pastry, frozen, ready-to-bake", 320)
food("shortcrust pastry|pastry|pie crust|murbeteig", G, "Pie crust, refrigerated, regular, unbaked", None)
food("filo|phyllo|filo pastry|yufka", G, "Phyllo dough", "sheet")
food("pizza dough|dough|pizzateig", G, {"label": [250, 7.5, 47, 2.5, 3.5, 0.6, 2.2, 1.2]})
food("cracker|crackers|saltine", G, "Crackers, saltines (includes oyster, soda, soup)", "cracker")
food("crouton", G, "Croutons, seasoned", None)
food("tortilla chip|nacho|corn chip", G, "Snacks, tortilla chips, plain, white corn, salted", None)

# ---- Nuts and seeds ----
N = "nuts-seeds"
food("almond|ground almond|flaked almond|almond flour|mandel|mandeln|gemahlene mandeln", N, "Nuts, almonds", "almond")
food("walnut|walnuss|walnusse", N, "Nuts, walnuts, english", "nut")
food("cashew|cashew nut|cashewkern|cashewkerne", N, "Nuts, cashew nuts, raw", None)
food("peanut|erdnuss|erdnusse", N, "Peanuts, all types, raw", None)
food("peanut butter|erdnussbutter", N, "Peanut butter, smooth style, without salt", None)
food("almond butter|nut butter|mandelmus", N, "Nuts, almond butter, plain, without salt added", None)
food("hazelnut|haselnuss|haselnusse", N, "Nuts, hazelnuts or filberts", None)
food("pistachio|pistazie|pistazien", N, "Nuts, pistachio nuts, raw", None)
food("pine nut|pinienkern|pinienkerne", N, "Nuts, pine nuts, dried", None)
food("pecan|pecan nut", N, "Nuts, pecans", None)
food("macadamia", N, "Nuts, macadamia nuts, raw", None)
food("brazil nut|paranuss", N, "Nuts, brazilnuts, dried, unblanched", None)
food("mixed nut|nut|nuss|nusse", N, "Nuts, mixed nuts, dry roasted, with peanuts, without salt added", None)
food("sesame|sesame seed|sesam", N, "Seeds, sesame seeds, whole, dried", None)
food("tahini|tahina|sesame paste", N, "Seeds, sesame butter, tahini, from roasted and toasted kernels (most common type)", None)
food("chia|chia seed|chiasamen", N, "Seeds, chia seeds, dried", None)
food("flaxseed|linseed|leinsamen", N, "Seeds, flaxseed", None)
food("sunflower seed|sonnenblumenkern|sonnenblumenkerne", N, "Seeds, sunflower seed kernels, dried", None)
food("pumpkin seed|pepita|kurbiskern|kurbiskerne|seed|mixed seed", N, "Seeds, pumpkin and squash seed kernels, dried", None)
food("coconut|desiccated coconut|coconut flake|kokosraspel", N, "Nuts, coconut meat, dried (desiccated), not sweetened", None)
food("chocolate hazelnut spread|nutella", "sweet", "Chocolate-flavored hazelnut spread", None)

# ---- Plant protein ----
T = "plant-protein"
food("tofu|firm tofu|extra firm tofu|smoked tofu|silken tofu|raucher tofu", T, "Tofu, raw, firm, prepared with calcium sulfate", 280)
food("tempeh", T, "Tempeh", None)
food("seitan", T, {"label": [140, 25, 6, 1, 2, 0.3, 1, 1.2]})
food("quorn|mycoprotein|veggie mince|plant based mince|vegan mince|soy mince|meat free mince", T, {"label": [105, 14.5, 4.5, 0.6, 2, 0.5, 6, 0.3]})
food("veggie burger|bean burger|vegan burger|soyburger", T, "Veggie burgers or soyburgers, unprepared", "pattie")

# ---- Dairy ----
D = "dairy"
food("milk|whole milk|full fat milk|vollmilch|milch", D, "Milk, whole, 3.25% milkfat, with added vitamin D", None)
food("semi skimmed milk|semi-skimmed milk|2% milk|low fat milk|fettarme milch", D, "Milk, reduced fat, fluid, 2% milkfat, with added vitamin A and vitamin D", None)
food("skimmed milk|skim milk|magermilch", D, "Milk, nonfat, fluid, with added vitamin A and vitamin D (fat free or skim)", None)
food("buttermilk|buttermilch", D, "Milk, buttermilk, fluid, whole", None)
food("evaporated milk|kondensmilch", D, "Milk, canned, evaporated, without added vitamin A and vitamin D", None)
food("milk powder|dried milk|milchpulver", D, "Milk, dry, nonfat, regular, with added vitamin A and vitamin D", None)
food("soy milk|soya milk|sojamilch", D, "Soymilk, original and vanilla, unfortified", None)
food("almond milk|mandelmilch", D, "Beverages, almond milk, unsweetened, shelf stable", None)
food("oat milk|oat drink|hafermilch|haferdrink", D, {"label": [46, 1, 6.7, 4, 1.5, 0.2, 0.8, 0.1], "density": 1.03})
food("double cream|heavy cream|whipping cream|cream|single cream|sahne|schlagsahne|sussrahm", D, "Cream, fluid, heavy whipping", None)
food("light cream|half and half|kochsahne", D, "Cream, fluid, light (coffee cream or table cream)", None)
food("sour cream|schmand|smetana|saure sahne", D, "Cream, sour, cultured", None)
food("creme fraiche", D, {"label": [292, 2.4, 2.6, 2.6, 30, 20, 0, 0.1], "density": 1.0})
food("yogurt|yoghurt|natural yogurt|plain yogurt|joghurt|naturjoghurt", D, "Yogurt, plain, whole milk, 8 grams protein per 8 ounce", None)
food("greek yogurt|greek yoghurt|greek style yogurt|griechischer joghurt", D, "Yogurt, Greek, plain, whole milk", None)
food("skyr|quark|magerquark", D, {"label": [67, 12, 4, 4, 0.2, 0.1, 0, 0.1], "density": 1.05})
food("kefir", D, "Kefir, lowfat, plain, LIFEWAY", None)
food("cheese|cheddar|kase|reibekase", D, "Cheese, cheddar", "slice")
food("parmesan|parmigiano|parmigiano reggiano|grana padano|parmesankase", D, "Cheese, parmesan, hard", None)
food("pecorino|pecorino romano", D, "Cheese, romano", None)
food("mozzarella|buffalo mozzarella|burrata", D, "Cheese, mozzarella, whole milk", 125)
food("feta|feta cheese|schafskase", D, "Cheese, feta", None)
food("halloumi", D, {"label": [321, 22, 1.6, 1.6, 25, 17, 0, 2.7], "density": None})
food("goat cheese|goats cheese|chevre|ziegenkase", D, "Cheese, goat, soft type", None)
food("ricotta", D, "Cheese, ricotta, whole milk", None)
food("cottage cheese|huttenkase", D, "Cheese, cottage, creamed, large or small curd", None)
food("cream cheese|soft cheese|frischkase", D, "Cheese, cream", None)
food("mascarpone", D, {"label": [435, 4.6, 3.5, 3.5, 44, 30, 0, 0.1], "density": None})
food("paneer", D, {"label": [321, 19, 3.6, 2.5, 26, 16, 0, 0.1], "density": None})
food("gruyere|comte|emmental|emmentaler|swiss cheese|bergkase", D, "Cheese, gruyere", None)
food("gouda|edam", D, "Cheese, gouda", None)
food("brie|camembert", D, "Cheese, brie", None)
food("blue cheese|gorgonzola|stilton|roquefort|blauschimmelkase", D, "Cheese, blue", None)
food("provolone|monterey jack|manchego", D, "Cheese, provolone", None)
food("ice cream|vanilla ice cream|eis|speiseeis", "sweet", "Ice creams, vanilla", None)

# ---- Eggs ----
food("egg|free range egg|large egg|medium egg|whole egg|ei|eier", "egg", "Egg, whole, raw, fresh", "large")
food("egg yolk|yolk|eigelb", "egg", "Egg, yolk, raw, fresh", "large")
food("egg white|eiweiss|eiklar", "egg", "Egg, white, raw, fresh", "large")

# ---- Fish and seafood ----
S = "fish"
food("salmon|salmon fillet|lachs|lachsfilet", S, "Fish, salmon, Atlantic, farmed, raw", 130)
food("smoked salmon|raucherlachs", S, "Fish, salmon, chinook, smoked", None)
food("tuna|tinned tuna|canned tuna|tuna chunk|thunfisch", S, "Fish, tuna, light, canned in water, drained solids", 112)
food("tuna steak|fresh tuna", S, "Fish, tuna, fresh, yellowfin, raw", 150)
food("cod|cod fillet|white fish|fish fillet|fish|kabeljau|dorsch|fisch|fischfilet", S, "Fish, cod, Atlantic, raw", 140)
food("haddock|schellfisch", S, "Fish, haddock, raw", 140)
food("pollock|pollack|coley|saithe|alaska seelachs|seelachs", S, "Fish, pollock, Atlantic, raw", 140)
food("hake|seehecht", S, "Fish, cod, Atlantic, raw", 140)
food("tilapia", S, "Fish, tilapia, raw", 120)
food("sea bass|bass|bream|sea bream|dorade|wolfsbarsch", S, "Fish, sea bass, mixed species, raw", 120)
food("halibut|heilbutt", S, "Fish, halibut, Atlantic and Pacific, raw", 150)
food("mackerel|makrele", S, "Fish, mackerel, Atlantic, raw", 120)
food("sardine|sardinen", S, "Fish, sardine, Atlantic, canned in oil, drained solids with bone", "sardine")
food("herring|hering", S, "Fish, herring, Atlantic, raw", 120)
food("trout|forelle", S, "Fish, trout, rainbow, farmed, raw", 120)
food("anchovy|anchovy fillet|sardelle|sardellen", S, "Fish, anchovy, european, canned in oil, drained solids", "anchovy")
food("prawn|shrimp|king prawn|tiger prawn|garnele|garnelen|krabben", S, "Crustaceans, shrimp, raw (not previously frozen)", 15)
food("crab|crab meat|krabbe", S, "Crustaceans, crab, blue, raw", None)
food("lobster|hummer", S, "Crustaceans, lobster, northern, raw", None)
food("mussel|miesmuschel|muscheln", S, "Mollusks, mussel, blue, raw", 20)
food("clam|vongole", S, "Mollusks, clam, mixed species, raw", 15)
food("scallop|jakobsmuschel", S, "Mollusks, scallop, mixed species, raw", 30)
food("squid|calamari|tintenfisch", S, "Mollusks, squid, mixed species, raw", None)
food("octopus|krake|oktopus", S, "Mollusks, octopus, common, raw", None)
food("fish finger|fish stick|fischstabchen", S, "Fish, fish sticks, frozen, prepared", "stick")

# ---- Poultry ----
C = "poultry"
food("chicken breast|chicken|chicken fillet|hahnchenbrust|hahnchen|huhn|hahnchenbrustfilet", C, "Chicken, broiler or fryers, breast, skinless, boneless, meat only, raw", 170)
food("chicken thigh|boneless chicken thigh|hahnchenschenkel", C, "Chicken, broilers or fryers, dark meat, thigh, meat only, raw", 110)
food("chicken drumstick|chicken leg|whole chicken|chicken with skin", C, "Chicken, broilers or fryers, meat and skin, raw", 120)
food("chicken wing|hahnchenflugel", C, "Chicken, broilers or fryers, wing, meat and skin, raw", 35)
food("chicken mince|ground chicken", C, "Chicken, ground, raw", None)
food("turkey|turkey breast|pute|putenbrust", C, "Turkey, breast, from whole bird, meat only, raw", 150)
food("turkey mince|ground turkey|putenhack", C, "Ground turkey, raw", None)
food("duck|duck breast|ente|entenbrust", C, "Duck, domesticated, meat only, raw", 200)

# ---- Red meat ----
M = "red-meat"
food("beef mince|minced beef|ground beef|mince|hackfleisch|rinderhack|hack|burger|hamburger|beef burger|meatball|frikadelle", M, "Beef, ground, 80% lean meat / 20% fat, raw", None)
food("lean beef mince|lean mince|5% mince", M, "Beef, ground, 95% lean meat / 5% fat, raw", None)
food("beef|steak|sirloin|rump steak|sirloin steak|ribeye|beef steak|rindfleisch|rindersteak", M, "Beef, top sirloin, steak, separable lean and fat, trimmed to 1/8\" fat, all grades, raw", 220)
food("stewing beef|braising steak|beef chuck|chuck steak|diced beef|gulasch|rindergulasch|beef shin", M, "Beef, chuck for stew, separable lean and fat, all grades, raw", None)
food("brisket|beef brisket", M, "Beef, brisket, flat half, separable lean and fat, trimmed to 1/8\" fat, select, raw", None)
food("lamb|lamb shoulder|lamb leg|leg of lamb|lammfleisch|lamm", M, "Lamb, domestic, leg, whole (shank and sirloin), separable lean and fat, trimmed to 1/4\" fat, choice, raw", None)
food("lamb mince|minced lamb|ground lamb|lammhack", M, "Lamb, ground, raw", None)
food("pork|pork loin|pork chop|schweinefleisch|kotelett", M, "Pork, fresh, loin, whole, separable lean and fat, raw", 180)
food("pork shoulder|pork neck|pulled pork|schweinenacken", M, "Pork, fresh, shoulder, whole, separable lean and fat, raw", None)
food("pork belly|schweinebauch", M, "Pork, fresh, belly, raw", None)
food("pork tenderloin|pork fillet|schweinefilet", M, "Pork, fresh, loin, tenderloin, separable lean and fat, raw", None)
food("pork mince|minced pork|ground pork|schweinehack|gemischtes hack", M, "Pork, fresh, ground, raw", None)
food("veal|veal mince|kalb|kalbfleisch", M, "Veal, ground, raw", None)
food("venison|deer|reh|hirsch", M, "Game meat, deer, raw", None)

# ---- Processed meat ----
X = "processed-meat"
food("bacon|streaky bacon|back bacon|lardon|pancetta|speck|bacon rasher", X, "Pork, cured, bacon, unprepared", "slice")
food("ham|cooked ham|prosciutto|parma ham|serrano ham|schinken|kochschinken", X, "Ham, sliced, regular (approximately 11% fat)", "slice")
food("sausage|pork sausage|chipolata|italian sausage|bratwurst|wurst|bratwurste", X, "Sausage, Italian, pork, raw", "link")
food("frankfurter|hot dog|wiener|wiener wurstchen|wurstchen", X, "Frankfurter, beef, unheated", "frankfurter")
food("chorizo|nduja", X, "Chorizo, pork and beef", None)
food("salami|pepperoni", X, "Salami, dry or hard, pork", "slice")

# ---- Fats and oils ----
O = "fat-oil"
food("olive oil|extra virgin olive oil|light olive oil|olivenol", O, "Oil, olive, salad or cooking", None)
food("oil|vegetable oil|sunflower oil|rapeseed oil|canola oil|neutral oil|cooking oil|groundnut oil|peanut oil|ol|rapsol|sonnenblumenol|pflanzenol", O, "Oil, canola", None)
food("sesame oil|toasted sesame oil|sesamol", O, "Oil, sesame, salad or cooking", None)
food("coconut oil|kokosol", O, "Oil, coconut", None)
food("butter|unsalted butter|salted butter", O, "Butter, without salt", "pat")
food("ghee|clarified butter|butterschmalz", O, "Butter oil, anhydrous", None)
food("lard|schmalz|dripping", O, "Lard", None)
food("margarine", O, "Margarine, regular, 80% fat, composite, stick, with salt", None)
food("coconut milk|coconut cream|kokosmilch", O, "Nuts, coconut milk, canned (liquid expressed from grated meat and water)", 400)
food("mayonnaise|mayo|aioli", "sauce", "Salad dressing, mayonnaise, regular", None)

# ---- Sweet things ----
Y = "sweet"
food("sugar|caster sugar|granulated sugar|white sugar|zucker", Y, "Sugars, granulated", None)
food("brown sugar|demerara|muscovado|light brown sugar|dark brown sugar|brauner zucker|rohrzucker", Y, "Sugars, brown", None)
food("icing sugar|powdered sugar|confectioner sugar|puderzucker", Y, "Sugars, powdered", None)
food("honey|honig", Y, "Honey", None)
food("maple syrup|ahornsirup", Y, "Syrups, maple", None)
food("golden syrup|syrup|corn syrup|zuckerrubensirup", Y, "Syrups, corn, light", None)
food("agave|agave syrup|agave nectar|agavendicksaft", Y, "Sweetener, syrup, agave", None)
food("molasses|treacle|black treacle|melasse", Y, "Molasses", None)
food("dark chocolate|chocolate|plain chocolate|bittersweet chocolate|zartbitterschokolade|schokolade", Y, "Chocolate, dark, 70-85% cacao solids", None)
food("milk chocolate|vollmilchschokolade", Y, "Candies, milk chocolate", None)
food("chocolate chip|semisweet chocolate|chocolate chunk", Y, "Candies, semisweet chocolate", None)
food("cocoa|cocoa powder|cacao powder|kakao|kakaopulver", Y, "Cocoa, dry powder, unsweetened", None)
food("jam|marmalade|preserve|konfiture|marmelade", Y, "Jams and preserves", None)
food("biscuit|cookie|digestive|keks|kekse", Y, "Cookies, chocolate chip, commercially prepared, soft-type", "cookie")
food("marshmallow", Y, "Candies, marshmallows", "regular")
food("condensed milk|sweetened condensed milk|gezuckerte kondensmilch", Y, "Milk, canned, condensed, sweetened", None)
food("custard|vanilla pudding|vanillepudding", Y, "Puddings, vanilla, ready-to-eat", None)

# ---- Alcohol ----
A = "alcohol"
food("red wine|wine|rotwein|wein", A, "Alcoholic beverage, wine, table, red", None)
food("white wine|dry white wine|weisswein", A, "Alcoholic beverage, wine, table, white", None)
food("cooking wine|shaoxing|shaoxing wine|rice wine", A, "Alcoholic beverage, wine, cooking", None)
food("sherry|port|marsala|madeira|dessert wine|vermouth", A, "Alcoholic beverage, wine, dessert, sweet", None)
food("mirin|sake", A, "Alcoholic beverage, rice (sake)", None)
food("beer|ale|stout|lager|bier", A, "Alcoholic beverage, beer, regular, all", None)
food("rum|brandy|whisky|whiskey|vodka|gin|cognac|bourbon|tequila|kirsch|liqueur|grand marnier|amaretto", A, "Alcoholic beverage, distilled, all (gin, rum, vodka, whiskey) 80 proof", None)

# ---- Sauces and condiments ----
Q = "sauce"
food("soy sauce|light soy sauce|dark soy sauce|tamari|shoyu|sojasosse|sojasauce", Q, "Soy sauce made from soy and wheat (shoyu)", None)
food("fish sauce|nam pla|fischsauce", Q, "Sauce, fish, ready-to-serve", None)
food("oyster sauce|austernsauce", Q, "Sauce, oyster, ready-to-serve", None)
food("hoisin|hoisin sauce", Q, "Sauce, hoisin, ready-to-serve", None)
food("teriyaki|teriyaki sauce", Q, "Sauce, teriyaki, ready-to-serve", None)
food("ketchup|tomato ketchup|catsup", Q, "Catsup", None)
food("bbq sauce|barbecue sauce", Q, "Sauce, barbecue", None)
food("sweet chilli sauce|sweet chili sauce|sweet and sour sauce", Q, "Sauce, sweet and sour, ready-to-serve", None)
food("sriracha|hot sauce|chilli sauce|chili sauce", Q, "Sauce, hot chile, sriracha", None)
food("tabasco", Q, "Sauce, ready-to-serve, pepper, TABASCO", None)
food("salsa", Q, "Sauce, salsa, ready-to-serve", None)
food("mustard|dijon|dijon mustard|wholegrain mustard|yellow mustard|senf", Q, "Mustard, prepared, yellow", None)
food("horseradish|meerrettich", Q, "Horseradish, prepared", None)
food("pesto|green pesto|basil pesto|red pesto", Q, "Sauce, pesto, ready-to-serve, refrigerated", None)
food("miso|miso paste|white miso", Q, "Miso", None)
food("curry paste|red curry paste|green curry paste|thai curry paste|currypaste", Q, {"label": [120, 2.5, 11, 6, 7, 0.8, 4, 9], "density": 1.1})
food("harissa|harissa paste", Q, {"label": [110, 2.5, 9, 6, 7, 1, 4, 4], "density": 1.1})
food("gochujang", Q, {"label": [210, 4, 46, 20, 1.5, 0.2, 2, 7], "density": 1.2})
food("tomato sauce|pasta sauce|marinara|tomatensauce", Q, "Sauce, pasta, spaghetti/marinara, ready-to-serve", None)
food("worcestershire|worcestershire sauce", Q, "Sauce, worcestershire", None)
food("vinegar|white vinegar|essig", Q, "Vinegar, distilled", None)
food("red wine vinegar|white wine vinegar|rotweinessig|weissweinessig", Q, "Vinegar, red wine", None)
food("cider vinegar|apple cider vinegar|apfelessig", Q, "Vinegar, cider", None)
food("balsamic|balsamic vinegar|balsamico", Q, "Vinegar, balsamic", None)
food("rice vinegar|reisessig", Q, "Vinegar, cider", None)
food("stock|broth|chicken stock|chicken broth|bone broth|bruhe|huhnerbruhe|fond", Q, "Soup, stock, chicken, home-prepared", None)
food("beef stock|beef broth|rinderbruhe", Q, "Soup, stock, beef, home-prepared", None)
food("vegetable stock|veg stock|vegetable broth|gemusebruhe", Q, {"label": [6, 0.2, 1, 0.4, 0.1, 0, 0.1, 0.8], "density": 1.0})
food("fish stock|fischfond", Q, "Soup, stock, fish, home-prepared", None)
food("stock cube|bouillon cube|stock powder|bouillon powder|bouillon|stock pot|bruhwurfel|gemusebruhe pulver", Q, "Soup, chicken broth or bouillon, dry", "cube")
food("gravy granule|gravy|sossenbinder", Q, "Gravy, brown, dry", None)

# ---- Herbs and spices ----
H = "herb-spice"
food("salt|sea salt|table salt|kosher salt|flaky salt|salt and pepper|salz|meersalz", "other", "Salt, table", None)
food("black pepper|pepper|ground pepper|peppercorn|white pepper|cracked black pepper|pfeffer", H, "Spices, pepper, black", None)
food("basil|fresh basil|basilikum", H, "Basil, fresh", 20)
food("parsley|flat leaf parsley|petersilie", H, "Parsley, fresh", 20)
food("coriander|cilantro|fresh coriander|koriander", H, "Coriander (cilantro) leaves, raw", 20)
food("mint|fresh mint|minze", H, "Spearmint, fresh", 10)
food("dill|dill weed", H, "Dill weed, fresh", 10)
food("chive|schnittlauch", H, "Chives, raw", 10)
food("thyme|fresh thyme|thymian", H, "Thyme, fresh", 2)
food("rosemary|rosmarin", H, "Rosemary, fresh", 2)
food("dried thyme", H, "Spices, thyme, dried", None)
food("dried rosemary", H, "Spices, rosemary, dried", None)
food("oregano|dried oregano|mixed herb|italian seasoning|herbes de provence", H, "Spices, oregano, dried", None)
food("dried basil", H, "Spices, basil, dried", None)
food("dried parsley", H, "Spices, parsley, dried", None)
food("bay leaf|bay leaves|lorbeerblatt|lorbeerblatter|lime leaf|lime leaves|kaffir lime leaf|kaffir lime leaves|makrut lime leaf|makrut lime leaves|curry leaf|curry leaves|kaffirlimettenblatter", H, "Spices, bay leaf", 0.2)
food("lemongrass|lemon grass|zitronengras", H, "Lemon grass (citronella), raw", 20)
food("saffron|safran", H, "Spices, saffron", 0.1)
food("star anise|anise|aniseed|sternanis|anis", H, "Spices, anise seed", 0.5)
food("poppy seed|mohn", N, "Spices, poppy seed", None)
food("fenugreek|bockshornklee", H, "Spices, fenugreek seed", None)
food("tamarind|tamarind paste|tamarinde", Q, "Tamarinds, raw", None)
food("sage|salbei", H, "Spices, sage, ground", None)
food("marjoram|majoran", H, "Spices, marjoram, dried", None)
food("tarragon|estragon", H, "Spices, tarragon, dried", None)
food("cumin|ground cumin|cumin seed|jeera|kreuzkummel", H, "Spices, cumin seed", None)
food("ground coriander|coriander seed", H, "Spices, coriander seed", None)
food("paprika|paprika powder|smoked paprika|sweet paprika|paprika edelsuss|paprikapulver", H, "Spices, paprika", None)
food("turmeric|kurkuma", H, "Spices, turmeric, ground", None)
food("curry powder|garam masala|currypulver", H, "Spices, curry powder", None)
food("chilli powder|chili powder|chilli flake|chili flake|red pepper flake", H, "Spices, chili powder", None)
food("cayenne|cayenne pepper", H, "Spices, pepper, red or cayenne", None)
food("cinnamon|ground cinnamon|cinnamon stick|zimt", H, "Spices, cinnamon, ground", None)
food("nutmeg|muskat|muskatnuss", H, "Spices, nutmeg, ground", None)
food("ground ginger|ingwerpulver", H, "Spices, ginger, ground", None)
food("ginger|fresh ginger|root ginger|ingwer", H, "Ginger root, raw", 15)
food("clove|ground clove|nelke|nelken", H, "Spices, cloves, ground", None)
food("cardamom|kardamom", H, "Spices, cardamom", None)
food("fennel seed|fenchelsamen", H, "Spices, fennel seed", None)
food("mustard seed|senfkorner", H, "Spices, mustard seed, ground", None)
food("allspice|piment", H, "Spices, allspice, ground", None)
food("garlic powder|garlic granule|knoblauchpulver", H, "Spices, garlic powder", None)
food("onion powder|zwiebelpulver", H, "Spices, onion powder", None)
food("vanilla|vanilla extract|vanilla essence|vanilla pod|vanilleextrakt", H, "Vanilla extract", None)
food("baking powder|backpulver", "other", "Leavening agents, baking powder, double-acting, sodium aluminum sulfate", None)
food("baking soda|bicarbonate of soda|bicarb|natron", "other", "Leavening agents, baking soda", None)
food("yeast|dried yeast|instant yeast|fresh yeast|hefe|trockenhefe", "other", "Leavening agents, yeast, baker's, active dry", 7)
food("water|cold water|warm water|boiling water|ice|ice cube|wasser", "other", "Beverages, water, tap, drinking", None)
food("gelatine|gelatin|gelatine leaf|agar", "other", "Gelatins, dry powder, unsweetened", "envelope")

# ---- Builder -------------------------------------------------------------------------------

NUTRIENTS = {"208": "kcal", "203": "protein", "205": "carbs", "269": "sugar", "204": "fat", "606": "satFat", "291": "fibre", "307": "sodium"}
ML = {"cup": 236.588, "tbsp": 14.787, "tsp": 4.929, "fl oz": 29.574}


def rows(folder, name):
    with open(f"{folder}/{name}", encoding="latin-1") as fh:
        for line in fh:
            yield [x.strip("~") for x in line.rstrip("\r\n").split("^")]


def main(folder, out):
    desc = {r[2]: r[0] for r in rows(folder, "FOOD_DES.txt")}
    names = {r[0]: r[2] for r in rows(folder, "FOOD_DES.txt")}
    wanted = {desc[f[2]] for f in F if isinstance(f[2], str) and f[2] in desc}
    values = {}
    for r in rows(folder, "NUT_DATA.txt"):
        if r[0] in wanted and r[1] in NUTRIENTS:
            values.setdefault(r[0], {})[NUTRIENTS[r[1]]] = float(r[2])
    weights = {}
    for r in rows(folder, "WEIGHT.txt"):
        if r[0] in wanted:
            weights.setdefault(r[0], []).append((float(r[2]), r[3], float(r[4])))

    problems = []
    out_rows = []
    for names_s, group, sr, each, density in F:
        entry = {"names": names_s.split("|"), "group": group}
        if isinstance(sr, dict):
            k = sr["label"]
            entry["per100g"] = dict(zip(["kcal", "protein", "carbs", "sugar", "fat", "satFat", "fibre", "salt"], k))
            entry["source"] = "label"
            if sr.get("density"):
                entry["density"] = sr["density"]
            if isinstance(each, (int, float)):
                entry["each"] = each
            out_rows.append(entry)
            continue
        ndb = desc.get(sr)
        if not ndb:
            problems.append(f"not in SR28: {sr}")
            continue
        v = values.get(ndb, {})
        for k in ["kcal", "protein", "carbs", "fat"]:
            if k not in v:
                problems.append(f"{sr}: no {k}")
        per = {
            "kcal": round(v.get("kcal", 0)),
            "protein": round(v.get("protein", 0), 1),
            "carbs": round(v.get("carbs", 0), 1),
            # Sugars are measured apart from carbohydrate, so a few dairy foods have more sugars than
            # carbohydrate (whole milk: 5.05 g in 4.8 g). Sugars can't be more than the carbs they're part of.
            "sugar": round(min(v.get("sugar", 0), v.get("carbs", 0)), 1),
            "fat": round(v.get("fat", 0), 1),
            "satFat": round(v.get("satFat", 0), 1),
            "fibre": round(v.get("fibre", 0), 1),
            "salt": round(v.get("sodium", 0) * 2.5 / 1000, 2),
        }
        entry.update({"per100g": per, "source": "sr28", "ndb": ndb})
        w = weights.get(ndb, [])
        # Grams per millilitre, from the largest volume measure SR28 gives.
        dens = None
        for amount, unit, grams in sorted(w, key=lambda x: -x[2]):
            u = unit.split(" ")[0].split(",")[0]
            key = "fl oz" if unit.startswith("fl oz") else u
            if key in ML and amount > 0:
                dens = round(grams / (amount * ML[key]), 3)
                break
        if density:
            dens = density
        if dens:
            entry["density"] = dens
        if isinstance(each, (int, float)):
            entry["each"] = each
        elif isinstance(each, str):
            hit = next((g / a for a, unit, g in w if each in unit and a > 0), None)
            if hit is None:
                problems.append(f"{sr}: no household measure with '{each}' (has {[u for _, u, _ in w]})")
            else:
                entry["each"] = round(hit, 1)
        out_rows.append(entry)

    if problems:
        print("\n".join(problems), file=sys.stderr)
        sys.exit(1)

    lines = []
    for e in out_rows:
        p = e["per100g"]
        row = [p[k] for k in ["kcal", "protein", "carbs", "sugar", "fat", "satFat", "fibre", "salt"]]
        extra = {}
        if "each" in e:
            extra["each"] = e["each"]
        if "density" in e:
            extra["density"] = e["density"]
        src = f'"{e["ndb"]}"' if e["source"] == "sr28" else '"label"'
        lines.append(f'  f({json.dumps(e["names"], ensure_ascii=False)}, "{e["group"]}", {src}, {json.dumps(row)}{", " + json.dumps(extra).replace(chr(34) + "each" + chr(34), "each").replace(chr(34) + "density" + chr(34), "density") if extra else ""}),')

    with open(out, "w", encoding="utf-8") as fh:
        fh.write(HEADER)
        fh.write("\n".join(lines))
        fh.write("\n];\n")
    print(f"{len(out_rows)} foods, {sum(1 for e in out_rows if e['source'] == 'sr28')} from SR28")


HEADER = '''// Made by scripts/build-food-table.py. Don't edit by hand: change the list there and run it again.

/**
 * The food table behind recipe nutrition estimates. Values are per 100 g of
 * the food as a recipe lists it (raw meat and veg, dry pasta and rice, tinned
 * beans drained), from the USDA National Nutrient Database for Standard
 * Reference, Legacy Release (SR28), which is in the public domain. Each food
 * keeps its NDB number, so any value can be looked up at
 * https://fdc.nal.usda.gov. The few foods SR28 doesn't have (halloumi, oat
 * milk, curry paste and the like) carry typical label values and are marked
 * "label".
 *
 * Each food also says how to turn a recipe amount into grams: the weight of
 * one piece ("2 onions", "3 cloves garlic") and, for spoons and cups, grams
 * per millilitre. Both come from SR28's household measures where it has them.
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
  /** The first name is the one shown ("chickpea"); the rest are other words for it, English and German. */
  names: string[];
  group: FoodGroup;
  /** The SR28 NDB number the values come from, or "label" for typical label values. */
  source: string;
  per100g: Nutrients;
  /** Grams in one piece, clove, can or bunch, for amounts without a weight. */
  each?: number;
  /** Grams per millilitre, for spoons and cups. 1 when missing. */
  density?: number;
}

type Row = [kcal: number, protein: number, carbs: number, sugar: number, fat: number, satFat: number, fibre: number, salt: number];

function f(names: string[], group: FoodGroup, source: string, n: Row, extra: { each?: number; density?: number } = {}): Food {
  const [kcal, protein, carbs, sugar, fat, satFat, fibre, salt] = n;
  return { names, group, source, per100g: { kcal, protein, carbs, sugar, fat, satFat, fibre, salt }, ...extra };
}

export const FOODS: Food[] = [
'''

if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
