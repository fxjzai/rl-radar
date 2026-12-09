import { useLoaderData } from "react-router";
import { SITE } from "@aihot/site";
import { cachedPage } from "@aihot/web/lib/api.server";
import { pageReuse } from "@aihot/web/lib/page-reuse";
import { breadcrumbLd, pageMeta } from "@aihot/web/lib/seo";
import { formatCount, monthDay, monthDayTime, weekdayShort } from "@aihot/web/lib/format";
import { EmptyState } from "@aihot/web/components/ui/Page";
import { buttonClass } from "@aihot/web/components/ui/Controls";
import { IconArrowUpRight } from "@aihot/web/components/icons";
import { PhoneBar } from "@aihot/web/components/shell/PhoneBar";
import type { Screen } from "@aihot/web/components/shell/screens";
import { L, localeOf, translator, useLocale, useT } from "@aihot/web/lib/i18n";
import { XHOT_EDGE_SECONDS, XHOT_FAIL_EDGE_SECONDS, XHOT_HOME } from "../origin.ts";
import { loadXhot, type XhotIssue, type TopPost, type XhotView } from "../load.server.ts";

export const handle: Screen = { tab: "me", name: L("X 一手", "X firsthand") };
export { pageHeaders as headers } from "@aihot/web/lib/api.server";
export const { clientLoader, shouldRevalidate } = pageReuse<typeof loader>();

const BACK = { to: "/more", label: L("我的", "Me") };
const EXTERNAL = { target: "_blank", rel: "noopener noreferrer" } as const;

export async function loader() {
  try {
    const view = await loadXhot();
    const upstream = view.ok ? new Headers({ "X-Accel-Expires": `@${Math.floor(view.cacheExpiresAt / 1000)}` }) : undefined;
    return cachedPage(view.ok ? XHOT_EDGE_SECONDS : XHOT_FAIL_EDGE_SECONDS, { view }, upstream);
  } catch {
    return cachedPage(XHOT_FAIL_EDGE_SECONDS, { view: { ok: false } satisfies XhotView });
  }
}

export function meta({ loaderData, location }: { loaderData?: { view?: XhotView }; location: { pathname: string } }) {
  const locale = localeOf(location.pathname);
  const t = translator(locale);
  return pageMeta({
    locale,
    title: t("X 一手", "X firsthand"),
    description: t(
      "来自反向加载 · X 一手 AI 日报，独立出版，信源是一份公开的 X List。",
      "The independently published X Firsthand AI Daily, drawn from one public X List.",
    ),
    path: "/xhot",
    noindex: loaderData?.view?.ok === false,
    jsonLd: breadcrumbLd([{ name: SITE.name, path: "/" }, { name: L("X 一手", "X firsthand"), path: "/xhot" }], locale),
  });
}

function HomeLink({ className = "" }: { className?: string }) {
  const t = useT();
  return (
    <a href={XHOT_HOME} {...EXTERNAL} className={`inline-flex max-w-full items-center gap-1 text-ui-label font-medium text-accent hover:text-accent-ink ${className}`}>
      <span className="min-w-0 break-words">{t("在 xhot.fxjzai.com 打开", "Open xhot.fxjzai.com")}</span>
      <IconArrowUpRight size={15} />
    </a>
  );
}

function Counts({ day }: { day: XhotIssue }) {
  const t = useT();
  const locale = useLocale();
  const n = (value: number) => formatCount(value, locale);
  return (
    <p className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-ui-caption text-ink-4">
      <span><span className="num">{n(day.postCount)}</span> {t("帖", "posts")}</span>
      <span><span className="num">{n(day.eventCount)}</span> {t("事件", "events")}</span>
      <span><span className="num">{n(day.overflowCount)}</span> {t("外溢", "overflow")}</span>
    </p>
  );
}

function IssueBody({ day }: { day: XhotIssue }) {
  const locale = useLocale();
  return (
    <>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <time dateTime={day.date} className="text-ui-label font-semibold text-ink">{monthDay(day.date, undefined, locale)}</time>
        <span className="text-ui-caption text-ink-4">{weekdayShort(day.date, locale)}</span>
      </div>
      <h2 className="mt-2 break-words text-ui-body font-bold leading-snug text-ink">{day.headline}</h2>
      {day.highlights.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-1.5">
          {day.highlights.map((chip, index) => (
            <li key={`${chip}-${index}`} className="max-w-full break-words rounded-full bg-bg-sunk px-2.5 py-1 text-ui-caption text-ink-2">{chip}</li>
          ))}
        </ul>
      )}
      <Counts day={day} />
    </>
  );
}

