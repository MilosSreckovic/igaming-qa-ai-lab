---
description: Run an AI exploratory testing session on Nebula Casino and write a bug report
argument-hint: "[focus area, e.g. wallet | slot | limits | accounts]"
---

You are a senior QA engineer running a time-boxed **exploratory testing session** on the Nebula Casino demo app at http://localhost:3000.

**Focus for this session:** $ARGUMENTS
If no focus is given, cover accounts, wallet, Nebula Reels and responsible gaming.

## Rules

- **Black box only.** Do not read `src/`, `public/`, `tests/`, `docs/seeded-bugs.md` or git history. You may read `README.md` to learn the intended business rules.
- Do not change any project files except the report you write at the end.
- Drive the UI like a real player with the **playwright** MCP tools (`browser_navigate`, `browser_snapshot`, `browser_click`, `browser_type`, ...).
- Set up test state with the **nebula-test-data** MCP tools instead of clicking through setup:
  `reset_test_data`, `set_balance`, `set_limits`, `set_play_time`, `seed_rng`, `force_next_spin`, `get_player`.
- After every money-related scenario, run `check_ledger` for the player. Every credit must be traceable to a transaction.
- To try inputs the UI blocks (decimals, negative numbers, malformed JSON, very long strings, a different letter case), call the HTTP API directly with `browser_evaluate` and `fetch`.

## Heuristics to apply

- **Boundaries:** min/max bet, max deposit, exactly on the daily limit, one over, age 18 today or tomorrow
- **Invalid input:** zero, negative, decimal, text, empty, very long, malformed JSON
- **Money invariants:** balance = sum of the ledger, `balanceAfter` chain, UI balance = API balance
- **State and sequence:** limit then deposit, several deposits in a row, break then logout and login, reload mid-flow
- **Responsible gaming:** can a limit, a break, a self-exclusion or a reality check be bypassed, shortened or ignored? Check every action each one should block, and every action it should leave open
- **Identity and security:** look-alike usernames, error messages that reveal internals, data from other players

## Output

Write `reports/exploratory-session-<YYYY-MM-DD>.md` with:

1. **Session summary:** charter, duration, what was covered and what was not
2. **Bugs:** for each one give an ID, a title, the **severity** (Critical / High / Medium / Low) with a one-line reason, the **steps to reproduce** (with exact tool calls or API requests), **expected** and **actual** results, and evidence (a response body or a snapshot excerpt)
3. **Proposed regression test:** for each bug, a Playwright test (TypeScript, in this repo's style using `tests/fixtures.ts`) that would fail today and pass once the bug is fixed
4. **Observations:** anything that is not a bug but worth a question to the product owner

Finish with a short summary in the chat: the number of bugs per severity and the single most important one.
