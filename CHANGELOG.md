# Changelog

What changed in each release of Homefarer, newest first. Anything someone
running their own server needs to do is under **When you update**.

Releases are tagged `vX.Y.Z` and published as `ghcr.io/rjfield/homefarer:X.Y.Z`
(and `X.Y`). Images built from `main` between releases are `latest` and
`sha-<commit>`.

## Unreleased

### Chores

- **From a letter**, under New chore: with AI on, take a photo of a note from
  school, the dentist or the landlord, and it finds what needs doing. Things
  to do become chores, a day ahead of their deadline, and trips and
  appointments go on the family calendar. Each one shows the letter's own
  words, and nothing is added until you've checked it. The photos and the
  letter's text aren't kept.

### Android app

- **An Android app you can install**, built by GitHub for every change. See
  [The Android app](docs/android.md). It has no notifications or passkeys yet.
- **Fixed: the phone apps could sign in but not load or save anything**, since an
  update to the sign-in library.
- **Typing on Android**: message boxes, forms and sheets stay above the
  keyboard.
- **Back button**: it asks before leaving cook mode partway through, and closes
  "Change server" instead of the app.
- The app connects to a server on your own network over plain http, and refuses
  http anywhere else.
- Buttons ripple when touched, and the app keeps nothing in Android's backups
  to Google.

### Text messages

- **Ask someone without the app to help with an event**, by text message.
  They reply in their own words, their answer shows on the event, they get a
  reminder before it starts, and they see only what you sent.
- **Answer Homefarer by text**: link your phone on the Household page to get
  the weekly check-in as a text, and, with AI on, to text the Home assistant.
- **Pictures work too**: text a photo of a shopping list or an empty pack and
  the AI adds what's on it. A picture from someone outside the household shows
  on the event, for `TEXT_PICTURE_DAYS` (30 by default).
- Off until you set `TEXT_PROVIDER`: your own Android phone and SIM, or
  Twilio. See "Text messages" in the self-hosting guide.
- **A switch to stop all texts at once**, for whoever runs the server, on the
  Household page, with separate switches for texting people outside the
  household, texting members, AI reading outside replies, and pictures.

### Meals and shopping

- **Swap a planned meal** from the weekly menu or the meal itself. Each
  suggestion says how long it takes, when you last had it and what it does to
  the grocery list ("Adds 2 items", "Same shop") before you pick it. Recipes
  that clash with someone's diet aren't suggested, and you can also order in,
  search your recipes or type a name. No AI.
- **"This has been shopped for"**: taking a meal off the plan after something
  was bought for it asks first, says what was bought and offers a swap. It
  still knows after a new week has emptied the basket.
- Swapping a meal, or changing its servings, after shopping puts only what's
  missing on the list. Changing servings used to add the full amount again.
- The grocery list has one line per ingredient, with what each recipe needs
  under it, on the list and in the shop. Amounts that don't add up share a
  line ("300 g + 2"). What was left off because it's at home is named at the
  end.
- **Fixed: ticking something off no longer shuffles the rest of the list.**
  Groceries added together keep their order, by name. "In the basket" shows the
  last thing ticked off first.
- **Typed items join the line that's already there**: type "2 onions" when
  recipes need 3 and the app offers "Make it 5".
- **Change how much to buy**: tap an item and type the amount. Your change
  stays when another meal adds to the line.
- **Move something to another aisle** by tapping it. It's remembered for all
  the lists your household shares. Lists only you see aren't remembered.
- Taking something off the grocery list sticks: changing the meal it was for
  no longer brings it back.
- Correcting a recipe updates the grocery list for the meals still to come
  that use it. What's already bought counts towards the new amounts.
- What's ticked off a list the whole household shares is now kept as a
  purchase history on your server, so staples can later learn how often they
  run out. Nothing shows it yet. Private lists are never included, and your
  own purchases are in your data export.

### Recipes

