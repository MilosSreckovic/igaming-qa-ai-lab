import { test, expect } from '../fixtures.js';
import { LOW_BALANCE, type Symbol } from '../support/api-client.js';

// Expected paytable from the game rules (multiplier of the bet).
const THREE_OF_A_KIND: Array<{ symbol: Symbol; multiplier: number }> = [
  { symbol: 'comet', multiplier: 5 },
  { symbol: 'moon', multiplier: 10 },
  { symbol: 'planet', multiplier: 20 },
  { symbol: 'rocket', multiplier: 50 },
  { symbol: 'star', multiplier: 100 },
];

test.describe('Payouts (forced outcomes)', () => {
  for (const { symbol, multiplier } of THREE_OF_A_KIND) {
    test(`three ${symbol} pays ${multiplier}x the bet`, async ({ player }) => {
      await player.forceNextSpin([symbol, symbol, symbol]);
      const res = await player.post('/api/games/nebula-reels/spin', { bet: 10 });
      expect(res.status()).toBe(200);
      const round = await res.json();
      expect(round.reels).toEqual([symbol, symbol, symbol]);
      expect(round.win).toBe(10 * multiplier);
      // balance = start - bet + win
      expect(round.balance).toBe(500 - 10 + 10 * multiplier);
    });
  }

  const noWinCases: Array<{ name: string; reels: [Symbol, Symbol, Symbol] }> = [
    { name: 'three different symbols', reels: ['comet', 'moon', 'planet'] },
    { name: 'a pair that is not stars', reels: ['rocket', 'rocket', 'moon'] },
    { name: 'a single star', reels: ['star', 'moon', 'comet'] },
  ];
  for (const { name, reels } of noWinCases) {
    test(`${name} pays nothing`, async ({ player }) => {
      await player.forceNextSpin(reels);
      const round = await (await player.post('/api/games/nebula-reels/spin', { bet: 10 })).json();
      expect(round.win).toBe(0);
      expect(round.balance).toBe(490);
    });
  }

  for (const reels of [['star', 'star', 'moon'], ['moon', 'star', 'star'], ['star', 'moon', 'star']] as Array<[Symbol, Symbol, Symbol]>) {
    test(`two stars (${reels.join(', ')}) pay 2x the bet`, async ({ player }) => {
      await player.forceNextSpin(reels);
      const round = await (await player.post('/api/games/nebula-reels/spin', { bet: 10 })).json();
      expect(round.win).toBe(20);
    });
  }
});

test.describe('Bets', () => {
  const invalidBets = [
    { name: 'zero', bet: 0 },
    { name: 'negative', bet: -5 },
    { name: 'decimal', bet: 1.5 },
    { name: 'above the maximum of 100', bet: 101 },
    { name: 'text', bet: 'ten' },
  ];
  for (const { name, bet } of invalidBets) {
    test(`rejects ${name} bet and does not charge the player`, async ({ player }) => {
      const res = await player.post('/api/games/nebula-reels/spin', { bet });
      expect(res.status()).toBe(422);
      expect((await res.json()).error).toBe('INVALID_BET');
      expect(await player.balance()).toBe(500);
    });
  }

  test('accepts the minimum and maximum bets', async ({ player }) => {
    expect((await player.post('/api/games/nebula-reels/spin', { bet: 1 })).status()).toBe(200);
    expect((await player.post('/api/games/nebula-reels/spin', { bet: 100 })).status()).toBe(200);
  });

  test('cannot bet more than the balance', async ({ api }) => {
    await api.login(LOW_BALANCE); // 2 CR
    const res = await api.post('/api/games/nebula-reels/spin', { bet: 5 });
    expect(res.status()).toBe(422);
    expect((await res.json()).error).toBe('INSUFFICIENT_FUNDS');
    expect(await api.balance()).toBe(2);
  });

  test('can bet the entire balance', async ({ api }) => {
    await api.login(LOW_BALANCE);
    await api.forceNextSpin(['comet', 'moon', 'planet']);
    const round = await (await api.post('/api/games/nebula-reels/spin', { bet: 2 })).json();
    expect(round.balance).toBe(0);
  });
});

