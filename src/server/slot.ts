import { SeededRng } from './rng.js';

// "Nebula Reels": an original 3-reel space-themed slot.
export const SYMBOLS = ['comet', 'moon', 'planet', 'rocket', 'star'] as const;
export type SlotSymbol = (typeof SYMBOLS)[number];

const WEIGHTS: Record<SlotSymbol, number> = { comet: 30, moon: 25, planet: 20, rocket: 15, star: 10 };
const TOTAL_WEIGHT = SYMBOLS.reduce((sum, s) => sum + WEIGHTS[s], 0);

/** Multiplier of the bet for three of the same symbol. */
export const PAYTABLE: Record<SlotSymbol, number> = { comet: 5, moon: 10, planet: 20, rocket: 50, star: 100 };
/** Exactly two stars anywhere on the reels. */
export const TWO_STARS_MULTIPLIER = 2;

export const MIN_BET = 1;
export const MAX_BET = 100;

let rng = new SeededRng(Date.now());
let forcedReels: SlotSymbol[] | null = null;

export function setSeed(seed: number): void {
  rng = new SeededRng(seed);
}

/** The next spin returns exactly these reels, then normal RNG resumes. */
export function forceNextSpin(reels: SlotSymbol[]): void {
  forcedReels = reels;
}

/** Drops any forced result and goes back to a time-based seed. Used by the test reset. */
export function resetSlot(): void {
  forcedReels = null;
  rng = new SeededRng(Date.now());
}

export function isSlotSymbol(value: unknown): value is SlotSymbol {
  return typeof value === 'string' && (SYMBOLS as readonly string[]).includes(value);
}

function pickSymbol(): SlotSymbol {
  let roll = rng.next() * TOTAL_WEIGHT;
  for (const symbol of SYMBOLS) {
    roll -= WEIGHTS[symbol];
    if (roll < 0) return symbol;
  }
  return SYMBOLS[SYMBOLS.length - 1];
}

export function spinReels(): SlotSymbol[] {
  if (forcedReels) {
    const reels = forcedReels;
    forcedReels = null;
    return reels;
  }
  return [pickSymbol(), pickSymbol(), pickSymbol()];
}

export function payoutMultiplier(reels: SlotSymbol[]): number {
  const [a, b, c] = reels;
  if (a === b && b === c) return PAYTABLE[a];
  if (reels.filter((s) => s === 'star').length === 2) return TWO_STARS_MULTIPLIER;
  return 0;
}