- **Imports use your names for things**: with AI on, "scallions" comes in as
  "spring onions" when that's what your other recipes call them, so they add
  up on the grocery list. The check screen lists every change, and one tap
  puts the recipe's own name back. The ingredient names your recipes and
  staples use are sent to the AI for this.
- While typing an ingredient, the names you already use are offered to tap.
  No AI.
- **Cloves, cans, bunches, slices, pinches and the like are units now**:
  3 cloves and 2 cloves of garlic make 5 cloves. A can's size stays beside it
  ("2 cans chickpeas, 400 g each"), and cans are listed under Pantry. Recipes
  and lists you already have are updated when the server starts.
- Fixed: on the web, an imported recipe could open as an empty check screen.
- Saving a recipe keeps how each ingredient was read on import unless you
  changed its line. "4 boneless, skinless chicken breasts" is no longer saved
  as "boneless".
- **Let's build a recipe**, under Add a recipe: with AI on, answer a few
  tappable questions and the cook guesses what you're craving, or works from
  your staples and what else you have. Pick one of three dishes, ask for
  changes, and add the recipe to your collection. It points out clashes with
  the household's dietary needs, which are sent to the AI as one list without
  names.

### Weekly menu

- **Food for thought** no longer remarks on things nearly every recipe has,
  such as garlic, onions, oil and herbs, and doesn't count them as fruit and
  veg. An ingredient has to be in three meals to be called a favourite.
- **A planned meal's details list its ingredients**, in amounts for the number
  of people it's planned for.
- **Tap a meal's name** in the weekly menu to open its recipe.

### Privacy

- Anyone can download their data (Household → You → Your data): a JSON
  file with their account, lists, recipes, plans, what they wrote, settings,
  devices and any usage analytics about them. Secrets such as password
  hashes and tokens are left out.
- Anyone can delete their account, after typing their email address and
  password. What they shared with the family stays with the household;
  everything else goes, including their chat messages. An owner's household
  passes to the adult who joined first, or is deleted if nobody else is in
  it. An owner with only children left is asked to sort that out first.
- Deleting an account deletes its analytics rows (device, IP address, user
  agent), the anonymous rows with its person key, and the signed-out rows of
  the same sittings, instead of only unlinking them.
- Only the Better Auth routes the app uses are open; the rest answer 404.
  This closes changing roles (a second owner, or an owner demoting
  themselves), Better Auth's own account deletion, session listing and more.

### Self-hosting

- A stuck server restarts itself instead of staying unreachable. If its
  database connections stop answering for two minutes while Postgres itself is
  fine, or it stops responding for 90 seconds, it exits with a note in the log,
  and Docker starts it again. Postgres also ends any query or idle transaction
  of the server's that runs over a minute, `/api/health` answers 503 within 5
  seconds instead of hanging, and requests over 20 seconds are logged.
- Opening the plan or calendar with Google Calendar on no longer ties up a
  database connection while Google answers. Several devices opening the plan
  at once could use up all of them for up to a minute, and `/api/health`
  answered `{"ok":false}` meanwhile. Google's changes are now taken in just
  after the plan shows, and the app updates when they arrive.
- CI installs every change the way the README says (`deploy/test/install-test.sh`):
  setup, sign-in, backup, restore, and an upgrade from the last published
  image. An image is only published after that passes.
- HTTPS in a few lines of `.env`: `COMPOSE_PROFILES=caddy` (your domain, a
  Let's Encrypt certificate), `tailscale` (a private `ts.net` address for your
  own devices) or `cloudflare` (a Cloudflare Tunnel). `HOMEFARER_LISTEN` keeps
  plain http to the machine itself.
- The sign-in screen and Household page say when the web app is open at
  another address than `PUBLIC_URL`, or without https, since passkeys and
  notifications quietly fail there.
- A **This server** card on the Household page, for the first account made on
  the server (or the people in `SERVER_ADMINS`): version, address, last backup,
  which integrations are on and what each still needs, and buttons to send a
  test email and try the AI.
