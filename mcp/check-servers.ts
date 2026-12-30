/**
 * Smoke check for the MCP setup: starts every server from .mcp.json the same way
 * Claude Code does, lists its tools and calls a few of them.
 *
 * Needs the app running on http://localhost:3000 (npm run dev).
 * Usage: npm run mcp:check
 */
import { readFileSync } from 'node:fs';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

type ServerConfig = { command: string; args?: string[]; env?: Record<string, string> };
const config: { mcpServers: Record<string, ServerConfig> } = JSON.parse(readFileSync('.mcp.json', 'utf8'));

function text(result: Awaited<ReturnType<Client['callTool']>>): string {
  const content = result.content as Array<{ type: string; text?: string }>;
  return content.map((c) => c.text ?? `[${c.type}]`).join('\n');
}

async function connect(name: string): Promise<Client> {
  const { command, args = [], env = {} } = config.mcpServers[name];
  const transport = new StdioClientTransport({
    command,
    args,
    env: { ...(process.env as Record<string, string>), ...env },
    stderr: 'ignore',
  });
  const client = new Client({ name: 'mcp-check', version: '1.0.0' });
  await client.connect(transport);
  const { tools } = await client.listTools();
  console.log(`\n[${name}] connected, ${tools.length} tools: ${tools.map((t) => t.name).join(', ')}`);
  return client;
}

let failures = 0;
function check(label: string, condition: boolean, detail = '') {
  console.log(`  ${condition ? 'PASS' : 'FAIL'}  ${label}${condition ? '' : `\n        ${detail}`}`);
  if (!condition) failures++;
}

// --- Our test-data server ---
const data = await connect('nebula-test-data');
await data.callTool({ name: 'reset_test_data', arguments: {} });
const player = JSON.parse(text(await data.callTool({ name: 'get_player', arguments: { username: 'player1' } })));
check('get_player returns the seed balance', player.balance === 500, JSON.stringify(player));

await data.callTool({ name: 'set_balance', arguments: { username: 'newbie', balance: 42 } });
const newbie = JSON.parse(text(await data.callTool({ name: 'get_player', arguments: { username: 'newbie' } })));
check('set_balance changes the balance', newbie.balance === 42, JSON.stringify(newbie));

const forced = await data.callTool({ name: 'force_next_spin', arguments: { reels: ['star', 'star', 'star'] } });
check('force_next_spin accepts valid reels', !forced.isError, text(forced));

const badReels = await data.callTool({ name: 'force_next_spin', arguments: { reels: ['star', 'banana', 'star'] } });
check('force_next_spin rejects an unknown symbol', !!badReels.isError, text(badReels));

await data.callTool({ name: 'set_limits', arguments: { username: 'player1', realityCheckMinutes: 30 } });
const play = JSON.parse(text(await data.callTool({ name: 'set_play_time', arguments: { username: 'player1', minutes: 30 } })));
check('set_play_time makes a reality check due', play.due === true, JSON.stringify(play));

const ledger = JSON.parse(text(await data.callTool({ name: 'check_ledger', arguments: { username: 'player1' } })));
check('check_ledger reports a clean ledger', ledger.consistent === true, JSON.stringify(ledger));

await data.callTool({ name: 'reset_test_data', arguments: {} });
await data.close();

// --- Playwright MCP ---
const browser = await connect('playwright');
const nav = await browser.callTool({ name: 'browser_navigate', arguments: { url: 'http://localhost:3000' } });
check('browser_navigate opens the app', !nav.isError && text(nav).includes('Nebula Casino'), text(nav).slice(0, 400));
const snap = await browser.callTool({ name: 'browser_snapshot', arguments: {} });
check('browser_snapshot sees the login form', text(snap).includes('Log in'), text(snap).slice(0, 400));
await browser.callTool({ name: 'browser_close', arguments: {} });
await browser.close();

console.log(failures ? `\n${failures} check(s) failed.` : '\nAll MCP checks passed.');
process.exit(failures ? 1 : 0);
