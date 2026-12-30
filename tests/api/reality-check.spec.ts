import { test, expect } from '../fixtures.js';
import type { ApiClient } from '../support/api-client.js';

const SETTING = '/api/limits/reality-check';
const ACK = '/api/reality-check/acknowledge';
const spin = (client: ApiClient, bet = 1) => client.post('/api/games/nebula-reels/spin', { bet });
const status = async (client: ApiClient) => (await (await client.get('/api/me')).json()).realityCheck;

test.describe('Reality check', () => {
  test('is off by default, however long the player plays', async ({ player }) => {
    await player.setPlayTime('player1', 600);
    expect((await spin(player)).status()).toBe(200);
  });

  for (const minutes of [15, 30, 60]) {
    test(`with a ${minutes} minute reminder, play is open at ${minutes - 1} and blocked at ${minutes} minutes`, async ({ player }) => {
      expect((await player.put(SETTING, { minutes })).status()).toBe(200);

      await player.setPlayTime('player1', minutes - 1);
      expect((await spin(player)).status()).toBe(200);

      await player.setPlayTime('player1', minutes);
      const balance = await player.balance();
      const blocked = await spin(player);
      expect(blocked.status()).toBe(403);
      expect((await blocked.json()).error).toBe('REALITY_CHECK_DUE');
      expect(await player.balance()).toBe(balance);
    });
  }

  test('the summary adds up what was wagered and won, and shows a loss as negative', async ({ player }) => {
    await player.put(SETTING, { minutes: 15 });
    await player.forceNextSpin(['comet', 'comet', 'comet']); // pays 5x
    await spin(player, 10);
    await player.forceNextSpin(['comet', 'moon', 'planet']); // pays nothing
    await spin(player, 100);
    await player.setPlayTime('player1', 15);
    expect(await status(player)).toEqual({ due: true, minutesPlayed: 15, wagered: 110, won: 50, net: -60 });
  });

  test('confirming it allows play again and starts a new period from zero', async ({ player }) => {
    await player.put(SETTING, { minutes: 15 });
    await spin(player);
    await player.setPlayTime('player1', 15);

    expect((await player.post(ACK)).status()).toBe(200);
    expect(await status(player)).toEqual({ due: false, minutesPlayed: 0, wagered: 0, won: 0, net: 0 });
    expect((await spin(player)).status()).toBe(200);
  });

  test('cannot be confirmed in advance', async ({ player }) => {
    await player.put(SETTING, { minutes: 15 });
    await player.setPlayTime('player1', 14);
    const res = await player.post(ACK);
    expect(res.status()).toBe(409);
    expect((await status(player)).minutesPlayed).toBe(14);
  });

  test('play time keeps counting after logging out and back in', async ({ player, api }) => {
    await player.put(SETTING, { minutes: 15 });
    await player.setPlayTime('player1', 15);
    await player.post('/api/logout');
    await api.login();
    expect((await spin(api)).status()).toBe(403);
  });

  for (const minutes of [null, 60]) {
    test(`a due reminder cannot be skipped by changing the setting to ${minutes}`, async ({ player }) => {
      await player.put(SETTING, { minutes: 15 });
      await player.setPlayTime('player1', 15);
      expect((await player.put(SETTING, { minutes })).status()).toBe(409);
      expect((await spin(player)).status()).toBe(403);
    });
  }

  test('a pause of 30 minutes starts a new period, 29 minutes does not', async ({ player }) => {
    await player.put(SETTING, { minutes: 60 });
    await player.setPlayTime('player1', 60, 29);
    expect((await status(player)).due).toBe(true);
    await player.setPlayTime('player1', 60, 30);
    expect(await status(player)).toMatchObject({ due: false, minutesPlayed: 0 });
  });

  test('does not block deposits or withdrawals', async ({ player }) => {
    await player.put(SETTING, { minutes: 15 });
    await player.setPlayTime('player1', 15);
    expect((await player.post('/api/wallet/deposit', { amount: 10 })).status()).toBe(201);
    expect((await player.post('/api/wallet/withdraw', { amount: 10 })).status()).toBe(201);
  });

  for (const minutes of [0, 10, -15, '15', undefined]) {
    test(`rejects unsupported interval ${JSON.stringify(minutes)}`, async ({ player }) => {
      const res = await player.put(SETTING, { minutes });
      expect(res.status()).toBe(422);
      expect((await res.json()).error).toBe('INVALID_REALITY_CHECK');
    });
  }
});
