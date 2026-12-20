import type { ActivityEvent, IpTimeline, PersonTimeline, VisitorReport } from "@homefarer/shared";
import { and, desc, eq, gte, inArray, sql } from "drizzle-orm";

import { systemDb } from "../db/request";
import { analyticsEvent, analyticsOptOut, user } from "../db/schema";
import { analyticsConfig } from "./visitors";

/**
 * The visitor analytics dashboard: counts over the last `days` days, from
 * analytics_event. Visitors are counted per day (their hash changes daily)
 * and added up, which is what "unique visitors" can honestly mean here.
 */
export async function visitorReport(days: number, now = new Date()): Promise<VisitorReport> {
  // postgres-js takes instants as text here; each is cast back where it's used.
  const ago = (ms: number) => sql`${new Date(now.getTime() - ms).toISOString()}::timestamptz`;
  const since = ago(days * 86_400_000);
  const today = sql`${now.toISOString()}::timestamptz`;
  const rows = async <T>(query: ReturnType<typeof sql>) => (await systemDb.execute(query)) as unknown as T[];
  const num = (v: unknown) => Number(v ?? 0);

  // Each day's visitors, with how many screens each saw: the base for visitors, bounces and entry pages.
  const visits = sql`
    select date_trunc('day', at, 'UTC') as day, visitor, count(*) filter (where kind = 'page') as pages
    from analytics_event where at >= ${since} group by 1, 2`;

  const [summary] = await rows<Record<string, unknown>>(sql`
    with v as (${visits})
    select
      (select count(*) from v where pages > 0) as visitors,
      (select coalesce(sum(pages), 0) from v) as pageviews,
      (select count(*) from v where pages = 1) as bounced,
      (select count(distinct person) from analytics_event where at >= ${since} and person is not null) as people,
      (select count(*) from analytics_event where at >= ${since} and kind = 'api') as api_calls,
      (select count(*) from analytics_event where at >= ${since} and kind = 'api' and status >= 500) as api_errors`);

  const [active] = await rows<Record<string, unknown>>(sql`
    select
      count(distinct person) filter (where at >= ${ago(86_400_000)}) as day,
      count(distinct person) filter (where at >= ${ago(7 * 86_400_000)}) as week,
      count(distinct person) as month
    from analytics_event where person is not null and at >= ${ago(30 * 86_400_000)}`);

  const daily = await rows<Record<string, unknown>>(sql`
    with v as (${visits}),
    pv as (select day, count(*) filter (where pages > 0) as visitors, sum(pages) as pageviews from v group by day),
    ev as (
      select date_trunc('day', at, 'UTC') as day, count(distinct person) as people, count(*) filter (where kind = 'api') as api_calls
      from analytics_event where at >= ${since} group by 1
    )
    select to_char(d.day at time zone 'UTC', 'YYYY-MM-DD') as day, coalesce(pv.visitors, 0) as visitors,
      coalesce(pv.pageviews, 0) as pageviews, coalesce(ev.people, 0) as people, coalesce(ev.api_calls, 0) as api_calls
    from generate_series(date_trunc('day', ${since}, 'UTC'), date_trunc('day', ${today}, 'UTC'), interval '1 day') as d(day)
    left join pv on pv.day = d.day left join ev on ev.day = d.day
    order by d.day`);

  // The last 24 hours, hour by hour, for the shortest period.
  const hourly = days > 1 ? [] : await rows<Record<string, unknown>>(sql`
    with e as (
      select date_trunc('hour', at, 'UTC') as hour, count(distinct visitor) filter (where kind = 'page') as visitors,
        count(*) filter (where kind = 'page') as pageviews, count(distinct person) as people,
        count(*) filter (where kind = 'api') as api_calls
      from analytics_event where at >= ${since} group by 1
    )
    select h.hour, coalesce(e.visitors, 0) as visitors, coalesce(e.pageviews, 0) as pageviews,
      coalesce(e.people, 0) as people, coalesce(e.api_calls, 0) as api_calls
    from generate_series(date_trunc('hour', ${since}, 'UTC'), date_trunc('hour', ${today}, 'UTC'), interval '1 hour') as h(hour)
    left join e on e.hour = h.hour order by h.hour`);

  const pages = await rows<Record<string, unknown>>(sql`
    select path, count(*) as views, count(distinct (date_trunc('day', at, 'UTC'), visitor)) as visitors
    from analytics_event where at >= ${since} and kind = 'page'
    group by path order by views desc, path limit 20`);

  // The first screen each visitor saw each day.
  const entryPages = await rows<Record<string, unknown>>(sql`
    select path, count(*) as visitors from (
      select distinct on (date_trunc('day', at, 'UTC'), visitor) path
      from analytics_event where at >= ${since} and kind = 'page'
      order by date_trunc('day', at, 'UTC'), visitor, at
    ) firsts group by path order by visitors desc, path limit 10`);

  const breakdown = (column: "referrer" | "browser" | "os" | "device" | "platform" | "app_version" | "country", limit: number) =>
    rows<Record<string, unknown>>(sql`
      select ${sql.identifier(column)} as name, count(distinct (date_trunc('day', at, 'UTC'), visitor)) as visitors
      from analytics_event where at >= ${since} and kind = 'page' and ${sql.identifier(column)} is not null
      group by 1 order by visitors desc, name limit ${limit}`);
  const [referrers, browsers, systems, devices, platforms, appVersions, countries] = await Promise.all([
    breakdown("referrer", 10), breakdown("browser", 10), breakdown("os", 10), breakdown("device", 5),
    breakdown("platform", 5), breakdown("app_version", 10), breakdown("country", 15),
  ]);

  const features = await rows<Record<string, unknown>>(sql`
    select path as route, count(*) as calls, count(distinct person) as people,
      count(*) filter (where status >= 500) as errors,
      percentile_disc(0.95) within group (order by duration_ms) as p95
    from analytics_event where at >= ${since} and kind = 'api'
    group by path order by calls desc, path limit 30`);

  const hourRows = await rows<Record<string, unknown>>(sql`
    select extract(hour from at at time zone 'UTC')::int as hour, count(distinct (date_trunc('day', at, 'UTC'), visitor)) as visitors
    from analytics_event where at >= ${since} and kind = 'page' group by 1`);
  const hours = Array.from({ length: 24 }, () => 0);
  for (const h of hourRows) hours[num(h.hour)] = num(h.visitors);

  const who = sql`coalesce(user_id, person)`;
  const events = await rows<Record<string, unknown>>(sql`
    select name, count(*) as count, count(distinct ${who}) as people,
      count(distinct (date_trunc('day', at, 'UTC'), visitor)) as visitors
    from analytics_event where at >= ${since} and kind = 'event'
    group by name order by count desc, name limit 30`);

  const screenTime = await rows<Record<string, unknown>>(sql`
    select path, count(*) as views, avg(duration_ms)::int as avg_ms, sum(duration_ms) as total_ms
    from analytics_event where at >= ${since} and kind = 'timing'
    group by path order by total_ms desc, path limit 20`);

  const errors = await rows<Record<string, unknown>>(sql`
    select name as message, count(*) as count, count(distinct ${who}) as people, max(at) as last_at,
      (array_agg(nullif(path, '') order by at desc))[1] as path,
      (array_agg(props->>'stack' order by at desc) filter (where props ? 'stack'))[1] as stack
    from analytics_event where at >= ${since} and kind = 'error'
    group by name order by count desc, last_at desc limit 20`);

  // Detailed mode: sittings in the app, and visitors new to the server in this period.
  const [sessions] = await rows<Record<string, unknown>>(sql`
    with s as (
      select session, max(at) - min(at) as length, count(*) filter (where kind = 'page') as screens
      from analytics_event where at >= ${since} and session is not null group by session
    ),
    v as (
      select visitor, min(at) as first_at from analytics_event
      where session is not null and visitor in (select visitor from analytics_event where at >= ${since} and session is not null)
      group by visitor
    )
    select (select count(*) from s) as count,
      (select (extract(epoch from avg(length)) * 1000)::bigint from s) as avg_ms,
      (select avg(screens)::numeric(10, 1) from s) as avg_screens,
      (select count(*) from v where first_at >= ${since}) as new_visitors,
      (select count(*) from v where first_at < ${since}) as returning_visitors`);

  const flows = await rows<Record<string, unknown>>(sql`
    with p as (
      select path, lead(path) over (partition by session order by at) as next
      from analytics_event where at >= ${since} and kind = 'page' and session is not null
    )
    select path as "from", next as "to", count(*) as count from p
    where next is not null and next <> path group by 1, 2 order by count desc, 1, 2 limit 15`);

  const funnel = await Promise.all(
    FUNNEL.map(async ({ step, where }) => {
      const [r] = await rows<Record<string, unknown>>(sql`
        select count(distinct user_id) as people from analytics_event
        where at >= ${since} and user_id is not null and ${where}`);
      return { step, people: num(r?.people) };
    }),
  );

  // Weekly cohorts: people by the week they were first seen (within what's kept), then active by week since.
  const cohortRows = await rows<Record<string, unknown>>(sql`
    with firsts as (
      select user_id, date_trunc('week', min(at), 'UTC') as w0 from analytics_event where user_id is not null group by user_id
    ),
    act as (select distinct user_id, date_trunc('week', at, 'UTC') as w from analytics_event where user_id is not null)
    select to_char(f.w0 at time zone 'UTC', 'YYYY-MM-DD') as week, round(extract(epoch from a.w - f.w0) / 604800)::int as n,
      count(distinct a.user_id) as people
    from firsts f join act a using (user_id) where f.w0 >= date_trunc('week', ${since}, 'UTC')
    group by 1, 2 order by 1, 2`);
  const cohorts = new Map<string, number[]>();
  for (const r of cohortRows) {
    const list = cohorts.get(String(r.week)) ?? [];
    list[num(r.n)] = num(r.people);
    cohorts.set(String(r.week), list);
  }
  const retention = [...cohorts.entries()].slice(-12).map(([week, counts]) => {
    const people = counts[0] ?? 0;
    const span = Math.min(9, Math.floor((now.getTime() - Date.parse(`${week}T00:00:00Z`)) / (7 * 86_400_000)) + 1);
    return { week, people, weeks: Array.from({ length: span }, (_, i) => (people ? (counts[i] ?? 0) / people : 0)) };
  });

  const people = await rows<Record<string, unknown>>(sql`
    select e.user_id, u.name, u.email, min(e.at) as first_at, max(e.at) as last_at,
      count(distinct e.session) as sessions,
      count(*) filter (where e.kind = 'page') as screens,
      count(*) filter (where e.kind = 'event') as actions,
      count(*) filter (where e.kind = 'api') as api_calls,
      count(*) filter (where e.kind = 'error') as errors,
      (array_agg(e.platform order by e.at desc) filter (where e.platform is not null))[1] as platform,
      (array_agg(e.ip order by e.at desc) filter (where e.ip is not null))[1] as ip,
      count(distinct e.ip) as ips
    from analytics_event e join "user" u on u.id = e.user_id
    where e.at >= ${since} and e.user_id is not null
    group by e.user_id, u.name, u.email order by last_at desc limit 200`);

  // Detailed mode: the addresses visits and calls came from, with how many people used each and what came from it.
  const ips = await rows<Record<string, unknown>>(sql`
    select ip, count(distinct (date_trunc('day', at, 'UTC'), visitor)) as visitors, count(distinct user_id) as people,
      count(*) filter (where kind = 'page') as screens, count(*) filter (where kind = 'api') as api_calls,
      min(at) as first_at, max(at) as last_at
    from analytics_event where at >= ${since} and ip is not null
    group by ip order by last_at desc limit 100`);

  const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : new Date(String(v)).toISOString());
  const visitors = num(summary?.visitors);
  const apiCalls = num(summary?.api_calls);
  return {
    enabled: analyticsConfig.mode !== "off",
    mode: analyticsConfig.mode,
    days,
    retentionDays: analyticsConfig.retentionDays,
    summary: {
      visitors,
      pageviews: num(summary?.pageviews),
      bounceRate: visitors > 0 ? num(summary?.bounced) / visitors : null,
      signedInPeople: num(summary?.people),
      apiCalls,
      errorRate: apiCalls > 0 ? num(summary?.api_errors) / apiCalls : null,
    },
    active: { day: num(active?.day), week: num(active?.week), month: num(active?.month) },
    daily: daily.map((d) => ({
      day: String(d.day), visitors: num(d.visitors), pageviews: num(d.pageviews), people: num(d.people), apiCalls: num(d.api_calls),
    })),
    hourly: hourly.map((h) => ({
      hour: iso(h.hour), visitors: num(h.visitors), pageviews: num(h.pageviews), people: num(h.people), apiCalls: num(h.api_calls),
    })),
    pages: pages.map((p) => ({ path: String(p.path), views: num(p.views), visitors: num(p.visitors) })),
    entryPages: entryPages.map((p) => ({ path: String(p.path), visitors: num(p.visitors) })),
    referrers: referrers.map((r) => ({ host: String(r.name), visitors: num(r.visitors) })),
    browsers: browsers.map((r) => ({ name: String(r.name), visitors: num(r.visitors) })),
    systems: systems.map((r) => ({ name: String(r.name), visitors: num(r.visitors) })),
    devices: devices.map((r) => ({ name: String(r.name), visitors: num(r.visitors) })),
    features: features.map((f) => ({
      route: String(f.route), label: FEATURE_NAMES[String(f.route)] ?? null, calls: num(f.calls), people: num(f.people), errors: num(f.errors), p95Ms: f.p95 == null ? null : num(f.p95),
    })),
    hours,
    events: events.map((e) => ({ name: String(e.name), count: num(e.count), people: num(e.people), visitors: num(e.visitors) })),
    screenTime: screenTime.map((t) => ({ path: String(t.path), views: num(t.views), avgMs: num(t.avg_ms), totalMs: num(t.total_ms) })),
    platforms: platforms.map((r) => ({ name: String(r.name), visitors: num(r.visitors) })),
    appVersions: appVersions.map((r) => ({ name: String(r.name), visitors: num(r.visitors) })),
    countries: countries.map((r) => ({ name: String(r.name), visitors: num(r.visitors) })),
    errors: errors.map((e) => ({
      message: String(e.message), count: num(e.count), people: num(e.people), lastAt: iso(e.last_at),
      path: e.path == null ? null : String(e.path), stack: e.stack == null ? null : String(e.stack),
    })),
    sessions: {
      count: num(sessions?.count),
      avgMs: sessions?.avg_ms == null ? null : num(sessions.avg_ms),
      avgScreens: sessions?.avg_screens == null ? null : num(sessions.avg_screens),
      newVisitors: num(sessions?.new_visitors),
      returningVisitors: num(sessions?.returning_visitors),
    },
    flows: flows.map((f) => ({ from: String(f.from), to: String(f.to), count: num(f.count) })),
    funnel,
    retention,
    ips: ips.map((r) => ({
      ip: String(r.ip), visitors: num(r.visitors), people: num(r.people), screens: num(r.screens), apiCalls: num(r.api_calls),
      firstAt: iso(r.first_at), lastAt: iso(r.last_at),
    })),
    people: people.map((p) => ({
      userId: String(p.user_id), name: String(p.name), email: String(p.email), firstAt: iso(p.first_at), lastAt: iso(p.last_at),
      sessions: num(p.sessions), screens: num(p.screens), actions: num(p.actions), apiCalls: num(p.api_calls), errors: num(p.errors),
      platform: p.platform == null ? null : String(p.platform),
      ip: p.ip == null ? null : String(p.ip),
      ips: num(p.ips),
    })),
  };
}

