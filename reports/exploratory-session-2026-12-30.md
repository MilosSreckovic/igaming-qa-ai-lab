# Exploratory session, Nebula Casino, 2026-12-30

## 1. Session summary

**Charter:** black-box exploration of all areas of the app at http://localhost:3000, judged against the business rules in `README.md`. Earlier reports, source, tests and git history were not read.

**Duration:** about 5 minutes of testing (19:46 to 19:51 UTC).

**Result:** 9 bugs: 4 Critical, 3 High, 1 Medium, 1 Low.

**Covered**

| Area | What was tried |
|---|---|
| Accounts | Registration, login, logout, age 18 today and tomorrow, birth date formats, username and password boundaries, look-alike names, reserved object names, login errors, repeated failed logins |
| Wallet | Deposit and withdrawal boundaries, invalid types, over-balance, parallel requests, ledger replay, history in UI, access to another player's data |
| Nebula Reels | All five three-of-a-kind payouts, two stars in all positions, bet limits and invalid bets in UI and API, bet above balance, parallel spins, double click |
| Daily limit | Under, over, several deposits, invalid values, raise and remove |
| Cool-off | Invalid lengths, shortening, blocked and open actions, re-login, expiry |
| Self-exclusion | Confirmation, invalid periods, shortening, extending, blocked and open actions, re-login, expiry |
| Reality check | 14/15 minute boundary, 29/30 minute pause, invalid intervals, changing the setting, early confirm, re-login, reload |
| Lobby and layout | Unavailable games through the API, 375 px width on lobby and wallet |

**Not covered:** the daily limit rolling over at midnight (no clock control), accessibility, visual regression, performance, other browsers, session expiry, and whether an old token survives a second login.

**About the regression tests:** they have **not been run**. `npm test` starts its own server, and the instruction was not to start the app. To keep the session black box, `tests/fixtures.ts` was not opened, so the tests use only `test`, `expect` and the built-in `request` fixture, and log in themselves. The assertions follow responses observed on port 3000.

## 2. Bugs

Requests use `Authorization: Bearer <token>` from `POST /api/login {"username":"player1","password":"Demo1234!"}`. Start each with `reset_test_data`.

### BUG-01: A self-excluded player can still deposit

**Severity: Critical.** The main protection for a player at risk does not stop money coming in.

**Steps**
1. `set_limits {username:"player1", selfExclusionDays:180}`
2. Log in, open Wallet, deposit 250. (API: `POST /api/wallet/deposit {"amount":250}`)

**Expected:** the deposit is rejected with a self-exclusion error.
**Actual:** "Deposit of 250 CR successful." Spins are correctly rejected with `403 SELF_EXCLUDED`, withdrawals stay open.
**Evidence:** `GET /api/me` afterwards: `{"balance":750,"limits":{"selfExcludedUntil":"2027-06-28T19:49:59.553Z",...},"depositedToday":250}`

### BUG-02: Self-exclusion can be shortened

**Severity: Critical.** A 5 year exclusion can be cut to 6 months, which the rules say is never possible.

**Steps**
1. `POST /api/limits/self-exclusion {"months":60,"confirm":true}`
2. `POST /api/limits/self-exclusion {"months":6,"confirm":true}`

The same form on the Limits page stays available while excluded.

**Expected:** the second request is rejected, or the end date stays in 2031.
**Actual:** `200`, the end date moves earlier.
**Evidence:** first response `"selfExcludedUntil":"2031-12-30T19:48:23.354Z"`, second `"selfExcludedUntil":"2027-06-30T19:48:23.358Z"`.

### BUG-03: The daily deposit limit applies to each deposit, not to the day's total

**Severity: Critical.** Any limit can be exceeded without bound by splitting deposits.

**Steps**
1. `set_limits {username:"player1", dailyDepositLimit:100}`
2. In Wallet deposit 101 (rejected), then 100, then 1.

**Expected:** the deposit of 1 is rejected, because 100 was already deposited today.
**Actual:** it succeeds. Ten parallel deposits of 100 against a limit of 100 all returned `201`.
**Evidence:** `get_player`: `"dailyDepositLimit":100, "depositedToday":101, "balance":601`

### BUG-04: Two-star wins are credited without a transaction

**Severity: Critical.** Credits appear in the balance that no ledger entry explains.

**Steps**
1. `force_next_spin {reels:["star","star","moon"]}`
2. Spin with bet 10.
3. `check_ledger {username:"player1"}`

