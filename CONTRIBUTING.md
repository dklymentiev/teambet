# Contributing

Teambet is a small example app. Fixes and clear improvements are welcome; open an issue first for
anything larger, so we can agree on it before you spend time.

## Setup

See "Run your own copy" in the README. Every change is tested against your own deployed preview
environment: there is no local backend in this repository's workflow.

## Before you send a change

- `cd app && npx next build` passes. It catches prerender errors in seconds.
- `cd app && npx eslint` reports no errors.
- A change to the database is a new migration (`aws amplifygen3 local migration create
  --description "..."`), never an edit of an applied one. Grant every right the change needs
  explicitly; new tables and functions get none by default.
- `tests/rules.mjs` and `tests/run.sh` pass against your preview environment.
- `python3 tools/prepublish.py --self-test` and `python3 tools/prepublish.py` pass on your commit.

## Commits

One change per commit, a message that says what changed and why.
