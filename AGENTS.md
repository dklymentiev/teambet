# Notes for coding agents and contributors

- `app/` is the Next.js app; run Amplify commands from there. `app/AGENTS.md` holds the rules that
  Next.js itself writes for agents; keep it.
- The backend is the SQL in `app/migrations/`. Add a new migration for every change; never edit an
  applied one. Row-level security is on for every table, and no role has rights until a migration
  grants them.
- Rules that touch several rows (bets, verdicts, joining a team) live in SQL functions with
  `security definer set search_path = ''`, not in the browser.
- Pages are client components that talk to the backend through `src/lib/backend.ts`. There is no
  server code; keep it that way unless a feature cannot work without it.
- Tests run against a deployed environment (`tests/`). After client-side navigation Next.js keeps
  the previous page in the document, hidden: select only visible elements in browser tests.
- Before committing: `npx next build` in `app/`, and `python3 tools/prepublish.py` on the commit.
