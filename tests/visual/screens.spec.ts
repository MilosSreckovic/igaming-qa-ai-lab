import { test, expect } from '../fixtures.js';

/**
 * Visual regression: each screen is compared with a stored screenshot (the baseline).
 *
 * Baselines are Linux screenshots, because fonts render differently on every operating
 * system. They are created and compared in CI (and in the Playwright Docker image), so
 * running this project on Windows or macOS fails on purpose with a missing baseline.
 *
 * Anything that changes between runs (timestamps) is masked, and data is reset and seeded,
 * so a difference always means the screen itself changed.
 */
const SHOT = { maxDiffPixelRatio: 0.01 } as const;

test.describe('Visual: logged out', () => {
  test('log in and registration', async ({ page, authPage }) => {
    await authPage.open();
    await expect(page.getByTestId('login-form')).toBeVisible();
    await expect(page).toHaveScreenshot('auth.png', SHOT);
  });
});

test.describe('Visual: logged in', () => {
  test.beforeEach(async ({ loggedInPage }) => {
    void loggedInPage;
  });

  test('lobby', async ({ page, lobby }) => {
    await expect(lobby.games.first()).toBeVisible();
    await expect(page).toHaveScreenshot('lobby.png', SHOT);
  });

  test('slot game before the first spin', async ({ page, lobby, slot }) => {
    await lobby.playNebulaReels();
    await expect(slot.spinButton).toBeVisible();
    await expect(page).toHaveScreenshot('slot-initial.png', SHOT);
  });

  test('slot game after a forced win', async ({ page, player, lobby, slot, shell }) => {
    await player.forceNextSpin(['star', 'star', 'star']);
    await lobby.playNebulaReels();
    await slot.spin(10);
    await expect(slot.result).not.toBeEmpty();
    await shell.expectBalance(500 - 10 + 1000);
    await expect(page).toHaveScreenshot('slot-win.png', SHOT);
  });

  test('wallet with a transaction', async ({ page, shell, wallet }) => {
    await shell.goTo('wallet');
    await wallet.deposit(50);
    await shell.expectBalance(550);
    // The success message disappears after 3 seconds and moves the layout when it does,
    // so wait for it to be gone: otherwise the screenshot depends on timing.
    await expect(shell.toast).toBeHidden({ timeout: 6000 });
    await expect(page).toHaveScreenshot('wallet.png', {
      ...SHOT,
      // The last column is the time of the transaction, which differs on every run.
      mask: [wallet.transactionRows.locator('td:last-child')],
    });
  });

  test('reality check during play', async ({ page, api, lobby, slot }) => {
    await api.setLimits('player1', { realityCheckMinutes: 30 });
    await api.setPlayTime('player1', 30);
    await lobby.playNebulaReels();
    await expect(slot.realityCheck).toBeVisible();
    await expect(page).toHaveScreenshot('reality-check.png', SHOT);
  });

  test('responsible gaming', async ({ page, shell, limits }) => {
    await shell.goTo('limits');
    await expect(limits.currentLimit).toBeVisible();
    await expect(page).toHaveScreenshot('limits.png', SHOT);
  });
});
