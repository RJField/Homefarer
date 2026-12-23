<p align="center"><img src="docs/images/app-icon.png" alt="Homefarer app icon: a green house against a sunset" width="128"></p>

# Homefarer

A privacy-first household app for iOS, Android and the web. It keeps a family's meals, shopping, chores and conversations in one place: recipes imported from web links, PDFs and photos of printed pages, a weekly meal planner that fills the grocery list, private and shared shopping lists, a weekly family check-in chat, and chores and home maintenance.

Everything is private to its owner until they share it with their household or with picked members. The whole thing runs on your own server with one command, and AI is optional.

<p align="center"><img src="docs/images/home-screens.png" alt="Homefarer's Home screen on a phone: the family scene, quick add and the weekly check-in, in Heather dark and Field light" width="560"></p>

**Status:** in active development and in daily use on a self-hosted install. The web app is the most complete. The iOS and Android builds run, but don't yet have passkeys or notifications. See the [roadmap](docs/ROADMAP.md) for what's planned.

## The house

The app is laid out as a house. **Home** is the house itself, and each of the four pillars is a room with its own colour, scene and screens. The dock at the bottom takes you from room to room.

| Room | Pillar | What's there |
| --- | --- | --- |
| **Home** | The day at a glance | A greeting with your household's own family scene, a quick add box for the grocery list (with AI on, a short chat with the assistant), a "Needs you" card (the weekly check-in, meal suggestions to vote on), a door into each room with what's waiting there, and "Food for thought" about the week's meals |
| **Kitchen** | Tonight and the week's meals | The weekly menu (meals, who cooks, and dietary clashes) and meal settings: which meals and days the household plans, and whether cooking and cleaning up are chores |
| **Pantry** | Lists, shopping and recipes | Shopping lists, staples, "I'm going shopping" trips, and the recipe collection |
| **Utility room** | Chores around the home | Chores and maintenance, by person and by day |
| **Living room** | Chats, family events and your household | Chats, the family calendar, and the Household page: members, pets, dietary needs, settings, notifications, appearance and your data |

<p align="center"><img src="docs/images/room-screens.png" alt="The rooms on a phone, one theme each: the Kitchen's weekly menu (Field light), Pantry lists (Ink &amp; Clay dark), a recipe (Heather light), the Utility room's chores (Workshop light) and Living room chats (Lantern dark)" width="100%"></p>

### Kitchen: meals

- **Weekly menu** with the meal slots your household uses, at your own meal times. **Plan menu** fills the week a tap at a time: pick a recipe from a grid (with search and filters such as Cooked lately, Quick and Veggie) and it lands on the next open day. Planning a meal puts its ingredients on the grocery list, minus the staples you always have, and the list shows what each recipe needs of every item. **Swap** a planned meal and each suggestion says what it adds to the shop or takes off it; taking off a meal that has already been shopped for asks first.
- **Meal suggestions**: suggest a recipe for a day, the family votes yes, meh or no, and you add it to the plan.
- **Who cooks**: whoever plans a meal cooks it until they hand it on, and a meal can have more than one cook ("Sam and Alex cook"). Cooking (and, if the household wants, cleaning up after) shows up as a chore.
- **Dietary needs** per person, with warnings on the plan and on recipes when a meal clashes with someone's needs.

### Pantry: lists, shopping and recipes

