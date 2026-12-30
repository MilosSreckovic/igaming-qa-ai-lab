import { test, expect } from '../fixtures.js';
import { formatStats, measureSequentially, summarize } from '../support/timing.js';

/**
 * Lightweight performance checks at API level. They are not a load test (that would use a
 * tool such as k6 against a deployed environment). They guard against the two regressions
 * that matter most here: the spin endpoint becoming slow, and the balance going wrong when
 * many spins arrive at once.
 *
 * Budgets are deliberately generous because CI runners are slow and shared. They catch a
 * real slowdown (10x), not normal noise. Each run attaches the measured numbers to the report.
 */
const BUDGET = {
  spinP95Ms: 100,
  spinMaxMs: 1000,
  readP95Ms: 100,
};

const START_BALANCE = 100_000;

test.describe('Spin performance', () => {
  test.beforeEach(async ({ api }) => {
    await api.login();
    await api.setBalance('player1', START_BALANCE);
    // A fixed seed makes the sequence of spins, and so the outcome of every run, repeatable.
    await api.seedRng(12345);
  });

  test(`300 sequential spins: p95 under ${BUDGET.spinP95Ms} ms`, async ({ player }, testInfo) => {
    const durations = await measureSequentially(300, async () => {
      const res = await player.post('/api/games/nebula-reels/spin', { bet: 1 });
      expect(res.status()).toBe(200);
    });
    const stats = summarize(durations);
    await testInfo.attach('spin-latency', { body: formatStats(stats), contentType: 'text/plain' });

    expect(stats.p95, formatStats(stats)).toBeLessThan(BUDGET.spinP95Ms);
    expect(stats.max, formatStats(stats)).toBeLessThan(BUDGET.spinMaxMs);
  });

  test('read endpoints stay fast while the ledger grows', async ({ player }, testInfo) => {
    for (let i = 0; i < 100; i++) await player.post('/api/games/nebula-reels/spin', { bet: 1 });

    const wallet = summarize(await measureSequentially(100, () => player.get('/api/wallet')));
    const history = summarize(await measureSequentially(50, () => player.get('/api/transactions')));
    await testInfo.attach('read-latency', {
      body: `wallet: ${formatStats(wallet)}\ntransactions: ${formatStats(history)}`,
      contentType: 'text/plain',
    });

    expect(wallet.p95, `wallet ${formatStats(wallet)}`).toBeLessThan(BUDGET.readP95Ms);
    expect(history.p95, `transactions ${formatStats(history)}`).toBeLessThan(BUDGET.readP95Ms);
  });
});

test.describe('Spins arriving at once', () => {
  test('100 parallel spins all succeed and the balance stays consistent', async ({ api, player }) => {
    await api.setBalance('player1', START_BALANCE);
    await api.seedRng(12345);

    const responses = await Promise.all(
      Array.from({ length: 100 }, () => player.post('/api/games/nebula-reels/spin', { bet: 1 })),
    );
    for (const res of responses) expect(res.status()).toBe(200);
    const rounds: Array<{ roundId: string; bet: number; win: number }> = await Promise.all(
      responses.map((r) => r.json()),
    );

    // Every round must be unique, otherwise two spins were treated as one.
    expect(new Set(rounds.map((r) => r.roundId)).size).toBe(rounds.length);

    // The final balance must equal the start plus everything won minus everything bet.
    const net = rounds.reduce((sum, r) => sum + r.win - r.bet, 0);
    expect(await player.balance()).toBe(START_BALANCE + net);

    // And the ledger must replay to the same balance: no transaction lost or duplicated.
    const txs: Array<{ id: number; type: string; amount: number; balanceAfter: number }> = await (
      await player.get('/api/transactions')
    ).json();
    const chronological = [...txs].sort((a, b) => a.id - b.id);
    let running = START_BALANCE;
    for (const tx of chronological) {
      running += tx.type === 'win' ? tx.amount : -tx.amount;
      expect(tx.balanceAfter, `transaction ${tx.id}`).toBe(running);
    }
    expect(running).toBe(await player.balance());
  });
});
