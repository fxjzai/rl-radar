// Turns xhot's public JSON into the fields the page shows. Anything that does not match is rejected
// so a HTML fallback page, a wrong schema, or a non-https link cannot be rendered as an issue.
import { XHOT_TOP_POSTS } from "./origin.ts";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_TEXT = 500;

export interface Issue {
  date: string;
  headline: string;
  highlights: string[];
  postCount: number;
  eventCount: number;
  overflowCount: number;
}

export interface TopPost {
  rank: number | null;
  author: string;
  summary: string;
  url: string;
}

export interface IndexDoc {
  latest: string | null;
  updatedAt: string | null;
  days: Issue[];
}

export function isJsonContentType(header: string | null): boolean {
  if (!header) return false;
  const type = header.split(";")[0]?.trim().toLowerCase() ?? "";
  return type === "application/json" || type.endsWith("+json");
}

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function dateOf(value: unknown): string | null {
  if (typeof value !== "string" || !DATE.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : null;
}

function textOf(value: unknown, max = MAX_TEXT): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (!text) return null;
  return text.length > max ? text.slice(0, max) : text;
}

function countOf(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > 1_000_000) return null;
  return value;
}

/** An https URL with a host and no credentials. The original string is kept. */
export function httpsUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 2000) return null;
  try {
    const url = new URL(trimmed);
    if (url.protocol !== "https:" || url.username || url.password || !url.hostname) return null;
    return trimmed;
  } catch {
    return null;
  }
}

function highlightsOf(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  const chips: string[] = [];
  for (const item of value) {
    const text = textOf(item, 80);
    if (text) chips.push(text);
    if (chips.length >= 8) break;
  }
  return chips;
}

function issueOf(value: unknown): Issue | null {
  const day = record(value);
  if (!day) return null;
  const date = dateOf(day.date);
  const headline = textOf(day.headline);
  const highlights = highlightsOf(day.highlights);
  const postCount = countOf(day.postCount);
  const eventCount = countOf(day.eventCount);
  const overflowCount = countOf(day.overflowCount);
  if (!date || !headline || !highlights || postCount === null || eventCount === null || overflowCount === null) return null;
  return { date, headline, highlights, postCount, eventCount, overflowCount };
}

/** schemaVersion 1 index. Invalid days are dropped; a wrong document is null. */
export function parseIndex(value: unknown): IndexDoc | null {
  const doc = record(value);
  if (!doc || doc.schemaVersion !== 1 || !Array.isArray(doc.days)) return null;
  const days: Issue[] = [];
  const seen = new Set<string>();
  for (const day of doc.days) {
    const issue = issueOf(day);
    if (!issue || seen.has(issue.date)) continue;
    seen.add(issue.date);
    days.push(issue);
  }
  const updated = typeof doc.updatedAt === "string" && !Number.isNaN(Date.parse(doc.updatedAt)) ? doc.updatedAt : null;
  return { latest: dateOf(doc.latest), updatedAt: updated, days };
}

function postOf(value: unknown): TopPost | null {
  const post = record(value);
  if (!post) return null;
  const author = textOf(post.author, 80);
  const summary = textOf(post.summary);
  const url = httpsUrl(post.url);
  if (!author || !summary || !url) return null;
  const rank = typeof post.rank === "number" && Number.isInteger(post.rank) && post.rank > 0 ? post.rank : null;
  return { rank, author, summary, url };
}

/**
 * schemaVersion 2 issue file. `date` must be the issue that was requested. Posts without an https
 * link are skipped. Null means the file itself is not usable.
 */
export function parseDay(value: unknown, date: string): TopPost[] | null {
  const doc = record(value);
  if (!doc || doc.schemaVersion !== 2 || dateOf(doc.date) !== date || !Array.isArray(doc.posts)) return null;
  const posts: Array<{ post: TopPost; index: number }> = [];
  doc.posts.forEach((item, index) => {
    const post = postOf(item);
    if (post) posts.push({ post, index });
  });
  posts.sort((a, b) => (a.post.rank ?? Number.MAX_SAFE_INTEGER) - (b.post.rank ?? Number.MAX_SAFE_INTEGER) || a.index - b.index);
  return posts.slice(0, XHOT_TOP_POSTS).map((item) => item.post);
}
