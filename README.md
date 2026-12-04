# iGaming QA AI Lab

AI-assisted QA for an iGaming product, built with **Claude Code**, **Playwright** and **MCP** (Model Context Protocol).

The repository contains:

1. **Nebula Casino**: a small demo casino app used as the system under test. It uses virtual credits only and has no real money.
2. **Playwright test suite** *(coming next)*: E2E and API tests for wallet, game and responsible-gaming rules.
3. **AI-assisted testing** *(planned)*: Claude explores the app through Playwright MCP, and a custom MCP server lets it control test data.

> Status: step 1 of 4 is done (demo app). See the [roadmap](#roadmap).

## Demo app: Nebula Casino

| Area | What it does | Business rules worth testing |
|---|---|---|
| Accounts | Register, log in, log out | Age 18+ only, unique usernames, password of 8+ characters |
| Lobby | Game list | Only available games can be opened |
| Wallet | Deposit, withdraw, transaction history | Whole credits only, max 10,000 per deposit, no withdrawal above the balance, every transaction records `balanceAfter` |
| Nebula Reels | Original 3-reel slot, bets of 1–100 CR | Three of a kind pays 5×–100×, exactly two stars pay 2×, no bet above the balance |
| Responsible gaming | Daily deposit limit, cool-off break (1 h / 24 h / 7 days) | Deposits over the daily limit are blocked, and play and deposits are blocked during a break |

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
| `POST /api/test/players/:username/limits` `{ dailyDepositLimit?, coolOffUntil? }` | Set limits directly |
| `POST /api/test/rng/seed` `{ seed }` | Make slot outcomes reproducible |
| `POST /api/test/rng/force` `{ reels: [s1, s2, s3] }` | Force the next spin's result |

Symbols: `comet`, `moon`, `planet`, `rocket`, `star`.

Controlling the RNG and test data is what makes casino logic testable. Without it, a test that checks a 100× win could not be run on demand.

## Project structure

```
src/server/
  app.ts     REST API (auth, wallet, limits, game, test API)
  store.ts   in-memory players, sessions and transactions
  slot.ts    Nebula Reels rules and paytable
  rng.ts     seeded RNG (mulberry32)
  seed.ts    test players
public/      frontend (plain HTML/CSS/JS with data-testid attributes)
```

## Roadmap

- [x] **1. Demo app**: accounts, wallet, slot with controllable RNG, responsible-gaming limits, test API
- [ ] **2. Playwright tests**: E2E and API suites, Page Object Model, fixtures, data-driven tests
- [ ] **3. AI-assisted QA**: Playwright MCP exploratory sessions, a custom MCP server for test data, and seeded bugs for the AI to find
- [ ] **4. CI and reporting**: GitHub Actions, HTML report on GitHub Pages

## Disclaimer

This is a learning and portfolio project. It does not process real money and is not a real gambling product.
