# Self-hosting Homefarer

How to run your own Homefarer: installing, updates, backups, https, and the optional integrations. Every setting in `.env` is explained here.

## Install

Needs Docker on any 64-bit machine: a home server, a NAS, a small VPS, a Raspberry Pi 4 or 5, or your own computer to try it. Homefarer runs as two containers, the app (API and web app on port 3000) and Postgres, from a prebuilt image for Intel/AMD and ARM, so nothing is built on your machine. 1 GB of RAM is enough.

In an empty folder:

```bash
curl -fsSLO https://raw.githubusercontent.com/RJField/Homefarer/main/docker-compose.yml
docker run --rm ghcr.io/rjfield/homefarer setup https://homefarer.example.com > .env
docker compose up -d
```

The second line writes a ready `.env` with fresh secrets for the address you give it (leave the address out to try it at http://localhost:3000). Open `.env` to set your time zone (`TZ`) and anything optional, such as AI or email. Every setting is explained below.

The app is at your address once it's up. Database changes run on start, and `/api/health` answers `{"ok":true,"version":"…"}`. The version also shows at the bottom of the Household page.

On a Synology NAS, follow [Hosting Homefarer on a Synology NAS](synology.md) instead, with https, backups and updates set up from the DSM web pages.

To try it with a sample household (grown-ups, a child, pets, recipes, lists, a meal plan, chores, events and chats), run `docker compose exec app pnpm demo` once and sign in with the accounts it prints. Leave this out on a real install: the demo accounts share a known password.

To build the image from a git checkout instead of downloading it, run `docker compose up -d --build` in the checkout, and the same again after each `git pull`.

## Updates

```bash
docker compose pull
docker compose up -d
```

Before an update changes the database, the app saves a backup of it as it was (`backups/homefarer-pre-update-….dump`), so you can always go back. What changed in each release, and anything you need to do, is in the [changelog](CHANGELOG.md).

By default you get the newest image. To stay on a release line and update only within it, set `HOMEFARER_TAG` in `.env` to a version such as `0.2`, or to `0.2.1` to stay on exactly that release.

To go back to the version you had: stop the app, restore the `pre-update` backup (below), set `HOMEFARER_TAG` to that version, and `docker compose up -d`.

## Backups

Everything Homefarer keeps is in its database, so a database backup is a complete backup. The app makes one every night into the `backups` folder next to `docker-compose.yml`, at `BACKUP_HOUR` (3 by default) in your `TZ`. It keeps the last 7 days (`BACKUP_KEEP_DAYS`) and one a week for 4 weeks before that (`BACKUP_KEEP_WEEKS`). If the server was off at that hour, it makes the backup when it's next on.

Those backups are on the same disk as the database, so copy the `backups` folder somewhere else too: a NAS share, a USB disk, or cloud storage with a tool like [rclone](https://rclone.org). The files hold everything in the app, including email addresses and chats, so keep the copies private.

```bash
docker compose run --rm app backup                 # back up now
docker compose run --rm app backups                # list the backups
docker compose stop app                            # restoring: stop the app first
docker compose run --rm app restore homefarer-2026-12-18_030000.dump
docker compose start app
```

A restore replaces everything in the database with the backup. It saves what was there first, as a `pre-restore` backup, in case you picked the wrong one. To move to a new machine, set it up as above with the same `.env`, copy a backup into its `backups` folder, and restore it there.

## `PUBLIC_URL`: pick your address first

Several things are tied to the address in `PUBLIC_URL`: passkeys, sign-in cookies, invite, password-reset and share links, Google and Apple sign-in, and the contact for push notifications. Pick the final address before people start using the app. Moving to another address later means everyone signs in again, adds a new passkey, re-adds the Home Screen app and turns notifications back on, and old share links stop working.

Run it behind HTTPS for anything beyond your own computer: passkeys, offline use and notifications all need it. The next section has three ways. When the app is open at another address than `PUBLIC_URL`, or without HTTPS, the sign-in screen and the Household page say so.

Who can make an account: by default (`SIGN_UPS=invite`) the first person to sign up, then only people a household invited, by the invited email address. That keeps strangers who find the address from making accounts. Set `SIGN_UPS=open` to let anyone who can reach the server sign up.

The database user in `DATABASE_URL` needs to be able to create roles for the first migration that sets up row-level security (the Docker setup's user can). On a managed database, create the role once yourself with `CREATE ROLE homefarer_app NOLOGIN;` before upgrading.

## HTTPS

The compose file has three ways to put HTTPS in front of Homefarer, each turned on by a line in `.env`. Pick one:

| | Caddy | Tailscale | Cloudflare Tunnel |
| --- | --- | --- | --- |
| Address | Your own domain | `homefarer.<your-tailnet>.ts.net` | Your own domain |
| Who can reach it | Anyone on the internet | Only your own devices, signed in to your Tailscale network | Anyone, or only your family's emails with Cloudflare Access |
| Share links for guests | Work | Only for people on your Tailscale network | Work (with the bypass list below, if you use Access) |
| Needs | A domain pointing at this machine, ports 80 and 443 open on your router | A free Tailscale account and the app on each device | A free Cloudflare account, your domain on Cloudflare |

With any of them, also set `HOMEFARER_LISTEN=127.0.0.1:3000` in `.env`, so plain http on port 3000 is only reachable from the machine itself. Then `docker compose up -d`.

**Caddy.** Point your domain (an A record, or AAAA for IPv6) at the machine, and forward ports 80 and 443 on your router to it. In `.env`:

```
PUBLIC_URL=https://homefarer.example.com
COMPOSE_PROFILES=caddy
```

Caddy gets a certificate from Let's Encrypt on first start and renews it by itself. `docker compose logs caddy` shows how that went.

**Tailscale.** In the [Tailscale admin console](https://login.tailscale.com/admin): under **DNS**, keep **MagicDNS** on and click **Enable HTTPS**; under **Settings → Keys**, generate an auth key. In `.env`:

```
COMPOSE_PROFILES=tailscale
TS_AUTHKEY=tskey-auth-...
PUBLIC_URL=https://homefarer.your-tailnet.ts.net
```

Your tailnet's name is under **DNS** in the admin console. The first visit takes a few seconds while Tailscale gets the certificate. Each family member installs the Tailscale app and joins your network (**Users → Invite users**). Homefarer is never reachable from the internet this way, so this is the safest option for a server at home.

**Cloudflare Tunnel.** No open ports, and [Cloudflare Access](https://developers.cloudflare.com/cloudflare-one/policies/access/) can add a second sign-in in front, so only your family's email addresses reach Homefarer at all. Set it up as below, with the compose file running the connector: in step 2, copy just the token from the command Cloudflare shows, and in step 3 use service `HTTP` and `app:3000`. In `.env`:

```
COMPOSE_PROFILES=cloudflare
CLOUDFLARE_TUNNEL_TOKEN=eyJ...
PUBLIC_URL=https://homefarer.example.com
```

Any other reverse proxy with HTTPS works too: point it at port 3000.

## Cloudflare Tunnel and Access

A [Cloudflare Tunnel](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/) makes the app reachable at your own domain over HTTPS without opening a port on your router. [Cloudflare Access](https://developers.cloudflare.com/cloudflare-one/policies/access/) can then put a second sign-in in front of it, so only your family's email addresses reach Homefarer at all. Neither is required: any reverse proxy with HTTPS works. The examples use `homefarer.example.com`; use your own domain throughout.

**The tunnel**

1. In the [Cloudflare One (Zero Trust) dashboard](https://one.dash.cloudflare.com), go to **Networks → Tunnels** and create a tunnel of type **Cloudflared**.
2. Cloudflare shows a command to run the connector, ending in `--token eyJ...`. Put that token in `.env` as `CLOUDFLARE_TUNNEL_TOKEN`, with `COMPOSE_PROFILES=cloudflare`, so the compose file runs the connector. (Or run the command as shown, on any machine on your network.)
3. Add a public hostname: subdomain `homefarer`, your domain, service `HTTP` and `app:3000` (or `localhost:3000`, or the app's address on your network such as `192.168.1.20:3000`, if you run the connector yourself).
4. Set `PUBLIC_URL=https://homefarer.example.com` in `.env` and run `docker compose up -d`.

**Access for the family**

In the same dashboard, under **Access controls → Applications** (older layouts: **Access → Applications**):

1. **Create new application** → **Self-hosted**. Name it `Homefarer`, and add the public hostname `homefarer.example.com` with the path left empty.
2. Create a policy named `Family`: Action **Allow**, Include **Emails**, with each family member's address. Set the session duration to 1 month, so the Home Screen app doesn't ask for a code every day.
3. For login methods, **One-time PIN** (shown as "Cloudflare" in some layouts) sends a code to the person's email and needs no other account. You can add GitHub or Google as identity providers under **Integrations → Identity providers** too; Access then checks the email on that account.
4. Save.

**Bypass for the paths that must stay public**

Some requests come without an Access sign-in: guests opening a share link, link previews in chat apps, and the sign-in screen asking which sign-in buttons to show (it asks without cookies, so without this you'd only see the password option). Create a second application named `Homefarer public paths`, with a policy of Action **Bypass**, Include **Everyone**, and one public hostname per path below (one path per row, with the same subdomain and domain as the main app):

| Path | Why |
| --- | --- |
| `s/*` | Share link pages |
| `api/public/*` | Share link data, and the sign-in options |
| `_expo/*` | The web app's code, for the share link page |
| `assets/*` | Fonts and images |
| `favicon.ico` | Icon |
| `apple-touch-icon.png` | Icon |
| `share-preview.png` | Link preview image |
| `manifest.webmanifest` | App manifest |

Google sign-in, Google Calendar and notifications don't need a bypass. Add a person's email to the `Family` policy before you invite them to the household, or the invite link stops at Cloudflare's sign-in.

To check: in a private window, `https://homefarer.example.com` should ask for the Access sign-in, and `https://homefarer.example.com/api/public/sign-in-options` should show JSON straight away.

## Checking your server

The first account made on the server sees a **This server** card on its Household page: the version, the address and whether it has https, when the last backup was made, and which of the integrations below are on, with what each one still needs. It has buttons to send a test email and to try the AI. To give the card to other people instead, list their email addresses in `SERVER_ADMINS` (comma-separated). Being on that list doesn't let anyone into another household; it only shows how the server is set up.

## Optional integrations

Everything below starts turned off. The app works fully without any of it.

### Google sign-in and Calendar

Each person can put the meal plan, the family events they can see and the chores they do into their own Google Calendar. Each chore is one repeating event in the calendar of the person it's assigned to; marking it done happens in the app. Cooking a planned meal is a chore too (and, if the household turns it on, cleaning up after), so whoever cooks gets it in their calendar. By default Homefarer asks Google only for the `calendar.app.created` scope, so it can see and change only the "Homefarer" calendar it creates, never anyone's own calendars. Changes a person makes to family events in that calendar come back into Homefarer for everyone, when they next open Events. Disconnecting removes that calendar.

Someone can also choose to see and change their own Google events beside the family's in Events. Only then does Homefarer ask for `calendar.events.owned` (events on calendars they own, not ones only shared with them). Those events are read from Google when the person looks, shown only to them, and never stored by Homefarer. Turning it off in the app stops using the access; the person can remove it entirely in their Google Account.

Setting it up, in [Google Cloud Console](https://console.cloud.google.com), with your project picked at the top left:

1. **APIs & Services → Library**: find **Google Calendar API** and enable it.
2. **[Google Auth Platform](https://console.cloud.google.com/auth/overview)**: click **Get started**. App name `Homefarer`, audience **External**, your email as contact. Under **Branding**, add your domain (such as `example.com`) as an authorized domain.
3. **Data access → Add scopes**: add `https://www.googleapis.com/auth/calendar.app.created`, and `https://www.googleapis.com/auth/calendar.events.owned` if people should be able to show their own calendars.
4. **Audience**: click **Publish app**. In Testing mode, Google stops calendar sync every 7 days. Until Google verifies the app, people see an "unverified app" warning once and can continue past it with **Advanced**.
5. **Clients → Create client**, type **Web application**. Add `<PUBLIC_URL>/api/auth/callback/google` as an authorized redirect URI and `<PUBLIC_URL>` as a JavaScript origin.
6. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in `.env` and run `docker compose up -d`. This also turns on "Sign in with Google".

Then **Connect Google Calendar** on the Household page opens Google's sign-in. A `redirect_uri_mismatch` error means the redirect URI doesn't exactly match `PUBLIC_URL`.

### Email

Set `SMTP_URL` (for example `smtps://user:password@mail.example.com:465`) and `MAIL_FROM` to have Homefarer email household invitations and "forgot password" links. Emails are plain text, with no tracking or remote images. Without email, invites still work: the app shows a link to pass on, and "Forgot password?" is hidden.

### Notifications

The web app can show notifications for new chat messages, when someone in the household starts or finishes a shopping trip, and, for the shopper, when someone asks them for something extra. Each person turns them on per device on the Household page, and can turn the shopping ones off there. They work without setup: the server makes its Web Push key pair the first time and keeps it in the database. Set `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` (`npx web-push generate-vapid-keys`) to manage the keys yourself, and `VAPID_SUBJECT` (a `mailto:` or `https:` address) so push services can contact you.

Notifications go through the browser's push service (Google, Mozilla, Apple or Microsoft). What Homefarer sends is encrypted for the device, so the push service can't read it. The server only delivers to the push services in `PUSH_SERVICE_HOSTS`. The phone apps will get notifications in a later update.

### Passkeys

Passkeys work in the web app with no setup, added from the Household page. They are tied to the host name in `PUBLIC_URL` (see above). Homefarer keeps only the public half of each passkey. The phone apps will get passkeys in a later update.

### Sign in with Apple

1. In the Apple Developer portal, create a Services ID for the web (this is `APPLE_CLIENT_ID`) and add `<PUBLIC_URL>/api/auth/callback/apple` as its return URL.
2. Create a "Sign in with Apple" key and download the `.p8` file.
3. Set `APPLE_CLIENT_ID`, `APPLE_TEAM_ID`, `APPLE_KEY_ID` and `APPLE_PRIVATE_KEY` (the contents of the `.p8` file; `\n` for line breaks is fine). Set `APPLE_APP_BUNDLE_ID` too if the iOS app should accept Apple sign-in.

Homefarer signs the short-lived client secret Apple asks for itself, so there is nothing to renew by hand.

### AI (optional)

AI is off by default, and every feature works without it. What changes when it's on:

| Feature | Without AI | With AI |
| --- | --- | --- |
| Recipe import | Reads web pages that publish recipe data, and PDFs with "Ingredients" and "Method" headings, using rules, and builds the mise en place from the ingredients | Also reads pages and PDFs without that structure, and rewrites each recipe so all prep comes first. Gives an ingredient the name the household already uses for the same thing, and shows each change before saving. Falls back to the rules if the AI fails |
| Recipe tags | Suggestions from simple rules | Also asks the AI, and shows its ideas first |
| Let's build a recipe | Not available | Asks a few questions, suggests three dishes and writes the recipe. Sends the answers, what's in the kitchen if the person starts from that, and the household's dietary needs as one list without names. Nothing is kept on the server until the recipe is saved. Each question, set of ideas and recipe is one AI call |
| Chores from a letter | Not available | Reads photos of a letter into chores and calendar events to check. Sends the photos and today's date, and nobody's name. The photos and the letter's text aren't kept on the server. Each letter is one AI call. Needs a model that can read pictures |
| Weekly check-in | Picks up plain lists like "oat milk, 2 lemons" | A real conversation: understands "some cold cuts, ham or salami maybe?" as one item, asks a useful follow-up, handles "make that 3" or "skip the salami", and answers chit-chat without putting it on the list |
| Home add box | Checks spelling and duplicates against a word list from [Open Food Facts](https://world.openfoodfacts.org) (ODbL) plus the household's own words | A short chat with the same assistant: fixes typos, spots what's already on the list, can change what it just added, and (if the owner turns it on) can look through recipes the person can open |
| Food for thought | Simple facts about the next 7 days of meals | Three short notes, read out by a different member of the household each day |

What is sent: for recipes, only the recipe's text or photos, plus the ingredient names the person's recipes and the household's staples already use, so an import can reuse them (and, for tag ideas, the tag names already used). For a letter, its photos and today's date. For the check-in and the add box, the person's own messages and the assistant's replies in that chat, and the item names on the list; never names or other members' messages. For Food for thought, each meal's day, slot and title, and the tags and ingredients of recipes the person can open; never who eats or planned what. For Let's build a recipe, what's listed in the table above; never whose dietary needs they are.

| Setting | Use |
| --- | --- |
| `AI_PROVIDER=openai-compatible` | Your own model server (Ollama, llama.cpp, vLLM, LM Studio). Set `AI_BASE_URL` (such as `http://host.docker.internal:11434/v1`) and `AI_MODEL`. Everything stays on your hardware. |
| `AI_PROVIDER=anthropic` | Claude. Set `AI_API_KEY`. `AI_MODEL` defaults to `claude-opus-5-5`. `AI_BASE_URL` and a non-Claude `AI_MODEL` are ignored here, so settings left over from trying a local model don't get in the way. |

If the AI doesn't answer, the Home add box says why, and so does the server log.

#### Homefarer managed or self managed

Each household's owner picks where its AI comes from, under **Advanced AI settings** on the Household page:

- **Homefarer managed** uses the AI this server is set up with. When that's Claude (`AI_PROVIDER=anthropic`), the owner can pick Claude Opus, Sonnet or Haiku; without a pick, the household gets `AI_MODEL`. This is where billing and token use will go later.
- **Self managed** uses the household's own account, on its own bill: an API key for Claude (Anthropic), OpenAI or Google Gemini, or an [OpenRouter](https://openrouter.ai) account linked by signing in there (OpenRouter makes a key for Homefarer that can be revoked on its site). With `HOUSEHOLD_AI=any`, also a model server of the household's own, such as Ollama at home. The connection is checked with one small question before it's saved.

A household on its own AI never falls back to the server's: if its key stops working, AI features use the rules until the owner fixes it. Keys are stored encrypted with a key made from `BETTER_AUTH_SECRET` (changing that secret means owners add their keys again) and are never sent back to the app, which only shows the last four characters. Everyone in the household sees which AI is in use.

| `HOUSEHOLD_AI` | Households may use |
| --- | --- |
| `hosted` (default) | Their own Claude, OpenAI, Gemini or OpenRouter account. The server only ever calls those providers' fixed addresses. |
| `any` | Also any address they type in. The server calls it, so only use this where you trust everyone who can sign up not to point it at your local network. |
| `off` | Only the server's AI. |

Each person can make up to 60 AI calls an hour (`AI_LIMIT_PER_HOUR`, 0 for no cap), so a runaway client or a stranger can't run up your AI bill. Over the cap, imports and tags use the simple rules and the chat features say to try again later.

### Text messages (optional)

Off by default. With it on:

- An adult can ask **someone without Homefarer** (a grandparent, a sitter) to help with a family event. They get a plain text, reply in their own words, and their yes or no shows on the event. If they say yes they get a reminder. Anything they ask is passed on to whoever asked them, who can answer from the event.
- Everyone in the household can link **their own phone** (Household, You, Text Homefarer) and answer the weekly check-in by text, or, with AI on, text the Home assistant ("we need milk", "I did the bins").

Replies arrive at `PUBLIC_URL/api/public/texts/incoming`, so whatever sends the texts has to be able to reach your server over https. Each one is checked against the provider's signature, and texts from numbers nobody here knows are dropped without being kept.

| Setting | Use |
| --- | --- |
| `TEXT_PROVIDER=android` | Your own Android phone and SIM, through the open-source [SMS Gateway for Android](https://sms-gate.app) app. Texts cost what your phone plan charges, and no texting company beyond your own carrier sees them. Set `TEXT_GATEWAY_URL`, `TEXT_GATEWAY_USER`, `TEXT_GATEWAY_PASSWORD` and `TEXT_GATEWAY_SIGNING_KEY`. |
| `TEXT_PROVIDER=twilio` | A [Twilio](https://www.twilio.com) number, paid per message. Twilio sees every text and the numbers. Set `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` and `TWILIO_FROM` (the number, or a messaging service's `MG…` id). |
| `TEXT_LIMIT_PER_DAY` | Most texts one household can send in 24 hours (default 100, 0 for no cap). |
| `TEXT_PICTURE_DAYS` | How long pictures from people outside the household are kept (default 30 days, 0 for as long as the event). They're in the database, so in backups too. |

**An Android phone.** Install the app from its site and turn on its local server. `TEXT_GATEWAY_URL` is the phone's address, such as `http://192.168.1.20:8080` (give the phone a fixed address in your router), and the user and password are on the app's Home tab. The signing key is under Settings, Webhooks. Then tell the phone where replies go, once for texts and once for picture messages:

```bash
curl -u USER:PASSWORD -H "Content-Type: application/json" \
  -d '{"url": "https://homefarer.example.com/api/public/texts/incoming", "event": "sms:received"}' \
  http://192.168.1.20:8080/webhooks

curl -u USER:PASSWORD -H "Content-Type: application/json" \
  -d '{"url": "https://homefarer.example.com/api/public/texts/incoming", "event": "mms:downloaded"}' \
  http://192.168.1.20:8080/webhooks
```

For pictures, also give the app its MMS permissions, and turn on mobile data and MMS downloads on the phone. The app leaves out pictures over its own size limit (Settings, Inbox, 1 MB by default).

The phone sends every text it receives to that address, so use a spare phone and SIM rather than your own. The phone's clock has to be right: signatures more than 5 minutes off are refused.

**Twilio.** In the console, open the number's messaging settings and set "A message comes in" to a webhook, `https://homefarer.example.com/api/public/texts/incoming`, with HTTP POST. The address has to match `PUBLIC_URL` exactly, since it's part of the signature. Some countries ask you to register before a number may send texts.

**Stopping it.** Whoever runs the server has a "Text messages" switch on the Household page. Turning it off counts from the next text, with no restart: nothing is sent, reminders included, and texts that arrive aren't read or kept (STOP is still remembered). Tell people who said yes yourself while it's off. Under it are switches for asking people outside the household, for AI reading their replies, for pictures, and for members texting Homefarer.

**Pictures.** With AI on, members can text a photo, such as a handwritten shopping list or an empty pack, and Homefarer uses it like words. Their photos go to your AI and aren't kept. A picture from someone outside the household shows on the event, for whoever sees it; AI uses it only to understand their answer. There's a "Pictures" switch next to the others. Picture messages (MMS) can cost more than texts and don't work with every carrier or country, and photos sent over iMessage or RCS may not arrive. Twilio keeps its own copy of each picture until you delete it there.

Good to know:

- **What someone outside sees:** the words you send them (shown in full before they go), your first name and the household's name. Nothing else about the household, and the AI that reads their reply sees only that conversation.
- **STOP** ends all texts to a number, for every household on the server, until it texts START.
- **A sender's number can be faked.** Someone who knows a member's number could add things to the grocery list or change chores by text, but never see an answer: those go to the real phone.
- Numbers are kept in your database, and are only shown to the household's adults (your own only to you).

### Usage analytics (optional)

For whoever runs the server. Off by default, and in either mode everything stays in this server's database: no third-party script, service or cookie. List who may see the dashboard in `ANALYTICS_ADMINS` (email addresses, comma-separated); they get **Open usage analytics** on the Insights screen. Rows are deleted after `ANALYTICS_RETENTION_DAYS` (180 by default), and signed-in requests can't read them at all: only the server's own connection can. Browsers sending Do Not Track or Global Privacy Control, bots and link previews aren't counted.

**`ANALYTICS=on`: anonymous.** How many people visit, which screens they use and for how long, where visits start, which sites send them, devices and browsers, actions in the app (such as importing a recipe or changing theme), app errors, daily, weekly and monthly active people, and which features (API routes) get used, how often they fail and how long they take. It's built to count, not to follow anyone:

- A visitor is a hash of the IP address and user agent with a random salt that changes every day and is deleted the day after, so the same visitor can't be recognised from one day to the next.
- Signed-in people are counted by a key made from their account with the server's secret, never their id or name.
- Screens are stored by their route (`/lists/[id]`), never with a list, recipe or share-link id. Referrers keep only the other site's host name.
- The Household page tells everyone it's on.

**`ANALYTICS=detailed`: full telemetry.** Everything above, plus:

- A lasting id per device and a session id per sitting in the app (a new one after 30 minutes away), on every screen, action and API call.
- The signed-in account itself, so the dashboard lists **people**, each with a timeline of their sessions: every screen, action, error and API call, with platform, device, browser, app version and country (from Cloudflare's `CF-IPCountry`, when the server is behind it).
- Sessions (count, length, screens per session), new and returning devices, a funnel of how far people get (list, meal plan, recipe, shopping, chores, chat), weekly retention cohorts, the most common paths from screen to screen, and app errors with their stack traces.
- The IP address of every request, and the full user agent. Behind Cloudflare or another reverse proxy, the address comes from `CF-Connecting-IP`, `X-Real-IP` or `X-Forwarded-For`; reached directly, those headers can be made up by the client, so put the server behind a proxy that sets them. The dashboard lists the addresses visits came from, most recently seen first, and each person's latest one. Tap an address for everything recorded from it in the last 30 days, signed in or not, session by session.

Still never stored: anything a person typed. The Household page tells each person their usage is recorded with their account, and gives them **Don't record my usage**: after that nothing of theirs is recorded.

