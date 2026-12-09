// The page's read of xhot: valid issues come through, and HTML, non-JSON, a bad schema, or a timeout
// become an empty result instead of an exception. No request leaves this process.
import assert from "node:assert/strict";
import test from "node:test";
import { createXhotSource, type XhotSourceOptions } from "../load.server.ts";
import { parseDay, parseIndex } from "../parse.ts";

const DAY = "2026-12-09";

function issue(date: string, extra: Record<string, unknown> = {}) {
  return {
    date,
    headline: `Headline ${date}`,
    highlights: ["Alpha", "Beta"],
    postCount: 13,
    eventCount: 11,
    overflowCount: 0,
    ...extra,
  };
}

function indexDoc(extra: Record<string, unknown> = {}) {
  return {
    schemaVersion: 1,
    brand: "Example",
    title: "Example daily",
    listId: "1",
    latest: DAY,
    updatedAt: "2026-12-09T07:40:00+08:00",
    days: [issue(DAY), issue("2026-12-08")],
    ...extra,
  };
}

function post(rank: number, url: string, extra: Record<string, unknown> = {}) {
  return { rank, tier: "note", author: `@author${rank}`, summary: `Summary ${rank}`, url, metrics: { likes: rank }, ...extra };
}

function dayDoc(extra: Record<string, unknown> = {}) {
  return {
    schemaVersion: 2,
    date: DAY,
    meta: { headline: "Headline", highlights: ["Alpha"], window: {}, stats: {} },
    posts: [post(1, "https://x.com/a/status/1"), post(2, "http://x.com/not-https"), post(3, "https://x.com/c/status/3")],
    map: [],
    ...extra,
  };
}

function jsonResponse(body: unknown, status = 200, type = "application/json; charset=utf-8"): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": type } });
}

