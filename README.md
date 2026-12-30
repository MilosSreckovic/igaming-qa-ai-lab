# iGaming QA AI Lab

[![Tests](https://github.com/MilosSreckovic/igaming-qa-ai-lab/actions/workflows/tests.yml/badge.svg)](https://github.com/MilosSreckovic/igaming-qa-ai-lab/actions/workflows/tests.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

AI-assisted QA for an iGaming product, built with **Claude Code**, **Playwright** and **MCP** (Model Context Protocol).

**Live test report:** https://milossreckovic.github.io/igaming-qa-ai-lab/ (published by CI on every push to `main`)

![A self-excluded player can still deposit: a seeded bug replayed in the demo app](docs/images/bug-self-exclusion.gif)

*One finding from the AI session, replayed by a script against the app with seeded bugs: a self-excluded player can still deposit.*

## At a glance

| | |
|---|---|
| **185 tests** | API, E2E, accessibility, visual and performance, all green on the correct app |
| **8 of 8 seeded bugs** | caught by the suite, and found by a black-box AI session ([what it was told](docs/seeded-bugs.md#results-of-the-second-round-eight-bugs-december-30-2026)) |
| **1 unplanned defect** | found by the AI and then fixed |
| **Custom MCP server** | 8 tools that let an AI agent set up test situations |

## Architecture

```mermaid
flowchart LR
    subgraph AI["AI-assisted testing"]
        CC["Claude Code<br/>/explore charter"]
        PMCP["Playwright MCP"]
        TMCP["nebula-test-data MCP<br/>(custom)"]
    end
    subgraph SUT["Nebula Casino"]
        UI["Web UI"]
        API["REST API"]
        TEST["Test API<br/>data and RNG control"]
    end
    PW["Playwright suite"]
    CI["GitHub Actions"]
    PAGES["HTML report<br/>on GitHub Pages"]

    CC --> PMCP --> UI
    CC --> TMCP --> TEST
    UI --> API
    PW --> UI
    PW --> API
    PW --> TEST
    CI -->|"push, PR, weekly"| PW
    CI --> PAGES
    CC -.->|"findings become tests"| PW
```

## Screenshots

| Lobby | Slot game |
|---|---|
| ![Lobby](docs/images/lobby.png) | ![Nebula Reels after a win](docs/images/slot.png) |
| **Responsible gaming** | **Published test report** |
| ![Responsible gaming page](docs/images/limits.png) | ![Playwright HTML report](docs/images/report.png) |

The repository contains:

1. **Nebula Casino**: a small demo casino app used as the system under test. It uses virtual credits only and has no real money.
2. **Playwright test suite**: 134 API tests and 32 E2E tests for accounts, wallet, game and responsible-gaming rules, plus 9 accessibility, 7 visual-regression and 3 performance tests.
3. **AI-assisted testing**: Claude explores the app through Playwright MCP, a custom MCP server lets it control test data, and eight seeded bugs (switched off by default) give it something to find.

4. **CI and reporting**: GitHub Actions runs the type check and the suite on every push, checks that the suite still **fails** against the buggy app, and publishes the HTML report on GitHub Pages.

> Status: all planned steps are done. See the [roadmap](#roadmap).

## AI-assisted testing in one minute

| Piece | File | Role |
|---|---|---|
| Custom MCP server | [`mcp/test-data-server.ts`](mcp/test-data-server.ts) | 8 tools: `reset_test_data`, `get_player`, `set_balance`, `set_limits`, `set_play_time`, `seed_rng`, `force_next_spin`, `check_ledger` |
| Playwright MCP | [`.mcp.json`](.mcp.json) | Lets Claude drive the browser like a player |
| Test charter | [`.claude/commands/explore.md`](.claude/commands/explore.md) | `/explore`: black-box rules, heuristics, bug report format |
| Seeded bugs | [`src/server/bugs.ts`](src/server/bugs.ts) | 8 realistic iGaming defects, enabled with `npm run dev:buggy` |

```
npm test           -> 178 passed      (correct app; 185 on Linux/CI, which adds the visual tests)
npm run test:buggy -> 19 failed       (the suite catches all 8 seeded bugs)
/explore           -> the first AI session found all 5 bugs that existed then, including 2 the
                      scripted suite had missed; those became regression tests
                      second session: all 8 seeded bugs, plus 1 real defect nobody had planted
```

Full walkthrough: [docs/ai-assisted-testing.md](docs/ai-assisted-testing.md). Bug list (spoilers): [docs/seeded-bugs.md](docs/seeded-bugs.md).

## Demo app: Nebula Casino

| Area | What it does | Business rules worth testing |
|---|---|---|
| Accounts | Register, log in, log out | Age 18+ only, unique usernames, password of 8+ characters |
| Lobby | Game list | Only available games can be opened |
| Wallet | Deposit, withdraw, transaction history | Whole credits only, max 10,000 per deposit, no withdrawal above the balance, every transaction records `balanceAfter` |
| Nebula Reels | Original 3-reel slot, bets of 1–100 CR | Three of a kind pays 5×–100×, exactly two stars pay 2×, no bet above the balance |
| Responsible gaming | Daily deposit limit, cool-off break (1 h / 24 h / 7 days) | Deposits over the daily limit are blocked, and play and deposits are blocked during a break |
| Self-exclusion | 6 months, 1 year or 5 years, with an explicit confirmation | Blocks play and deposits, can be extended but never shortened or cancelled, withdrawals always stay possible |
| Reality check | Optional reminder every 15, 30 or 60 minutes of play | Blocks the next spin until the player confirms a summary (time, wagered, won, net). Logging out does not restart the clock, a 30 minute pause does. A due reminder must be confirmed before the setting can change |

These follow the spirit of common regulatory requirements, simplified for a demo. They are not a compliance reference.

### Run it

Requires Node.js 20+.

```bash
npm install
npm run dev
```

Open http://localhost:3000.

### Test accounts

| Username | Password | Balance |
|---|---|---|
| `player1` | `Demo1234!` | 500 CR |
| `lowbalance` | `Demo1234!` | 2 CR |
| `newbie` | `Demo1234!` | 0 CR |

All state is in memory and resets when the server restarts.

### Test API

Enabled by default for local testing. Start with `TEST_API=off` to disable it.

| Endpoint | Purpose |
|---|---|
| `POST /api/test/reset` | Restore the seed players and clear all data |
| `POST /api/test/players/:username/balance` `{ balance }` | Set a balance directly |
| `GET /api/test/players/:username` | Read a profile with all transactions |
| `POST /api/test/players/:username/limits` `{ dailyDepositLimit?, coolOffUntil?, selfExcludedUntil?, realityCheckMinutes? }` | Set limits directly |
| `POST /api/test/players/:username/play-time` `{ minutes, idleMinutes? }` | Pretend the player has been playing this long, so reality checks can be tested without waiting |
| `POST /api/test/rng/seed` `{ seed }` | Make slot outcomes reproducible |
| `POST /api/test/rng/force` `{ reels: [s1, s2, s3] }` | Force the next spin's result |

Symbols: `comet`, `moon`, `planet`, `rocket`, `star`.

Controlling the RNG and test data is what makes casino logic testable. Without it, a test that checks a 100× win could not be run on demand.

## Tests

```bash
npx playwright install chromium   # once
npm test                          # everything (starts its own server on port 3100)
npm run test:api                  # API tests only
npm run test:e2e                  # browser tests only
npm run test:a11y                 # accessibility checks (axe-core)
npm run test:visual               # visual regression, Linux only (CI or Docker)
npm run test:perf                 # API latency and concurrency checks
npm run report                    # open the last HTML report
```

| Suite | What it covers |
|---|---|
| `tests/api/errors` | malformed requests get a clean JSON error without stack traces or file paths |
| `tests/api/auth` | registration rules, **look-alike usernames**, **age boundary (turns 18 today / tomorrow)**, login, sessions, no password data in responses |
| `tests/api/wallet` | deposit and withdrawal rules, boundaries, **ledger replay** (every `balanceAfter` must match) |
| `tests/api/slot` | **data-driven paytable** with forced reels, bet limits, bet/win ledger entries, seeded RNG |
| `tests/api/limits` | daily deposit limit boundaries, cool-off break rules, **a break can never be shortened** |
| `tests/api/self-exclusion` | periods, required confirmation, what is blocked and what stays open, extending against shortening |
| `tests/api/reality-check` | **time boundaries (one minute before / exactly on the interval)**, the summary numbers, confirming, attempts to skip a reminder |
| `tests/e2e/*` | login, registration, wallet, slot and responsible-gaming flows through the real UI |
| `tests/a11y` | **axe-core on every screen** (WCAG 2.0/2.1 A and AA, including error states), plus a keyboard-only login |
| `tests/visual` | **screenshot comparison** of the main screens, with timestamps masked and data seeded |
| `tests/performance` | **spin latency** (300 sequential spins, p95 budget), **read endpoints** while the ledger grows, and **100 parallel spins** whose balance and ledger must still add up |

The performance checks are a guard, not a load test: budgets are generous (a 100 ms p95 against about 3 ms measured locally) so slow CI runners do not cause noise, but a real slowdown is caught. I confirmed that by temporarily adding a 150 ms delay to the spin handler, which made the latency test fail. The measured numbers are attached to every test in the HTML report. The parallel test uses a fixed RNG seed, so against the buggy app it deterministically fails on the `ledger-gap` bug as well, a second way the suite catches it. A real load test would use a tool such as k6 against a deployed environment.

Accessibility testing found two real problems in the demo app: the purple buttons (white text) and the logo did not meet the 4.5:1 contrast ratio. Both were fixed in the stylesheet. Automated rules catch only part of the accessibility problems, so they complement a manual check.

Visual baselines are **Linux screenshots**, because fonts render differently on every operating system. That is why the visual project only runs in CI (and in the Playwright Docker image), not on Windows or macOS. To regenerate them after an intended UI change, run the **Tests** workflow manually with `update_snapshots` ticked, download the `visual-baselines` artifact and commit the images.

How the suite is built:
- **Page Object Model** in `tests/support/pages.ts`: selectors are in one place, specs read like user stories.
- **Fixtures** in `tests/fixtures.ts`: every test starts from reset seed data. `player` is an API client logged in as `player1`, and `loggedInPage` is a browser already on the lobby.
- **Deterministic randomness**: tests force the slot result or seed the RNG through the test API instead of hoping for a win.
- **API-driven setup**: tests set balances and limits through the API and verify the result in the UI. This is faster and less flaky than clicking through setup.
- Tests run one at a time because the app keeps its state in memory.

### Continuous integration

[`.github/workflows/tests.yml`](.github/workflows/tests.yml) runs on every push and pull request:

1. `npm ci` and the TypeScript type check
2. the full suite against the correct app, which must be **all green**
3. the same suite against the app with the 8 seeded bugs, which must **fail**. If it ever passes, the suite has stopped catching the bugs and the build goes red.
4. the HTML report is uploaded as an artifact, and on `main` it is published to GitHub Pages

It also runs on a schedule, **every Monday at 02:00 UTC**. If a scheduled run fails, the workflow opens a GitHub issue (or comments on the open one), and GitHub emails the repository owner. Pull requests into `main` cannot be merged until the `test` check is green (branch protection).

### Bugs found by this suite

Building the suite and the MCP tooling found real defects in the demo app, and all of them are fixed:

1. **Impossible birth date accepted**: `1990-02-31` was silently converted to 3 March because JavaScript rolls the date over. Fixed with a round-trip check.
2. **Cool-off break could be shortened**: starting a 1 hour break while on a 7 day break replaced the longer one. A running break can now only be extended.
3. **Look-alike usernames**: `PLAYER1` could register next to `player1`. Usernames are now unique regardless of case.
4. **Stack trace on malformed JSON**: Express's default error page leaked internal paths. The API now returns a JSON `400`.
5. **Test data leaking between tests**: a forced spin survived `POST /api/test/reset`. The reset now clears the slot state too.
6. **Slow response undid a player's choice**: on the limits page, a late server response reset the reality-check selection to "Off", so the wrong value was saved. It only showed on the slower CI runner. Now covered by a test that delays the response on purpose.
7. **Impossible age accepted**: a birth date in 1800 passed registration, because only the minimum age was checked. Found by the second AI session, fixed with an upper limit of 120 years.

Items 3 and 4 were kept as switchable seeded bugs, because they are exactly the kind the scripted suite does not catch.

## Project structure

```
src/server/
  app.ts     REST API (auth, wallet, limits, game, test API)
  store.ts   in-memory players, sessions and transactions
  slot.ts    Nebula Reels rules and paytable
  rng.ts     seeded RNG (mulberry32)
  seed.ts    test players
  bugs.ts    seeded-bug switches (off by default)
public/      frontend (plain HTML/CSS/JS with data-testid attributes)
mcp/
  test-data-server.ts   custom MCP server (stdio)
  check-servers.ts      npm run mcp:check, a smoke test for both MCP servers
.mcp.json               MCP servers for Claude Code
.claude/commands/       /explore test charter
docs/                   AI testing walkthrough and the seeded-bug list
tests/
  api/       API specs
  e2e/       browser specs
  support/   API client and Page Objects
  fixtures.ts
playwright.config.ts
```

## Roadmap

- [x] **1. Demo app**: accounts, wallet, slot with controllable RNG, responsible-gaming limits, test API
- [x] **2. Playwright tests**: E2E and API suites, Page Object Model, fixtures, data-driven tests
- [x] **3. AI-assisted QA**: Playwright MCP exploratory sessions, a custom MCP server for test data, and seeded bugs for the AI to find
- [x] **4. CI and reporting**: GitHub Actions, HTML report on GitHub Pages
- [x] **5. Quality gates**: weekly scheduled run with a failure alert, protected `main` branch
- [x] **6. Wider coverage**: accessibility, visual regression and performance checks
- [x] **7. Self-exclusion and reality checks**, with three more seeded bugs
- [x] **8. Second AI exploratory session** against all eight bugs

## Disclaimer

This is a learning and portfolio project. It does not process real money and is not a real gambling product.
