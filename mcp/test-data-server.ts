/**
 * Nebula Casino test-data MCP server.
 *
 * Gives an AI agent (Claude Code, or any MCP client) tools to put the demo app
 * into exactly the state a test needs, and to check money-related invariants.
 * It talks to the app's test API, so the app must be running (npm run dev).
 *
 * Transport: stdio. Configured for Claude Code in .mcp.json.
 */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

const BASE_URL = (process.env.NEBULA_URL ?? 'http://localhost:3000').replace(/\/$/, '');
const SYMBOLS = ['comet', 'moon', 'planet', 'rocket', 'star'] as const;

type Tx = { id: number; type: 'deposit' | 'withdrawal' | 'bet' | 'win'; amount: number; balanceAfter: number; createdAt: string };
type PlayerState = {
  username: string;
  balance: number;
  limits: {
    dailyDepositLimit: number | null;
    coolOffUntil: string | null;
    selfExcludedUntil: string | null;
    realityCheckMinutes: number | null;
  };
  realityCheck: { due: boolean; minutesPlayed: number; wagered: number; won: number; net: number };
  depositedToday: number;
  transactions: Tx[];
};

async function callApi(method: 'GET' | 'POST', path: string, body?: unknown): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(`${BASE_URL}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error(`Cannot reach the app at ${BASE_URL}. Start it with "npm run dev" (or "npm run dev:buggy").`);
  }
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) throw new Error(`${method} ${path} failed with ${res.status}: ${data?.message ?? text}`);
  return data;
}

function ok(data: unknown) {
  return { content: [{ type: 'text' as const, text: typeof data === 'string' ? data : JSON.stringify(data, null, 2) }] };
}

function err(error: unknown) {
  return { content: [{ type: 'text' as const, text: (error as Error).message }], isError: true };
}

/** Wraps a handler so API failures come back as a tool error the agent can read, not a crash. */
function safe<A>(handler: (args: A) => Promise<ReturnType<typeof ok>>) {
  return async (args: A) => {
    try {
      return await handler(args);
    } catch (e) {
      return err(e);
    }
  };
}

const SIGN: Record<Tx['type'], 1 | -1> = { deposit: 1, win: 1, withdrawal: -1, bet: -1 };

/** Replays the ledger and lists every place where the numbers do not add up. */
export function auditLedger(player: PlayerState) {
  const problems: string[] = [];
  const txs = [...player.transactions].sort((a, b) => a.id - b.id);
  let expected: number | null = null;

  for (const tx of txs) {
    const before: number = expected ?? tx.balanceAfter - SIGN[tx.type] * tx.amount;
    const after = before + SIGN[tx.type] * tx.amount;
    if (tx.balanceAfter !== after) {
      problems.push(
        `Transaction #${tx.id} (${tx.type} ${tx.amount}): balanceAfter is ${tx.balanceAfter}, but ${before} ${SIGN[tx.type] > 0 ? '+' : '-'} ${tx.amount} = ${after}.`,
      );
    }
    expected = tx.balanceAfter;
  }
  if (expected !== null && expected !== player.balance) {
    problems.push(
      `Current balance is ${player.balance}, but the last transaction says ${expected}. ` +
        `${player.balance - expected > 0 ? 'Credits appeared' : 'Credits disappeared'} without a ledger entry (difference ${player.balance - expected}).`,
    );
  }
  return {
    username: player.username,
    balance: player.balance,
    transactionsChecked: txs.length,
    consistent: problems.length === 0,
    problems,
  };
}

const server = new McpServer({ name: 'nebula-test-data', version: '1.0.0' });

server.registerTool(
  'reset_test_data',
  {
    title: 'Reset test data',
    description:
      'Restore the seed players (player1: 500 CR, lowbalance: 2 CR, newbie: 0 CR, password Demo1234! for all), ' +
      'clear every transaction, limit and session. Use before each test idea for a clean start.',
    inputSchema: {},
  },
  safe(async () => {
    await callApi('POST', '/api/test/reset');
    return ok('Test data reset. Seed players: player1 (500 CR), lowbalance (2 CR), newbie (0 CR). All passwords: Demo1234!');
  }),
);

server.registerTool(
  'get_player',
  {
    title: 'Get player state',
    description: 'Read a player\'s balance, limits, amount deposited today and the full transaction list (oldest first).',
    inputSchema: { username: z.string().describe('For example player1') },
  },
  safe(async ({ username }) => ok(await callApi('GET', `/api/test/players/${encodeURIComponent(username)}`))),
);

