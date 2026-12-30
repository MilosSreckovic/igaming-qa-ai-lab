import { test, expect } from '../fixtures.js';

test.describe('Self-exclusion and reality check', () => {
  test.beforeEach(async ({ loggedInPage }) => {
    void loggedInPage;
  });

  test('self-exclusion needs the confirmation box, then blocks play and deposits', async ({ shell, limits, lobby, slot, wallet }) => {
    await shell.goTo('limits');
    await limits.selfExclude('6', { confirm: false });
    await expect(limits.error).toHaveText('Confirm that you understand self-exclusion cannot be cancelled.');
    await expect(limits.exclusionStatus).toHaveText('not active');

    await limits.selfExclude('6');
    await expect(limits.exclusionStatus).toContainText('active until');
    await expect(limits.error).toBeHidden();

    await shell.goTo('lobby');
    await lobby.playNebulaReels();
    await slot.spin(1);
    await expect(slot.error).toHaveText('Playing is blocked during your self-exclusion.');

    await shell.goTo('wallet');
    await wallet.deposit(10);
    await expect(wallet.error).toHaveText('Deposits are blocked during your self-exclusion.');
    await shell.expectBalance(500);
  });

  test('the reminder interrupts play, shows the result so far and lets the player continue', async ({ api, shell, limits, lobby, slot }) => {
    await shell.goTo('limits');
    await limits.setRealityCheck('15');
    await expect(limits.realityCheckStatus).toHaveText('every 15 minutes');

    await shell.goTo('lobby');
    await lobby.playNebulaReels();
    await api.forceNextSpin(['comet', 'moon', 'planet']);
    await slot.spin(20);
    await shell.expectBalance(480);

    await api.setPlayTime('player1', 15);
    await slot.spin(20);
    await expect(slot.realityCheck).toBeVisible();
    await expect(slot.realityCheckNet).toHaveText('-20');
    await expect(slot.spinButton).toBeDisabled();
    await shell.expectBalance(480);

    await slot.continuePlaying();
    await expect(slot.realityCheck).toBeHidden();
    await api.forceNextSpin(['comet', 'moon', 'planet']);
    await slot.spin(20);
    await shell.expectBalance(460);
  });

  test('a slow profile response does not undo the reminder the player just picked', async ({ page, shell, limits }) => {
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route('**/api/me', async (route) => {
      await held;
      await route.continue();
    });

    await shell.goTo('limits');
    await page.getByTestId('reality-select').selectOption('15');
    const loaded = page.waitForResponse('**/api/me');
    release();
    await (await loaded).finished();
    // The balance is written in the same step as the rest of the page, so wait for a full round trip.
    await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 100)));
    await expect(page.getByTestId('reality-select')).toHaveValue('15');

    await page.getByTestId('reality-submit').click();
    await expect(limits.realityCheckStatus).toHaveText('every 15 minutes');
  });

  test('"Take a break" on the reminder leads to the limits page', async ({ api, limits, lobby, slot }) => {
    await api.setLimits('player1', { realityCheckMinutes: 15 });
    await api.setPlayTime('player1', 15);
    await lobby.playNebulaReels();
    await slot.takeBreakFromRealityCheck();
    await expect(limits.coolOffStatus).toBeVisible();
  });
});
