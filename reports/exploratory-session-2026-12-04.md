# Exploratory testing session: Nebula Casino, 2026-12-04

## 1. Session summary

| | |
|---|---|
| **Charter** | `/explore` with no focus: accounts, wallet, Nebula Reels and responsible gaming (`.claude/commands/explore.md`) |
| **Approach** | Black box. Only `README.md` was read for the business rules. No source, tests, seeded-bug list or git history. |
| **Tools** | `playwright` MCP to drive the UI as a player and to call the HTTP API with `browser_evaluate` + `fetch` for inputs the UI blocks. `nebula-test-data` MCP for setup (`reset_test_data`, `set_limits`, `force_next_spin`, `seed_rng`, `get_player`) and `check_ledger` after every money scenario. |
| **Build** | App already running at `http://localhost:3000`, in the mode prepared for this session. |
| **Duration** | Test activity between 12:33 and 12:37 UTC by server timestamps (MCP-driven, with about 25 scripted probes of 5–15 requests each). |
| **Result** | **5 bugs**: 1 Critical, 2 High, 2 Medium, 0 Low. Plus 6 observations for the product owner. |

### Covered

| Area | What was tried | Outcome |
|---|---|---|
| Accounts | UI registration and login; age boundary (18 today `2008-12-04` / 18 tomorrow `2008-12-05`), future birth date, impossible date `1990-02-31`, non-date; password 7 vs 8 chars; empty, 5 000-char, padded and HTML usernames; look-alike usernames in a different letter case; login error messages; bad token | **BUG-04** (look-alike usernames). Everything else behaved as specified. |
| Wallet | UI deposit and withdrawal; deposit 0, −5, 10.5, `"50"`, `"abc"`, `null`, 10 000, 10 001, 1e20, empty body, `{}`; withdrawal 0, −5, 1.5, `"10"`, above balance, full balance; 5 parallel withdrawals of 400 on a 500 balance; malformed JSON | **BUG-03** (withdrawal `balanceAfter`), **BUG-05** (stack trace). Validation and concurrency were correct. |
| Nebula Reels | UI spin with a forced 100× win; full paytable with forced reels (all 5 three-of-a-kinds, two stars in every position); bet 0, −1, 1.5, `"10"`, 101, 1e9, `null`, 1 and 100; bet above balance (`lowbalance`); spin on a "coming soon" game; seeded RNG; forced spin cleared by reset | **BUG-02** (2× wins missing from ledger). Payout amounts were all correct. |
| Responsible gaming | Daily deposit limit set in UI and via `set_limits`; deposits exactly on the limit, 1 over, and split across several deposits; limit input validation via `PUT /api/limits`; 24 h break from UI; spin, deposit and withdrawal during a break; shortening the break (1 h, 0, −24, 0.001, `"1"`, 99999), overwriting `coolOffUntil` through `PUT /api/limits`; logout and login during a break | **BUG-01** (cumulative limit not enforced). The break could not be bypassed or shortened. |

### Not covered

- The day rollover of `depositedToday` (would need a server clock control the test API does not offer).
- Natural expiry of a break (could be set up with `set_limits coolOffMinutes: -1`, not done for time reasons).
- Accessibility, mobile layout, other browsers. The session ran in Chromium only.
- Session lifetime and token expiry, and logout from several tabs.
- Load and performance beyond the 5-request concurrency check.

---

## 2. Bugs

| ID | Title | Severity |
|---|---|---|
| BUG-01 | Daily deposit limit only checks each deposit on its own, not the daily total | **Critical** |
| BUG-02 | "Two stars" 2× wins are paid but no `win` transaction is recorded | **High** |
| BUG-03 | Every withdrawal records the balance *before* the withdrawal as `balanceAfter` | **High** |
| BUG-04 | Usernames that differ only by letter case can be registered (`PLAYER1` next to `player1`) | **Medium** |
| BUG-05 | Malformed JSON returns an HTML stack trace with server file paths | **Medium** |

---

### BUG-01: Daily deposit limit only checks each deposit on its own, not the daily total

**Severity: Critical.** A player-set responsible-gaming limit is bypassed by ordinary use (two normal deposits), which in a regulated market is a licence-level failure.

