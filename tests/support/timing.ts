import { performance } from 'node:perf_hooks';

export type Stats = { count: number; min: number; p50: number; p95: number; max: number };

/** Percentile by the nearest-rank method on an already sorted list. */
function percentile(sorted: number[], p: number): number {
  const rank = Math.ceil((p / 100) * sorted.length);
  return sorted[Math.min(sorted.length, Math.max(1, rank)) - 1];
}

export function summarize(durationsMs: number[]): Stats {
  const sorted = [...durationsMs].sort((a, b) => a - b);
  return {
    count: sorted.length,
    min: sorted[0],
    p50: percentile(sorted, 50),
    p95: percentile(sorted, 95),
    max: sorted[sorted.length - 1],
  };
}

/** Runs `fn` `times` times one after another and returns the duration of each call in ms. */
export async function measureSequentially(times: number, fn: () => Promise<unknown>): Promise<number[]> {
  const durations: number[] = [];
  for (let i = 0; i < times; i++) {
    const start = performance.now();
    await fn();
    durations.push(performance.now() - start);
  }
  return durations;
}

export function formatStats(s: Stats): string {
  const f = (n: number) => n.toFixed(1);
  return `n=${s.count} min=${f(s.min)}ms p50=${f(s.p50)}ms p95=${f(s.p95)}ms max=${f(s.max)}ms`;
}
