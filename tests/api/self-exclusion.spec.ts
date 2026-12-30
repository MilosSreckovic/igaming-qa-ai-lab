import { test, expect } from '../fixtures.js';

const EXCLUDE = '/api/limits/self-exclusion';
const SPIN = '/api/games/nebula-reels/spin';

test.describe('Self-exclusion', () => {
  for (const months of [6, 12, 60]) {
    test(`a ${months} month exclusion ends ${months} calendar months from now`, async ({ player }) => {
      const expected = new Date();
      expected.setUTCMonth(expected.getUTCMonth() + months);
      const res = await player.post(EXCLUDE, { months, confirm: true });
      expect(res.status()).toBe(200);
      const until = new Date((await res.json()).selfExcludedUntil).getTime();
      expect(Math.abs(until - expected.getTime())).toBeLessThan(60_000);
    });
  }

  test('blocks deposits', async ({ player }) => {
    await player.post(EXCLUDE, { months: 6, confirm: true });
    const res = await player.post('/api/wallet/deposit', { amount: 10 });
    expect(res.status()).toBe(403);
    expect((await res.json()).error).toBe('SELF_EXCLUDED');
    expect(await player.balance()).toBe(500);
  });

  test('blocks play', async ({ player }) => {
    await player.post(EXCLUDE, { months: 6, confirm: true });
    const res = await player.post(SPIN, { bet: 1 });
    expect(res.status()).toBe(403);
    expect((await res.json()).error).toBe('SELF_EXCLUDED');
    expect(await player.balance()).toBe(500);
  });

  test('still lets the player log in and withdraw everything', async ({ player, api }) => {
    await player.post(EXCLUDE, { months: 6, confirm: true });
    await player.post('/api/logout');
    await api.login();
    expect((await api.post('/api/wallet/withdraw', { amount: 500 })).status()).toBe(201);
    expect(await api.balance()).toBe(0);
  });

  test('survives logging out and back in', async ({ player, api }) => {
    await player.post(EXCLUDE, { months: 6, confirm: true });
    await player.post('/api/logout');
    await api.login();
    expect((await api.post(SPIN, { bet: 1 })).status()).toBe(403);
  });

  test('cannot be shortened by choosing a shorter period', async ({ player }) => {
    const long = await (await player.post(EXCLUDE, { months: 60, confirm: true })).json();
    const short = await (await player.post(EXCLUDE, { months: 6, confirm: true })).json();
    expect(short.selfExcludedUntil).toBe(long.selfExcludedUntil);
  });

  test('can be extended', async ({ player }) => {
    const short = await (await player.post(EXCLUDE, { months: 6, confirm: true })).json();
    const long = await (await player.post(EXCLUDE, { months: 12, confirm: true })).json();
    expect(new Date(long.selfExcludedUntil).getTime()).toBeGreaterThan(new Date(short.selfExcludedUntil).getTime());
  });

  test('is not lifted by a short break that ends earlier', async ({ player }) => {
    await player.post(EXCLUDE, { months: 6, confirm: true });
    await player.post('/api/limits/cool-off', { hours: 1 });
    await player.setLimits('player1', { coolOffUntil: new Date(Date.now() - 1000).toISOString() });
    expect((await player.post(SPIN, { bet: 1 })).status()).toBe(403);
  });

  test('play and deposits work again once it has ended', async ({ player }) => {
    await player.setLimits('player1', { selfExcludedUntil: new Date(Date.now() - 1000).toISOString() });
    expect((await player.post('/api/wallet/deposit', { amount: 10 })).status()).toBe(201);
    expect((await player.post(SPIN, { bet: 1 })).status()).toBe(200);
  });

  for (const confirm of [undefined, false, 'true', 1]) {
    test(`needs an explicit confirmation, not ${JSON.stringify(confirm)}`, async ({ player }) => {
      const res = await player.post(EXCLUDE, { months: 6, confirm });
      expect(res.status()).toBe(422);
      expect((await res.json()).error).toBe('CONFIRMATION_REQUIRED');
      expect((await player.post(SPIN, { bet: 1 })).status()).toBe(200);
    });
  }

  for (const months of [0, 1, 7, -6, '6', null]) {
    test(`rejects unsupported length ${JSON.stringify(months)}`, async ({ player }) => {
      const res = await player.post(EXCLUDE, { months, confirm: true });
      expect(res.status()).toBe(422);
      expect((await res.json()).error).toBe('INVALID_SELF_EXCLUSION');
    });
  }
});