**Expected:** a `bet` of 10 and a `win` of 20.
**Actual:** the UI says "You won 20 CR!" and the balance goes from 500 to 510, but the history holds only the bet, with `balanceAfter` 490. The next bet of 10 records `balanceAfter` 500. All three two-star positions behave this way. Three-of-a-kind wins are recorded.
**Evidence:** history after two spins: `#2 bet 10 -> 500`, `#1 bet 10 -> 490`, no `win` row. From a longer run, `check_ledger`: `"Transaction #12 (bet 10): balanceAfter is 2300, but 2290 - 10 = 2280."`

### BUG-05: A withdrawal records the balance from before the withdrawal

**Severity: High.** The balance itself is correct, but every withdrawal writes a false audit record.

**Steps**
1. On a fresh player1 deposit 100, then withdraw 50.
2. `check_ledger {username:"player1"}`

**Expected:** the withdrawal's `balanceAfter` equals the new balance.
**Actual:** it equals the old balance.
**Evidence:** `POST /api/wallet/withdraw` returned `{"transaction":{"type":"withdrawal","amount":50,"balanceAfter":599},"balance":549}` (player1 had already bet 1). `check_ledger`: `"Transaction #3 (withdrawal 50): balanceAfter is 599, but 599 - 50 = 549."`

### BUG-06: Logging in again clears a due reality check

**Severity: High.** A player can skip every reminder and restart the play clock.

**Steps**
1. `set_limits {username:"player1", realityCheckMinutes:15}`
2. Spin once, then `set_play_time {username:"player1", minutes:15}`
3. Open Nebula Reels: the reminder shows and Spin is disabled.
4. Log out, log in, open Nebula Reels.

**Expected:** the reminder is still due. README: "Logging out does not restart the clock".
**Actual:** no reminder, the spin succeeds, and time, wagered and net are back to 0. A second login without logging out does the same.
**Evidence:** before: `"realityCheck":{"due":true,"minutesPlayed":15,"wagered":1,"won":0,"net":-1}`; after: `"realityCheck":{"due":false,"minutesPlayed":0,"wagered":0,"won":0,"net":0}`

### BUG-07: Usernames that differ only in letter case can be registered

**Severity: High.** It allows impersonation and a second account next to a restricted one.

**Steps**
1. `POST /api/register {"username":"PLAYER1","password":"Demo1234!","birthDate":"1990-01-01"}` (`Player1` works too)

**Expected:** `409 USERNAME_TAKEN`.
**Actual:** `201 {"username":"PLAYER1"}`. The new account has its own balance and no limits. In the run, it was created while `player1` was self-excluded, and it could deposit.

### BUG-08: Error responses expose stack traces and server file paths

**Severity: Medium.** It reveals the framework, library files and the server's directory layout, including the OS user name.

**Steps**
1. `fetch('/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:'{bad'})`

**Expected:** a JSON `400` with no internal details.
**Actual:** an HTML page with the stack trace. The same happens for a body of `null` (400), a 2 MB body (413), an unknown charset (415) and a badly encoded URL (400).
**Evidence:** `<pre>SyntaxError: Expected property name or &#39;}&#39; in JSON at position 1 ... at JSON.parse (<anonymous>) ... at parse (C:\Users\<redacted>\...`

### BUG-09: Impossible birth dates are accepted

**Severity: Low.** No age rule is broken, but the identity data is clearly false.

**Steps**
1. `POST /api/register` with `"birthDate":"1800-01-01"` (also `"0001-01-01"`).

**Expected:** `422 INVALID_BIRTH_DATE`.
**Actual:** `201`, account created. The upper age limit is for the product owner to set.

## 3. Proposed regression tests

Suggested file: `tests/api/exploratory-2026-12-30.spec.ts`. Not run.

