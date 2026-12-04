import { test, expect } from '../fixtures.js';
import { ApiClient } from '../support/api-client.js';

test.describe('Deposit', () => {
  test('increases the balance and records a transaction', async ({ player }) => {
    const res = await player.post('/api/wallet/deposit', { amount: 100 });
    expect(res.status()).toBe(201);
    const body = await res.json();
    expect(body.balance).toBe(600);
    expect(body.transaction).toMatchObject({ type: 'deposit', amount: 100, balanceAfter: 600 });
    expect(await player.balance()).toBe(600);
  });

  const invalidAmounts = [
    { name: 'zero', amount: 0 },
    { name: 'negative', amount: -50 },
    { name: 'decimal', amount: 10.5 },
    { name: 'text', amount: '100' },
    { name: 'null', amount: null },
    { name: 'above the 10,000 maximum', amount: 10_001 },
  ];
  for (const { name, amount } of invalidAmounts) {
    test(`rejects ${name} amount`, async ({ player }) => {
      const res = await player.post('/api/wallet/deposit', { amount });
      expect(res.status()).toBe(422);
      expect((await res.json()).error).toBe('INVALID_AMOUNT');
      expect(await player.balance()).toBe(500);
    });
  }

  test('accepts the 10,000 maximum', async ({ player }) => {
    expect((await player.post('/api/wallet/deposit', { amount: 10_000 })).status()).toBe(201);
    expect(await player.balance()).toBe(10_500);
  });
});

test.describe('Withdrawal', () => {
  test('decreases the balance and records a transaction', async ({ player }) => {
    const res = await player.post('/api/wallet/withdraw', { amount: 200 });
    expect(res.status()).toBe(201);
    expect((await res.json()).transaction).toMatchObject({ type: 'withdrawal', amount: 200, balanceAfter: 300 });
  });

  test('can withdraw the whole balance', async ({ player }) => {
    expect((await player.post('/api/wallet/withdraw', { amount: 500 })).status()).toBe(201);
    expect(await player.balance()).toBe(0);
  });

  test('cannot withdraw more than the balance', async ({ player }) => {
    const res = await player.post('/api/wallet/withdraw', { amount: 501 });
    expect(res.status()).toBe(422);
    expect((await res.json()).error).toBe('INSUFFICIENT_FUNDS');
    expect(await player.balance()).toBe(500);
  });

  for (const amount of [0, -1, 1.5]) {
    test(`rejects invalid amount ${amount}`, async ({ player }) => {
      expect((await player.post('/api/wallet/withdraw', { amount })).status()).toBe(422);
    });
  }
});

test.describe('Transaction history', () => {
  test('lists newest first and every entry balances with the previous one', async ({ player }) => {
    await player.post('/api/wallet/deposit', { amount: 100 });
    await player.post('/api/wallet/withdraw', { amount: 30 });
    await player.post('/api/wallet/deposit', { amount: 5 });

    const txs: Array<{ id: number; type: string; amount: number; balanceAfter: number }> = await (await player.get('/api/transactions')).json();
    expect(txs.map((t) => t.type)).toEqual(['deposit', 'withdrawal', 'deposit']);

    // Replay the ledger from the starting balance and compare with balanceAfter.
    let running = 500;
    for (const tx of [...txs].reverse()) {
      running += tx.type === 'deposit' || tx.type === 'win' ? tx.amount : -tx.amount;
      expect(tx.balanceAfter, `tx ${tx.id}`).toBe(running);
    }
    expect(running).toBe(await player.balance());
  });

  test('players only see their own transactions', async ({ player, request }) => {
    await player.post('/api/wallet/deposit', { amount: 10 });
    const other = await new ApiClient(request).login({ username: 'newbie', password: 'Demo1234!' });
    expect(await (await other.get('/api/transactions')).json()).toEqual([]);
  });
});
