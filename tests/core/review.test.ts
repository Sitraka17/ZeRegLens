import { afterEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import {
  PROMPT_AFTER,
  REVIEW_CHOICE_KEY,
  REVIEW_KEY,
  SNOOZE_DAYS,
  calendarDay,
  currentBuildTarget,
  dismissReview,
  endReview,
  incrementOpenCount,
  loadReview,
  normalizeReview,
  reviewUrl,
  shouldShowPrompt,
  snoozeReview,
  type ReviewState,
} from '@/core/review';

const CHROME_REVIEWS = 'https://chromewebstore.google.com/detail/jpekeachcgenohbljoakipbolkfpdbpn/reviews';

/** Noon local time, day `n` of November 2026: one calendar day per n. */
function day(n: number, hour = 12): Date {
  return new Date(2026, 10, n, hour, 0, 0);
}

async function countDays(from: number, to: number): Promise<ReviewState> {
  let state = await loadReview();
  for (let n = from; n <= to; n++) state = await incrementOpenCount(day(n));
  return state;
}

async function stored(key: string): Promise<unknown> {
  return (await fakeBrowser.storage.local.get(key))[key];
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('normalizeReview', () => {
  it('reads missing or malformed storage as a fresh state', () => {
    const fresh = { openCount: 0, dismissed: false, lastCountedDay: null, snoozedUntil: null };
    expect(normalizeReview(undefined)).toEqual(fresh);
    expect(normalizeReview(null, null)).toEqual(fresh);
    expect(normalizeReview('garbage', 42)).toEqual(fresh);
    expect(
      normalizeReview({ openCount: -3, lastCountedDay: 'yesterday', dismissed: 'yes' }, { snoozedUntil: 2.5 }),
    ).toEqual(fresh);
  });

  it('keeps well-formed values from both records', () => {
    expect(
      normalizeReview({ openCount: 7, lastCountedDay: '2026-11-27' }, { dismissed: false, snoozedUntil: 15 }),
    ).toEqual({ openCount: 7, dismissed: false, lastCountedDay: '2026-11-27', snoozedUntil: 15 });
  });

  it('honours a dismissal stored by 0.1.1 in the counter record', () => {
    expect(normalizeReview({ openCount: 9, dismissed: true }).dismissed).toBe(true);
  });

  it('restarts a 0.1.1 count (refreshes, no lastCountedDay) at 0', () => {
    expect(normalizeReview({ openCount: 240 })).toEqual({
      openCount: 0,
      dismissed: false,
      lastCountedDay: null,
      snoozedUntil: null,
    });
    expect(normalizeReview({ openCount: 240, lastCountedDay: 'not a day' }).openCount).toBe(0);
    expect(shouldShowPrompt(normalizeReview({ openCount: 240 }))).toBe(false);
  });
});

describe('upgrade from 0.1.1', () => {
  it('does not prompt at once: the old refresh count is dropped and days are counted from 1', async () => {
    await fakeBrowser.storage.local.set({ [REVIEW_KEY]: { openCount: 240 } });
    const first = await incrementOpenCount(day(1));
    expect(first).toMatchObject({ openCount: 1, lastCountedDay: '2026-11-01' });
    expect(shouldShowPrompt(first)).toBe(false);
    expect(await stored(REVIEW_KEY)).toEqual({ openCount: 1, lastCountedDay: '2026-11-01' });

    const fifth = await countDays(2, PROMPT_AFTER);
    expect(fifth.openCount).toBe(PROMPT_AFTER);
    expect(shouldShowPrompt(fifth)).toBe(true);
  });

  it('keeps a 0.1.1 dismissal: nothing is counted or shown', async () => {
    await fakeBrowser.storage.local.set({ [REVIEW_KEY]: { openCount: 240, dismissed: true } });
    const state = await incrementOpenCount(day(1));
    expect(state.dismissed).toBe(true);
    expect(shouldShowPrompt(state)).toBe(false);
  });
});

describe('calendarDay', () => {
  it('is the local calendar day, zero-padded', () => {
    expect(calendarDay(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
    expect(calendarDay(new Date(2026, 11, 31, 0, 0))).toBe('2026-12-31');
  });
});

describe('incrementOpenCount', () => {
  it('counts at most once per calendar day', async () => {
    await incrementOpenCount(day(1, 8));
    await incrementOpenCount(day(1, 12));
    const state = await incrementOpenCount(day(1, 23));
    expect(state.openCount).toBe(1);
    expect(state.lastCountedDay).toBe('2026-11-01');

    const next = await incrementOpenCount(day(2, 0));
    expect(next.openCount).toBe(2);
    expect(await stored(REVIEW_KEY)).toEqual({ openCount: 2, lastCountedDay: '2026-11-02' });
  });

  it('persists the count, so that a new panel continues from it', async () => {
    await countDays(1, 3);
    expect((await loadReview()).openCount).toBe(3);
  });

  it('never writes the user choice, so a count cannot undo a dismissal made in another window', async () => {
    await countDays(1, PROMPT_AFTER);
    const before = await loadReview(); // a panel read the state...
    await endReview(); // ...another window dismissed the prompt meanwhile...
    expect(before.dismissed).toBe(false);
    await incrementOpenCount(day(PROMPT_AFTER + 1)); // ...and this panel counts a new day.
    expect(await stored(REVIEW_CHOICE_KEY)).toEqual({ dismissed: true, snoozedUntil: null });
    expect((await loadReview()).dismissed).toBe(true);
  });

  it('stops counting once the prompt has ended', async () => {
    await countDays(1, 2);
    await endReview();
    const state = await incrementOpenCount(day(3));
    expect(state.openCount).toBe(2);
  });
});

describe('shouldShowPrompt', () => {
  const base: ReviewState = { openCount: 0, dismissed: false, lastCountedDay: null, snoozedUntil: null };

  it('shows from PROMPT_AFTER counted days', () => {
    expect(shouldShowPrompt({ ...base, openCount: PROMPT_AFTER - 1 })).toBe(false);
    expect(shouldShowPrompt({ ...base, openCount: PROMPT_AFTER })).toBe(true);
    expect(shouldShowPrompt({ ...base, openCount: PROMPT_AFTER + 20 })).toBe(true);
  });

  it('never shows once dismissed', () => {
    expect(shouldShowPrompt({ ...base, openCount: 50, dismissed: true })).toBe(false);
  });

  it('waits for the end of a snooze', () => {
    expect(shouldShowPrompt({ ...base, openCount: 14, snoozedUntil: 15 })).toBe(false);
    expect(shouldShowPrompt({ ...base, openCount: 15, snoozedUntil: 15 })).toBe(true);
  });

  it('still accepts the 0.1.1 shape', () => {
    expect(shouldShowPrompt({ openCount: PROMPT_AFTER, dismissed: false })).toBe(true);
  });
});

describe('"Not now" and "Rate it"', () => {
  it('"Not now" snoozes once for SNOOZE_DAYS more counted days, then a second "Not now" ends it', async () => {
    let state = await countDays(1, PROMPT_AFTER);
    expect(shouldShowPrompt(state)).toBe(true);

    state = await snoozeReview();
    expect(state).toMatchObject({ dismissed: false, snoozedUntil: PROMPT_AFTER + SNOOZE_DAYS });
    expect(shouldShowPrompt(state)).toBe(false);

    state = await countDays(PROMPT_AFTER + 1, PROMPT_AFTER + SNOOZE_DAYS - 1);
    expect(state.openCount).toBe(PROMPT_AFTER + SNOOZE_DAYS - 1);
    expect(shouldShowPrompt(state)).toBe(false);

    state = await incrementOpenCount(day(PROMPT_AFTER + SNOOZE_DAYS));
    expect(shouldShowPrompt(state)).toBe(true);

    state = await snoozeReview();
    expect(state.dismissed).toBe(true);
    expect(shouldShowPrompt(await countDays(PROMPT_AFTER + SNOOZE_DAYS + 1, 28))).toBe(false);
  });

  it('"Rate it" ends the prompt for good, snoozed or not', async () => {
    await countDays(1, PROMPT_AFTER);
    await endReview();
    expect(shouldShowPrompt(await loadReview())).toBe(false);

    fakeBrowser.reset();
    await countDays(1, PROMPT_AFTER);
    await snoozeReview();
    await endReview();
    expect(shouldShowPrompt(await countDays(PROMPT_AFTER + 1, 28))).toBe(false);
  });

  it('dismissReview, the 0.1.1 entry point, ends the prompt for good', async () => {
    await countDays(1, PROMPT_AFTER);
    await dismissReview();
    expect((await loadReview()).dismissed).toBe(true);
  });

  it('writes only the choice record', async () => {
    await countDays(1, 2);
    await snoozeReview();
    expect(await stored(REVIEW_KEY)).toEqual({ openCount: 2, lastCountedDay: '2026-11-02' });
    expect(await stored(REVIEW_CHOICE_KEY)).toEqual({ dismissed: false, snoozedUntil: 2 + SNOOZE_DAYS });
  });
});

describe('reviewUrl', () => {
  it('points to the Chrome Web Store reviews on the Chrome build only', () => {
    expect(reviewUrl('chrome')).toBe(CHROME_REVIEWS);
    expect(reviewUrl('firefox')).toBeNull();
    expect(reviewUrl('edge')).toBeNull();
    expect(reviewUrl('other')).toBeNull();
  });

  it('reads the build target from the WXT flags, which Vitest gives as strings', () => {
    // The default test build is Chrome: CHROME is "true", FIREFOX and EDGE are "false" (truthy strings).
    expect(currentBuildTarget()).toBe('chrome');
    expect(reviewUrl()).toBe(CHROME_REVIEWS);

    vi.stubEnv('CHROME', 'false');
    vi.stubEnv('FIREFOX', 'true');
    expect(currentBuildTarget()).toBe('firefox');
    expect(reviewUrl()).toBeNull();

    vi.stubEnv('FIREFOX', 'false');
    vi.stubEnv('EDGE', 'true');
    expect(currentBuildTarget()).toBe('edge');
    expect(reviewUrl()).toBeNull();
  });

  it('ignores the user agent: an Edge user agent on the Chrome build is still the Chrome build', () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0 Safari/537.36 Edg/142.0',
    );
    expect(reviewUrl()).toBe(CHROME_REVIEWS);
  });
});
