/**
 * Wall-clock budgets for the parser and scanner tests.
 *
 * One timing is noise, so `measure` runs the task once to warm up the JIT and the selector engine,
 * then returns the median of several timed runs. Each run gets its own input from `setup` (a fresh
 * DOM, for instance): happy-dom caches query results, so timing the same DOM again would only time
 * that cache.
 *
 * Budgets are set at about five times the median measured serially on a developer machine. They are
 * then multiplied by PERF_FACTOR, because shared CI runners are slower and run test files in parallel:
 * - PERF_BUDGET_FACTOR when it is set (for example PERF_BUDGET_FACTOR=10 on a very slow machine);
 * - 3 when the CI variable is set (GitHub Actions sets CI=true);
 * - 1 otherwise.
 *
 * Other test files run in parallel workers and can slow a measurement down for a few seconds. Tests
 * declared with PERF_TEST are retried, but only when the time budget is what failed: a correctness
 * assertion is never retried, and a real slowdown fails every attempt.
 */
import { env } from 'node:process';
import { type TestOptions, expect } from 'vitest';

type Env = Readonly<Record<string, string | undefined>>;

function isCi(variables: Env): boolean {
  const value = variables.CI?.trim().toLowerCase();
  return value !== undefined && value !== '' && value !== '0' && value !== 'false';
}

/** The factor applied to every budget, read from the environment. Throws on a malformed value. */
export function perfFactor(variables: Env = env): number {
  const raw = variables.PERF_BUDGET_FACTOR?.trim();
  if (raw !== undefined && raw !== '') {
    const factor = Number(raw);
    if (!Number.isFinite(factor) || factor <= 0) {
      throw new Error(`PERF_BUDGET_FACTOR must be a positive number, got "${raw}"`);
    }
    return factor;
  }
  return isCi(variables) ? 3 : 1;
}

export const PERF_FACTOR = perfFactor();

export interface Measurement {
  /** Median of the timed runs, in milliseconds. */
  median: number;
  /** Every timed run, in milliseconds, in the order they ran (the warm-up is not included). */
  timings: number[];
}

/** Median of a non-empty list (mean of the two middle values when the length is even). */
export function median(values: readonly number[]): number {
  if (values.length === 0) throw new RangeError('median of an empty list');
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const upper = sorted[middle] ?? Number.NaN;
  if (sorted.length % 2 === 1) return upper;
  return ((sorted[middle - 1] ?? Number.NaN) + upper) / 2;
}

/**
 * Runs `task` once untimed (warm-up), then `runs` more times, timing only `task`. `setup` is called
 * before every run, outside the timing, and its result is passed to `task`.
 */
export function measure<T>(runs: number, setup: () => T, task: (input: T) => unknown): Measurement {
  if (!Number.isInteger(runs) || runs < 1) throw new RangeError(`runs must be a positive integer, got ${runs}`);
  task(setup());
  const timings: number[] = [];
  for (let run = 0; run < runs; run++) {
    const input = setup();
    const start = performance.now();
    task(input);
    timings.push(performance.now() - start);
  }
  return { median: median(timings), timings };
}

/** Text of every budget failure; PERF_TEST retries on it and on nothing else. */
const OVER_BUDGET = 'over the time budget';

/** Options for a timing test: two more attempts, after a pause, when only the time budget failed. */
export const PERF_TEST = {
  retry: { count: 2, delay: 500, condition: new RegExp(OVER_BUDGET) },
} satisfies TestOptions;

/** Asserts that `ms` is below `budget * PERF_FACTOR`, with the numbers in the failure message. */
export function expectWithin(ms: number, budget: number, label = 'timing'): void {
  const limit = budget * PERF_FACTOR;
  expect(ms, `${label}: ${ms.toFixed(1)} ms is ${OVER_BUDGET} of ${budget} ms x ${PERF_FACTOR}`).toBeLessThan(limit);
}

/** One line for the test log: label, median and every run. */
export function describeMeasurement(label: string, { median: middle, timings }: Measurement): string {
  return `${label}: median ${middle.toFixed(1)} ms (runs: ${timings.map((ms) => ms.toFixed(1)).join(', ')})`;
}
