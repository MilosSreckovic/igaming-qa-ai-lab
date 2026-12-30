import { test, expect } from '../fixtures.js';
import { expectNoA11yViolations } from '../support/a11y.js';

/**
 * Automated accessibility checks (axe-core, WCAG 2.0/2.1 A and AA) on every screen.
 * Automated rules find roughly a third of real accessibility problems (contrast, missing
 * labels, bad ARIA), so these tests complement a manual check, they do not replace it.
 */
test.describe('Accessibility: logged out', () => {
  test('log in and registration forms', async ({ page, authPage }) => {
    await authPage.open();
    await expect(page.getByTestId('login-form')).toBeVisible();
    await expectNoA11yViolations(page);
  });

  test('forms still pass while showing an error message', async ({ page, authPage }) => {
    await authPage.open();
    await authPage.login('player1', 'wrong-password');
    await expect(authPage.loginError).toBeVisible();
    await expectNoA11yViolations(page);
  });
});

test.describe('Accessibility: logged in', () => {
  test.beforeEach(async ({ loggedInPage }) => {
    void loggedInPage;
  });

  test('lobby', async ({ page, lobby }) => {
    await expect(lobby.games.first()).toBeVisible();
    await expectNoA11yViolations(page);
  });

  test('slot game', async ({ page, lobby, slot }) => {
    await lobby.playNebulaReels();
    await expect(slot.spinButton).toBeVisible();
    await expectNoA11yViolations(page);
  });

  test('slot game after a spin shows the result', async ({ page, lobby, slot }) => {
    await lobby.playNebulaReels();
    await slot.spin(1);
    await expect(slot.result).not.toBeEmpty();
    await expectNoA11yViolations(page);
  });

  test('wallet with its transaction table', async ({ page, shell, wallet }) => {
    await shell.goTo('wallet');
    await wallet.deposit(10);
    await shell.expectBalance(510);
    await expectNoA11yViolations(page);
  });

  test('responsible gaming page', async ({ page, shell, limits }) => {
    await shell.goTo('limits');
    await expect(limits.currentLimit).toBeVisible();
    await expectNoA11yViolations(page);
  });
});

test.describe('Accessibility: reality check', () => {
  test('the reminder passes and moves focus to its main button', async ({ page, api, loggedInPage, lobby, slot }) => {
    void loggedInPage;
    await api.setLimits('player1', { realityCheckMinutes: 30 });
    await api.setPlayTime('player1', 30);
    await lobby.playNebulaReels();
    await expect(slot.realityCheck).toBeVisible();
    await expect(page.getByTestId('rc-continue')).toBeFocused();
    await expectNoA11yViolations(page);
  });
});

test.describe('Keyboard use', () => {
  test('a player can log in with the keyboard only', async ({ page, authPage, shell }) => {
    await authPage.open();
    await page.getByTestId('login-username').focus();
    await page.keyboard.type('player1');
    await page.keyboard.press('Tab');
    await page.keyboard.type('Demo1234!');
    await page.keyboard.press('Enter');
    await expect(shell.topbar).toBeVisible();
  });
});
