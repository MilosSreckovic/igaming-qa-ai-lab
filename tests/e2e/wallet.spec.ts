import { test, expect } from '../fixtures.js';

test.describe('Wallet', () => {
  test.beforeEach(async ({ loggedInPage, shell }) => {
    void loggedInPage;
    await shell.goTo('wallet');
  });

  test('deposit updates both balances, shows a toast and adds a transaction row', async ({ shell, wallet }) => {
    await wallet.deposit(150);
    await expect(shell.toast).toHaveText('Deposit of 150 CR successful.');
    await shell.expectBalance(650);
    await expect(wallet.balance).toHaveText('650');
    await expect(wallet.transactionRows).toHaveCount(1);
    await expect(wallet.transactionRows.first()).toContainText('deposit');
    await expect(wallet.transactionRows.first()).toContainText('650');
  });

  test('withdrawal reduces the balance', async ({ shell, wallet }) => {
    await wallet.withdraw(120);
    await shell.expectBalance(380);
    await expect(wallet.transactionRows.first()).toContainText('withdrawal');
  });

  test('withdrawing more than the balance shows an error and keeps the balance', async ({ shell, wallet }) => {
    await wallet.withdraw(501);
    await expect(wallet.error).toHaveText('Not enough credits.');
    await shell.expectBalance(500);
  });

  test('a decimal deposit is rejected', async ({ shell, wallet, page }) => {
    // The browser's own number validation allows 10.5 only if step is relaxed, so bypass it.
    await page.getByTestId('deposit-amount').evaluate((el: HTMLInputElement) => (el.step = 'any'));
    await wallet.deposit('10.5');
    await expect(wallet.error).toContainText('whole number');
    await shell.expectBalance(500);
  });

  test('the transactions list is newest first', async ({ wallet, shell }) => {
    await wallet.deposit(10);
    await shell.expectBalance(510); // let the first deposit finish before typing the next
    await wallet.deposit(20);
    await shell.expectBalance(530);
    await expect(wallet.transactionRows).toHaveCount(2);
    await expect(wallet.transactionRows.first()).toContainText('20');
  });
});