**Steps to reproduce**
1. `reset_test_data`
2. `set_limits { username: "player1", dailyDepositLimit: 200 }` (also reproduced by saving 200 on the Limits page in the UI)
3. Log in as `player1` / `Demo1234!` and send (with the session token as `Authorization: Bearer <token>`):
   - `POST /api/wallet/deposit {"amount":201}`
   - `POST /api/wallet/deposit {"amount":200}`
   - `POST /api/wallet/deposit {"amount":1}`
4. `GET /api/me`

**Expected:** the 201 deposit is rejected, the 200 deposit is accepted (exactly on the limit), and the next 1 CR deposit is rejected with `DEPOSIT_LIMIT_EXCEEDED`, because 200 + 1 > 200. `depositedToday` must never exceed 200.

**Actual:** the third deposit is accepted. `depositedToday` is 201, above the limit. The first run with the limit set through the UI accepted 150 + 51 + 50 + 1 = **252 CR** against a 200 CR limit.

**Evidence**
```
POST /api/wallet/deposit {"amount":201} -> 422 {"error":"DEPOSIT_LIMIT_EXCEEDED","message":"This deposit would exceed your daily limit of 200 CR."}
POST /api/wallet/deposit {"amount":200} -> 201 {"transaction":{"id":1,"type":"deposit","amount":200,"balanceAfter":700,...},"balance":700}
POST /api/wallet/deposit {"amount":1}   -> 201 {"transaction":{"id":2,"type":"deposit","amount":1,"balanceAfter":701,...},"balance":701}
GET  /api/me -> 200 {"username":"player1","balance":701,"currency":"CR","limits":{"dailyDepositLimit":200,"coolOffUntil":null},"depositedToday":201}
```
The error message ("This deposit would exceed your daily limit") shows the intent. The single-deposit case is checked, but the amount already deposited today is not added before comparing.

---

### BUG-02: "Two stars" 2× wins are paid but no `win` transaction is recorded

**Severity: High.** Credits enter the player's balance without any ledger entry, so the balance cannot be reconstructed from the transaction history (audit and reconciliation failure). The amount paid is correct, so this is not Critical.

**Steps to reproduce**
1. `reset_test_data`
2. Log in as `player1` in the UI and open **Nebula Reels**
3. `force_next_spin { reels: ["star","moon","star"] }`
4. Bet 10 and click **Spin** (UI shows "You won 20 CR!", header balance 510)
5. `get_player { username: "player1" }` and open the **Wallet** page
6. Repeat with `["comet","star","star"]` and `["star","star","rocket"]`. For comparison, `["rocket","rocket","rocket"]` does create a `win` row.

**Expected:** each round with a payout has a `bet` transaction and a `win` transaction with `amount: 20` and a `balanceAfter` that matches the new balance, like three-of-a-kind wins.

**Actual:** only the `bet` transaction exists. The 20 CR win is added to the balance with no transaction. The next transaction's `balanceAfter` silently includes the unrecorded 20 CR.

**Evidence** (`get_player` after a bet of 1, a bet of 100, then three two-star spins at bet 10, then a rocket win)
```json
{ "id": 4, "type": "bet", "amount": 100, "balanceAfter": 1389 },
{ "id": 5, "type": "bet", "amount": 10,  "balanceAfter": 1379 },   // star-moon-star, win 20, no win tx
{ "id": 6, "type": "bet", "amount": 10,  "balanceAfter": 1389 },   // comet-star-star, win 20, no win tx
{ "id": 7, "type": "bet", "amount": 10,  "balanceAfter": 1399 },   // star-star-rocket, win 20, no win tx
{ "id": 8, "type": "bet", "amount": 10,  "balanceAfter": 1409 },
{ "id": 9, "type": "win", "amount": 500, "balanceAfter": 1909, "meta": { "reels": ["rocket","rocket","rocket"] } }
```
`check_ledger`:
```
"Transaction #6 (bet 10): balanceAfter is 1389, but 1379 - 10 = 1369."
"Transaction #7 (bet 10): balanceAfter is 1399, but 1389 - 10 = 1379."
"Transaction #8 (bet 10): balanceAfter is 1409, but 1399 - 10 = 1389."
```
UI wallet table after one star-moon-star spin shows a single row: `1 | bet | 10 | 490`, while the header balance is 510. Screenshot: `reports/playwright-mcp/evidence-wallet-ledger.png`.

---

