# Security

Homefarer holds a household's lists, chats, plans and email addresses, so
security problems are taken seriously.

## Reporting a problem

Please report it privately, not in a public issue: on GitHub, open the
**Security** tab of this repository and choose **Report a vulnerability**.
Say what you found, how to reproduce it, and what someone could do with it.
You'll get an answer within a week, and credit in the changelog if you'd like.

Things worth reporting include anyone reaching another household's data, a way
around sign-in or invites, a way past the database's row-level security, and
anything that sends household data somewhere the [privacy
promises](README.md#privacy-and-security) say it doesn't go.

## Supported versions

Fixes go into `main` and the next release. Only the newest release is
supported, so keep your server up to date (see
[Updates](docs/self-hosting/README.md#updates)): the published image is
rebuilt as its base images and dependencies get security fixes.

## For people running a server

- Put Homefarer behind https (see [HTTPS](docs/self-hosting/README.md#https)).
- Keep `.env` and the `backups` folder private: they hold the server's secrets
  and everything in the app.
- Leave `SIGN_UPS=invite` unless you mean anyone who can reach the address to
  make an account.
- The **This server** card on the Household page shows what is turned on.
