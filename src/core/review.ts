/**
 * The "rate ZeRegLens" banner of the side panel.
 *
 * - Chrome build only: Firefox and Edge have no confirmed listing URL yet, so reviewUrl() is null
 *   there and the panel neither shows the banner nor counts anything.
 * - Counts days of use, not refreshes: at most one count per calendar day (and the panel counts at
 *   most once per mount). The prompt shows from PROMPT_AFTER counted days.
 * - "Not now" snoozes once, for SNOOZE_DAYS more counted days; a second "Not now" or "Rate it" ends
 *   the prompt for good.
 *
 * Storage (storage.local only, no page or document is recorded): the counter and the day of the last count under
 * REVIEW_KEY, written only by the counter; the user's choice under REVIEW_CHOICE_KEY, written only by
 * the banner buttons. Two keys, so that a count can never overwrite a dismissal made in another window.
 */
import { browser } from 'wxt/browser';

/** Counter: `{ openCount, lastCountedDay }`. 0.1.1 also kept `dismissed` here, still honoured when read. */
export const REVIEW_KEY = 'review';
/** User choice: `{ dismissed, snoozedUntil }`. */
export const REVIEW_CHOICE_KEY = 'review-choice';

/** Counted days of use before the first prompt. */
export const PROMPT_AFTER = 5;
/** Counted days of use a "Not now" waits before asking again. */
export const SNOOZE_DAYS = 10;

const CHROME_REVIEW_URL = 'https://chromewebstore.google.com/detail/jpekeachcgenohbljoakipbolkfpdbpn/reviews';

export type BuildTarget = 'chrome' | 'firefox' | 'edge' | 'other';

export interface ReviewState {
  /** Counted days of use: at most one per calendar day. The name is the one 0.1.1 stored. */
  openCount: number;
  /** True once the prompt has ended for good: "Rate it", a second "Not now", or a 0.1.1 dismissal. */
  dismissed: boolean;
  /** Local calendar day of the last count, "YYYY-MM-DD"; null before the first count. */
  lastCountedDay: string | null;
  /** Count from which the prompt comes back after one "Not now"; null when it was never snoozed. */
  snoozedUntil: number | null;
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
}

function count(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null;
}

/**
 * Reads both stored records. Anything missing or malformed reads as a fresh state.
 *
 * Upgrade from 0.1.1: its counter record has no `lastCountedDay` and its `openCount` counted panel
 * refreshes, not days of use. Such a count restarts at 0, so upgraded users are not prompted at once
 * because of the old count. A 0.1.1 dismissal stored in the counter record is still honoured.
 */
export function normalizeReview(counter: unknown, choice?: unknown): ReviewState {
  const c = asRecord(counter);
  const u = asRecord(choice);
  const day = c.lastCountedDay;
  const lastCountedDay = typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null;
  return {
    // Every count since 0.1.2 writes the day with it: a count without a day is a 0.1.1 refresh count.
    openCount: lastCountedDay === null ? 0 : (count(c.openCount) ?? 0),
    dismissed: u.dismissed === true || c.dismissed === true,
    lastCountedDay,
    snoozedUntil: count(u.snoozedUntil),
  };
}

export async function loadReview(): Promise<ReviewState> {
  const stored = await browser.storage.local.get([REVIEW_KEY, REVIEW_CHOICE_KEY]);
  return normalizeReview(stored[REVIEW_KEY], stored[REVIEW_CHOICE_KEY]);
}

/** Local calendar day of a date, "YYYY-MM-DD". */
export function calendarDay(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${String(date.getFullYear())}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * Counts one day of use, unless today was already counted or the prompt has ended. Returns the state
 * after the count. Writes the counter record only: the user's choice is never touched here.
 */
export async function incrementOpenCount(now: Date = new Date()): Promise<ReviewState> {
  const state = await loadReview();
  if (state.dismissed) return state;
  const today = calendarDay(now);
  if (state.lastCountedDay === today) return state;
  const next: ReviewState = { ...state, openCount: state.openCount + 1, lastCountedDay: today };
  await browser.storage.local.set({ [REVIEW_KEY]: { openCount: next.openCount, lastCountedDay: today } });
  return next;
}

async function saveChoice(choice: Pick<ReviewState, 'dismissed' | 'snoozedUntil'>): Promise<void> {
  await browser.storage.local.set({
    [REVIEW_CHOICE_KEY]: { dismissed: choice.dismissed, snoozedUntil: choice.snoozedUntil },
  });
}

/**
 * "Not now": the first time, asks again after SNOOZE_DAYS more counted days; the second time, ends
 * the prompt for good. Returns the state after the choice.
 */
export async function snoozeReview(): Promise<ReviewState> {
  const state = await loadReview();
  if (state.dismissed) return state;
  const next: ReviewState =
    state.snoozedUntil === null
      ? { ...state, snoozedUntil: state.openCount + SNOOZE_DAYS }
      : { ...state, dismissed: true };
  await saveChoice(next);
  return next;
}

/** "Rate it": ends the prompt for good. */
export async function endReview(): Promise<ReviewState> {
  const state = await loadReview();
  const next: ReviewState = { ...state, dismissed: true };
  await saveChoice(next);
  return next;
}

/** Ends the prompt for good (the 0.1.1 behaviour of every button). Kept for existing callers: see endReview. */
export async function dismissReview(): Promise<void> {
  await endReview();
}

export function shouldShowPrompt(
  state: Pick<ReviewState, 'openCount' | 'dismissed'> & Partial<Pick<ReviewState, 'snoozedUntil'>>,
): boolean {
  if (state.dismissed || state.openCount < PROMPT_AFTER) return false;
  const until = state.snoozedUntil ?? null;
  return until === null || state.openCount >= until;
}

/**
 * Browser this extension was built for. `import.meta.env.CHROME` and the others are booleans in a
 * build but the strings "true" or "false" under Vitest, where "false" would be truthy: compare
 * explicitly. Each flag is read by its full name, which is what the build replaces.
 */
export function currentBuildTarget(): BuildTarget {
  if (isSet(import.meta.env.FIREFOX)) return 'firefox';
  if (isSet(import.meta.env.EDGE)) return 'edge';
  if (isSet(import.meta.env.CHROME)) return 'chrome';
  return 'other';
}

function isSet(flag: unknown): boolean {
  return flag === true || flag === 'true';
}

/**
 * Store page where a review can be left, for the build target. Null where no listing URL is
 * confirmed (Firefox, Edge): the panel then shows no banner and counts nothing.
 */
export function reviewUrl(target: BuildTarget = currentBuildTarget()): string | null {
  return target === 'chrome' ? CHROME_REVIEW_URL : null;
}