### BUG-03: Every withdrawal records the balance before the withdrawal as `balanceAfter`

**Severity: High.** Every withdrawal in the player's history shows the wrong balance, which breaks reconciliation and gives the player a misleading statement. The real balance is debited correctly, so no credits are lost.

**Steps to reproduce**
1. `reset_test_data`
2. Log in as `player1`, open **Wallet**, withdraw 100 (or through the API):
   - `POST /api/wallet/withdraw {"amount":100}`
   - `POST /api/wallet/withdraw {"amount":399}`
   - `POST /api/wallet/withdraw {"amount":1}`
3. `check_ledger { username: "player1" }`

**Expected:** `balanceAfter` equals the balance after the debit: 400, 1, 0.

**Actual:** `balanceAfter` equals the balance before the debit: 500, 400, 1. The `balance` field in the same response is correct.

**Evidence**
```
POST /api/wallet/withdraw {"amount":100} -> 201 {"transaction":{"id":1,"type":"withdrawal","amount":100,"balanceAfter":500,...},"balance":400}
POST /api/wallet/withdraw {"amount":399} -> 201 {"transaction":{"id":2,"type":"withdrawal","amount":399,"balanceAfter":400,...},"balance":1}
POST /api/wallet/withdraw {"amount":1}   -> 201 {"transaction":{"id":3,"type":"withdrawal","amount":1,"balanceAfter":1,...},"balance":0}
```
`check_ledger` on a full-balance withdrawal of 10 600:
```
"Transaction #3 (withdrawal 10600): balanceAfter is 10600, but 10600 - 10600 = 0."
"Current balance is 0, but the last transaction says 10600. Credits disappeared without a ledger entry (difference -10600)."
```
Same in the UI wallet table: `2 | withdrawal | 100 | 510` after withdrawing 100 from 510 (the header shows 410).

---

### BUG-04: Usernames that differ only by letter case can be registered

**Severity: Medium.** It enables impersonation (`PLAYER1` posing as `player1` toward support or other players) and duplicate accounts per person, which weakens KYC and self-exclusion matching. It does not affect money directly.

**Steps to reproduce**
1. `reset_test_data`
2. `POST /api/register {"username":"PLAYER1","password":"Valid1234!","birthDate":"1990-01-01"}`
3. `POST /api/register {"username":"Player1","password":"Valid1234!","birthDate":"1990-01-01"}`
4. `POST /api/login {"username":"PLAYER1","password":"Valid1234!"}`

**Expected:** both registrations are rejected with `409 USERNAME_TAKEN`, because `player1` already exists. Usernames are unique regardless of case.

**Actual:** both are created as separate accounts and can log in. Only an exact-case duplicate is rejected.

**Evidence**
```
POST /api/register {"username":"PLAYER1",...} -> 201 {"username":"PLAYER1"}
POST /api/register {"username":"Player1",...} -> 201 {"username":"Player1"}
POST /api/register {"username":"player1",...} -> 409 {"error":"USERNAME_TAKEN","message":"This username is already taken."}
POST /api/login    {"username":"PLAYER1","password":"Valid1234!"} -> 200 {"token":"44d2…","username":"PLAYER1"}
```

---

### BUG-05: Malformed JSON returns an HTML stack trace with server file paths

**Severity: Medium.** An unauthenticated request discloses internal details (absolute server paths, OS user name, framework and library versions through file names), which helps an attacker. It does not give access to data or money.

**Steps to reproduce**
1. Without logging in: `POST /api/wallet/deposit` with header `Content-Type: application/json` and body `{"amount": 5` (missing closing brace)
2. Same with `POST /api/register` and body `{"username":`

**Expected:** `400` with a JSON body in the API's own error format, for example `{"error":"INVALID_JSON","message":"Request body is not valid JSON."}`, and no stack trace.

**Actual:** `400` with `Content-Type: text/html` and Express's default error page, which contains the full stack trace. This happens before the auth check, so anyone can trigger it.

**Evidence** (local user path redacted as `<…>`)
```
HTTP 400  content-type: text/html; charset=utf-8
SyntaxError: Expected ',' or '}' after property value in JSON at position 12 (line 1 column 13)
    at JSON.parse (<anonymous>)
    at parse (C:\Users\<…>\igaming-qa-ai-lab\node_modules\body-parser\lib\types\json.js:93:21)
    at C:\Users\<…>\igaming-qa-ai-lab\node_modules\body-parser\lib\read.js:194:18
    at invokeCallback (C:\Users\<…>\igaming-qa-ai-lab\node_modules\raw-body\index.js:238:16)
    ...
```