function Posts({ posts }: { posts: TopPost[] }) {
  const t = useT();
  return (
    <div className="border-t border-line-soft px-5 py-4 lg:px-6">
      <h3 className="text-ui-caption font-semibold text-ink-4">{t("本期热帖", "Top posts")}</h3>
      <ol className="mt-2 space-y-2">
        {posts.map((post) => (
          <li key={`${post.rank ?? "x"}-${post.url}`} className="min-w-0">
            <a href={post.url} {...EXTERNAL} className="block min-w-0 rounded-control px-2 py-2 hover:bg-bg-sunk">
              <span className="block truncate text-ui-caption font-semibold text-accent">{post.author}</span>
              <span className="mt-1 block break-words text-ui-body-sm leading-relaxed text-ink">{post.summary}</span>
            </a>
          </li>
        ))}
      </ol>
    </div>
  );
}

function IssueCard({ day, posts }: { day: XhotIssue; posts: TopPost[] }) {
  if (posts.length === 0) {
    return (
      <li className="min-w-0">
        <a href={day.href} {...EXTERNAL} className="card card-hover block min-w-0 px-5 py-4 lg:px-6">
          <IssueBody day={day} />
        </a>
      </li>
    );
  }
  return (
    <li className="card min-w-0">
      <a href={day.href} {...EXTERNAL} className="block min-w-0 px-5 py-4 hover:bg-bg-sunk lg:px-6">
        <IssueBody day={day} />
      </a>
      <Posts posts={posts} />
    </li>
  );
}

export default function XhotPage() {
  const t = useT();
  const locale = useLocale();
  const { view } = useLoaderData<typeof loader>();
  const postsFor = (day: XhotIssue) => (view.ok && day.date === view.latest ? view.posts : []);
  return (
    <div className="mx-auto min-w-0 max-w-[var(--page-max-reading)] pb-14">
      <PhoneBar back={BACK} title={t("X 一手", "X firsthand")} />
      <header className="min-w-0 pb-6">
        <h1 data-page-title="" className="text-ui-heading-lg font-semibold leading-[1.3] text-ink">{t("X 一手", "X firsthand")}</h1>
        <p className="mt-2 max-w-[46em] break-words text-ui-label leading-relaxed text-ink-3">
          {t(
            "来自反向加载 · X 一手 AI 日报，独立出版，信源是一份公开的 X List。",
            "The independently published X Firsthand AI Daily, drawn from one public X List.",
          )}
        </p>
        {view.ok && view.updatedAt && (
          <p className="mt-2 text-ui-caption text-ink-4">
            {t("更新于", "Updated")} <time dateTime={view.updatedAt}>{monthDayTime(view.updatedAt, locale)}</time>
          </p>
        )}
        <HomeLink className="mt-3" />
      </header>
      {!view.ok && (
        <div className="card min-w-0">
          <EmptyState
            title={t("这份日报暂时读不到", "This daily is temporarily unavailable")}
            action={<a href={XHOT_HOME} {...EXTERNAL} className={buttonClass("primary", "md")}>{t("前往 X 一手", "Open X firsthand")}</a>}
          >
            {t("过一会儿再来，或直接打开原来的日报站。", "Try again shortly, or open the daily on its own site.")}
          </EmptyState>
        </div>
      )}
      {view.ok && view.days.length === 0 && (
        <div className="card min-w-0">
          <EmptyState title={t("还没有刊期", "No issues yet")}>
            {t("日报出版后会出现在这里。", "Issues show up here after one is published.")}
          </EmptyState>
        </div>
      )}
      {view.ok && view.days.length > 0 && (
        <ol className="min-w-0 space-y-3" aria-label={t("各期", "Issues")}>
          {view.days.map((day) => <IssueCard key={day.date} day={day} posts={postsFor(day)} />)}
        </ol>
      )}
    </div>
  );
}
