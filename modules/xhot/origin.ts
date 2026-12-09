// Public address of the separate xhot daily, and how long this site keeps a copy it has already read.
// xhot publishes once a day, around 07:30 Asia/Shanghai.

export const XHOT_HOME = "https://xhot.fxjzai.com";

/** In-process cache of a successful read. */
export const XHOT_CACHE_MS = 12 * 60 * 1000;

/** Give up on one request after this long and show the fallback. */
export const XHOT_TIMEOUT_MS = 4_000;

/** Shared caches may keep a successful page for this many seconds. */
export const XHOT_EDGE_SECONDS = 12 * 60;

/** A failed read is cached only briefly, so the next visit tries again. */
export const XHOT_FAIL_EDGE_SECONDS = 60;

/** Top posts drawn from the latest issue. */
export const XHOT_TOP_POSTS = 5;

export const XHOT_INDEX_URL = `${XHOT_HOME}/days/index.json`;

export function xhotDayPage(date: string): string {
  return `${XHOT_HOME}/days/${date}`;
}

export function xhotDayJson(date: string): string {
  return `${XHOT_HOME}/days/${date}.json`;
}
