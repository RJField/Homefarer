# Homefarer

A privacy-first household app for iOS, Android and the web: private and shared shopping lists, recipe import from PDFs and web links, a weekly meal planner, a weekly family check-in chat, and chores and maintenance.

Everything is private to its owner until they share it with their household or with picked members. The whole thing can be self-hosted with one command.

**Status:** early development, phase 0 (foundation). See the [architecture and MVP plan](https://claude.ai/artifact/N9wLX6HZhCAiXCXJMFDY9W).

## Layout

| Path | What it is |
| --- | --- |
| `apps/mobile` | Expo app (SDK 58, Expo Router) for iOS, Android and web |
| `apps/server` | API server: Hono, Postgres via Drizzle, Better Auth. Also serves the web app |
| `packages/shared` | Code both use: sharing rules, unit conversion, request schemas |

## Self-hosting

Needs Docker.

```bash
cp .env.example .env   # set POSTGRES_PASSWORD and BETTER_AUTH_SECRET
docker compose up -d
```

The app is then at http://localhost:3000. Database migrations run on start.

To try it with a sample household (three people, recipes, lists, a meal plan, events and chats), run `docker compose exec app pnpm demo` once and sign in with the accounts it prints. Leave this out on a real install: the demo accounts share a known password.

Private data is guarded twice: every route checks access, and Postgres row-level security checks it again. Each signed-in request runs as a restricted database role (`homefarer_app`) that only sees the rows that person may see, and can't read passwords or sign-in tokens at all. The first migration that sets this up creates that role, so the database user in `DATABASE_URL` needs to be able to create roles (the Docker setup's user can). On a managed database, create the role once yourself with `CREATE ROLE homefarer_app NOLOGIN;` before upgrading.

### Google sign-in and Calendar (optional)

Each person can put the meal plan, the family events they can see and the chores they do into their own Google Calendar. Each chore is one repeating event in the calendar of the person it's assigned to; marking it done happens in the app. Cooking a planned meal is a chore too (and, if the household turns it on, cleaning up after), so whoever cooks gets it in their calendar. By default Homefarer asks Google only for the `calendar.app.created` scope, so it can see and change only the "Homefarer" calendar it creates, never anyone's own calendars. Changes a person makes to family events in that calendar come back into Homefarer for everyone, when they next open the plan. Disconnecting removes that calendar.

Someone can also choose to see and change their own Google events in their week plan. Only then does Homefarer ask for `calendar.events.owned` (events on calendars they own, not ones only shared with them). Those events are read from Google when the person looks, shown only to them, and never stored by Homefarer. Turning it off in the app stops using the access; the person can remove it entirely in their Google Account.

1. In Google Cloud, create an OAuth client of type "Web application" and turn on the Google Calendar API. Add the `calendar.app.created` scope to the consent screen, and `calendar.events.owned` if people should be able to show their own calendars.
2. Add `<PUBLIC_URL>/api/auth/callback/google` as an authorised redirect URI.
3. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. This also turns on "Sign in with Google".

Google tokens are stored encrypted with `BETTER_AUTH_SECRET`.

### Email (optional)

Set `SMTP_URL` (for example `smtps://user:password@mail.example.com:465`) and `MAIL_FROM` to have Homefarer email household invitations and "forgot password" links. Emails are plain text, with no tracking or remote images. Without email, invites still work: the app shows a link to pass on, and "Forgot password?" is hidden.

### Staples

Each household keeps a list of staples (Household tab): things it always has at home, like salt, olive oil or rice. Anyone in the household, children included, can add or remove one. Matching is plain rules, never AI, so "garlic cloves, minced" counts as garlic but "coconut milk" isn't milk.

- Planning a meal leaves its staples off the grocery list. On a recipe page they show struck through, marked "staple"; tap one to buy it anyway.
- The weekly check-in lists the staples this week's planned recipes use, with the meals that need them. Anyone can tap the ones running low to put them on the week's list, or answer "All stocked". Without AI this works the same.

Staples are the first ingredient category; the table is built so more can follow.

### Notifications

The web app can show notifications for new chat messages, and when someone in the household starts or finishes a shopping trip ("I'm going shopping" on the Lists tab), and, for the shopper, when someone asks them for something extra, on any device where someone turns them on (Household page, from your avatar on Home). Each person can turn the shopping ones off there. They work without setup: the server makes its Web Push key pair the first time and keeps it in the database. Set `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` (`npx web-push generate-vapid-keys`) to manage the keys yourself, and `VAPID_SUBJECT` (a `mailto:` or `https:` address) so push services can contact you.

Notifications go through the browser's push service (Google, Mozilla, Apple or Microsoft). What Homefarer sends is encrypted for the device, so the push service can't read it, and it only says who wrote in which chat, never the message. The server only delivers to the push services in `PUSH_SERVICE_HOSTS`. On iPhone and iPad, notifications need Homefarer added to the Home Screen. The phone apps will get notifications in a later update.

### Home Screen and offline (web app)

The web app can be added to a phone's Home Screen (on iPhone: Share, then "Add to Home Screen"), where it opens as its own app, with its own icon and no browser bars. Its service worker keeps the app's own files on the device, so it opens with no connection, on any screen. Lists and other things already opened show their last copy, and list edits made offline are sent when the connection is back. The service worker never stores anything from `/api` or shared links; the household's data is kept only by the app's offline cache, which signing out clears.

### Passkeys

Passkeys work in the web app with no setup. They are tied to the host name in `PUBLIC_URL`, so pick that before people add passkeys: moving to another domain means everyone adds a new one. Homefarer keeps only the public half of each passkey. The phone apps will get passkeys in a later update.

### Sign in with Apple (optional)