/** How far signed-in people got, step by step (detailed mode). Each counts anyone who did it in the period. */
const FUNNEL: { step: string; where: ReturnType<typeof sql> }[] = [
  { step: "Used the app", where: sql`true` },
  { step: "Added to a list", where: sql`kind = 'api' and path = 'POST /api/lists/:id/items' and status < 400` },
  { step: "Planned a meal", where: sql`kind = 'api' and path = 'POST /api/meal-plan' and status < 400` },
  { step: "Added a recipe", where: sql`kind = 'api' and path in ('POST /api/recipes', 'POST /api/recipes/import/url', 'POST /api/recipes/import/pdf') and status < 400` },
  { step: "Went shopping", where: sql`kind = 'api' and path = 'POST /api/trips' and status < 400` },
  { step: "Did a chore", where: sql`kind = 'api' and path = 'PUT /api/chores/:id/days/:day' and status < 400` },
  { step: "Wrote in a chat", where: sql`kind = 'api' and path in ('POST /api/chats/:id/messages', 'POST /api/checkins/:id/messages') and status < 400` },
];

/** Plain names for the API routes people use most, shown beside the route. */
const FEATURE_NAMES: Record<string, string> = {
  "GET /api/me": "Opened the app",
  "GET /api/lists": "Looked at lists",
  "GET /api/lists/:id": "Opened a list",
  "POST /api/lists": "Made a list",
  "POST /api/lists/:id/items": "Added to a list",
  "PATCH /api/lists/:id/items/:itemId": "Changed or ticked an item",
  "POST /api/lists/:id/assistant": "Asked the assistant",
  "GET /api/meal-plan": "Looked at the plan",
  "POST /api/meal-plan": "Planned a meal",
  "PATCH /api/meal-plan/:id": "Changed a planned meal",
  "GET /api/recipes": "Looked at recipes",
  "GET /api/recipes/:id": "Opened a recipe",
  "POST /api/recipes": "Saved a recipe",
  "POST /api/recipes/import/url": "Imported a recipe from a link",
  "POST /api/recipes/import/pdf": "Imported a recipe from a PDF",
  "POST /api/recipes/cookbook": "Made a cookbook",
  "POST /api/recipes/:id/to-list": "Put a recipe on a list",
  "POST /api/trips": "Started a shopping trip",
  "POST /api/trips/:id/finish": "Finished a shopping trip",
  "GET /api/chores": "Looked at chores",
  "PUT /api/chores/:id/days/:day": "Set a chore's status",
  "POST /api/chores": "Set up a chore",
  "GET /api/chats": "Looked at chats",
  "POST /api/chats/:id/messages": "Sent a chat message",
  "POST /api/checkins/:id/messages": "Wrote in the check-in",
  "GET /api/events": "Looked at events",
  "GET /api/insights": "Looked at insights",
  "POST /api/shares": "Made a share link",
  "POST /api/auth/sign-in/email": "Signed in with a password",
  "POST /api/auth/sign-up/email": "Signed up",
  "POST /api/auth/sign-out": "Signed out",
};