- **Quick add on Home**: type what you need and it goes on the grocery list after a spelling and duplicate check. With AI on, the box is a short chat with the assistant, which reads what you mean, can change what it just added ("make that 6"), and, unless the household turns it off, finds your recipes ("anything with chickpeas?") and links them. It also sets up, changes, removes and ticks off chores ("water the tree every Monday, for me"), with the same rules as the Chores tab. If the AI is slow, it answers within about 45 seconds by the plain rules and says so.
- **Shopping lists** that are private, shared with the household, or shared with picked people. Typing "2 l milk" becomes a proper item. The add box catches typos ("Did you mean …?") and items already on the list. Once everything is ticked off, a list can be archived: it leaves the Lists tab and waits under "archived lists" as a record of what was bought, with a Bring back button.
- **Staples**: things the household always has at home, like salt or rice. They stay off the grocery list when you plan a meal, and the weekly check-in asks whether any are running low. A new household starts with common staples in its recipe language. Each name is its own item ("Pepper" doesn't cover "Black pepper"): when a recipe is saved, a short sheet asks which of its new ingredients you keep at home and which to ignore from now on. With AI on, the sheet starts on the AI's picks; you always confirm. The Staples tab lists what you've ignored, and a one-time Review staples card goes through the recipes you already have.
- **Weekly check-in**: one chat a week where everyone says what they need, and their requests land on the week's list.
- **By text**: link your phone and the weekly check-in comes as a text message you can just answer. With AI on, you can text the Home assistant any time too. Needs [text messages](docs/self-hosting/README.md#text-messages-optional) turned on.
- **Planning cycle**: the owner picks the day planning starts over, every week or every other week. Each cycle gets a new check-in, and the first person to open the app in it resets the grocery list: either the same list with what was ticked off cleared, or a new list that takes over everything still to buy. A weekly list is named for the days it covers, such as "Weekly groceries · 14–20 Dec".
- **Clear past meals**: a button on the list and the plan that takes groceries for meals planned before today back off the list, after showing what would go, meal by meal. Ticked items and anything typed in by hand stay.
- **"I'm going shopping"**: start a trip with the lists you're taking, and pick which of the next 7 days' meals you're shopping for. Lines only other days' meals need stay off the trip (one tap brings them back), so fresh food can wait for a later shop. The household gets a trip chat to ask for something extra, and everyone sees when you're done.
- **Recipe import** from a web link, a PDF, or photos of a cookbook or magazine. On a phone, scan up to 10 pages in a row with the document scanner (or pick photos), crop, turn and reorder them, and the AI reads them into a draft: pages of ads are left out, unclear lines are flagged beside the photos on the check screen, and the photos are never kept. Photos need AI on. Every recipe is rewritten into one consistent format with a mise en place section, so all chopping, measuring and prep comes first and the cooking steps use prepared ingredients. With AI on, ingredients take the names your household already uses, and the check screen shows each change with a way back. Recipes keep the language they were written in, unless the owner picks a language to translate imports into. Servings scale, and amounts convert between units.
- **Let's build a recipe** (under Add a recipe, needs AI): a guessing game for when nobody knows what to cook. Start from what's in the kitchen (your staples, plus whatever else you type in), from a craving, or ask to be surprised. Your own avatar starts out puzzled, asks a question at a time and gets warmer with each answer, then offers three dishes. Pick one and it writes the recipe in the usual format; ask for changes, then add it to your recipes, tagged "made with ai". It never touches the plan or a list. If a dish clashes with someone's dietary needs a small icon says so ("You asked for bacon, but Sam doesn't eat pork" when you tap it) and it carries on. The conversation is yours alone and isn't kept.
- **Cook mode**: a recipe one step at a time, big and readable from across the kitchen, with a check that everything is out, one-tap timers from the steps, the screen kept on, and the household in the scenes, whoever's cooking doing the cooking.
- **Recipe search** by title, tag or ingredient, with tag suggestions on the check screen.
- **Nutrition per serving**, estimated from each recipe's ingredients: energy, protein, carbohydrate, sugars, fat, saturates, fibre and salt, clearly marked as an estimate, with how every ingredient was read. The food table (about 400 foods, English and German names) is built in, from the USDA's public-domain reference data, so it works offline and nothing leaves the device. No AI.
- **Meals to Apple Health and Health Connect**: turn it on in Kitchen settings on an iPhone or Android phone, and each planned meal from a recipe goes to Apple Health or Health Connect once its time has passed, as one serving with its estimated calories and nutrients, so calorie-tracking apps count it. Tracked meals shows everything sent, where you can change the servings, remove a meal you didn't eat, or send it again. Only the phone sends, and what you ate never goes to the server. Needs the Homefarer app build (not Expo Go or the web app).
- **Cookbook**: the whole collection, or picked recipes, bound into one A5 PDF laid out like a printed book, or as print-ready files (pages with bleed, and a cover with its spine) for a print-on-demand printer. Pick a cover drawn like the app's rooms (the household at the stove, everyone round the table, a framed family portrait, or a wreath of the book's own ingredients) in one of five colourways, and who stands on it. Chapters come by kind of dish, by your tags, from the AI, or laid out by hand. The book has a "By" page with everyone in the household as they are on the day it's made, linked contents with each recipe's estimated calories, each recipe's estimated nutrition per serving (marked as an estimate), a page opening each chapter, each recipe across two facing pages, page numbers, bookmarks and a back cover. A zip with one PDF per recipe is still there too. Recipe pages and PDFs draw the ingredients as a stencil pattern.
- **Read-only share links** for a recipe or a list, for someone outside the household, with an expiry you choose.

### Utility room: chores

- Repeating chores, assigned by an adult, with a "Mine", "Everyone" and "All chores" view. A chore can be shared by several people: it shows on each of their lists and calendars, and is done for everyone once any of them ticks it off. Ticked-off chores move to the bottom of their day. Missed chores stay visible until someone does them, and anyone can say "I'll do it" for one that still needs someone.
- **From a letter** (under New chore, needs AI): photograph a note from school, the dentist or the landlord, and the AI finds what it asks for. Things to do become chores, set for the day before they're due, and trips and appointments become family calendar events. Each shows the words in the letter it came from, with anything doubtful flagged (no day given, or a weekday that doesn't match the date). Change, untick, or add them all; nothing is saved before that, and the photos and the letter's text are never kept. The owner and adults can use it.
- Chores can be for a pet (the flea treatment for Biscuit) and show in each person's Google Calendar.

