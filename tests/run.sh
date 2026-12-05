#!/usr/bin/env bash
# Run the browser tests against a deployed environment, then delete what the run created.
#   CHROME=/path/to/chrome TB_SITE=https://<site> ./run.sh [preview|production]
# Needs the AWS CLI v2 with Amplify Gen 3 signed in to your account, Node.js 22.12+ and a
# Chrome or Chromium binary. The backend URL and publishable key come from `backend info`.
# Without Docker, pass a local psql 16+ for the cleanup query: PSQL=/usr/bin/psql.
set -uo pipefail
ENV="${1:-preview}"
HERE="$(cd "$(dirname "$0")" && pwd)"
cd "$HERE/../app"
INFO="$(aws amplifygen3 backend info --env "$ENV" --output json)" || exit 1
export TB_BACKEND_URL="$(node -e 'console.log(JSON.parse(require("fs").readFileSync(0)).BackendUrl)' <<<"$INFO")"
export TB_PUBLISHABLE_KEY="$(node -e 'console.log(JSON.parse(require("fs").readFileSync(0)).PublishableKey)' <<<"$INFO")"
export TB_SITE="${TB_SITE:?set TB_SITE to the site URL of $ENV}"
export CHROME="${CHROME:?set CHROME to a Chrome or Chromium binary}"
export TB_SHOTS="${TB_SHOTS:-$HERE/shots-$ENV}"
export TB_RUN="$(node -e 'console.log(require("crypto").randomBytes(3).toString("hex"))')"

(cd "$HERE" && node --test --test-reporter=spec --test-concurrency=1 e2e.test.mjs)
STATUS=$?

# Cleanup, pass or fail. The team is "E2E team <run>", users teambet-e2e-<run>-<name>@example.com.
# Game rows go by SQL; sign-in users only through the CLI (the database role cannot touch auth).
echo "cleanup of run $TB_RUN in $ENV"
TEAM="E2E team $TB_RUN"
aws amplifygen3 db query "begin;
  delete from public.bets where market_id in (select k.id from public.markets k join public.teams t on t.id = k.team_id where t.name = '$TEAM');
  delete from public.markets where team_id in (select id from public.teams where name = '$TEAM');
  delete from public.members where team_id in (select id from public.teams where name = '$TEAM');
  delete from public.teams where name = '$TEAM';
  commit;" --env "$ENV" ${PSQL:+--psql "$PSQL"} | tail -1
for n in alice bob cara stranger; do
  aws amplifygen3 backend user delete --env "$ENV" --email "teambet-e2e-$TB_RUN-$n@example.com" --yes 2>&1 | tail -1
done
exit $STATUS
