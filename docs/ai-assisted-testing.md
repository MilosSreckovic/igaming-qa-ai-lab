# AI-assisted testing with Claude Code and MCP

## The idea

```
          Claude Code  (runs the /explore charter)
          |                                  |
          | MCP                              | MCP
          v                                  v
 Playwright MCP                       nebula-test-data MCP   (mcp/test-data-server.ts)
 "eyes and hands"                     "test data control"
 navigate, click, type,               reset_test_data, set_balance, set_limits,
 snapshot, evaluate fetch             set_play_time, seed_rng, force_next_spin,
                                      get_player, check_ledger
          |                                  |
          v                                  v
          Nebula Casino web UI  <------>  test API (/api/test/*)
```

- **Playwright MCP** lets the agent use the app like a player: it reads the page as an accessibility snapshot and clicks or types by element reference.
- **Our MCP server** lets the agent set up the exact situation it wants to test, for example "player on 3 CR with a 100 CR limit on a 24-hour break", without clicking through setup. It also checks money invariants with `check_ledger`.
- **`/explore`** (`.claude/commands/explore.md`) is the test charter: scope, rules (black box), heuristics and the report format.

Why a custom MCP server instead of letting the agent call the test API itself? The tools are **named, described and validated**: `force_next_spin` only accepts real symbols and explains the paytable, and `check_ledger` contains the domain rule "every credit must be traceable". The agent spends its effort on testing, not on working out how to reach a state.

## Run an exploratory session

1. Start the app with the seeded bugs on:
   ```bash
   npm run dev:buggy
   ```
2. In another terminal, from the project folder, start Claude Code:
   ```bash
   claude
   ```
   Approve the two project MCP servers (`nebula-test-data`, `playwright`) when asked. Check them with `/mcp`.
3. Run the charter:
   ```
   /explore
   /explore wallet and responsible gaming
   ```
4. Read the report in `reports/exploratory-session-<date>.md` and compare it with [seeded-bugs.md](seeded-bugs.md).
5. Turn each confirmed bug into a regression test, then run `npm run test:buggy` to see the new test fail and `npm test` to see it pass on the fixed app.

## Check the MCP setup without Claude

```bash
npm run dev          # in one terminal
npm run mcp:check    # in another
```

`mcp/check-servers.ts` starts both servers from `.mcp.json` as a real MCP client, lists their tools and calls a few of them.

## Use the test-data server in other MCP clients

It is a standard stdio MCP server:

```json
{
  "command": "node",
  "args": ["--import", "tsx", "mcp/test-data-server.ts"],
  "env": { "NEBULA_URL": "http://localhost:3000" }
}
```
