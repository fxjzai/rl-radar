// Server-side read of xhot's public JSON. Nothing here is written to this site's database, and the
// browser does not call these URLs: the page loader is the only caller.
import { XHOT_CACHE_MS, XHOT_INDEX_URL, XHOT_TIMEOUT_MS, xhotDayJson, xhotDayPage } from "./origin.ts";
import { isJsonContentType, parseDay, parseIndex, type IndexDoc, type Issue, type TopPost } from "./parse.ts";

export type { TopPost };

const MAX_BYTES = 1_000_000;

export interface XhotIssue extends Issue {
  href: string;
}

export interface XhotOk {
  ok: true;
  /** One absolute deadline shared by the process, page and browser caches. */
  cacheExpiresAt: number;
  updatedAt: string | null;
  latest: string | null;
  days: XhotIssue[];
  posts: TopPost[];
}

export interface XhotUnavailable {
  ok: false;
}

export type XhotView = XhotOk | XhotUnavailable;

export interface XhotSourceOptions {
  fetch?: typeof fetch;
  now?: () => number;
  cacheMs?: number;
  timeoutMs?: number;
  report?: (reason: string) => void;
}

async function discard(res: Response) {
  await res.body?.cancel().catch(() => undefined);
}

/** JSON body, or a short reason the body cannot be used. Status 200 alone is not enough: a missing file is HTML. */
async function readJson(url: string, fetchImpl: typeof fetch, timeoutMs: number): Promise<{ ok: true; value: unknown } | { ok: false; reason: string }> {
  let res: Response;
  try {
    res = await fetchImpl(url, {
      headers: { accept: "application/json" },
      redirect: "follow",
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    return { ok: false, reason: timedOut ? "timeout" : "network" };
  }
  if (res.url) {
    try {
      if (new URL(res.url).protocol !== "https:") {
        await discard(res);
        return { ok: false, reason: "http" };
      }
    } catch {
      await discard(res);
      return { ok: false, reason: "http" };
    }
  }
  if (!res.ok) {
    await discard(res);
    return { ok: false, reason: "status" };
  }
  if (!isJsonContentType(res.headers.get("content-type"))) {
    await discard(res);
    return { ok: false, reason: "type" };
  }
  const length = Number(res.headers.get("content-length"));
  if (Number.isFinite(length) && length > MAX_BYTES) {
    await discard(res);
    return { ok: false, reason: "size" };
  }
  try {
    const text = await res.text();
    if (text.length > MAX_BYTES) return { ok: false, reason: "size" };
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch {
    return { ok: false, reason: "json" };
  }
}

function viewOf(index: IndexDoc, posts: TopPost[], cacheExpiresAt: number): XhotOk {
  return {
    ok: true,
    cacheExpiresAt,
    updatedAt: index.updatedAt,
    latest: index.latest,
    days: index.days.map((day) => ({ ...day, href: xhotDayPage(day.date) })),
    posts,
  };
}

export function createXhotSource(options: XhotSourceOptions = {}) {
  const fetchImpl = options.fetch ?? fetch;
  const now = options.now ?? Date.now;
  const cacheMs = options.cacheMs ?? XHOT_CACHE_MS;
  const timeoutMs = options.timeoutMs ?? XHOT_TIMEOUT_MS;
  let cached: XhotOk | null = null;
  let pending: Promise<XhotView> | null = null;

  async function fetchView(): Promise<XhotView> {
    const indexBody = await readJson(XHOT_INDEX_URL, fetchImpl, timeoutMs);
    if (!indexBody.ok) {
      options.report?.(`index-${indexBody.reason}`);
      return { ok: false };
    }
    const index = parseIndex(indexBody.value);
    if (!index) {
      options.report?.("index-schema");
      return { ok: false };
    }
    if (!index.latest) return viewOf(index, [], now() + cacheMs);
    const dayBody = await readJson(xhotDayJson(index.latest), fetchImpl, timeoutMs);
    if (!dayBody.ok) return viewOf(index, [], now() + cacheMs);
    const posts = parseDay(dayBody.value, index.latest);
    return viewOf(index, posts ?? [], now() + cacheMs);
  }

  return {
    async load(): Promise<XhotView> {
      if (cached && now() < cached.cacheExpiresAt) return cached;
      pending ??= fetchView().then((view) => {
        if (view.ok) cached = view;
        return view;
      }).finally(() => {
        pending = null;
      });
      return pending;
    },
  };
}

const shared = createXhotSource({
  report: (reason) => {
    console.error(JSON.stringify({ level: "error", msg: "xhot display unavailable", reason }));
  },
});

export function loadXhot(): Promise<XhotView> {
  return shared.load();
}
