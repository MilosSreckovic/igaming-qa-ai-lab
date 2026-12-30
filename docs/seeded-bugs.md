# Seeded bugs (spoilers)

> **AI testers: do not read this file.** The `/explore` session is black-box on purpose.

The app has eight deliberate defects: five from the first version and three added with self-exclusion and reality checks. All of them are **off by default**, so `npm run dev` and `npm test` run the correct app.

| How | Command |
|---|---|
| App with every bug on | `npm run dev:buggy` |
| Regression suite against the buggy app | `npm run test:buggy` |
| Only some bugs | set `BUGS=limit-bypass,ledger-gap` before `npm run dev` |

## The bugs

| ID | Area | Severity | What goes wrong | Caught by the regression suite? |
|---|---|---|---|---|
| `limit-bypass` | Responsible gaming | **Critical** | The daily deposit limit only checks the current deposit, not what was already deposited today. Ten deposits of 100 pass a limit of 100. | Yes: 3 tests in `api/limits.spec.ts` |
| `ledger-gap` | Wallet / game | **High** | A "two stars" win is added to the balance without a `win` transaction, so money appears that the ledger cannot explain. | Yes: the seeded ledger test in `api/slot.spec.ts` (`check_ledger` finds it too) |
| `withdraw-balance-after` | Wallet | **Medium** | A withdrawal transaction records the balance *before* the withdrawal as `balanceAfter`. The balance is right, the history is wrong. | Yes: 2 tests in `api/wallet.spec.ts` |
| `username-case` | Accounts | **High** | `PLAYER1` can register next to `player1`. Someone can pose as another player, which also matters for support, chargebacks and KYC. | Yes, **since the AI session**: 4 tests in `api/auth.spec.ts` |
| `error-leak` | Security | **Medium** | Malformed JSON gets an HTML error page with a stack trace that shows internal file paths. | Yes, **since the AI session**: 4 tests in `api/errors.spec.ts` |
| `exclusion-deposit` | Responsible gaming | **Critical** | A self-excluded player cannot play but can still deposit. | Yes: `api/self-exclusion.spec.ts` and `e2e/player-protection.spec.ts` |
| `exclusion-shorten` | Responsible gaming | **Critical** | Starting a 6 month exclusion during a 5 year one replaces it, so the exclusion gets shorter. | Yes: `api/self-exclusion.spec.ts` |
| `reality-check-reset` | Responsible gaming | **High** | Logging in again restarts the play clock, so a player can avoid every reminder. | Yes: `api/reality-check.spec.ts` |

The last three were written by the same author, at the same time, as the tests that catch them. That the suite catches them shows the tests work, not that the suite would find unknown bugs. The fair comparison is whether a black-box AI session finds them without seeing this file.

## Results of the first round (five bugs, December 4, 2026)

| Run | Before the AI session | After the AI session |
|---|---|---|
| `npm test` (correct app) | 111 passed | **121 passed** |
| `npm run test:buggy` | 6 failed, **3 of 5 bugs caught** | 14 failed, **5 of 5 bugs caught** |

## How the story went

1. The scripted suite was written first and caught 3 of the 5 bugs.
2. The AI exploratory session (`/explore`, Playwright MCP plus the test-data MCP server) found **all 5**, including the 2 the suite had missed: look-alike usernames and the stack-trace leak. The report is in [`reports/exploratory-session-2026-12-04.md`](../reports/exploratory-session-2026-12-04.md).
3. Those two bugs became regression tests, so the suite caught all 5.

## Results of the second round (eight bugs, December 30, 2026)

A new black-box session, about 5 minutes of testing, report in [`reports/exploratory-session-2026-12-30.md`](../reports/exploratory-session-2026-12-30.md).

| Seeded bug | Report ID |
|---|---|
| `exclusion-deposit` | BUG-01 |
| `exclusion-shorten` | BUG-02 |
| `limit-bypass` | BUG-03 |
| `ledger-gap` | BUG-04 |
| `withdraw-balance-after` | BUG-05 |
| `reality-check-reset` | BUG-06 |
| `username-case` | BUG-07 |
| `error-leak` | BUG-08 |

It found **8 of 8**, and also BUG-09: a birth date in 1800 was accepted. That one was not seeded. It is fixed and covered by tests.

How much this proves: the session did not read the source, tests, this file or earlier reports, but it did read `README.md`. The README states the business rules, says that there are eight seeded bugs, and its "Bugs found" list names two of them (look-alike usernames and the stack-trace leak). Those two were therefore hinted. A stricter round would give the tester the business rules only.

Current numbers: `npm test` 178 passed (185 on Linux), `npm run test:buggy` 19 failed, 8 of 8 bugs caught.

That is the point of the demo: scripted tests check what we thought of in advance, exploratory testing finds what we did not think of, and every bug it finds feeds back into the scripted suite.
