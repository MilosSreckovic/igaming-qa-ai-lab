import { expect, type Locator, type Page } from '@playwright/test';

/**
 * Page Objects: selectors live here, specs only describe behaviour.
 * Locators are created in the constructor, after `page` is assigned.
 */

export class AuthPage {
  readonly loginError: Locator;
  readonly registerError: Locator;
  readonly toast: Locator;

  constructor(private readonly page: Page) {
    this.loginError = page.getByTestId('login-error');
    this.registerError = page.getByTestId('register-error');
    this.toast = page.getByTestId('toast');
  }

  async open() {
    await this.page.goto('/');
  }

  async login(username: string, password: string) {
    await this.page.getByTestId('login-username').fill(username);
    await this.page.getByTestId('login-password').fill(password);
    await this.page.getByTestId('login-submit').click();
  }

  async register(username: string, password: string, birthDate: string) {
    await this.page.getByTestId('register-username').fill(username);
    await this.page.getByTestId('register-password').fill(password);
    await this.page.getByTestId('register-birthdate').fill(birthDate);
    await this.page.getByTestId('register-submit').click();
  }
}

export class AppShell {
  readonly topbar: Locator;
  readonly balance: Locator;
  readonly username: Locator;
  readonly toast: Locator;

  constructor(private readonly page: Page) {
    this.topbar = page.getByTestId('topbar');
    this.balance = page.getByTestId('header-balance');
    this.username = page.getByTestId('header-username');
    this.toast = page.getByTestId('toast');
  }

  async goTo(view: 'lobby' | 'wallet' | 'limits') {
    await this.page.getByTestId(`nav-${view}`).click();
  }

  async logout() {
    await this.page.getByTestId('logout-button').click();
  }

  async expectBalance(amount: number) {
    await expect(this.balance).toHaveText(String(amount));
  }
}

export class LobbyPage {
  readonly games: Locator;

  constructor(private readonly page: Page) {
    this.games = page.getByTestId('game-list').locator('li');
  }

  async playNebulaReels() {
    await this.page.getByTestId('play-nebula-reels').click();
  }
}

export class SlotPage {
  readonly result: Locator;
  readonly error: Locator;
  readonly spinButton: Locator;
  readonly realityCheck: Locator;
  readonly realityCheckNet: Locator;

  constructor(private readonly page: Page) {
    this.realityCheck = page.getByTestId('reality-check');
    this.realityCheckNet = page.getByTestId('rc-net');
    this.result = page.getByTestId('spin-result');
    this.error = page.getByTestId('game-error');
    this.spinButton = page.getByTestId('spin-button');
  }

  reel(index: 0 | 1 | 2): Locator {
    return this.page.getByTestId(`reel-${index}`);
  }

  async spin(bet: number) {
    await this.page.getByTestId('bet-input').fill(String(bet));
    await this.spinButton.click();
  }

  async continuePlaying() {
    await this.page.getByTestId('rc-continue').click();
  }

  async takeBreakFromRealityCheck() {
    await this.page.getByTestId('rc-break').click();
  }
}

export class WalletPage {
  readonly balance: Locator;
  readonly error: Locator;
  readonly transactionRows: Locator;

  constructor(private readonly page: Page) {
    this.balance = page.getByTestId('wallet-balance');
    this.error = page.getByTestId('wallet-error');
    this.transactionRows = page.getByTestId('transactions-table').locator('tbody tr');
  }

  async deposit(amount: number | string) {
    await this.page.getByTestId('deposit-amount').fill(String(amount));
    await this.page.getByTestId('deposit-submit').click();
  }

  async withdraw(amount: number | string) {
    await this.page.getByTestId('withdraw-amount').fill(String(amount));
    await this.page.getByTestId('withdraw-submit').click();
  }
}

export class LimitsPage {
  readonly currentLimit: Locator;
  readonly depositedToday: Locator;
  readonly coolOffStatus: Locator;
  readonly realityCheckStatus: Locator;
  readonly exclusionStatus: Locator;
  readonly error: Locator;

  constructor(private readonly page: Page) {
    this.currentLimit = page.getByTestId('current-limit');
    this.depositedToday = page.getByTestId('deposited-today');
    this.coolOffStatus = page.getByTestId('cooloff-status');
    this.realityCheckStatus = page.getByTestId('reality-status');
    this.exclusionStatus = page.getByTestId('exclusion-status');
    this.error = page.getByTestId('limits-error');
  }

  async setDailyLimit(amount: number) {
    await this.page.getByTestId('limit-input').fill(String(amount));
    await this.page.getByTestId('limit-submit').click();
  }

  async startBreak(hours: '1' | '24' | '168') {
    await this.page.getByTestId('cooloff-select').selectOption(hours);
    await this.page.getByTestId('cooloff-submit').click();
  }

  async setRealityCheck(minutes: '' | '15' | '30' | '60') {
    await this.page.getByTestId('reality-select').selectOption(minutes);
    await this.page.getByTestId('reality-submit').click();
  }

  async selfExclude(months: '6' | '12' | '60', { confirm = true } = {}) {
    await this.page.getByTestId('exclusion-select').selectOption(months);
    await this.page.getByTestId('exclusion-confirm').setChecked(confirm);
    await this.page.getByTestId('exclusion-submit').click();
  }
}