1. In the Apple Developer portal, create a Services ID for the web (this is `APPLE_CLIENT_ID`) and add `<PUBLIC_URL>/api/auth/callback/apple` as its return URL.
2. Create a "Sign in with Apple" key and download the `.p8` file.
3. Set `APPLE_CLIENT_ID`, `APPLE_TEAM_ID`, `APPLE_KEY_ID` and `APPLE_PRIVATE_KEY` (the contents of the `.p8` file; `\n` for line breaks is fine). Set `APPLE_APP_BUNDLE_ID` too if the iOS app should accept Apple sign-in.

Homefarer signs the short-lived client secret Apple asks for itself, so there is nothing to renew by hand.

### AI (optional)

AI is off by default. Recipe import then reads web pages that publish recipe data, and PDFs with "Ingredients" and "Method" headings, using rules, and builds the mise en place from the ingredients.

With AI on, imports also work for pages and PDFs without that structure, and the AI rewrites each recipe so that all chopping, measuring and other prep comes first and the cooking steps use prepared ingredients. Only the recipe's text is sent, never names or anything else about the household. If the AI fails, the import falls back to the rules.

The recipe check screen suggests tags as you type, from simple rules, with AI on or off. With AI on, it also asks the AI for ideas and shows those first. For that, the recipe's text and the tag names already used on recipes you can see are sent, so the AI reuses the family's words.

The weekly check-in works either way, but it's much better with AI. With AI on, it's a real conversation: it understands what people mean ("some cold cuts, ham or salami maybe?" is one item), asks a follow-up when that helps the shopper, changes or takes off what it added when someone says "make that 3" or "skip the salami", and answers questions and chit-chat without putting them on the list. For that, it sends the person's own messages and its replies in this week's check-in, and the item names on the week's list, never names or other members' messages. Without AI, it only picks up plain lists like "oat milk, 2 lemons", and leaves out anything that reads like a sentence or a question.

The add box on the Home screen works the same way. With AI on, it's a short chat with the same assistant: it fixes typos, spots what's already on the list, and can change or take off what it just added ("make that 6"). It sends the person's messages and replies from that chat and the item names on the list. Without AI, or offline, the add box on Home and on each list checks spelling and duplicates by itself. It asks "Did you mean …?" against a word list built from the [Open Food Facts](https://world.openfoodfacts.org) category taxonomies (ODbL), plus the household's own words. People can add those words on the Household tab, or by tapping "Keep" on a suggestion.

"Food for thought" on Home shows three short notes about the next 7 days of planned meals ("Oh, you all love your potatoes!"), read out by one member of the household, a different one each day. A pet "sniffed through the next 7 days"; a person strikes a pose and "peeked into the pots". With AI on, the AI writes them from each meal's day, slot and title, and the tags and ingredient names of recipes the person can open, never who eats or planned what. The answer is kept in memory per plan, so the AI is only asked again when the plan changes or a new day starts. There is no button to ask for new ones: it's a little nod, not something to keep tapping. Without AI, or if it fails, it shows simple facts worked out from the same meals.

| Setting | Use |
| --- | --- |
| `AI_PROVIDER=openai-compatible` | Your own model server (Ollama, llama.cpp, vLLM, LM Studio). Set `AI_BASE_URL` (such as `http://host.docker.internal:11434/v1`) and `AI_MODEL`. Recipe text stays on your hardware. |
| `AI_PROVIDER=anthropic` | Claude. Set `AI_API_KEY`. `AI_MODEL` defaults to `claude-opus-5-5`. `AI_BASE_URL` and a non-Claude `AI_MODEL` are ignored here, so settings left over from trying a local model don't get in the way. |

## Development

Needs Node 22+, pnpm 10 and a Postgres database.

```bash
pnpm install
cp apps/server/.env.example apps/server/.env   # point DATABASE_URL at your Postgres
pnpm db:migrate
pnpm dev:server          # API on http://localhost:3000
pnpm dev:app             # Expo dev server; press w for web, i for iOS, a for Android
pnpm demo                # optional: a sample household to click around in
```

To try the AI features locally, add the AI settings to `apps/server/.env` (or the `.env` next to `docker-compose.yml` when running with Docker) and restart. If the AI doesn't answer, the Home add box says why, and so does the server log. With Claude: `AI_PROVIDER=anthropic` and `AI_API_KEY=sk-ant-...`. With a model on your own machine through [Ollama](https://ollama.com): `ollama pull qwen3:8b`, then `AI_PROVIDER=openai-compatible`, `AI_BASE_URL=http://localhost:11434/v1` and `AI_MODEL=qwen3:8b`.

Set `EXPO_PUBLIC_SERVER_URL` when running the app on a phone, so it can reach your computer's server.

Tests:

```bash
pnpm typecheck
TEST_DATABASE_URL=postgres://user:pass@localhost:5432/homefarer_test pnpm test   # this database is wiped
```

Recipe stencils: recipe headers and PDFs draw the ingredients as a repeating stencil. The motifs live in `packages/shared/src/stencil-motifs.ts`, one entry each (the words that pick it and its shapes), and `pnpm test` checks every entry. To see which ingredients in your recipes have no motif yet, most common first:

```bash
pnpm stencil:coverage    # add a number for more rows, e.g. pnpm stencil:coverage 50
```

After changing `apps/server/src/db/schema`, run `pnpm db:generate` to create a migration.

## License

Homefarer is free software under the [GNU Affero General Public License v3.0](LICENSE) (AGPL-3.0-only). You can run, study, change and share it. If you run a changed version for other people over a network, you must offer them its source code too. The app links to the source from the Household page; set `SOURCE_URL` to where your version's code lives.
