import express, { type NextFunction, type Request, type Response } from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  addTransaction,
  createPlayer,
  createSession,
  depositedToday,
  endSession,
  getPlayer,
  getPlayerByToken,
  isCoolOffActive,
  isSelfExcluded,
  realityCheck,
  recordPlay,
  resetStore,
  usernameTaken,
  verifyLogin,
  type Player,
} from './store.js';
import {
  MAX_BET,
  MIN_BET,
  PAYTABLE,
  SYMBOLS,
  TWO_STARS_MULTIPLIER,
  forceNextSpin,
  isSlotSymbol,
  payoutMultiplier,
  resetSlot,
  setSeed,
  spinReels,
} from './slot.js';
import { bug } from './bugs.js';

export const MAX_DEPOSIT = 10_000;
export const COOL_OFF_HOURS = [1, 24, 168];
export const SELF_EXCLUSION_MONTHS = [6, 12, 60];
export const REALITY_CHECK_MINUTES = [15, 30, 60];
const MIN_AGE = 18;
const MAX_AGE = 120;

const publicDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public');

function fail(res: Response, status: number, error: string, message: string) {
  res.status(status).json({ error, message });
}

function isPositiveInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
}

function ageOn(birthDate: Date, today: Date): number {
  let age = today.getUTCFullYear() - birthDate.getUTCFullYear();
  const monthDiff = today.getUTCMonth() - birthDate.getUTCMonth();
  if (monthDiff < 0 || (monthDiff === 0 && today.getUTCDate() < birthDate.getUTCDate())) age--;
  return age;
}

function bearerToken(req: Request): string | undefined {
  const header = req.header('authorization');
  return header?.startsWith('Bearer ') ? header.slice(7) : undefined;
}

function requireAuth(req: Request, res: Response, next: NextFunction) {
  const token = bearerToken(req);
  const player = token ? getPlayerByToken(token) : undefined;
  if (!player) return fail(res, 401, 'UNAUTHORIZED', 'Log in first.');
  res.locals.player = player;
  res.locals.token = token;
  next();
}

const currentPlayer = (res: Response) => res.locals.player as Player;

function publicProfile(player: Player) {
  return {
    username: player.username,
    balance: player.balance,
    currency: 'CR',
    limits: player.limits,
    depositedToday: depositedToday(player),
    realityCheck: realityCheck(player),
  };
}

