# Homefarer

A privacy-first household app for iOS, Android and the web: private and shared shopping lists, recipe import from PDFs and web links, a weekly meal planner, and a weekly family check-in chat.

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

### Google sign-in and Calendar (optional)

Each person can put the meal plan into their own Google Calendar. Homefarer asks Google only for the `calendar.app.created` scope, so it can see and change only the "Homefarer meals" calendar it creates, never anyone's own calendars. Disconnecting removes that calendar.

1. In Google Cloud, create an OAuth client of type "Web application" and turn on the Google Calendar API.
2. Add `<PUBLIC_URL>/api/auth/callback/google` as an authorised redirect URI.
3. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. This also turns on "Sign in with Google".

Google tokens are stored encrypted with `BETTER_AUTH_SECRET`.

### AI (optional)

AI is off by default. Recipe import then reads web pages that publish recipe data, and PDFs with "Ingredients" and "Method" headings, using rules, and builds the mise en place from the ingredients.

With AI on, imports also work for pages and PDFs without that structure, and the AI rewrites each recipe so that all chopping, measuring and other prep comes first and the cooking steps use prepared ingredients. Only the recipe's text is sent, never names or anything else about the household. If the AI fails, the import falls back to the rules.

| Setting | Use |
| --- | --- |
| `AI_PROVIDER=openai-compatible` | Your own model server (Ollama, llama.cpp, vLLM, LM Studio). Set `AI_BASE_URL` (such as `http://host.docker.internal:11434/v1`) and `AI_MODEL`. Recipe text stays on your hardware. |
| `AI_PROVIDER=anthropic` | Claude. Set `AI_API_KEY`. `AI_MODEL` defaults to `claude-opus-5-5`. |

## Development

Needs Node 22+, pnpm 10 and a Postgres database.

```bash
pnpm install
cp apps/server/.env.example apps/server/.env   # point DATABASE_URL at your Postgres
pnpm db:migrate
pnpm dev:server          # API on http://localhost:3000
pnpm dev:app             # Expo dev server; press w for web, i for iOS, a for Android
```

Set `EXPO_PUBLIC_SERVER_URL` when running the app on a phone, so it can reach your computer's server.

Tests:

```bash
pnpm typecheck
TEST_DATABASE_URL=postgres://user:pass@localhost:5432/homefarer_test pnpm test   # this database is wiped
```

After changing `apps/server/src/db/schema`, run `pnpm db:generate` to create a migration.

## License

Not chosen yet. The plan is AGPL-3.0 once the repository goes public.