function htmlResponse(): Response {
  return new Response("<!doctype html><title>missing</title><p>not the daily</p>", {
    status: 200,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function source(fetchImpl: typeof fetch, options: XhotSourceOptions = {}) {
  return createXhotSource({ fetch: fetchImpl, timeoutMs: 50, cacheMs: 1_000, now: () => 1_000_000, ...options });
}

function routed(handler: (url: string) => Response | Promise<Response>): typeof fetch {
  return (input) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    return Promise.resolve(handler(url));
  };
}

test("a valid index and issue become cards and the top https posts", async () => {
  const seen: string[] = [];
  const view = await source(routed((url) => {
    seen.push(url);
    if (url.endsWith("/days/index.json")) return jsonResponse(indexDoc());
    if (url.endsWith(`/days/${DAY}.json`)) return jsonResponse(dayDoc());
    return htmlResponse();
  })).load();
  assert.equal(view.ok, true);
  if (!view.ok) return;
  assert.deepEqual(view.days.map((day) => day.date), [DAY, "2026-12-08"]);
  assert.equal(view.days[0]?.href, `https://xhot.fxjzai.com/days/${DAY}`);
  assert.equal(view.days[0]?.headline, `Headline ${DAY}`);
  assert.deepEqual(view.days[0]?.highlights, ["Alpha", "Beta"]);
  assert.deepEqual([view.days[0]?.postCount, view.days[0]?.eventCount, view.days[0]?.overflowCount], [13, 11, 0]);
  assert.deepEqual(view.posts.map((post) => post.url), ["https://x.com/a/status/1", "https://x.com/c/status/3"]);
  assert.equal(view.posts.some((post) => post.url.startsWith("http://")), false);
  assert.deepEqual(seen, ["https://xhot.fxjzai.com/days/index.json", `https://xhot.fxjzai.com/days/${DAY}.json`]);
});

test("a day with a bad date is dropped and only five https posts are kept, in rank order", async () => {
  const posts: unknown[] = [6, 1, 4, 2, 5, 3].map((rank) => post(rank, `https://x.com/p/${rank}`));
  posts.push(post(0, "javascript:alert(1)"));
  posts.push({ rank: 7, tier: "note", author: "@secret", summary: "hidden", url: "https://user:pass@x.com/p/7", metrics: {} });
  const view = await source(routed((url) => {
    if (url.endsWith("/days/index.json")) {
      return jsonResponse(indexDoc({
        days: [issue("12/09/2026"), issue(DAY), { date: DAY, headline: "", highlights: [], postCount: 1, eventCount: 1, overflowCount: 0 }],
      }));
    }
    return jsonResponse(dayDoc({ posts }));
  })).load();
  assert.equal(view.ok, true);
  if (!view.ok) return;
  assert.deepEqual(view.days.map((day) => day.date), [DAY]);
  assert.deepEqual(view.posts.map((item) => item.rank), [1, 2, 3, 4, 5]);
});

test("invalid calendar dates are rejected while leap days are preserved", () => {
  for (const date of ["2026-99-99", "2026-00-10", "2026-12-00", "2026-04-31", "2026-02-29", "1900-02-29"]) {
    const index = parseIndex(indexDoc({ latest: date, days: [issue(date), issue(DAY)] }));
    assert.equal(index?.latest, null, date);
    assert.deepEqual(index?.days.map((day) => day.date), [DAY], date);
    assert.equal(parseDay(dayDoc({ date }), date), null, date);
  }
  for (const date of ["2024-02-29", "2000-02-29", DAY]) {
    const index = parseIndex(indexDoc({ latest: date, days: [issue(date)] }));
    assert.equal(index?.latest, date);
    assert.deepEqual(index?.days.map((day) => day.date), [date]);
    assert.equal(parseDay(dayDoc({ date }), date)?.length, 2);
  }
});

test("HTML, non-JSON, a bad schema, and a timeout render no issue", async () => {
  const cases: Array<[string, typeof fetch]> = [
    ["html", routed(() => htmlResponse())],
    ["plain", routed(() => jsonResponse(indexDoc(), 200, "text/plain"))],
    ["broken", routed(() => new Response("not-json", { status: 200, headers: { "content-type": "application/json" } }))],
    ["schema", routed(() => jsonResponse(indexDoc({ schemaVersion: "1" })))],
    ["status", routed(() => jsonResponse(indexDoc(), 404))],
    ["hang", (_input, init) => new Promise((_resolve, reject) => {
      const signal = init?.signal;
      if (!signal) return;
      if (signal.aborted) reject(signal.reason);
      else signal.addEventListener("abort", () => reject(signal.reason), { once: true });
    })],
  ];
  for (const [name, fetchImpl] of cases) {
    const view = await source(fetchImpl).load();
    assert.equal(view.ok, false, name);
  }
});

test("a bad latest-issue file still leaves the index cards", async () => {
  const view = await source(routed((url) => url.endsWith("/days/index.json") ? jsonResponse(indexDoc()) : htmlResponse())).load();
  assert.equal(view.ok, true);
  if (!view.ok) return;
  assert.equal(view.days.length, 2);
  assert.deepEqual(view.posts, []);
});

test("a successful read is reused until the cache window passes, and a failure is not cached", async () => {
  let now = 5_000;
  let calls = 0;
  let fail = false;
  const fetchImpl: typeof fetch = async (input) => {
    calls += 1;
    if (fail) return htmlResponse();
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url.endsWith("/days/index.json")) return jsonResponse(indexDoc({ latest: null, days: [issue(DAY)] }));
    return htmlResponse();
  };
  const loader = createXhotSource({ fetch: fetchImpl, now: () => now, cacheMs: 1_000, timeoutMs: 50 });
  const first = await loader.load();
  const second = await loader.load();
  assert.equal(first.ok && second.ok, true);
  assert.equal(calls, 1);
  if (!first.ok || !second.ok) return;
  assert.equal(first.cacheExpiresAt, 6_000);
  now += 999;
  const nearExpiry = await loader.load();
  assert.ok(nearExpiry.ok);
  assert.equal(nearExpiry.cacheExpiresAt, first.cacheExpiresAt, "reusing data does not renew its deadline");
  assert.equal(calls, 1);
  now += 1;
  const refreshed = await loader.load();
  assert.ok(refreshed.ok);
  assert.equal(refreshed.cacheExpiresAt, 7_000);
  assert.equal(calls, 2);

  fail = true;
  now += 1_001;
  const missed = await loader.load();
  assert.equal(missed.ok, false);
  const again = await loader.load();
  assert.equal(again.ok, false);
  assert.equal(calls, 4);
});
