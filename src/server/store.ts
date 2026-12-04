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
}

export interface Player {
  username: string;
  passwordHash: string;
  salt: string;
  birthDate: string;
  balance: number;
  transactions: Transaction[];
  limits: Limits;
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
    limits: { dailyDepositLimit: null, coolOffUntil: null },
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

export function resetStore(): void {
  players.clear();
  sessions.clear();
  nextTxId = 1;
  for (const p of SEED_PLAYERS) createPlayer(p.username, p.password, p.birthDate, p.balance);
}

resetStore();
