/**
 * Seeded bugs for QA practice. All are OFF by default.
 *
 * Turn them on with the BUGS environment variable or a --bugs= argument:
 *   BUGS=all                       every bug
 *   BUGS=limit-bypass,ledger-gap   only the listed ones
 *
 * What each bug does is described in docs/seeded-bugs.md (spoilers!).
 */
export const BUG_IDS = [
  'limit-bypass',
  'ledger-gap',
  'withdraw-balance-after',
  'username-case',
  'error-leak',
  'exclusion-deposit',
  'exclusion-shorten',
  'reality-check-reset',
] as const;
export type BugId = (typeof BUG_IDS)[number];

const raw = (process.env.BUGS ?? process.argv.find((a) => a.startsWith('--bugs='))?.slice('--bugs='.length) ?? '').trim();
const enabled = new Set<string>(raw === 'all' ? BUG_IDS : raw.split(',').map((s) => s.trim()).filter(Boolean));

export function bug(id: BugId): boolean {
  return enabled.has(id);
}

export function enabledBugs(): BugId[] {
  return BUG_IDS.filter((id) => enabled.has(id));
}
