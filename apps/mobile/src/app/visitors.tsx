import type { VisitorReport } from '@homefarer/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { BarList, ColumnChart, StatRow, StatTile } from '@/components/insight-charts';
import { ThemedText } from '@/components/themed-text';
import { Card, Chip, ErrorText, Loading, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { api } from '@/lib/api';
import { fromDay } from '@/lib/dates';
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
  const labels = report.daily.map((d) => dayLabel(d.day));
  return (
    <>
      <ThemedText type="small" themeColor="textSecondary">
        {report.enabled
          ? `Counted on this server only, without cookies, IP addresses or names. Visitors are counted per day. Kept for ${report.retentionDays} days.`
          : 'Visitor analytics are off. Set ANALYTICS=on in the server’s .env to start counting.'}
      </ThemedText>
      <StatRow>
        <StatTile value={summary.visitors} label="visitors" />
        <StatTile value={summary.pageviews} label="screens viewed" />
        <StatTile value={percent(summary.bounceRate)} label="saw one screen" />
        <StatTile value={summary.signedInPeople} label="signed-in people" />
      </StatRow>

      <Card>
        <ThemedText type="smallBold">Visitors each day</ThemedText>
        <ColumnChart values={report.daily.map((d) => d.visitors)} labels={labels} describe={(n) => plural(n, 'visitor')} />
      </Card>

      <Card>
        <ThemedText type="smallBold">Active people</ThemedText>
        <StatRow>
          <StatTile value={active.day} label="today" />
          <StatTile value={active.week} label="this week" />
          <StatTile value={active.month} label="this month" />
        </StatRow>
        <ColumnChart values={report.daily.map((d) => d.people)} labels={labels} describe={(n) => `${n} signed in`} />
      </Card>

      <Card>
        <ThemedText type="smallBold">Screens</ThemedText>
        <BarList rows={report.pages.map((p) => ({ label: p.path, value: p.views, detail: `${plural(p.views, 'view')}, ${plural(p.visitors, 'visitor')}` }))} />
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
      </Card>

      <Card>
        <ThemedText type="smallBold">Features used</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {summary.apiCalls} calls to the server, {percent(summary.errorRate)} failed.
        </ThemedText>
        <BarList
          rows={report.features.map((f) => ({
            label: f.route,
            value: f.calls,
            detail: `${plural(f.calls, 'call')} · ${plural(f.people, 'person', 'people')}${f.errors ? ` · ${f.errors} failed` : ''}${f.p95Ms !== null ? ` · ${f.p95Ms} ms` : ''}`,
          }))}
        />
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  periods: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
});
