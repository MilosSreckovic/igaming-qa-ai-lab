import { test, expect } from '../fixtures.js';
import type { Symbol } from '../support/api-client.js';

test.describe('Nebula Reels', () => {
  test.beforeEach(async ({ loggedInPage, lobby }) => {
    void loggedInPage;
    await lobby.playNebulaReels();
  });

  test('shows the paytable', async ({ page }) => {
    await page.getByText('Paytable').click();
    const paytable = page.getByTestId('paytable').locator('li');
    await expect(paytable).toHaveCount(6);
    await expect(paytable.filter({ hasText: '3 × star' })).toContainText('100× bet');
  });

  test('a forced jackpot shows the reels, the win message and the new balance', async ({ player, slot, shell }) => {
    await player.forceNextSpin(['star', 'star', 'star']);
    await slot.spin(10);

    for (const i of [0, 1, 2] as const) await expect(slot.reel(i)).toHaveText('star');
    await expect(slot.result).toHaveText('You won 1000 CR!');
    await shell.expectBalance(500 - 10 + 1000);
  });

  test('a losing spin shows the no-win message and only deducts the bet', async ({ player, slot, shell }) => {
    await player.forceNextSpin(['comet', 'moon', 'planet']);
    await slot.spin(25);
    await expect(slot.result).toHaveText('No win this time.');
    await shell.expectBalance(475);
  });

  const forced: Array<[Symbol, Symbol, Symbol]> = [
    ['rocket', 'rocket', 'rocket'],
    ['star', 'moon', 'star'],
  ];
  for (const reels of forced) {
    test(`reels display ${reels.join(' / ')} in order`, async ({ player, slot }) => {
      await player.forceNextSpin(reels);
      await slot.spin(1);
      for (const i of [0, 1, 2] as const) await expect(slot.reel(i)).toHaveText(reels[i]);
    });
  }

  test('betting more than the balance shows an error and does not change the balance', async ({ api, slot, shell, page }) => {
    await api.setBalance('player1', 5);
    await page.reload();
    await page.getByTestId('play-nebula-reels').click();
    await slot.spin(10);
    await expect(slot.error).toHaveText('Not enough credits for this bet.');
    await shell.expectBalance(5);
  });

  test('the bet above the maximum is rejected', async ({ slot, shell, page }) => {
    await page.getByTestId('bet-input').evaluate((el: HTMLInputElement) => el.removeAttribute('max'));
    await slot.spin(101);
    await expect(slot.error).toContainText('from 1 to 100');
    await shell.expectBalance(500);
  });

  test('every spin shows up in the wallet history', async ({ player, slot, shell, wallet }) => {
    await player.forceNextSpin(['moon', 'moon', 'moon']);
    await slot.spin(2);
    await expect(slot.result).toContainText('You won 20 CR');
    await shell.goTo('wallet');
    await expect(wallet.transactionRows).toHaveCount(2);
    await expect(wallet.transactionRows.nth(0)).toContainText('win');
    await expect(wallet.transactionRows.nth(1)).toContainText('bet');
  });
});

test('the lobby marks unreleased games as coming soon', async ({ loggedInPage, lobby }) => {
  void loggedInPage;
  await expect(lobby.games.filter({ hasText: 'Coming soon' })).toHaveCount(2);
  await expect(lobby.games.filter({ hasText: 'Nebula Reels' }).getByRole('button', { name: 'Play' })).toBeVisible();
});