- The iOS and Android apps ask which server to use at first launch, and take an
  address, an invite link, or a QR code from the server's card. A build with
  `EXPO_PUBLIC_SERVER_URL` uses that server unless the person changes it.
  `/api/public/server-info` lets the apps check an address is a Homefarer.
- The self-hosting guide moved to `docs/self-hosting/`, with the Synology guide
  beside it. `SECURITY.md` says how to report a problem privately, and
  Dependabot opens weekly update PRs for packages, base images and actions.

- Install from the published image, with no clone and no build: download
  `docker-compose.yml`, run `docker run --rm ghcr.io/rjfield/homefarer setup <address> > .env`,
  then `docker compose up -d`.
- The image is published for both Intel/AMD (`linux/amd64`) and ARM
  (`linux/arm64`: Raspberry Pi 4 and 5, ARM NAS models, Apple-silicon Macs),
  with build provenance and a software bill of materials.
- Nightly database backups into `./backups`, kept for 7 days and then weekly
  for 4 weeks (`BACKUP_HOUR`, `BACKUP_KEEP_DAYS`, `BACKUP_KEEP_WEEKS`, `TZ`).
- A backup is saved automatically before an update changes the database.
- `backup`, `backups` and `restore <file>` commands:
  `docker compose run --rm app <command>`.
- The server's version shows in `/api/health` and on the Household page.
- `HOMEFARER_TAG` picks which image to run: `latest`, a release line such as
  `0.2`, or an exact release.

### Avatars

- Many more ways to look like yourself. Hair now covers straight, wavy,
  curly and coily hair, braids, locs and shaved styles (14 in all, grouped
  by hair type). Tops come as a T-shirt, hoodie, collared shirt, V-neck
  jumper, open jacket, dungarees or dress, with four new patterns and a
  colour block. There is a new Accent colour, more top, bottom and hair
  colours, and new accessories: square glasses, sunglasses, a beanie, cap,
  sun hat, headscarf, headband, earrings, headphones, a scarf, freckles, a
  moustache and a beard. "Long" hair is now called "Bob" and "None" is
  "Bald". The Pocket pattern is gone (dungarees and hoodies have pockets);
  avatars saved with it show a plain top. Saved avatars otherwise look the
  same.
- The avatar editor fits on one screen. Your avatar stands in a new dressing
  room, painted in your theme like the other rooms, with faces at the side
  to try each mood. Below it, tabs pick what to change, each option is a
  little picture of you wearing it in a strip you swipe, and the colours for
  that tab sit underneath. Pets get the same editor.

### Recipes

- Turning the oven on is the first step of the mise en place, since it
  takes the longest. A "preheat the oven" step moves to the top of the
  prep, from further down it or from the cooking steps, and a recipe that
  bakes at a temperature but never says to heat the oven starts its prep
  with "Heat the oven to 200°C.". Imports do this, the AI is
  asked to, and recipes already saved show it that way on the recipe page
  and in cook mode.
- Cook mode timers are named after what's cooking ("Potatoes", "Oven").
  Tap a countdown to see its name and step, with pause, +1 min and stop.
  When one goes off, a pop-up says which timer it was and the step it came
  from; a tap anywhere closes it.