test.describe('Ledger', () => {
  test('a winning round creates a bet and a win transaction with the same round id', async ({ player }) => {
    await player.forceNextSpin(['moon', 'moon', 'moon']);
    const round = await (await player.post('/api/games/nebula-reels/spin', { bet: 4 })).json();
    const txs = await (await player.get('/api/transactions')).json();
    expect(txs).toHaveLength(2);
    const [win, bet] = txs;
    expect(bet).toMatchObject({ type: 'bet', amount: 4, balanceAfter: 496 });
    expect(win).toMatchObject({ type: 'win', amount: 40, balanceAfter: 536 });
    expect(win.meta.roundId).toBe(round.roundId);
    expect(bet.meta.roundId).toBe(round.roundId);
  });

  test('a losing round creates only a bet transaction', async ({ player }) => {
    await player.forceNextSpin(['comet', 'moon', 'planet']);
    await player.post('/api/games/nebula-reels/spin', { bet: 4 });
    const txs = await (await player.get('/api/transactions')).json();
    expect(txs.map((t: { type: string }) => t.type)).toEqual(['bet']);
  });

  test('balance always equals start + deposits + wins - bets - withdrawals over many rounds', async ({ player }) => {
    await player.seedRng(123);
    for (let i = 0; i < 40; i++) await player.post('/api/games/nebula-reels/spin', { bet: 1 + (i % 5) });
    await player.post('/api/wallet/deposit', { amount: 25 });
    await player.post('/api/wallet/withdraw', { amount: 10 });

    const txs: Array<{ type: string; amount: number }> = await (await player.get('/api/transactions')).json();
    const signed = { deposit: 1, win: 1, bet: -1, withdrawal: -1 } as const;
    const expected = 500 + txs.reduce((sum, t) => sum + signed[t.type as keyof typeof signed] * t.amount, 0);
    expect(await player.balance()).toBe(expected);
  });
});

test.describe('RNG', () => {
  async function spinSequence(player: import('../support/api-client.js').ApiClient, seed: number, count: number) {
    await player.seedRng(seed);
    const reels: Symbol[][] = [];
    for (let i = 0; i < count; i++) reels.push((await (await player.post('/api/games/nebula-reels/spin', { bet: 1 })).json()).reels);
    return reels;
  }

  test('the same seed gives the same sequence of spins', async ({ player }) => {
    expect(await spinSequence(player, 42, 10)).toEqual(await spinSequence(player, 42, 10));
  });

  test('different seeds give different sequences', async ({ player }) => {
    expect(await spinSequence(player, 1, 10)).not.toEqual(await spinSequence(player, 2, 10));
  });

  test('forced reels apply to one spin only', async ({ player }) => {
    await player.forceNextSpin(['star', 'star', 'star']);
    const first = await (await player.post('/api/games/nebula-reels/spin', { bet: 1 })).json();
    expect(first.reels).toEqual(['star', 'star', 'star']);
    // Over many following spins, we must not see three stars every time.
    let allStars = 0;
    for (let i = 0; i < 20; i++) {
      const r = await (await player.post('/api/games/nebula-reels/spin', { bet: 1 })).json();
      if (r.reels.every((s: Symbol) => s === 'star')) allStars++;
    }
    expect(allStars).toBeLessThan(20);
  });

  test('every symbol appears over many spins and only known symbols are returned', async ({ player }) => {
    await player.seedRng(7);
    await player.setBalance('player1', 100_000);
    const seen = new Set<string>();
    for (let i = 0; i < 150; i++) {
      const r = await (await player.post('/api/games/nebula-reels/spin', { bet: 1 })).json();
      r.reels.forEach((s: string) => seen.add(s));
    }
    expect([...seen].sort()).toEqual(['comet', 'moon', 'planet', 'rocket', 'star']);
  });
});

test.describe('Game info', () => {
  test('paytable endpoint matches the documented payouts', async ({ api }) => {
    const table = await (await api.get('/api/games/nebula-reels/paytable')).json();
    expect(table.threeOfAKind).toEqual(Object.fromEntries(THREE_OF_A_KIND.map((p) => [p.symbol, p.multiplier])));
    expect(table).toMatchObject({ twoStars: 2, minBet: 1, maxBet: 100 });
  });

  test('lobby lists the playable slot and the coming-soon games', async ({ api }) => {
    const games = await (await api.get('/api/games')).json();
    expect(games.find((g: { id: string }) => g.id === 'nebula-reels')).toMatchObject({ status: 'available', type: 'slot' });
    expect(games.filter((g: { status: string }) => g.status === 'coming_soon')).toHaveLength(2);
  });
});
