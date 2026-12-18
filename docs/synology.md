# Hosting Homefarer on a Synology NAS

This guide runs Homefarer on a Synology NAS with Container Manager, and makes it reachable over https from anywhere, so phones work away from home too. It's written for the DS225+ but fits any Intel or AMD Synology ("+" models) on DSM 7.2 or later. Everything is done in the DSM web pages from a Windows (or any) computer. You don't need SSH or a command line.

It takes about 45 minutes the first time.

**What you end up with**

- Homefarer and its Postgres database running as one Container Manager project, with all data in `/volume1/docker/homefarer`.
- An https address such as `https://yourname.synology.me` that works on any phone or computer.
- A database backup every night, copied off the NAS by Hyper Backup.
- One task you run (or schedule) to update to the newest version.

## Before you start

- **DSM 7.2 or later** with **Container Manager** installed (Package Center > Container Manager > Install).
- **Memory.** 2 GB works. 4 GB or more is more comfortable, especially if the NAS also runs other packages. The DS225+ comes with 2 GB and has a slot for one more module.
- **An Anthropic API key** for the AI features (reading recipes from PDFs and web pages, and the weekly check-in chat). Create one at [console.anthropic.com](https://console.anthropic.com) under Settings > API keys, and set a monthly spend limit there. Homefarer uses Claude rather than a model on the NAS because a NAS processor would take minutes per recipe. Only recipe text and check-in messages are sent, never names. You can also leave AI off and add it later.
- **A GitHub account with access to the Homefarer repository**, to let the NAS download the app (step 1).
- **A backup of the NAS itself, if it holds files you can't lose.** Homefarer only reads and writes its own folder, `docker/homefarer`; its containers can't see your other shared folders. But a NAS with one drive is still a single copy of everything on it. Set up Hyper Backup of your important shared folders to a USB drive or a cloud (Synology C2 or similar) before you start, and keep it running.

## Step 1: Let the NAS download Homefarer

GitHub builds a ready-made Homefarer image after every change and keeps it at `ghcr.io/rjfield/homefarer`. While the repository is private, that image is private too, so the NAS needs a read-only key to download it.

1. On GitHub, open your picture > **Settings** > **Developer settings** > **Personal access tokens** > **Tokens (classic)** > **Generate new token (classic)**.
2. Note: `Synology NAS`. Expiration: **No expiration** (or a year, and repeat this step then). Tick only **read:packages**. Click **Generate token** and copy it.
3. In DSM, open **Control Panel** > **Task Scheduler** > **Create** > **Triggered Task** > **User-defined script**.
   - General: Task `ghcr login`, User **root**, untick **Enabled**.
   - Task Settings > Run command (replace the two parts in capitals):
     ```sh
     echo YOUR_TOKEN | docker login ghcr.io -u YOUR_GITHUB_USERNAME --password-stdin
     ```
   - Click **OK**, select the task, click **Run**, then **Action** > **View Result**. It should say `Login Succeeded`.
4. **Delete the task** (select it > **Delete**), so the token doesn't stay visible in Task Scheduler. The NAS keeps the login.

Once the repository is public, the image can be made public too (GitHub > your profile > **Packages** > homefarer > **Package settings** > **Change visibility**), and this step isn't needed.

## Step 2: Make the folder and settings

1. Open **File Station**. In the `docker` shared folder (Container Manager made it), create a folder `homefarer`, and inside it a folder `db`.
2. From the [`deploy/synology`](../deploy/synology) folder of the repository, download these four files and upload them into `docker/homefarer`:
   - `docker-compose.yml`
   - `env.template`
   - `backup.sh`
   - `update.sh`
3. Make the two secrets. On Windows, open **PowerShell** (Start menu > type PowerShell) and paste this line. Run it twice and keep both results:
   ```powershell
   $b = New-Object byte[] 32; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); -join ($b | % { $_.ToString('x2') })
   ```
4. Open `env.template` in a text editor (Notepad is fine) and fill in:
   - `POSTGRES_PASSWORD` = the first result.
   - `BETTER_AUTH_SECRET` = the second result.
   - `PUBLIC_URL` = the https address from step 4. If you follow the recommended option, that's `https://` plus the DDNS name you'll pick, such as `https://fieldhome.synology.me`. Decide it now: passkeys are tied to it.
   - `AI_API_KEY` = your Anthropic API key. (Or set `AI_PROVIDER=off` to start without AI.)
5. Save it as `.env` (dot, then env, nothing else) and upload it to `docker/homefarer`. If you edited the copy on the NAS, rename it to `.env` in File Station.
6. **Save a copy of `.env` in your password manager.** The database can't be fully restored without `BETTER_AUTH_SECRET`.

## Step 3: Start Homefarer in Container Manager

1. Open **Container Manager** > **Project** > **Create**.
2. Project name: `homefarer`. Path: **Set path** > `docker/homefarer`. Source: **Use existing docker-compose.yml** (it finds the one you uploaded).
3. Skip the Web Portal setting (the https address comes in step 4). Click **Next**, then **Done**. Container Manager downloads Postgres and Homefarer and starts both.
4. After a minute, **Container** should show `homefarer-db` and `homefarer-app` as running, and `homefarer-app` as healthy. If not, select it > **Details** > **Log** (see [Troubleshooting](#troubleshooting)).

Homefarer only listens on the NAS itself (port 3000), not on your network, so it isn't reachable until step 4 puts https in front of it.

## Step 4: Reach it over https from anywhere

There are two ways. **We recommend option A**, the Synology address with a free certificate.

| | A. Synology DDNS + reverse proxy (recommended) | B. Tailscale |
| --- | --- | --- |
| Family and guests need | Nothing, just the address | The Tailscale app on every device, signed in to your network |
| Shared recipe and list links for guests | Work | Only for people on your Tailscale network |
| Router | Forward port 443 to the NAS | No changes, no open ports |
| Setup | All in DSM, about 15 minutes | DSM plus Tailscale's website, about 15 minutes |
| Exposure | Homefarer is on the internet, behind its own sign-in | Only your devices can reach it |

Option A is what a household app needs day to day: everyone just opens the address, guest links work, and Google sign-in and the future phone apps work with a normal web address. Homefarer itself is the only thing exposed, and it requires a sign-in for everything except links you share on purpose. **Choose B if the NAS holds your only copy of important files**: an open port means the NAS's web server faces the internet, and internet-facing NASes are a common ransomware target, so a DSM security bug would matter far more. Also choose B if you'd rather open no port at all, or if your internet provider doesn't give you a reachable home address (some fibre and mobile providers don't; the test at the end of option A tells you).

A third way, if you have your own domain on Cloudflare, is a **Cloudflare Tunnel**: no open port and nothing to install on phones, with an optional extra sign-in from Cloudflare Access in front. The [README](../README.md#reaching-it-from-outside-your-home-cloudflare-tunnel-and-access-optional) covers it; on the NAS, run its `cloudflared` connector as one more container on the **host** network (so it can reach Homefarer on the NAS itself) and point the tunnel at `http://localhost:3000`.

### Option A: Synology DDNS, Let's Encrypt and the reverse proxy

**Give the NAS an address**

1. **Control Panel** > **External Access** > **DDNS** > **Add**.
2. Service provider: **Synology**. Hostname: pick a name, such as `fieldhome`, with `synology.me`. This must match `PUBLIC_URL` in `.env`.
3. Sign in with your Synology account if asked. Tick **Get a certificate from Let's Encrypt and set it as default certificate** and **Enable Heartbeat**. Click **OK**. After a minute the status shows **Normal**.

**Point the address at Homefarer**

4. **Control Panel** > **Login Portal** > **Advanced** > **Reverse Proxy** > **Create**.
   - Reverse proxy name: `Homefarer`.
   - Source: Protocol **HTTPS**, Hostname `fieldhome.synology.me` (yours), Port **443**. Tick **Enable HSTS**.
   - Destination: Protocol **HTTP**, Hostname `localhost`, Port **3000**.
5. Open the **Custom Header** tab > **Create** > **WebSocket**. (This keeps lists and chats updating live.) Click **Save**.
6. **Control Panel** > **Security** > **Certificate** > **Settings**. Next to the `fieldhome.synology.me` entry for Homefarer, choose the `synology.me` certificate. Click **OK**.

**Open the door in your router**

7. In your router's settings, find **Port forwarding** (sometimes "Virtual server" or "NAT"). Add a rule: external port **443** TCP to the NAS's IP address, internal port **443**. (The NAS's address is in DSM > Control Panel > Network > Network Interface.)
8. **Don't** forward ports 5000 or 5001. Those are the DSM admin pages and should stay home-only.
9. If the certificate in step 3 didn't come through, also forward port **80** to the NAS (Let's Encrypt uses it to check the address), then click **Control Panel** > **Security** > **Certificate** > the certificate > **Renew certificate**.

**Lock the NAS down a bit**

10. **Control Panel** > **Security** > **Protection**: tick **Enable auto block** (for example, block after 10 attempts in 5 minutes).
11. Turn on 2-factor sign-in for your DSM admin account (your name top right > **Personal** > **Security** > **2-factor authentication**).

**Test it.** On your phone, turn Wi-Fi off and open `https://fieldhome.synology.me`. You should see the Homefarer sign-in page with a padlock. If it doesn't load on mobile data but does at home, your provider may not allow incoming connections: use option B.

### Option B: Tailscale

1. In **Package Center**, install **Tailscale** (or the newest version from [Tailscale's Synology page](https://tailscale.com/kb/1131/synology)) and open it. Sign in (or create a free Tailscale account).
2. On [login.tailscale.com](https://login.tailscale.com/admin/dns) > **DNS**: make sure **MagicDNS** is on, and click **Enable HTTPS** under HTTPS Certificates.
3. On the **Machines** page, note your NAS's full name, such as `ds225.tail1234.ts.net`. Set `PUBLIC_URL=https://ds225.tail1234.ts.net` in `.env`, then in Container Manager > **Project** > homefarer > **Action** > **Stop**, then **Build** to start it with the new address.
4. **Control Panel** > **Task Scheduler** > **Create** > **Triggered Task** > **User-defined script**. Task `Tailscale https`, User **root**, Event **Boot-up**. Run command:
   ```sh
   /var/packages/Tailscale/target/bin/tailscale serve --bg 3000
   ```
   Click **OK**, then select it and click **Run** once.
5. Install the Tailscale app on each family member's phone and computer, and invite them in the Tailscale admin console (**Users** > **Invite users**), or sign their devices in to your account.
6. With Tailscale on, open `https://ds225.tail1234.ts.net` on a phone.

## Step 5: First sign-in and the iPhone

1. Open your https address and **Create account**. The first person makes the household, then invites the others from the **Household** tab.
2. **On iPhone:** open the address in Safari, tap **Share** > **Add to Home Screen**. Homefarer then opens like an app, full screen, and can show notifications (turn them on in the Household tab).
3. The native iPhone app currently has its server address built in. A build pointed at your NAS sets `EXPO_PUBLIC_SERVER_URL` to the same https address; a server-address screen in the app will replace that later.

## Backups

Two layers: a nightly copy of the database on the NAS, and Hyper Backup taking those copies (and your settings) off the NAS.

Why not just back up the `db` folder? Postgres writes to those files all the time, so a copy taken while it runs may not restore. `backup.sh` asks Postgres for a consistent copy instead.

**Nightly database copy**

1. **Control Panel** > **Task Scheduler** > **Create** > **Scheduled Task** > **User-defined script**.
2. General: Task `Homefarer backup`, User **root**. Schedule: **Daily**, first run time **03:00**.
3. Task Settings > Run command:
   ```sh
   sh /volume1/docker/homefarer/backup.sh
   ```
   Optionally tick **Send run details by email** > **only when the script terminates abnormally**.
4. Click **OK**, select it and click **Run** once. A file like `homefarer-2026-12-17_0300.dump` appears in `docker/homefarer/backups`. Copies older than 14 days are deleted automatically.

**Copy off the NAS with Hyper Backup**

1. Install **Hyper Backup** from Package Center and create a **Data backup task**.
2. Destination: a USB drive, another NAS, or a cloud (Synology C2 Storage, or others in the list). A copy that isn't in your house is best.
3. Folders: expand `docker` > `homefarer` and tick **backups**. Also tick the `homefarer` folder's own files (`.env`, `docker-compose.yml`), but leave **db** unticked.
4. Schedule it daily at **04:00**, after the database copy. Turn on backup rotation.

**Restoring** (rarely needed, and the one place you'd use SSH or ask for help):

```sh
cd /volume1/docker/homefarer
sudo docker stop homefarer-app
sudo docker exec -i homefarer-db pg_restore -U homefarer -d homefarer --clean --if-exists < backups/homefarer-2026-12-17_0300.dump
sudo docker start homefarer-app
```

On a fresh NAS, set up steps 1 to 3 first with the **same `.env`**, let Homefarer start once (it creates the empty database), then run the commands above.

## Updates

Every change merged into Homefarer is tested and then published as `ghcr.io/rjfield/homefarer:latest`. `update.sh` backs up the database, downloads the newest image, restarts the app on it (database changes run by themselves on start), and deletes old images.

1. **Control Panel** > **Task Scheduler** > **Create** > **Scheduled Task** > **User-defined script**.
2. Task `Homefarer update`, User **root**. Schedule: weekly, for example **Sunday 04:30**, or untick **Enabled** to only run it by hand.
3. Run command:
   ```sh
   sh /volume1/docker/homefarer/update.sh
   ```
4. To update now, select the task and click **Run**. **Action** > **View Result** shows what happened.

To stay on one version instead of following every change, set `HOMEFARER_IMAGE=ghcr.io/rjfield/homefarer:1.2` (a released version) in `.env`. To go back after a bad update, set the previous version there and restore the backup that `update.sh` made just before.

Postgres stays on version 17 (`postgres:17`). Moving to a newer major version needs a backup and restore, so don't change that line on its own.

Keep DSM, Container Manager and Tailscale updated through DSM's own update settings.

## Troubleshooting

Container logs are in **Container Manager** > **Container** > select a container > **Details** > **Log**.

| What you see | What to do |
| --- | --- |
| Project creation says `denied` or `unauthorized` for `ghcr.io/rjfield/homefarer` | Step 1 didn't take. Run the login task again and check its result says `Login Succeeded`, then **Project** > homefarer > **Build**. |
| `homefarer-app` keeps restarting, log says `Invalid configuration` | A value in `.env` is missing or wrong. The log names it. `PUBLIC_URL` must start with `https://` and have no `/` at the end. |
| Log mentions `ANTHROPIC_API_KEY` | `AI_PROVIDER=anthropic` with no `AI_API_KEY`. Add the key, or set `AI_PROVIDER=off`. |
| `homefarer-db` log says `permission denied` | Delete and recreate the `db` folder in File Station (it must be empty on first start), then **Build** again. |
| The address shows a DSM page or "page not found" | The reverse proxy hostname doesn't match the address, or port 443 isn't forwarded to the NAS. |
| Sign-in loops back to the sign-in page | `PUBLIC_URL` doesn't exactly match the address in the browser. |
| Lists and chats don't update live | The WebSocket custom header is missing from the reverse proxy rule (option A step 5). |
| Changed `.env` but nothing changed | Container Manager > **Project** > homefarer > **Action** > **Stop**, then **Build**. Settings are read when the containers are created. |

## Optional extras

The main [README](../README.md#self-hosting) covers these. Add the settings to `.env`, then stop and build the project:

- **Email** for invitations and password resets: `SMTP_URL` and `MAIL_FROM`.
- **Google sign-in and Calendar**: `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, with `<PUBLIC_URL>/api/auth/callback/google` as the redirect URI.
- **Sign in with Apple**: the `APPLE_*` settings.