server.registerTool(
  'set_balance',
  {
    title: 'Set balance',
    description:
      'Set a player\'s balance directly. This does NOT create a transaction, so run check_ledger only on activity ' +
      'that happens after this call (or reset first).',
    inputSchema: {
      username: z.string(),
      balance: z.number().int().min(0).describe('Whole credits'),
    },
  },
  safe(async ({ username, balance }) => ok(await callApi('POST', `/api/test/players/${encodeURIComponent(username)}/balance`, { balance }))),
);

server.registerTool(
  'set_limits',
  {
    title: 'Set responsible-gaming limits',
    description:
      'Set a daily deposit limit, a cool-off, a self-exclusion and/or the reality-check interval directly, bypassing the UI. ' +
      'Use coolOffMinutes for a break that ends that many minutes from now, and selfExclusionDays for an exclusion ' +
      'that ends that many days from now (negative = already ended).',
    inputSchema: {
      username: z.string(),
      dailyDepositLimit: z.number().int().positive().nullable().optional().describe('null removes the limit'),
      coolOffMinutes: z.number().int().optional(),
      clearCoolOff: z.boolean().optional().describe('true removes any break'),
      selfExclusionDays: z.number().int().optional(),
      clearSelfExclusion: z.boolean().optional().describe('true removes any self-exclusion'),
      realityCheckMinutes: z.number().int().positive().nullable().optional().describe('null turns reminders off'),
    },
  },
  safe(async ({ username, dailyDepositLimit, coolOffMinutes, clearCoolOff, selfExclusionDays, clearSelfExclusion, realityCheckMinutes }) => {
    const body: Record<string, unknown> = {};
    if (dailyDepositLimit !== undefined) body.dailyDepositLimit = dailyDepositLimit;
    if (clearCoolOff) body.coolOffUntil = null;
    else if (coolOffMinutes !== undefined) body.coolOffUntil = new Date(Date.now() + coolOffMinutes * 60_000).toISOString();
    if (clearSelfExclusion) body.selfExcludedUntil = null;
    else if (selfExclusionDays !== undefined) body.selfExcludedUntil = new Date(Date.now() + selfExclusionDays * 86_400_000).toISOString();
    if (realityCheckMinutes !== undefined) body.realityCheckMinutes = realityCheckMinutes;
    return ok(await callApi('POST', `/api/test/players/${encodeURIComponent(username)}/limits`, body));
  }),
);

server.registerTool(
  'set_play_time',
  {
    title: 'Set play time',
    description:
      'Pretend the player has already been playing for this many minutes, to test reality checks without waiting. ' +
      'Amounts wagered and won so far are kept. idleMinutes is how long ago the last spin was (default 0).',
    inputSchema: {
      username: z.string(),
      minutes: z.number().int().min(0),
      idleMinutes: z.number().int().min(0).optional(),
    },
  },
  safe(async ({ username, minutes, idleMinutes }) =>
    ok(await callApi('POST', `/api/test/players/${encodeURIComponent(username)}/play-time`, { minutes, idleMinutes })),
  ),
);

server.registerTool(
  'seed_rng',
  {
    title: 'Seed the slot RNG',
    description: 'Make Nebula Reels outcomes reproducible: the same seed always gives the same sequence of spins.',
    inputSchema: { seed: z.number().int() },
  },
  safe(async ({ seed }) => {
    await callApi('POST', '/api/test/rng/seed', { seed });
    return ok(`RNG seeded with ${seed}.`);
  }),
);

server.registerTool(
  'force_next_spin',
  {
    title: 'Force the next spin',
    description:
      'The next Nebula Reels spin (by any player) returns exactly these three symbols, then normal RNG resumes. ' +
      'Paytable: three of a kind pays comet 5x, moon 10x, planet 20x, rocket 50x, star 100x; exactly two stars pay 2x.',
    inputSchema: {
      reels: z.tuple([z.enum(SYMBOLS), z.enum(SYMBOLS), z.enum(SYMBOLS)]).describe('Left, middle, right'),
    },
  },
  safe(async ({ reels }) => {
    await callApi('POST', '/api/test/rng/force', { reels });
    return ok(`Next spin forced to ${reels.join(' | ')}.`);
  }),
);

server.registerTool(
  'check_ledger',
  {
    title: 'Check ledger consistency',
    description:
      'Money invariant check: replays the player\'s transactions and reports any transaction whose balanceAfter ' +
      'does not follow from the previous one, and any difference between the current balance and the ledger. ' +
      'In a real casino every credit must be traceable to a transaction.',
    inputSchema: { username: z.string() },
  },
  safe(async ({ username }) => {
    const player = (await callApi('GET', `/api/test/players/${encodeURIComponent(username)}`)) as PlayerState;
    return ok(auditLedger(player));
  }),
);

await server.connect(new StdioServerTransport());
console.error(`nebula-test-data MCP server ready (app: ${BASE_URL})`);