/** One person's recent activity, newest first, for the people list's drill-down (detailed mode). */
export async function personTimeline(userId: string, days: number, now = new Date()): Promise<PersonTimeline | null> {
  const [person] = await systemDb.select({ id: user.id, name: user.name, email: user.email }).from(user).where(eq(user.id, userId));
  if (!person) return null;
  const since = new Date(now.getTime() - days * 86_400_000);
  const [optOut] = await systemDb.select().from(analyticsOptOut).where(eq(analyticsOptOut.userId, userId));
  const events = await systemDb
    .select()
    .from(analyticsEvent)
    .where(and(eq(analyticsEvent.userId, userId), gte(analyticsEvent.at, since)))
    .orderBy(desc(analyticsEvent.at))
    .limit(500);
  return {
    userId: person.id,
    name: person.name,
    email: person.email,
    optedOut: Boolean(optOut),
    events: events.map(activity),
  };
}

/** Everything recorded from one IP address, signed in or not, newest first, for the IP list's drill-down (detailed mode). */
export async function ipTimeline(ip: string, days: number, now = new Date()): Promise<IpTimeline> {
  const since = new Date(now.getTime() - days * 86_400_000);
  const events = await systemDb
    .select()
    .from(analyticsEvent)
    .where(and(eq(analyticsEvent.ip, ip), gte(analyticsEvent.at, since)))
    .orderBy(desc(analyticsEvent.at))
    .limit(1000);
  const ids = [...new Set(events.map((e) => e.userId).filter((id): id is string => id !== null))];
  const people = ids.length
    ? await systemDb.select({ userId: user.id, name: user.name, email: user.email }).from(user).where(inArray(user.id, ids))
    : [];
  return { ip, people, events: events.map((e) => ({ ...activity(e), userId: e.userId })) };
}

function activity(e: typeof analyticsEvent.$inferSelect): ActivityEvent {
  return {
    at: e.at.toISOString(), kind: e.kind, path: e.path, name: e.name, props: e.props, status: e.status, durationMs: e.durationMs,
    session: e.session, platform: e.platform, device: e.device, browser: e.browser, os: e.os, appVersion: e.appVersion, country: e.country, ip: e.ip,
  };
}
