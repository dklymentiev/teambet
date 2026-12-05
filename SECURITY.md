# Security

## Reporting a vulnerability

Please use GitHub's private vulnerability reporting on this repository ("Report a vulnerability"
under the Security tab). Do not open a public issue for a security problem.

## What the app protects, and what it does not

Teambet uses play money only; no real money or payment data is involved.

- Every table has row-level security. A signed-in user reads only the teams they belong to, and
  other players' bets stay hidden until betting closes.
- Bets, verdicts and team changes go only through SQL functions that check membership, deadlines
  and balances in one transaction; nobody has direct write rights on those tables.
- Signed-out visitors may call one function, `market_card`, which returns a bet's question, team
  name and pool totals by its random id, and nothing about who bet.

Not covered: rate limiting and abuse of sign-up, which depend on the hosting backend's own
settings, and anything about your AWS account, OAuth app and secrets, which you configure.

Only the latest version on the default branch is supported.