export function createApp({ testApi = true } = {}) {
  const app = express();
  app.use(express.json());
  app.use(express.static(publicDir));

  // ---------- Auth ----------
  app.post('/api/register', (req, res) => {
    const { username, password, birthDate } = req.body ?? {};
    if (typeof username !== 'string' || !/^[a-z0-9_]{3,20}$/i.test(username)) {
      return fail(res, 422, 'INVALID_USERNAME', 'Username must be 3-20 letters, digits or underscores.');
    }
    if (typeof password !== 'string' || password.length < 8) {
      return fail(res, 422, 'WEAK_PASSWORD', 'Password must have at least 8 characters.');
    }
    const birth = typeof birthDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(birthDate) ? new Date(birthDate) : null;
    // Round-trip check: JS silently turns 1990-02-31 into 1990-03-03.
    if (!birth || Number.isNaN(birth.getTime()) || birth.toISOString().slice(0, 10) !== birthDate) {
      return fail(res, 422, 'INVALID_BIRTH_DATE', 'Birth date must be in YYYY-MM-DD format.');
    }
    if (ageOn(birth, new Date()) < MIN_AGE) {
      return fail(res, 403, 'UNDERAGE', `You must be at least ${MIN_AGE} years old to play.`);
    }
    if (ageOn(birth, new Date()) > MAX_AGE) {
      return fail(res, 422, 'INVALID_BIRTH_DATE', 'Please check your birth date.');
    }
    // Usernames are unique regardless of case, so "PLAYER1" cannot pose as "player1".
    if (usernameTaken(username, bug('username-case'))) {
      return fail(res, 409, 'USERNAME_TAKEN', 'This username is already taken.');
    }
    createPlayer(username, password, birthDate);
    res.status(201).json({ username });
  });

  app.post('/api/login', (req, res) => {
    const { username, password } = req.body ?? {};
    const player = typeof username === 'string' && typeof password === 'string' ? verifyLogin(username, password) : undefined;
    if (!player) return fail(res, 401, 'INVALID_CREDENTIALS', 'Wrong username or password.');
    if (bug('reality-check-reset')) player.play = null;
    res.json({ token: createSession(player.username), username: player.username });
  });

  app.post('/api/logout', requireAuth, (_req, res) => {
    endSession(res.locals.token as string);
    res.status(204).end();
  });

  app.get('/api/me', requireAuth, (_req, res) => {
    res.json(publicProfile(currentPlayer(res)));
  });

  // ---------- Lobby ----------
  app.get('/api/games', (_req, res) => {
    res.json([
      { id: 'nebula-reels', name: 'Nebula Reels', type: 'slot', status: 'available', minBet: MIN_BET, maxBet: MAX_BET },
      { id: 'orbit-roulette', name: 'Orbit Roulette', type: 'table', status: 'coming_soon' },
      { id: 'meteor-cards', name: 'Meteor Cards', type: 'cards', status: 'coming_soon' },
    ]);
  });

  // ---------- Wallet ----------
  app.get('/api/wallet', requireAuth, (_req, res) => {
    const player = currentPlayer(res);
    res.json({ balance: player.balance, currency: 'CR' });
  });

  app.post('/api/wallet/deposit', requireAuth, (req, res) => {
    const player = currentPlayer(res);
    const { amount } = req.body ?? {};
    if (isSelfExcluded(player) && !bug('exclusion-deposit')) {
      return fail(res, 403, 'SELF_EXCLUDED', 'Deposits are blocked during your self-exclusion.');
    }
    if (isCoolOffActive(player)) return fail(res, 403, 'COOL_OFF_ACTIVE', 'Deposits are blocked during your break.');
    if (!isPositiveInt(amount) || amount > MAX_DEPOSIT) {
      return fail(res, 422, 'INVALID_AMOUNT', `Amount must be a whole number from 1 to ${MAX_DEPOSIT}.`);
    }
    const limit = player.limits.dailyDepositLimit;
    const alreadyDeposited = bug('limit-bypass') ? 0 : depositedToday(player);
    if (limit !== null && alreadyDeposited + amount > limit) {
      return fail(res, 422, 'DEPOSIT_LIMIT_EXCEEDED', `This deposit would exceed your daily limit of ${limit} CR.`);
    }
    const tx = addTransaction(player, 'deposit', amount);
    res.status(201).json({ transaction: tx, balance: player.balance });
  });

  app.post('/api/wallet/withdraw', requireAuth, (req, res) => {
    const player = currentPlayer(res);
    const { amount } = req.body ?? {};
    if (!isPositiveInt(amount)) return fail(res, 422, 'INVALID_AMOUNT', 'Amount must be a positive whole number.');
    if (amount > player.balance) return fail(res, 422, 'INSUFFICIENT_FUNDS', 'Not enough credits.');
    const tx = addTransaction(player, 'withdrawal', amount, undefined, { recordBalanceBefore: bug('withdraw-balance-after') });
    res.status(201).json({ transaction: tx, balance: player.balance });
  });

  app.get('/api/transactions', requireAuth, (_req, res) => {
    res.json([...currentPlayer(res).transactions].reverse());
  });

  // ---------- Responsible gambling ----------
  app.put('/api/limits', requireAuth, (req, res) => {
    const player = currentPlayer(res);
    const { dailyDepositLimit } = req.body ?? {};
    if (dailyDepositLimit !== null && (!isPositiveInt(dailyDepositLimit) || dailyDepositLimit > MAX_DEPOSIT)) {
      return fail(res, 422, 'INVALID_LIMIT', `Limit must be null or a whole number from 1 to ${MAX_DEPOSIT}.`);
    }
    player.limits.dailyDepositLimit = dailyDepositLimit;
    res.json(player.limits);
  });

  app.post('/api/limits/cool-off', requireAuth, (req, res) => {
    const player = currentPlayer(res);
    const { hours } = req.body ?? {};
    if (!COOL_OFF_HOURS.includes(hours)) {
      return fail(res, 422, 'INVALID_COOL_OFF', `Choose one of: ${COOL_OFF_HOURS.join(', ')} hours.`);
    }
    const requested = new Date(Date.now() + hours * 3_600_000);
    // A running break can be extended but never shortened.
    const current = player.limits.coolOffUntil ? new Date(player.limits.coolOffUntil) : null;
    player.limits.coolOffUntil = (current && current > requested ? current : requested).toISOString();
    res.json(player.limits);
  });

  // Withdrawals stay open during self-exclusion: players must always be able to take their money out.
  app.post('/api/limits/self-exclusion', requireAuth, (req, res) => {
    const player = currentPlayer(res);
    const { months, confirm } = req.body ?? {};
    if (!SELF_EXCLUSION_MONTHS.includes(months)) {
      return fail(res, 422, 'INVALID_SELF_EXCLUSION', `Choose one of: ${SELF_EXCLUSION_MONTHS.join(', ')} months.`);
    }
    if (confirm !== true) {
      return fail(res, 422, 'CONFIRMATION_REQUIRED', 'Confirm that you understand self-exclusion cannot be cancelled.');
    }
    const requested = new Date();
    requested.setUTCMonth(requested.getUTCMonth() + months);
    // Like a break, a running self-exclusion can be extended but never shortened.
    const current = player.limits.selfExcludedUntil ? new Date(player.limits.selfExcludedUntil) : null;
    const keepCurrent = current && current > requested && !bug('exclusion-shorten');
    player.limits.selfExcludedUntil = (keepCurrent ? current : requested).toISOString();
    res.json(player.limits);
  });

  app.put('/api/limits/reality-check', requireAuth, (req, res) => {
    const player = currentPlayer(res);
    const { minutes } = req.body ?? {};
    if (minutes !== null && !REALITY_CHECK_MINUTES.includes(minutes)) {
      return fail(res, 422, 'INVALID_REALITY_CHECK', `Choose null or one of: ${REALITY_CHECK_MINUTES.join(', ')} minutes.`);
    }
    // Otherwise a player could skip a pending reminder by switching reminders off.
    if (realityCheck(player).due) {
      return fail(res, 409, 'REALITY_CHECK_DUE', 'Confirm your current reality check before changing this setting.');
    }
    player.limits.realityCheckMinutes = minutes;
    res.json(player.limits);
  });

  app.post('/api/reality-check/acknowledge', requireAuth, (_req, res) => {
    const player = currentPlayer(res);
    if (!realityCheck(player).due) return fail(res, 409, 'NO_REALITY_CHECK_DUE', 'There is no reality check to confirm.');
    player.play = null;
    res.json(realityCheck(player));
  });

  // ---------- Game ----------
  app.get('/api/games/nebula-reels/paytable', (_req, res) => {
    res.json({ symbols: SYMBOLS, threeOfAKind: PAYTABLE, twoStars: TWO_STARS_MULTIPLIER, minBet: MIN_BET, maxBet: MAX_BET });
  });

  app.post('/api/games/nebula-reels/spin', requireAuth, (req, res) => {
    const player = currentPlayer(res);
    const { bet } = req.body ?? {};
    if (isSelfExcluded(player)) return fail(res, 403, 'SELF_EXCLUDED', 'Playing is blocked during your self-exclusion.');
    if (isCoolOffActive(player)) return fail(res, 403, 'COOL_OFF_ACTIVE', 'Playing is blocked during your break.');
    if (realityCheck(player).due) {
      return fail(res, 403, 'REALITY_CHECK_DUE', 'Time for a reality check. Confirm it to continue playing.');
    }
    if (!isPositiveInt(bet) || bet < MIN_BET || bet > MAX_BET) {
      return fail(res, 422, 'INVALID_BET', `Bet must be a whole number from ${MIN_BET} to ${MAX_BET}.`);
    }
    if (bet > player.balance) return fail(res, 422, 'INSUFFICIENT_FUNDS', 'Not enough credits for this bet.');

    const reels = spinReels();
    const multiplier = payoutMultiplier(reels);
    const win = bet * multiplier;
    const roundId = `r-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
    addTransaction(player, 'bet', bet, { game: 'nebula-reels', roundId });
    if (win > 0 && bug('ledger-gap') && multiplier === TWO_STARS_MULTIPLIER) {
      player.balance += win; // credited without a ledger entry
    } else if (win > 0) {
      addTransaction(player, 'win', win, { game: 'nebula-reels', roundId, reels });
    }
    recordPlay(player, bet, win);
    res.json({ roundId, reels, bet, win, balance: player.balance });
  });

  // ---------- Test API (test data control for automation and the MCP server) ----------
  if (testApi) {
    const test = express.Router();

    test.post('/reset', (_req, res) => {
      resetStore();
      resetSlot();
      res.status(204).end();
    });

    test.post('/players/:username/balance', (req, res) => {
      const player = getPlayer(req.params.username);
      const { balance } = req.body ?? {};
      if (!player) return fail(res, 404, 'PLAYER_NOT_FOUND', 'No such player.');
      if (typeof balance !== 'number' || !Number.isInteger(balance) || balance < 0) {
        return fail(res, 422, 'INVALID_BALANCE', 'Balance must be a whole number >= 0.');
      }
      player.balance = balance;
      res.json({ username: player.username, balance });
    });

    test.get('/players/:username', (req, res) => {
      const player = getPlayer(req.params.username);
      if (!player) return fail(res, 404, 'PLAYER_NOT_FOUND', 'No such player.');
      res.json({ ...publicProfile(player), transactions: player.transactions });
    });

    test.post('/players/:username/limits', (req, res) => {
      const player = getPlayer(req.params.username);
      if (!player) return fail(res, 404, 'PLAYER_NOT_FOUND', 'No such player.');
      const { dailyDepositLimit, coolOffUntil, selfExcludedUntil, realityCheckMinutes } = req.body ?? {};
      if (dailyDepositLimit !== undefined) player.limits.dailyDepositLimit = dailyDepositLimit;
      if (coolOffUntil !== undefined) player.limits.coolOffUntil = coolOffUntil;
      if (selfExcludedUntil !== undefined) player.limits.selfExcludedUntil = selfExcludedUntil;
      if (realityCheckMinutes !== undefined) player.limits.realityCheckMinutes = realityCheckMinutes;
      res.json(player.limits);
    });

    // Pretend the current play period started this many minutes ago, so tests do not have to wait.
    test.post('/players/:username/play-time', (req, res) => {
      const player = getPlayer(req.params.username);
      if (!player) return fail(res, 404, 'PLAYER_NOT_FOUND', 'No such player.');
      const { minutes, idleMinutes = 0 } = req.body ?? {};
      if (![minutes, idleMinutes].every((m) => typeof m === 'number' && Number.isInteger(m) && m >= 0) || idleMinutes > minutes) {
        return fail(res, 422, 'INVALID_PLAY_TIME', 'Minutes must be whole numbers >= 0, and idleMinutes cannot exceed minutes.');
      }
      const ago = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
      player.play = {
        startedAt: ago(minutes),
        lastSpinAt: ago(idleMinutes),
        wagered: player.play?.wagered ?? 0,
        won: player.play?.won ?? 0,
      };
      res.json(realityCheck(player));
    });

    test.post('/rng/seed', (req, res) => {
      const { seed } = req.body ?? {};
      if (typeof seed !== 'number' || !Number.isInteger(seed)) return fail(res, 422, 'INVALID_SEED', 'Seed must be an integer.');
      setSeed(seed);
      res.status(204).end();
    });

    test.post('/rng/force', (req, res) => {
      const { reels } = req.body ?? {};
      if (!Array.isArray(reels) || reels.length !== 3 || !reels.every(isSlotSymbol)) {
        return fail(res, 422, 'INVALID_REELS', `Reels must be 3 of: ${SYMBOLS.join(', ')}.`);
      }
      forceNextSpin(reels);
      res.status(204).end();
    });

    app.use('/api/test', test);
  }

  app.use('/api', (_req, res) => fail(res, 404, 'NOT_FOUND', 'Unknown endpoint.'));

  // Without this, Express answers malformed JSON with an HTML page that includes a stack trace.
  if (!bug('error-leak')) {
    app.use((err: Error & { status?: number; type?: string }, _req: Request, res: Response, next: NextFunction) => {
      if (res.headersSent) return next(err);
      if (err.type === 'entity.parse.failed') return fail(res, 400, 'BAD_REQUEST', 'Request body is not valid JSON.');
      console.error(err);
      fail(res, err.status ?? 500, 'SERVER_ERROR', 'Something went wrong.');
    });
  }

  return app;
}