- Cook mode: "Start cooking" on a recipe opens it one step at a time, big
  enough to read across the kitchen. It starts with a check that everything
  is out (anything missing can go on the grocery list), then the mise en
  place one step at a time with the next one smaller underneath, a pause,
  the cooking, and the meal. Tap anywhere on a step for the next one. "15
  minutes" in a step is a one-tap timer that keeps running as you move on,
  and buzzes when it's done. The whole recipe is a tap away without losing
  your place, the screen stays on, and leaving partway through keeps your
  place for half a day. Each step has a kitchen scene with the household in
  it, and whoever is cooking (the meal's cook on the plan, or else you) is
  the one doing the cooking. "Mark as cooked" at the end ticks off the
  meal's cooking chore.
- The cookbook is now A5 and laid out like a printed book: page 1 on the
  right, wider margins on the binding side, page numbers on the outer edge,
  chapters opening on a right-hand page, and each recipe across two facing
  pages (ingredients on the left, method on the right). Where that leaves a
  page over, it's a lined Notes page.
- "Files for a print shop" on the cookbook screen gives a zip ready for a
  print-on-demand printer such as Lulu: the inside pages with 3 mm bleed and
  trim marks, and the cover with back, spine and front on one sheet, sized
  for the page count. Both are tagged sRGB, with fonts embedded and no
  links.
- Add a recipe from photos of a printed page (cookbook, magazine,
  printout): scan up to 10 pages in a row with the phone's document scanner,
  or choose photos already taken, then crop, turn or reorder them. The
  household's AI reads them into the usual format with grocery amounts,
  leaves out pages of ads or comments, and flags anything it couldn't read
  clearly on the check screen, next to the photos. The photos aren't kept:
  the server reads them in memory, and the phone deletes them once the
  recipe is saved. Needs AI, and a model that can read pictures.
- Imported recipes now keep the language they were written in. Before, the AI
  quietly translated them into English. The household owner can choose a
  language to translate imports into instead, under Household, AI,
  "Language of imported recipes".

### Chores

- Chores you tick off move to the bottom of their day under Mine and
  Everyone, so what is still left to do stays at the top.
- A chore can have several people: pick more than one under "Who usually
  does it", or for one time from that day's page. It shows on each of their
  Chores tabs and Google calendars, and when any of them ticks it off it's
  done for everyone. Meal slots work the same way ("Sam and Alex cook").
- With AI on, the Home assistant looks after chores too: "add watering the
  Christmas tree as a weekly chore from Monday, for me", "Sam helps with the
  bins", "I did the hoovering", "stop the tree chore". It follows the Chores
  tab's rules (only the owner and adults set chores up, change or remove
  them; anyone can take a chore nobody has and tick off their own) and says
  what it couldn't do. The AI sees chore titles and schedules but no names:
  when you name someone, the server finds them in the household.

### Shopping

- The Pantry's Lists tab has a "Shop now" button on top, which opens the
  trip setup, in place of a Shop button on each list's card. The setup only
  offers lists with something left to get.
- Going shopping, you can pick which of the next 7 days' meals you're
  shopping for. The trip then leaves off lines that only other days' meals
  put on the list, so fresh food can wait for a later shop. Anything typed
  in or asked for still comes along, and the other days' lines are one tap
  away on the trip.
- Lists can be archived once everything on them is ticked off, from the
  list's card or the bottom of the list. Archived lists leave everyone's
  Lists tab and wait under "archived lists" at the bottom of it, as a record
  of what was bought, with a Bring back button. The weekly check-in, the
  meal plan and new planning cycles never pick an archived list, and adding
  something to one brings it back.
- A new weekly grocery list is named for the days it covers, such as
  "Weekly groceries · 14–20 Dec". A list that carries on into the next
  planning cycle takes the new cycle's days.
- A list can be grouped by aisle, by recipe or by person, with an "Only
  mine" switch. Each line is just an amount and a name, with the amounts in
  one column. By recipe, each meal's header says its day and who planned it,
  and an ingredient two meals share shows under both with each meal's own
  amount; by aisle, amounts are added up. Tap an item to see what put it on
  the list, or to remove it. The list's days and how much is left to get
  show under its name.

### When you update

- If you installed from a git checkout, `git pull` then `docker compose up -d --build`
  still builds from the checkout. To switch to the published image instead, run
  `docker compose pull && docker compose up -d`.
- A `backups` folder appears next to `docker-compose.yml`. Copy it somewhere
  off the machine as well.
