# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [0.1.0] - 2026-12-04

### Added

- Teams with an invite link and code, bets with a deadline and the asker's verdict, a month
  timeline, a feed, a hall of fame and a share card for every bet.
- The backend as three SQL migrations: tables, row-level security, and the functions that place
  bets, settle them and compute balances and standings.
- Database rule checks and browser tests that run against a deployed environment.
