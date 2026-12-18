import type { VisitorReport } from "@homefarer/shared";
import { sql } from "drizzle-orm";

import { systemDb } from "../db/request";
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

  const breakdown = (column: "referrer" | "browser" | "os" | "device", limit: number) =>
    rows<Record<string, unknown>>(sql`
      select ${sql.identifier(column)} as name, count(distinct (date_trunc('day', at, 'UTC'), visitor)) as visitors
      from analytics_event where at >= ${since} and kind = 'page' and ${sql.identifier(column)} is not null
      group by 1 order by visitors desc, name limit ${limit}`);
  const [referrers, browsers, systems, devices] = await Promise.all([
    breakdown("referrer", 10), breakdown("browser", 10), breakdown("os", 10), breakdown("device", 5),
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

  const visitors = num(summary?.visitors);
  const apiCalls = num(summary?.api_calls);
  return {
    enabled: analyticsConfig.enabled,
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
    pages: pages.map((p) => ({ path: String(p.path), views: num(p.views), visitors: num(p.visitors) })),
    entryPages: entryPages.map((p) => ({ path: String(p.path), visitors: num(p.visitors) })),
    referrers: referrers.map((r) => ({ host: String(r.name), visitors: num(r.visitors) })),
    browsers: browsers.map((r) => ({ name: String(r.name), visitors: num(r.visitors) })),
    systems: systems.map((r) => ({ name: String(r.name), visitors: num(r.visitors) })),
    devices: devices.map((r) => ({ name: String(r.name), visitors: num(r.visitors) })),
    features: features.map((f) => ({
      route: String(f.route), calls: num(f.calls), people: num(f.people), errors: num(f.errors), p95Ms: f.p95 == null ? null : num(f.p95),
    })),
    hours,
  };
}