### Living room: chats, events and household

- **Chats**: a household chat, direct chats between members, and the check-in and trip chats, in one list like a messenger: avatars, when each last moved, bold unread rows, and a search that also looks through the archive. The weekly check-in stays pinned at the top. An open chat runs full screen, with who's in it and who can read it, day breaks, and messages grouped by sender. Finished trips' chats move to the archive.
- **Events**: the family calendar, a week at a time from today, showing only days with something on. Timed, all-day and multi-day events, each visible to the whole household or to picked people (so a surprise party stays a surprise).
- **Help from people without the app**: ask a grandparent or a sitter to help with an event, by text message. You see the exact text before it goes, they reply in their own words, and "Gran said yes" shows on the event. They get a reminder before it starts, their questions come back to you, and they see only what you sent. Needs [text messages](docs/self-hosting/README.md#text-messages-optional) turned on, through your own Android phone or Twilio.
- **Insights**: what the household has been up to over the last 4 weeks, 3 months or year: meals planned and the most planned recipes, the most added groceries and where they came from, shopping trips and which days they happen, chores done, and who does what. It's counted from the household's own data on your server, and only from what you can see, so someone's private list or meal shows up only in their own numbers.
- **Household**: owner, adult and child roles, and pets as members. Each person belongs to one household. Invite people by email or link, see who hasn't joined yet, and take an invite back. Only the owner changes household settings and removes members.

### Getting started

- **Signing in** offers a passkey, Apple and Google first (whichever the server has), then email and password. On the web a saved passkey also shows up in the email field's suggestions.
- **Sign-up** knows where you came from. On a new server it says you're the first account. From an invite link it shows whose household it is, who invited you and the address it went to (masked, such as `s•••@example.com`), before you have an account.
- **Welcome**: a short setup after sign-up, one step at a time: you (name, avatar, dietary needs, and how you sign in: password, Google, Apple and passkeys in one place), your household (start one, join from a pasted invite link, or join an invite waiting for your Google or Apple address), then for a new household's owner how it eats (meals, planning cycle, meal chores, AI) and who lives there (invites and pets, with the family scene filling up), and last this device (theme, notifications, calendar). Only the household is needed; everything else can be skipped and changed later.
- **Avatars** for people and pets, made in a one-screen editor in a dressing room painted in your theme: hair for every hair type (straight to coily, braids, locs and shaved), tops, patterns, colours and accessories such as glasses, hats, headscarves and beards.
- **Appearance**: five themes, each in light and dark. **Heather** (deep magenta, bracken and amber), **Field** (burgundy wine with oak and gold on blush parchment), **Ink & Clay** (navy ink on stone, with terracotta), **Workshop** (rust, olive and charcoal) and **Lantern** (warm lamplight on deep indigo). The choice is per device, and light or dark follows the device unless you pick one.

## Privacy and security

- **Private by default.** Every list, recipe, event and chat belongs to its owner until they share it with the household or with picked people. Children don't see what isn't shared with them.
- **Checked twice.** Every API route checks access, and Postgres row-level security checks it again. Each signed-in request runs as a restricted database role (`homefarer_app`) that only sees the rows that person may see, and can't read passwords or sign-in tokens at all.
- **Your server, your data.** No third-party analytics or tracking, and no third-party calls unless you turn on an integration. Usage analytics for whoever runs the server are off unless turned on, stay on the server, and anyone can opt out of the detailed mode, which also keeps IP addresses (see [Usage analytics](docs/self-hosting/README.md#usage-analytics-optional)). Emails are plain text with no remote images. Notifications are encrypted for the device and only say who wrote in which chat, never the message.
- **AI is optional,** and can run on your own hardware. Each household's owner can also bring their own AI account (Claude, OpenAI, Gemini or OpenRouter, or a model server at home if the server allows it), on their own bill; keys are stored encrypted and never sent back to the app. When it's on, it gets only the text it needs for each task, never names or other people's messages. Building a recipe also sends the household's dietary needs as one list, without saying whose they are (details under [AI](docs/self-hosting/README.md#ai-optional)).
- **Sign in** with a password, a passkey, Google or Apple. Google and Apple tokens are stored encrypted. Only the sign-in routes the app uses are open.
- **Your data is yours to take or delete.** Under Household, You, Your data, anyone can download everything the server holds about them as one JSON file (without password hashes or tokens), or delete their account after typing their email address and password. What they shared with the family stays with the household; everything else goes, including their chat messages and any usage analytics about them. An owner's household passes to the adult who joined first.

## Install it on your phone

The web app is a full installable app, and the easiest way onto a phone today.

- **iPhone and iPad:** open your Homefarer address in Safari, tap Share, then **Add to Home Screen**.
- **Android:** open it in Chrome, open the menu, then **Install app** (or **Add to Home screen**).

It then opens as its own app, with its own icon and no browser bars, and it works offline. A service worker keeps the app's own files on the device, so it opens with no connection, on any screen. Lists and other things you've opened show their last copy, and list edits made offline are sent when the connection is back. Nothing from `/api` or shared links goes into the service worker's cache; the household's data is kept only in the app's offline cache, which signing out clears. Notifications on iPhone and iPad need Homefarer added to the Home Screen first.

There is also an Android app to download and install yourself: see [The Android app](docs/android.md). It has no notifications or passkeys yet. For iPhone you build it yourself (see [Development](#development)).

The iOS and Android apps ask for your server's address the first time they open. Type the address you use in a browser, paste an invite link, or scan the QR code under **Connect a phone** on the server's **This server** card, which opens the app on the right server. Invite links have a QR code too (**Show link** under the invites waiting), and on the web the invite page offers to open the invite in the app. **Change server** on the sign-in screen moves the app to another server; it signs out of the old one and forgets what it kept from it. The phone apps only connect over https, apart from servers on your own network for testing.

## Self-hosting

Needs Docker on any 64-bit machine: a home server, a NAS, a small VPS, a Raspberry Pi 4 or 5, or your own computer to try it. Homefarer runs as two containers, the app (API and web app on port 3000) and Postgres, from a prebuilt image for Intel/AMD and ARM, so nothing is built on your machine. 1 GB of RAM is enough.

In an empty folder:

```bash
curl -fsSLO https://raw.githubusercontent.com/RJField/Homefarer/main/docker-compose.yml
docker run --rm ghcr.io/rjfield/homefarer setup https://homefarer.example.com > .env
docker compose up -d
```

The second line writes a ready `.env` with fresh secrets for the address you give it (leave the address out to try it at http://localhost:3000). Open `.env` to set your time zone (`TZ`) and anything optional, such as AI or email. Every setting is explained in the [self-hosting guide](docs/self-hosting/README.md).

The app is at your address once it's up. Database changes run on start, and `/api/health` answers `{"ok":true,"version":"…"}`. The version also shows at the bottom of the Household page.

On a Synology NAS, follow [Hosting Homefarer on a Synology NAS](docs/self-hosting/synology.md) instead, with https, backups and updates set up from the DSM web pages.

To try it with a sample household (grown-ups, a child, pets, recipes, lists, a meal plan, chores, events and chats), run `docker compose exec app pnpm demo` once and sign in with the accounts it prints. Leave this out on a real install: the demo accounts share a known password.

To build the image from a git checkout instead of downloading it, run `docker compose up -d --build` in the checkout, and the same again after each `git pull`.

The [self-hosting guide](docs/self-hosting/README.md) covers the rest: [updates](docs/self-hosting/README.md#updates), [backups](docs/self-hosting/README.md#backups), [https](docs/self-hosting/README.md#https), [checking your server](docs/self-hosting/README.md#checking-your-server), and the optional integrations (Google, email, notifications, passkeys, Apple, [AI](docs/self-hosting/README.md#ai-optional) and [usage analytics](docs/self-hosting/README.md#usage-analytics-optional)), each off until you turn it on.

## Development

A pnpm monorepo:

| Path | What it is |
| --- | --- |
| `apps/mobile` | Expo app (SDK 58, Expo Router) for iOS, Android and web |
| `apps/server` | API server: Hono, Postgres via Drizzle, Better Auth. Also serves the web app |
| `packages/shared` | Code both use: sharing rules, unit conversion, mise en place, staples, request schemas |
| `docs/ROADMAP.md` | Planned work |

Needs Node 22+, pnpm 10 and a Postgres database.

```bash
pnpm install
cp apps/server/.env.example apps/server/.env   # point DATABASE_URL at your Postgres
pnpm db:migrate
pnpm dev:server          # API on http://localhost:3000
pnpm dev:app             # Expo dev server; press w for web, i for iOS, a for Android
pnpm demo                # optional: a sample household to click around in
```

To try the AI features locally, add the AI settings to `apps/server/.env` and restart. With Claude: `AI_PROVIDER=anthropic` and `AI_API_KEY=sk-ant-...`. With a model on your own machine through [Ollama](https://ollama.com): `ollama pull qwen3:8b`, then `AI_PROVIDER=openai-compatible`, `AI_BASE_URL=http://localhost:11434/v1` and `AI_MODEL=qwen3:8b`.

Set `EXPO_PUBLIC_SERVER_URL` when running the app on a phone, so it can reach your computer's server without asking. A build without it asks for the server at first launch.

Tests:

```bash
pnpm typecheck
pnpm lint                                                                         # the app's ESLint rules
TEST_DATABASE_URL=postgres://user:pass@localhost:5432/homefarer_test pnpm test   # this database is wiped
```

What the server sends back is typed once, in `packages/shared/src/api-types.ts`. The app reads those types, and `apps/server/src/api-contract.ts` makes the server's type check fail when a route's reply stops matching them. A new route the app calls gets a line there.

After changing `apps/server/src/db/schema`, run `pnpm db:generate` to create a migration.

Every table belongs somewhere: it has a `household_id`, or a required link to a person or to a parent row that is deleted with it (a list item belongs to its list). That keeps deleting a person, exporting a household and, one day, splitting the data across servers by household a matter of following those links. `apps/server/test/data-ownership.test.ts` fails for a table that belongs nowhere; a truly server-wide table goes on its list with the reason.

If another branch added a migration first, renumber yours after it and give it a later `when` in `drizzle/meta/_journal.json`; never edit a migration that's already on main. `pnpm db:check origin/main` checks all of that, and CI runs it on every pull request.

Recipe stencils: recipe headers and PDFs draw the ingredients as a repeating stencil. The motifs live in `packages/shared/src/stencil-motifs.ts`, one entry each (the words that pick it and its shapes), and `pnpm test` checks every entry. There are 82 of them so far, all drawn for this app: [the full set](docs/images/stencil-motifs.png). To see which ingredients in your recipes have no motif yet, most common first:

```bash
pnpm stencil:coverage    # add a number for more rows, e.g. pnpm stencil:coverage 50
```

## Contributing

Contributions are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) for how to propose a change. Before your first pull request is merged, you sign the [Contributor License Agreement](CLA.md) once, by replying to the pull request.

## Roadmap

Ideas and planned work, such as choosing how chores are assigned (turns, fair share), chore reminders and history, picking an AI model per kind of task, and controlling the home through Home Assistant, are in [docs/ROADMAP.md](docs/ROADMAP.md).

## License

Homefarer is free software under the [GNU Affero General Public License v3.0](LICENSE) (AGPL-3.0-only). You can run, study, change and share it. If you run a changed version for other people over a network, you must offer them its source code too. The app links to the source from the Household page; set `SOURCE_URL` to where your version's code lives.