---

## 3. Proposed regression tests

These tests follow the suite's described conventions: `test` and `expect` come from `tests/fixtures.ts`, which resets seed data before each test and provides `loggedInPage` (a browser on the lobby as `player1`). Because this session was black box, the fixture's API client methods were not read. The API tests therefore use Playwright's built-in `request` fixture (the `baseURL` comes from `playwright.config.ts`) and the documented test API for setup. Swapping in the `player` client is a mechanical change.

Shared helper (for example `tests/support/explore-helpers.ts`):

```ts
import { APIRequestContext, expect } from '@playwright/test';

export async function loginAs(request: APIRequestContext, username: string, password = 'Demo1234!') {
  const res = await request.post('/api/login', { data: { username, password } });
  expect(res.status()).toBe(200);
  const { token } = await res.json();
  return { Authorization: `Bearer ${token}` };
}

/** Replays the ledger the same way check_ledger does. */
export function expectLedgerConsistent(startBalance: number, balance: number, txs: any[]) {
  let running = startBalance;
  for (const tx of txs) {
    running += tx.type === 'deposit' || tx.type === 'win' ? tx.amount : -tx.amount;
    expect(tx.balanceAfter, `tx #${tx.id} (${tx.type} ${tx.amount})`).toBe(running);
  }
  expect(balance, 'current balance equals the ledger').toBe(running);
}
```

**BUG-01** (`tests/api/limits/cumulative-deposit-limit.spec.ts`)
```ts
import { test, expect } from '../../fixtures';
import { loginAs } from '../../support/explore-helpers';

test('daily deposit limit counts all deposits made today', async ({ request }) => {
  await request.post('/api/test/players/player1/limits', { data: { dailyDepositLimit: 200 } });
  const headers = await loginAs(request, 'player1');

  expect((await request.post('/api/wallet/deposit', { headers, data: { amount: 150 } })).status()).toBe(201);
  expect((await request.post('/api/wallet/deposit', { headers, data: { amount: 50 } })).status()).toBe(201); // exactly on the limit

  const overLimit = await request.post('/api/wallet/deposit', { headers, data: { amount: 1 } });
  expect(overLimit.status()).toBe(422);
  expect(await overLimit.json()).toMatchObject({ error: 'DEPOSIT_LIMIT_EXCEEDED' });

  const me = await (await request.get('/api/me', { headers })).json();
  expect(me.depositedToday).toBe(200);
  expect(me.balance).toBe(700);
});
```

**BUG-02** (`tests/api/slot/two-stars-ledger.spec.ts`)
```ts
import { test, expect } from '../../fixtures';
import { loginAs, expectLedgerConsistent } from '../../support/explore-helpers';

for (const reels of [['star', 'moon', 'star'], ['comet', 'star', 'star'], ['star', 'star', 'rocket']]) {
  test(`two stars ${reels.join('-')} records a win transaction`, async ({ request }) => {
    const headers = await loginAs(request, 'player1');
    await request.post('/api/test/rng/force', { data: { reels } });

    const spin = await (await request.post('/api/games/nebula-reels/spin', { headers, data: { bet: 10 } })).json();
    expect(spin.win).toBe(20);

    const profile = await (await request.get('/api/test/players/player1')).json();
    const win = profile.transactions.find((t: any) => t.type === 'win' && t.meta?.roundId === spin.roundId);
    expect(win, 'win transaction for the round').toMatchObject({ amount: 20, balanceAfter: 510 });
    expectLedgerConsistent(500, profile.balance, profile.transactions);
  });
}
```

**BUG-03** (`tests/api/wallet/withdrawal-balance-after.spec.ts`, plus a UI check)
```ts
import { test, expect } from '../../fixtures';
import { loginAs, expectLedgerConsistent } from '../../support/explore-helpers';

