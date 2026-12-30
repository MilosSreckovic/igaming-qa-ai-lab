import type { APIRequestContext, APIResponse } from '@playwright/test';

export type Symbol = 'comet' | 'moon' | 'planet' | 'rocket' | 'star';

export const PLAYER = { username: 'player1', password: 'Demo1234!' } as const; // 500 CR
export const LOW_BALANCE = { username: 'lowbalance', password: 'Demo1234!' } as const; // 2 CR

/** Thin wrapper around the REST API so specs read like test steps. */
export class ApiClient {
  token?: string;

  constructor(private readonly request: APIRequestContext) {}

  private headers(): Record<string, string> {
    return this.token ? { Authorization: `Bearer ${this.token}` } : {};
  }

  get(url: string): Promise<APIResponse> {
    return this.request.get(url, { headers: this.headers() });
  }
  post(url: string, data?: unknown): Promise<APIResponse> {
    return this.request.post(url, { headers: this.headers(), data });
  }
  put(url: string, data?: unknown): Promise<APIResponse> {
    return this.request.put(url, { headers: this.headers(), data });
  }

  async login(user: { username: string; password: string } = PLAYER): Promise<this> {
    const res = await this.post('/api/login', user);
    if (!res.ok()) throw new Error(`Login failed for ${user.username}: ${res.status()}`);
    this.token = (await res.json()).token;
    return this;
  }

  async balance(): Promise<number> {
    return (await (await this.get('/api/wallet')).json()).balance;
  }

  // Test API
  reset() {
    return this.post('/api/test/reset');
  }
  setBalance(username: string, balance: number) {
    return this.post(`/api/test/players/${username}/balance`, { balance });
  }
  setLimits(username: string, limits: {
    dailyDepositLimit?: number | null;
    coolOffUntil?: string | null;
    selfExcludedUntil?: string | null;
    realityCheckMinutes?: number | null;
  }) {
    return this.post(`/api/test/players/${username}/limits`, limits);
  }
  /** Pretend the player has been playing for this long (last spin `idleMinutes` ago). */
  setPlayTime(username: string, minutes: number, idleMinutes = 0) {
    return this.post(`/api/test/players/${username}/play-time`, { minutes, idleMinutes });
  }
  seedRng(seed: number) {
    return this.post('/api/test/rng/seed', { seed });
  }
  forceNextSpin(reels: [Symbol, Symbol, Symbol]) {
    return this.post('/api/test/rng/force', { reels });
  }
}
