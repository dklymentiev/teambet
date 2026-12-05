# Teambet

A betting game for a team, with play money. Somebody asks "Will the new website launch before
December 12?", everyone bets coins on Yes or No, nobody sees the other bets until betting closes,
and the person who asked calls the result. Winners split the pot.

Live at [teambet.amplify.app](https://teambet.amplify.app). The step-by-step story of how it was
built is in [AWS Amplify Gen 3 Review: Building a Real App, Step by Step](https://klymentiev.com/blog/aws-amplify-gen-3-hands-on-review).

If this repository helped you, please give it a star: it helps other people find a working
Amplify Gen 3 example.

It is a small, complete example of an app on **AWS Amplify Gen 3**: Next.js hosting, managed
PostgreSQL, Better Auth and PostgREST. There is no server code. The browser calls the database API
with the user's session, and Postgres enforces every rule through row-level security and a few SQL
functions.

## What is in it

```
app/                      the Next.js app that Amplify builds and hosts
  amplify.jsonc           app config: environments, build, sign-in
  migrations/             the whole backend: tables, row-level security, SQL functions
  src/app/                pages: home, team, bet, invite link, share card
  src/lib/                the backend client, session handling, data access
  assets/                 fonts for the share card (SIL Open Font License, see assets/OFL-*.txt)
tests/
  rules.mjs               checks the database rules against a deployed backend
  e2e.test.mjs            browser tests: every button on every page, desktop and phone
  run.sh                  runs the browser tests and deletes what they created
tools/prepublish.py       pre-publish check: nothing private in what the repository ships
```

How the game works in the database:

- Everyone starts with 1,000 coins. The balance is never stored: it is 1,000 minus your stakes
  plus your winnings, computed by `balance_of`.
- Nobody may insert a bet directly. `place_bet` locks the player's row, checks the deadline and
  the balance and inserts the bet in one transaction. `settle_market` lets only the asker call the
  result, and only once.
- Teams are private: every table has row-level security, and a member sees only their teams.
  Other players' bets stay hidden until betting closes.
- `market_card` is the one function open to signed-out visitors. It returns the team name, the
  question and the two pool totals for one bet, so a pasted link gets a preview image.

## Run your own copy

You need an AWS account, the [AWS CLI v2](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html)
with the Amplify Gen 3 commands (`aws amplifygen3`), Node.js 22.12 or later, and a GitHub account
for sign-in.

1. Install and create the app with its two environments, preview and production:

   ```bash
   cd app
   npm ci
   aws amplifygen3 create
   ```

2. Create a GitHub OAuth app. Its callback URL is the **backend** URL, not the site:
   `<backend URL>/auth/callback/github`; `aws amplifygen3 backend info` prints the backend URL.
   An OAuth app takes up to 10 callback URLs, so one app can serve both environments.

3. In `app/amplify.jsonc`, put your OAuth app's client id in `clientId` and your site addresses in
   `trustedOrigins`. Then store the client secret. The command reads it from standard input:

   ```bash
   aws amplifygen3 var set GITHUB_CLIENT_SECRET --secret --scope BACKEND -e preview -e production
   ```

4. Deploy. The deploy builds in the cloud and applies the migrations:

   ```bash
   aws amplifygen3 deploy                     # preview
   aws amplifygen3 deploy --env production
   ```

   Your production address exists only after its first deploy, so add it to `trustedOrigins` and
   to the OAuth app afterwards and deploy both environments again.

The database tools (`db query`, `db lint`) use Docker by default. Without Docker, pass a local
`psql` 16 or later: `aws amplifygen3 db lint --env preview --psql /usr/bin/psql`.

## Tests

Both suites run against a deployed environment and create their own throwaway users with email
and password, which the backend allows next to GitHub sign-in.

```bash
cd tests
npm ci
# the database rules
TB_BACKEND_URL=<backend URL> TB_PUBLISHABLE_KEY=<publishable key> node rules.mjs
# the browser tests, with cleanup afterwards
CHROME=/path/to/chrome TB_SITE=https://<your site> ./run.sh preview
```

`aws amplifygen3 backend info --output json` prints the backend URL and the publishable key. The
publishable key is meant for frontends and is not a secret.

## License

MIT, see [LICENSE](LICENSE). The fonts in `app/assets` are under the SIL Open Font License 1.1.
