import type { VisitorReport } from '@homefarer/shared';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { BarList, ColumnChart, StatRow, StatTile } from '@/components/insight-charts';
import { ThemedText } from '@/components/themed-text';
import { Card, Chip, ErrorText, Loading, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { api } from '@/lib/api';
import { fromDay } from '@/lib/dates';
import { useTheme } from '@/hooks/use-theme';
import { RequireSession } from '@/lib/session';

/**
 * Visitor analytics for whoever runs this server (ANALYTICS_ADMINS): visits,
 * screens, where people come from and which features get used. Anonymous by
 * design: see apps/server/src/analytics/visitors.ts.
 */
export default function VisitorsScreen() {
  return (
    <RequireSession>
      <Visitors />
    </RequireSession>
  );
}

const PERIODS = [
  { days: 1, label: '24 hours' },
  { days: 7, label: '7 days' },
  { days: 30, label: '30 days' },
  { days: 90, label: '90 days' },
  { days: 365, label: 'A year' },
] as const;

function Visitors() {
  const [days, setDays] = useState<number>(30);
  const report = useQuery({ queryKey: ['visitors', days], queryFn: () => api.visitorReport(days) });
  return (
    <Screen>
      <View style={styles.periods} accessibilityRole="radiogroup">
        {PERIODS.map((p) => (
          <Chip key={p.days} label={p.label} selected={days === p.days} onPress={() => setDays(p.days)} />
        ))}
      </View>
      <ErrorText error={report.error} />
      {report.isPending ? <Loading /> : report.data ? <Report report={report.data} /> : null}
    </Screen>
  );
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const percent = (share: number | null) => (share === null ? '–' : `${Math.round(share * 100)}%`);
const dayLabel = (day: string) => fromDay(day).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const visitorRows = (rows: { name: string; visitors: number }[]) => rows.map((r) => ({ label: r.name, value: r.visitors }));

function Report({ report }: { report: VisitorReport }) {
  const { summary, active } = report;
  // The last 24 hours go hour by hour, in this device's time; longer periods day by day.
  const byHour = report.days === 1 && report.hourly.length > 0;
  const series = byHour ? report.hourly : report.daily;
  const labels = byHour
    ? report.hourly.map((h) => new Date(h.hour).toLocaleTimeString(undefined, { hour: 'numeric' }))
    : report.daily.map((d) => dayLabel(d.day));
  return (
    <>
      <ThemedText type="small" themeColor="textSecondary">
        {report.mode === 'detailed'
          ? `Detailed: each device, session, IP address and signed-in person, kept on this server for ${report.retentionDays} days. People who opted out aren't here.`
          : report.mode === 'on'
            ? `Anonymous: counted on this server only, without cookies, IP addresses or names. Visitors are counted per day. Kept for ${report.retentionDays} days. Set ANALYTICS=detailed for sessions, retention and people.`
            : 'Usage analytics are off. Set ANALYTICS=on (anonymous) or ANALYTICS=detailed in the server’s .env to start.'}
      </ThemedText>
      <StatRow>
        <StatTile value={summary.visitors} label="visitors" />
        <StatTile value={summary.pageviews} label="screens viewed" />
        <StatTile value={percent(summary.bounceRate)} label="saw one screen" />
        <StatTile value={summary.signedInPeople} label="signed-in people" />
      </StatRow>

      <Card>
        <ThemedText type="smallBold">{byHour ? 'Visitors each hour' : 'Visitors each day'}</ThemedText>
        <ColumnChart values={series.map((d) => d.visitors)} labels={labels} describe={(n) => plural(n, 'visitor')} />
      </Card>

      <Card>
        <ThemedText type="smallBold">Active people</ThemedText>
        <StatRow>
          <StatTile value={active.day} label="today" />
          <StatTile value={active.week} label="this week" />
          <StatTile value={active.month} label="this month" />
        </StatRow>
        <ColumnChart values={series.map((d) => d.people)} labels={labels} describe={(n) => `${n} signed in`} />
      </Card>

      {report.mode === 'detailed' ? <Detailed report={report} /> : null}

      <Card>
        <ThemedText type="smallBold">Actions</ThemedText>
        <BarList
          rows={report.events.map((e) => ({ label: e.name, value: e.count, detail: `${e.count} · ${plural(e.people, 'person', 'people')}` }))}
          empty="No actions reported yet"
        />
      </Card>

      <Card>
        <ThemedText type="smallBold">Screens</ThemedText>
        <BarList rows={report.pages.map((p) => ({ label: p.path, value: p.views, detail: `${plural(p.views, 'view')}, ${plural(p.visitors, 'visitor')}` }))} />
        <ThemedText type="smallBold">Time on each screen</ThemedText>
        <BarList
          rows={report.screenTime.map((t) => ({ label: t.path, value: t.totalMs, detail: `${duration(t.avgMs)} on average, ${duration(t.totalMs)} in all` }))}
        />
        <ThemedText type="smallBold">Where visits start</ThemedText>
        <BarList rows={report.entryPages.map((p) => ({ label: p.path, value: p.visitors }))} />
      </Card>

      <Card>
        <ThemedText type="smallBold">Where visitors come from</ThemedText>
        <BarList rows={report.referrers.map((r) => ({ label: r.host, value: r.visitors }))} empty="No other sites yet" />
        <ThemedText type="smallBold">Time of day (UTC)</ThemedText>
        <ColumnChart
          values={report.hours}
          labels={report.hours.map((_, h) => `${String(h).padStart(2, '0')}:00`)}
          describe={(n) => plural(n, 'visitor')}
          height={56}
        />
      </Card>

      <Card>
        <ThemedText type="smallBold">Devices</ThemedText>
        <BarList rows={visitorRows(report.devices)} />
        <ThemedText type="smallBold">Browsers</ThemedText>
        <BarList rows={visitorRows(report.browsers)} />
        <ThemedText type="smallBold">Systems</ThemedText>
        <BarList rows={visitorRows(report.systems)} />
        <ThemedText type="smallBold">Platforms</ThemedText>
        <BarList rows={visitorRows(report.platforms)} />
        <ThemedText type="smallBold">App versions</ThemedText>
        <BarList rows={visitorRows(report.appVersions)} />
        <ThemedText type="smallBold">Countries</ThemedText>
        <BarList rows={visitorRows(report.countries)} empty="Only known behind Cloudflare" />
      </Card>

      <Card>
        <ThemedText type="smallBold">Errors in the app</ThemedText>
        {report.errors.length === 0 ? (
          <ThemedText type="small" themeColor="textSecondary">
            None reported
          </ThemedText>
        ) : (
          report.errors.map((e) => <ErrorRow key={e.message} error={e} />)
        )}
      </Card>

      <Card>
        <ThemedText type="smallBold">Features used</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {summary.apiCalls} calls to the server, {percent(summary.errorRate)} failed.
        </ThemedText>
        <BarList
          rows={report.features.map((f) => ({
            label: f.label ? `${f.label} · ${f.route}` : f.route,
            value: f.calls,
            detail: `${plural(f.calls, 'call')} · ${plural(f.people, 'person', 'people')}${f.errors ? ` · ${f.errors} failed` : ''}${f.p95Ms !== null ? ` · ${f.p95Ms} ms` : ''}`,
          }))}
        />
      </Card>
    </>
  );
}

const duration = (ms: number) =>
  ms < 60_000 ? `${Math.round(ms / 1000)} s` : ms < 3_600_000 ? `${Math.round(ms / 60_000)} min` : `${(ms / 3_600_000).toFixed(1)} h`;
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

/** Detailed mode: sessions, how far people get, whether they come back, how they move around, and who they are. */
function Detailed({ report }: { report: VisitorReport }) {
  const theme = useTheme();
  const { sessions } = report;
  const top = report.funnel[0]?.people ?? 0;
  return (
    <>
      <Card>
        <ThemedText type="smallBold">Sessions</ThemedText>
        <StatRow>
          <StatTile value={sessions.count} label="sessions" />
          <StatTile value={sessions.avgMs === null ? '–' : duration(sessions.avgMs)} label="average length" />
          <StatTile value={sessions.avgScreens ?? '–'} label="screens per session" />
          <StatTile value={`${sessions.newVisitors} / ${sessions.returningVisitors}`} label="new / returning devices" />
        </StatRow>
      </Card>

      <Card>
        <ThemedText type="smallBold">How far people get</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          Signed-in people who did each at least once in the period.
        </ThemedText>
        <BarList
          rows={report.funnel.map((f) => ({
            label: f.step,
            value: f.people,
            detail: `${plural(f.people, 'person', 'people')}${top ? ` · ${Math.round((f.people / top) * 100)}%` : ''}`,
          }))}
        />
      </Card>

      <Card>
        <ThemedText type="smallBold">Coming back</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          People by the week they first showed up, and the share still active each week after.
        </ThemedText>
        {report.retention.length === 0 ? (
          <ThemedText type="small" themeColor="textSecondary">
            Not enough yet
          </ThemedText>
        ) : (
          report.retention.map((r) => (
            <View key={r.week} style={styles.cohort} accessible accessibilityLabel={`Week of ${dayLabel(r.week)}, ${plural(r.people, 'person', 'people')}: ${r.weeks.map(percent).join(', ')}`}>
              <ThemedText type="small" style={styles.cohortLabel}>
                {dayLabel(r.week)} · {r.people}
              </ThemedText>
              <View style={styles.cohortCells}>
                {r.weeks.map((share, i) => (
                  <View key={i} style={[styles.cell, { backgroundColor: theme.backgroundSelected }]}>
                    <View style={[StyleSheet.absoluteFill, styles.cellFill, { backgroundColor: theme.tint, opacity: 0.15 + share * 0.85 }]} />
                    <ThemedText type="small" style={{ color: share > 0.45 ? theme.onTint : theme.text }}>
                      {Math.round(share * 100)}
                    </ThemedText>
                  </View>
                ))}
              </View>
            </View>
          ))
        )}
      </Card>

      <Card>
        <ThemedText type="smallBold">From screen to screen</ThemedText>
        <BarList rows={report.flows.map((f) => ({ label: `${f.from} → ${f.to}`, value: f.count }))} />
      </Card>

      <Card>
        <ThemedText type="smallBold">IP addresses</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          Most recently seen first. Tap one for everything that came from it.
        </ThemedText>
        {report.ips.length === 0 ? (
          <ThemedText type="small" themeColor="textSecondary">
            Nothing yet
          </ThemedText>
        ) : (
          report.ips.map((r) => (
            <Pressable
              key={r.ip}
              accessibilityRole="button"
              onPress={() => router.push({ pathname: '/visitors/ip', params: { ip: r.ip } })}
              style={({ pressed }) => [styles.person, { borderColor: theme.border, opacity: pressed ? 0.6 : 1 }]}>
              <ThemedText type="smallBold">{r.ip}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                Last seen {when(r.lastAt)} · {plural(r.visitors, 'visitor')}
                {r.people ? ` · ${plural(r.people, 'person', 'people')}` : ' · signed out'} · {plural(r.screens, 'screen')} ·{' '}
                {plural(r.apiCalls, 'API call')}
              </ThemedText>
            </Pressable>
          ))
        )}
      </Card>

      <Card>
        <ThemedText type="smallBold">People</ThemedText>
        {report.people.length === 0 ? (
          <ThemedText type="small" themeColor="textSecondary">
            Nobody signed in yet
          </ThemedText>
        ) : (
          report.people.map((p) => (
            <Pressable
              key={p.userId}
              accessibilityRole="button"
              onPress={() => router.push({ pathname: '/visitors/person', params: { id: p.userId } })}
              style={({ pressed }) => [styles.person, { borderColor: theme.border, opacity: pressed ? 0.6 : 1 }]}>
              <ThemedText type="smallBold">
                {p.name} <ThemedText type="small" themeColor="textSecondary">{p.email}</ThemedText>
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                Last seen {when(p.lastAt)}
                {p.platform ? ` on ${p.platform}` : ''}
                {p.ip ? ` from ${p.ip}${p.ips > 1 ? ` (+${p.ips - 1} more)` : ''}` : ''} · {plural(p.sessions, 'session')} · {plural(p.screens, 'screen')} ·{' '}
                {plural(p.actions, 'action')}
                {p.errors ? ` · ${plural(p.errors, 'error')}` : ''}
              </ThemedText>
            </Pressable>
          ))
        )}
      </Card>
    </>
  );
}

function ErrorRow({ error }: { error: VisitorReport['errors'][number] }) {
  const [open, setOpen] = useState(false);
  return (
    <Pressable accessibilityRole="button" onPress={() => setOpen(!open)} style={styles.error}>
      <ThemedText type="small">{error.message}</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        {plural(error.count, 'time')} · {plural(error.people, 'person', 'people')} · last {when(error.lastAt)}
        {error.path ? ` on ${error.path}` : ''}
      </ThemedText>
      {open && error.stack ? (
        <ThemedText type="code" themeColor="textSecondary">
          {error.stack}
        </ThemedText>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  periods: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  cohort: { gap: Spacing.one },
  cohortLabel: { minWidth: 80 },
  cohortCells: { flexDirection: 'row', gap: 2 },
  cell: { flex: 1, maxWidth: 40, height: 28, borderRadius: 4, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  cellFill: { borderRadius: 4 },
  person: { paddingVertical: Spacing.two, borderTopWidth: StyleSheet.hairlineWidth, gap: Spacing.half },
  error: { paddingVertical: Spacing.one, gap: Spacing.half },
});
