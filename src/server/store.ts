import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { SEED_PLAYERS } from './seed.js';

// All amounts are whole credits (integers) to avoid floating point errors.
export type TxType = 'deposit' | 'withdrawal' | 'bet' | 'win';

export interface Transaction {
  id: number;
  type: TxType;
  amount: number;
  balanceAfter: number;
  createdAt: string;
  meta?: Record<string, unknown>;
}

export interface Limits {
  dailyDepositLimit: number | null;
  coolOffUntil: string | null;
  selfExcludedUntil: string | null;
  /** Minutes of play between reality checks, or null when reminders are off. */
  realityCheckMinutes: number | null;
}

/** Play since the last reality check. It belongs to the player, not to the login session. */
export interface PlayPeriod {
  startedAt: string;
  lastSpinAt: string;
  wagered: number;
  won: number;
}

export interface Player {
  username: string;
  passwordHash: string;
  salt: string;
  birthDate: string;
  balance: number;
  transactions: Transaction[];
  limits: Limits;
  play: PlayPeriod | null;
}

const players = new Map<string, Player>();
const sessions = new Map<string, string>(); // token -> username
let nextTxId = 1;

function hashPassword(password: string, salt: string): string {
  return scryptSync(password, salt, 32).toString('hex');
}

export function createPlayer(username: string, password: string, birthDate: string, balance = 0): Player {
  const salt = randomBytes(16).toString('hex');
  const player: Player = {
    username,
    passwordHash: hashPassword(password, salt),
    salt,
    birthDate,
    balance,
    transactions: [],
    limits: { dailyDepositLimit: null, coolOffUntil: null, selfExcludedUntil: null, realityCheckMinutes: null },
    play: null,
  };
  players.set(username, player);
  return player;
}

export function getPlayer(username: string): Player | undefined {
  return players.get(username);
}

export function usernameTaken(username: string, caseSensitive = false): boolean {
  if (caseSensitive) return players.has(username);
  const wanted = username.toLowerCase();
  return [...players.keys()].some((name) => name.toLowerCase() === wanted);
}

export function verifyLogin(username: string, password: string): Player | undefined {
  const player = players.get(username);
  if (!player) return undefined;
  const expected = Buffer.from(player.passwordHash, 'hex');
  const actual = Buffer.from(hashPassword(password, player.salt), 'hex');
  return timingSafeEqual(expected, actual) ? player : undefined;
}

export function createSession(username: string): string {
  const token = randomBytes(24).toString('hex');
  sessions.set(token, username);
  return token;
}

export function endSession(token: string): void {
  sessions.delete(token);
}

export function getPlayerByToken(token: string): Player | undefined {
  const username = sessions.get(token);
  return username ? players.get(username) : undefined;
}

const CREDITING: Record<TxType, 1 | -1> = { deposit: 1, win: 1, withdrawal: -1, bet: -1 };

export function addTransaction(
  player: Player,
  type: TxType,
  amount: number,
  meta?: Record<string, unknown>,
  { recordBalanceBefore = false } = {},
): Transaction {
  const before = player.balance;
  player.balance += CREDITING[type] * amount;
  const tx: Transaction = {
    id: nextTxId++,
    type,
    amount,
    balanceAfter: recordBalanceBefore ? before : player.balance,
    createdAt: new Date().toISOString(),
    ...(meta ? { meta } : {}),
  };
  player.transactions.push(tx);
  return tx;
}

/** Sum of deposits made on the current UTC calendar day. */
export function depositedToday(player: Player, now = new Date()): number {
  const today = now.toISOString().slice(0, 10);
  return player.transactions
    .filter((tx) => tx.type === 'deposit' && tx.createdAt.slice(0, 10) === today)
    .reduce((sum, tx) => sum + tx.amount, 0);
}

export function isCoolOffActive(player: Player, now = new Date()): boolean {
  return player.limits.coolOffUntil !== null && new Date(player.limits.coolOffUntil) > now;
}

export function isSelfExcluded(player: Player, now = new Date()): boolean {
  return player.limits.selfExcludedUntil !== null && new Date(player.limits.selfExcludedUntil) > now;
}

/** After this long without a spin the player has taken a break, so the play time starts again from zero. */
export const PLAY_GAP_MINUTES = 30;

function currentPlay(player: Player, now: Date): PlayPeriod | null {
  if (!player.play) return null;
  const idleMs = now.getTime() - new Date(player.play.lastSpinAt).getTime();
  return idleMs >= PLAY_GAP_MINUTES * 60_000 ? null : player.play;
}

export function recordPlay(player: Player, bet: number, win: number, now = new Date()): void {
  const play = currentPlay(player, now) ?? { startedAt: now.toISOString(), lastSpinAt: '', wagered: 0, won: 0 };
  player.play = { ...play, lastSpinAt: now.toISOString(), wagered: play.wagered + bet, won: play.won + win };
}

export function realityCheck(player: Player, now = new Date()) {
  const play = currentPlay(player, now);
  const minutesPlayed = play ? Math.floor((now.getTime() - new Date(play.startedAt).getTime()) / 60_000) : 0;
  const interval = player.limits.realityCheckMinutes;
  const wagered = play?.wagered ?? 0;
  const won = play?.won ?? 0;
  return { due: interval !== null && minutesPlayed >= interval, minutesPlayed, wagered, won, net: won - wagered };
}

export function resetStore(): void {
  players.clear();
  sessions.clear();
  nextTxId = 1;
  for (const p of SEED_PLAYERS) createPlayer(p.username, p.password, p.birthDate, p.balance);
}

resetStore();
