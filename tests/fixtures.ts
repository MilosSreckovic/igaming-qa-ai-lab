import { test as base, expect } from '@playwright/test';
import { ApiClient, PLAYER } from './support/api-client.js';
import { AppShell, AuthPage, LimitsPage, LobbyPage, SlotPage, WalletPage } from './support/pages.js';

type Fixtures = {
  /** API client with clean seed data (reset before every test), not logged in. */
  api: ApiClient;
  /** API client already logged in as player1 (500 CR). */
  player: ApiClient;
  authPage: AuthPage;
  shell: AppShell;
  lobby: LobbyPage;
  slot: SlotPage;
  wallet: WalletPage;
  limits: LimitsPage;
  /** Browser opened on the lobby, logged in as player1. */
  loggedInPage: void;
};

export const test = base.extend<Fixtures>({
  api: async ({ request }, use) => {
    const api = new ApiClient(request);
    await api.reset();
    await use(api);
  },
  player: async ({ api }, use) => {
    await api.login(PLAYER);
    await use(api);
  },
  authPage: async ({ page }, use) => use(new AuthPage(page)),
  shell: async ({ page }, use) => use(new AppShell(page)),
  lobby: async ({ page }, use) => use(new LobbyPage(page)),
  slot: async ({ page }, use) => use(new SlotPage(page)),
  wallet: async ({ page }, use) => use(new WalletPage(page)),
  limits: async ({ page }, use) => use(new LimitsPage(page)),
  loggedInPage: [
    async ({ api, authPage, shell }, use) => {
      // `api` runs first, so data is already reset.
      void api;
      await authPage.open();
      await authPage.login(PLAYER.username, PLAYER.password);
      await expect(shell.topbar).toBeVisible();
      await use();
    },
    { auto: false },
  ],
});

export { expect };
