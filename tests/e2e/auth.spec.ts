import { test, expect } from '../fixtures.js';
import { PLAYER } from '../support/api-client.js';

test.describe('Login', () => {
  test('shows only the login and register forms before logging in', async ({ api, page, authPage, shell }) => {
    void api;
    await authPage.open();
    await expect(page.getByTestId('login-form')).toBeVisible();
    await expect(page.getByTestId('register-form')).toBeVisible();
    await expect(shell.topbar).toBeHidden();
    await expect(page.getByTestId('demo-banner')).toContainText('no real money');
  });

  test('valid login opens the lobby with the right balance', async ({ api, page, authPage, shell, lobby }) => {
    void api;
    await authPage.open();
    await authPage.login(PLAYER.username, PLAYER.password);

    await expect(shell.username).toHaveText('player1');
    await shell.expectBalance(500);
    await expect(lobby.games).toHaveCount(3);
    // The auth forms must be gone once logged in.
    await expect(page.getByTestId('login-form')).toBeHidden();
    await expect(page.getByTestId('register-form')).toBeHidden();
  });

  test('wrong password shows an error and stays on the login page', async ({ api, authPage, shell }) => {
    void api;
    await authPage.open();
    await authPage.login(PLAYER.username, 'wrong-password');
    await expect(authPage.loginError).toHaveText('Wrong username or password.');
    await expect(shell.topbar).toBeHidden();
  });

  test('the session survives a page reload', async ({ loggedInPage, page, shell }) => {
    void loggedInPage;
    await page.reload();
    await expect(shell.username).toHaveText('player1');
  });

  test('logout returns to the login page and the session is gone after reload', async ({ loggedInPage, page, shell }) => {
    void loggedInPage;
    await shell.logout();
    await expect(page.getByTestId('login-form')).toBeVisible();
    await page.reload();
    await expect(page.getByTestId('login-form')).toBeVisible();
    await expect(shell.topbar).toBeHidden();
  });
});

test.describe('Registration', () => {
  test('a new adult can create an account and log in', async ({ api, authPage, shell }) => {
    void api;
    await authPage.open();
    await authPage.register('brand_new', 'Password1', '1991-07-07');
    await expect(authPage.toast).toContainText('Account created');

    await authPage.login('brand_new', 'Password1');
    await expect(shell.username).toHaveText('brand_new');
    await shell.expectBalance(0);
  });

  test('a minor is refused', async ({ api, authPage }) => {
    void api;
    const minor = new Date();
    minor.setUTCFullYear(minor.getUTCFullYear() - 16);
    await authPage.open();
    await authPage.register('too_young', 'Password1', minor.toISOString().slice(0, 10));
    await expect(authPage.registerError).toHaveText('You must be at least 18 years old to play.');
  });

  test('a taken username shows an error', async ({ api, authPage }) => {
    void api;
    await authPage.open();
    await authPage.register('player1', 'Password1', '1990-01-01');
    await expect(authPage.registerError).toHaveText('This username is already taken.');
  });

  test('a weak password shows an error', async ({ api, authPage }) => {
    void api;
    await authPage.open();
    await authPage.register('some_user', 'short', '1990-01-01');
    await expect(authPage.registerError).toContainText('at least 8 characters');
  });
});