```ts
import type { APIRequestContext } from '@playwright/test';
import { test, expect } from '../fixtures';

const PASSWORD = 'Demo1234!';

async function login(request: APIRequestContext, username = 'player1') {
  const res = await request.post('/api/login', { data: { username, password: PASSWORD } });
  expect(res.status()).toBe(200);
  const { token } = await res.json();
  return { Authorization: `Bearer ${token}` };
}

test.beforeEach(async ({ request }) => {
  await request.post('/api/test/reset');
});

test('BUG-01: deposits are blocked during self-exclusion', async ({ request }) => {
  const headers = await login(request);
  await request.post('/api/limits/self-exclusion', { headers, data: { months: 6, confirm: true } });

  const res = await request.post('/api/wallet/deposit', { headers, data: { amount: 1 } });

  expect(res.status()).toBe(403);
  expect((await res.json()).error).toBe('SELF_EXCLUDED');
});

test('BUG-02: self-exclusion cannot be shortened', async ({ request }) => {
  const headers = await login(request);
  const long = await request.post('/api/limits/self-exclusion', { headers, data: { months: 60, confirm: true } });
  const { selfExcludedUntil } = await long.json();

  await request.post('/api/limits/self-exclusion', { headers, data: { months: 6, confirm: true } });

  const me = await (await request.get('/api/me', { headers })).json();
  expect(me.limits.selfExcludedUntil).toBe(selfExcludedUntil);
});

test('BUG-03: the daily limit counts all deposits of the day', async ({ request }) => {
  const headers = await login(request);
  await request.put('/api/limits', { headers, data: { dailyDepositLimit: 100 } });
  const first = await request.post('/api/wallet/deposit', { headers, data: { amount: 100 } });
  expect(first.status()).toBe(201);

  const second = await request.post('/api/wallet/deposit', { headers, data: { amount: 1 } });

  expect(second.ok()).toBe(false);
  const me = await (await request.get('/api/me', { headers })).json();
  expect(me.balance).toBe(600);
});

test('BUG-04: a two-star win is recorded in the ledger', async ({ request }) => {
  const headers = await login(request);
  await request.post('/api/test/rng/force', { data: { reels: ['star', 'star', 'moon'] } });

  await request.post('/api/games/nebula-reels/spin', { headers, data: { bet: 10 } });

  const transactions = await (await request.get('/api/transactions', { headers })).json();
  expect(transactions).toContainEqual(expect.objectContaining({ type: 'win', amount: 20, balanceAfter: 510 }));
});

test('BUG-05: a withdrawal records the balance after it', async ({ request }) => {
  const headers = await login(request);

  const res = await request.post('/api/wallet/withdraw', { headers, data: { amount: 50 } });

  expect((await res.json()).transaction.balanceAfter).toBe(450);
});

test('BUG-06: logging in again does not clear a due reality check', async ({ request }) => {
  const headers = await login(request);
  await request.put('/api/limits/reality-check', { headers, data: { minutes: 15 } });
  await request.post('/api/games/nebula-reels/spin', { headers, data: { bet: 1 } });
  await request.post('/api/test/players/player1/play-time', { data: { minutes: 15 } });
  await request.post('/api/logout', { headers });

  const again = await login(request);
  const res = await request.post('/api/games/nebula-reels/spin', { headers: again, data: { bet: 1 } });

  expect(res.status()).toBe(403);
  expect((await res.json()).error).toBe('REALITY_CHECK_DUE');
});

for (const username of ['PLAYER1', 'Player1']) {
  test(`BUG-07: ${username} is taken because player1 exists`, async ({ request }) => {
    const res = await request.post('/api/register', {
      data: { username, password: PASSWORD, birthDate: '1990-01-01' },
    });

    expect(res.status()).toBe(409);
    expect((await res.json()).error).toBe('USERNAME_TAKEN');
  });
}

test('BUG-08: malformed JSON gets a JSON error without internals', async ({ request }) => {
  const res = await request.post('/api/login', {
    headers: { 'Content-Type': 'application/json' },
    data: Buffer.from('{bad'),
  });

  expect(res.status()).toBe(400);
  expect(res.headers()['content-type']).toContain('application/json');
  expect(await res.text()).not.toMatch(/node_modules|SyntaxError| at /);
});

test('BUG-09: an impossible age is rejected', async ({ request }) => {
  const res = await request.post('/api/register', {
    data: { username: 'ancient', password: PASSWORD, birthDate: '1800-01-01' },
  });

  expect(res.status()).toBe(422);
  expect((await res.json()).error).toBe('INVALID_BIRTH_DATE');
});
```

## 4. Observations and questions for the product owner

1. **Which build is on port 3000?** README says the full suite is green against the correct app and that some rules above are covered by it. It also describes a mode with seeded bugs. Several findings may come from that mode. If so, these tests could already pass on the server `npm test` starts.
2. A daily limit can be raised or removed immediately (100 to 1000, then a 500 deposit), also during a break. Should increases wait for a cooling period?
3. There is no rate limit or lockout on login: 20 wrong passwords, then the right one worked at once.
4. A password of eight spaces is accepted.
5. `__proto__` and `constructor` are accepted as usernames. No fault was seen, but should they be reserved?
6. The test API needs no authentication (`POST /api/test/rng/force` returned `204`). This is documented for local use; it must be off anywhere shared.
7. The reality check blocks only spins. Deposits and withdrawals stay open while it is due, which matches the README. Is that intended for deposits?

## Session notes

- The browser tool wrote its own snapshot and console files to `reports/playwright-mcp/`.
- Test data was reset at the end of testing. No other project files were changed.
