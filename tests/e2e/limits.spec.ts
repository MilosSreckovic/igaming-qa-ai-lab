import { test, expect } from '../fixtures.js';

test.describe('Responsible gaming', () => {
  test.beforeEach(async ({ loggedInPage }) => {
    void loggedInPage;
  });

  test('a saved daily limit is shown and blocks a larger deposit', async ({ shell, limits, wallet }) => {
    await shell.goTo('limits');
    await limits.setDailyLimit(100);
    await expect(limits.currentLimit).toHaveText('100 CR');

    await shell.goTo('wallet');
    await wallet.deposit(101);
    await expect(wallet.error).toHaveText('This deposit would exceed your daily limit of 100 CR.');
    await shell.expectBalance(500);
  });

  test('"deposited today" follows the deposits made', async ({ shell, wallet, limits }) => {
    await shell.goTo('wallet');
    await wallet.deposit(30);
    // Wait for the first deposit to finish: the form is cleared when the response arrives,
    // which would otherwise wipe the amount typed for the second deposit.
    await shell.expectBalance(530);
    await wallet.deposit(20);
    await shell.expectBalance(550);
    await shell.goTo('limits');
    await expect(limits.depositedToday).toHaveText('50');
  });

  test('starting a break shows it as active and blocks spinning', async ({ shell, limits, lobby, slot }) => {
    await shell.goTo('limits');
    await expect(limits.coolOffStatus).toHaveText('not active');
    await limits.startBreak('24');
    await expect(limits.coolOffStatus).toContainText('active until');
    await expect(shell.toast).toHaveText('Your break has started.');

    await shell.goTo('lobby');
    await lobby.playNebulaReels();
    await slot.spin(1);
    await expect(slot.error).toHaveText('Playing is blocked during your break.');
    await shell.expectBalance(500);
  });

  test('a break also blocks deposits', async ({ shell, limits, wallet }) => {
    await shell.goTo('limits');
    await limits.startBreak('1');
    await shell.goTo('wallet');
    await wallet.deposit(10);
    await expect(wallet.error).toHaveText('Deposits are blocked during your break.');
  });

  test('a break is still active after logging out and in again', async ({ shell, authPage, limits }) => {
    await shell.goTo('limits');
    await limits.startBreak('24');
    await shell.logout();
    await authPage.login('player1', 'Demo1234!');
    await shell.goTo('limits');
    await expect(limits.coolOffStatus).toContainText('active until');
  });
});
