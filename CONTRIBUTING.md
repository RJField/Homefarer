# Contributing to Homefarer

Thanks for wanting to help. Homefarer is a privacy-first household app, and
contributions of every size are welcome: bug reports, fixes, translations,
docs and features.

## Before you start

- **Bugs and ideas:** open an issue first, so we can agree on the approach
  before you spend time on code. For small, obvious fixes, a pull request on
  its own is fine.
- **Security problems:** don't open a public issue. Follow
  [SECURITY.md](SECURITY.md) instead.
- **Bigger features:** check the [roadmap](docs/ROADMAP.md) and open an issue
  describing what you want to build. Some features touch privacy, sharing or
  the data model, and those are worth talking through first.

## Setting up

The [Development](README.md#development) section of the README covers
installing, running the server and app, and running the tests. In short, you
need Node 22+, pnpm 10 and Postgres.

## Making a change

1. Fork the repository and create a branch from `main`.
2. Keep the change focused: one fix or feature per pull request.
3. Follow the project's principles:
   - **Private by default.** New data belongs to its owner until they share
     it. Every table belongs to a household, a person or a parent row (see
     the README for how `data-ownership.test.ts` checks this).
   - **Works without AI.** AI features are optional, and the app has to keep
     working, with a plain fallback, when AI is off.
   - **Self-hostable.** Don't add a dependency on a hosted service that a
     self-hoster can't replace or turn off.
   - **Follow the app's design principles**, listed below.
4. Add or update tests for what you changed.
5. Before you push, run:

   ```bash
   pnpm typecheck
   pnpm lint
   TEST_DATABASE_URL=postgres://user:pass@localhost:5432/homefarer_test pnpm test
   ```

   If you changed `apps/server/src/db/schema`, generate a migration with
   `pnpm db:generate` and check it with `pnpm db:check origin/main`.
6. Add a line to the **Unreleased** section of [CHANGELOG.md](CHANGELOG.md)
   if people using or running Homefarer will notice the change.
7. Open a pull request that says what changed and why, with screenshots for
   anything visible in the app.

## Design principles

- **The main action of a screen gets the primary button on top.** Each screen
  has one thing people come to it for most, and that action is a full-width
  primary button near the top, where it's found without scrolling: "Plan menu"
  in the Kitchen, "Shop now" in the Pantry. Don't repeat it as smaller
  buttons further down the screen.

## Contributor License Agreement

Before your first pull request can be merged, you need to sign the
[Contributor License Agreement](CLA.md). You sign once, by replying to your
pull request with the comment a bot will ask for, and it covers all your
future contributions.

Why: Homefarer is open source under the AGPL-3.0, and the maintainer also
plans to offer it as a hosted service. The CLA lets the project do both, and
keeps open the option to change the licence later without tracking down
every past contributor. You keep the copyright in your work, and the CLA
promises that your contribution will always also be available under an open
source licence.

## Licence

By contributing, you agree that your contributions are licensed as described
in the [CLA](CLA.md), and that they are distributed as part of Homefarer
under the [GNU Affero General Public License v3.0](LICENSE).

## Code of conduct

Be kind and assume good intent. Harassment, personal attacks and
discriminatory language aren't welcome in issues, pull requests or anywhere
else in the project, and the maintainer may remove comments or block people
who don't follow this.
