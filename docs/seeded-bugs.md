# Seeded bugs (spoilers)

> **AI testers: do not read this file.** The `/explore` session is black-box on purpose.

The app has five deliberate defects. All of them are **off by default**, so `npm run dev` and `npm test` run the correct app.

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
| `username-case` | Accounts | **High** | `PLAYER1` can register next to `player1`. Someone can pose as another player, which also matters for support, chargebacks and KYC. | **No** |
| `error-leak` | Security | **Medium** | Malformed JSON gets an HTML error page with a stack trace that shows internal file paths. | **No** |

## Results

```
npm test           -> 111 passed
npm run test:buggy -> 105 passed, 6 failed   (finds 3 of 5 bugs)
```

The two bugs the suite misses are what the AI exploratory session (`/explore`) has to find. That is the point of the demo: scripted tests check what we thought of in advance, and exploratory testing finds what we did not think of. Each bug the AI finds becomes a new regression test.