test('withdrawal records the balance after the debit', async ({ request }) => {
  const headers = await loginAs(request, 'player1');
  for (const [amount, after] of [[100, 400], [399, 1], [1, 0]]) {
    const res = await request.post('/api/wallet/withdraw', { headers, data: { amount } });
    expect(res.status()).toBe(201);
    const body = await res.json();
    expect(body.transaction.balanceAfter).toBe(after);
    expect(body.balance).toBe(after);
  }
  const profile = await (await request.get('/api/test/players/player1')).json();
  expectLedgerConsistent(500, profile.balance, profile.transactions);
});

test('wallet table shows the balance after a withdrawal', async ({ loggedInPage: page }) => {
  await page.getByTestId('nav-wallet').click();
  await page.getByTestId('withdraw-amount').fill('100');
  await page.getByTestId('withdraw-submit').click();
  await expect(page.getByTestId('header-balance')).toHaveText('400');
  await expect(page.getByTestId('tx-1')).toContainText('withdrawal');
  await expect(page.getByTestId('tx-1').getByRole('cell').nth(3)).toHaveText('400');
});
```

**BUG-04** (`tests/api/auth/case-insensitive-username.spec.ts`)
```ts
import { test, expect } from '../../fixtures';

for (const username of ['PLAYER1', 'Player1', 'pLaYeR1']) {
  test(`cannot register look-alike username ${username}`, async ({ request }) => {
    const res = await request.post('/api/register', {
      data: { username, password: 'Valid1234!', birthDate: '1990-01-01' },
    });
    expect(res.status()).toBe(409);
    expect(await res.json()).toMatchObject({ error: 'USERNAME_TAKEN' });
  });
}
```

**BUG-05** (`tests/api/errors/malformed-json.spec.ts`)
```ts
import { test, expect } from '../../fixtures';

for (const path of ['/api/wallet/deposit', '/api/register', '/api/login']) {
  test(`malformed JSON on ${path} returns a JSON 400 without a stack trace`, async ({ request }) => {
    const res = await request.post(path, {
      headers: { 'Content-Type': 'application/json' },
      data: '{"amount": 5',
    });
    expect(res.status()).toBe(400);
    expect(res.headers()['content-type']).toContain('application/json');
    const text = await res.text();
    expect(text).not.toMatch(/SyntaxError|node_modules|at JSON\.parse|[A-Z]:\\/);
    expect(JSON.parse(text)).toHaveProperty('error');
  });
}
```

---

## 4. Observations (questions for the product owner)

1. **Deposit limit can be raised or removed instantly.** `PUT /api/limits {"dailyDepositLimit":null}` removes the limit at once, even during an active break. Most regulators require a cooling period (often 24 h) before a limit increase or removal takes effect, while decreases apply immediately. Is the current behaviour intended?
2. **Withdrawals are allowed during a cool-off break.** The break blocks play and deposits but not withdrawals. That is the usual and player-friendly choice, but it should be written down as a rule so it is tested on purpose.
3. **The test API is open without authentication** (`GET /api/test/players/player1` returns 200 and the full profile without a token). That fits the README ("enabled by default for local testing"), but it means any deployment that forgets `TEST_API=off` exposes every player's data and balance controls. Should it be off by default, or need a secret?
4. **Error message for a missing `dailyDepositLimit`.** `PUT /api/limits {"coolOffUntil":null}` returns `422 INVALID_LIMIT "Limit must be null or a whole number from 1 to 10000."`. The body never mentioned a limit, so the message is confusing. Unknown fields such as `coolOffUntil` are silently ignored (the break could not be changed this way, which is good).
5. **`check_ledger` cascades after one bad entry.** It compares each transaction with the previous recorded `balanceAfter`, so one wrong row (BUG-03) flags the following rows too. Comparing against the replayed running balance would point at only the faulty transaction. This is a tooling note, not an app bug.
6. **Minor:** `/favicon.ico` returns 404 on every page load (console error), and login inputs have no `autocomplete` attributes (Chrome warning). Login errors correctly do not reveal whether a username exists.

### Things that worked well
Amount, bet and limit validation rejected every invalid value tried (0, negative, decimal, string, null, huge, empty body). Five parallel withdrawals of 400 on a 500 balance produced exactly one success. The age boundary was exact (18 today allowed, 18 tomorrow refused). `1990-02-31` was rejected. A running break could not be shortened, and logging out and back in did not end it. `reset_test_data` also cleared a pending forced spin. All five three-of-a-kind multipliers and the 2× two-star payout amounts matched the paytable.
