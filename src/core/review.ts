import { browser } from 'wxt/browser';

export const REVIEW_KEY = 'review';

const CHROME_REVIEW_URL = 'https://chromewebstore.google.com/detail/jpekeachcgenohbljoakipbolkfpdbpn/reviews';
const EDGE_REVIEW_URL = 'https://microsoftedge.microsoft.com/addons/detail/zereglens/';
const PROMPT_AFTER = 5;

export interface ReviewState {
  openCount: number;
  dismissed: boolean;
}

function normalizeReview(stored: unknown): ReviewState {
  const s = typeof stored === 'object' && stored !== null ? (stored as Record<string, unknown>) : {};
  return {
    openCount: typeof s.openCount === 'number' ? s.openCount : 0,
    dismissed: s.dismissed === true,
  };
}

export async function loadReview(): Promise<ReviewState> {
  const stored = await browser.storage.local.get(REVIEW_KEY);
  return normalizeReview(stored[REVIEW_KEY]);
}

export async function incrementOpenCount(): Promise<ReviewState> {
  const state = await loadReview();
  state.openCount++;
  await browser.storage.local.set({ [REVIEW_KEY]: state });
  return state;
}

export async function dismissReview(): Promise<void> {
  const state = await loadReview();
  state.dismissed = true;
  await browser.storage.local.set({ [REVIEW_KEY]: state });
}

export function shouldShowPrompt(state: ReviewState): boolean {
  return state.openCount >= PROMPT_AFTER && !state.dismissed;
}

export function reviewUrl(): string {
  const ua = navigator.userAgent;
  if (ua.includes('Edg/')) return EDGE_REVIEW_URL;
  return CHROME_REVIEW_URL;
}
