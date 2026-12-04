import { test, expect } from '../fixtures.js';

test.describe('Daily deposit limit', () => {
  test('blocks a deposit that would exceed the limit', async ({ player }) => {
    await player.put('/api/limits', { dailyDepositLimit: 150 });
    expect((await player.post('/api/wallet/deposit', { amount: 100 })).status()).toBe(201);

    const res = await player.post('/api/wallet/deposit', { amount: 60 });
    expect(res.status()).toBe(422);
    expect((await res.json()).error).toBe('DEPOSIT_LIMIT_EXCEEDED');
    expect(await player.balance()).toBe(600);
  });

  test('allows a deposit that lands exactly on the limit', async ({ player }) => {
    await player.put('/api/limits', { dailyDepositLimit: 150 });
    await player.post('/api/wallet/deposit', { amount: 100 });
    expect((await player.post('/api/wallet/deposit', { amount: 50 })).status()).toBe(201);
  });

  test('blocks one more credit once the limit is reached', async ({ player }) => {
    await player.put('/api/limits', { dailyDepositLimit: 100 });
    await player.post('/api/wallet/deposit', { amount: 100 });
    expect((await player.post('/api/wallet/deposit', { amount: 1 })).status()).toBe(422);
  });

  test('a single deposit above the limit is blocked', async ({ player }) => {
    await player.put('/api/limits', { dailyDepositLimit: 50 });
    expect((await player.post('/api/wallet/deposit', { amount: 51 })).status()).toBe(422);
  });

  test('withdrawals and bets do not free up the limit', async ({ player }) => {
    await player.put('/api/limits', { dailyDepositLimit: 100 });
    await player.post('/api/wallet/deposit', { amount: 100 });
    await player.post('/api/wallet/withdraw', { amount: 100 });
    expect((await player.post('/api/wallet/deposit', { amount: 10 })).status()).toBe(422);
  });

  test('removing the limit allows deposits again', async ({ player }) => {
    await player.put('/api/limits', { dailyDepositLimit: 10 });
    expect((await player.post('/api/wallet/deposit', { amount: 20 })).status()).toBe(422);
    await player.put('/api/limits', { dailyDepositLimit: null });
    expect((await player.post('/api/wallet/deposit', { amount: 20 })).status()).toBe(201);
  });

  test('profile shows the limit and the amount deposited today', async ({ player }) => {
    await player.put('/api/limits', { dailyDepositLimit: 300 });
    await player.post('/api/wallet/deposit', { amount: 40 });
    const me = await (await player.get('/api/me')).json();
    expect(me.limits.dailyDepositLimit).toBe(300);
    expect(me.depositedToday).toBe(40);
  });

  for (const limit of [0, -10, 12.5, 10_001, 'abc']) {
    test(`rejects invalid limit ${JSON.stringify(limit)}`, async ({ player }) => {
      const res = await player.put('/api/limits', { dailyDepositLimit: limit });
      expect(res.status()).toBe(422);
      expect((await res.json()).error).toBe('INVALID_LIMIT');
    });
  }
});

test.describe('Cool-off break', () => {
  for (const hours of [1, 24, 168]) {
    test(`a ${hours} hour break ends about ${hours} hours from now`, async ({ player }) => {
      const before = Date.now();
      const res = await player.post('/api/limits/cool-off', { hours });
      expect(res.status()).toBe(200);
      const until = new Date((await res.json()).coolOffUntil).getTime();
      const expected = before + hours * 3_600_000;
      expect(Math.abs(until - expected)).toBeLessThan(60_000);
    });
  }

  test('blocks deposits and spins while active, but not withdrawals', async ({ player }) => {
    await player.post('/api/limits/cool-off', { hours: 24 });

    const deposit = await player.post('/api/wallet/deposit', { amount: 10 });
    expect(deposit.status()).toBe(403);
    expect((await deposit.json()).error).toBe('COOL_OFF_ACTIVE');

    const spin = await player.post('/api/games/nebula-reels/spin', { bet: 1 });
    expect(spin.status()).toBe(403);
    expect((await spin.json()).error).toBe('COOL_OFF_ACTIVE');

    // Players must always be able to take their money out.
    expect((await player.post('/api/wallet/withdraw', { amount: 10 })).status()).toBe(201);
  });

  test('play is allowed again once the break has ended', async ({ player }) => {
    await player.setLimits('player1', { coolOffUntil: new Date(Date.now() - 1000).toISOString() });
    expect((await player.post('/api/games/nebula-reels/spin', { bet: 1 })).status()).toBe(200);
  });

  test('the break cannot be shortened by starting a new one', async ({ player }) => {
    const long = await (await player.post('/api/limits/cool-off', { hours: 168 })).json();
    const short = await (await player.post('/api/limits/cool-off', { hours: 1 })).json();
    expect(new Date(short.coolOffUntil).getTime()).toBeGreaterThanOrEqual(new Date(long.coolOffUntil).getTime());
  });

  test('the break survives logging out and back in', async ({ player, api }) => {
    await player.post('/api/limits/cool-off', { hours: 24 });
    await player.post('/api/logout');
    await api.login();
    expect((await api.post('/api/games/nebula-reels/spin', { bet: 1 })).status()).toBe(403);
  });

  for (const hours of [0, 2, 48, -1, 'day']) {
    test(`rejects unsupported break length ${JSON.stringify(hours)}`, async ({ player }) => {
      const res = await player.post('/api/limits/cool-off', { hours });
      expect(res.status()).toBe(422);
      expect((await res.json()).error).toBe('INVALID_COOL_OFF');
    });
  }
});
