'use client';

import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatDateShort } from '@/lib/datetime';
import type { RiskHistoryPoint } from '@/lib/dashboard-types';
import { CHART, CHART_TOOLTIP } from '@/lib/chart-theme';

// Trend wskaźnika ryzyka (D-229): dzienne zapisy z ostatnich 90 dni, ostatni punkt to dziś. Wykres jest ozdobą (aria-hidden) -
// zmianę opisuje zdanie pod nim. Dzień to data UTC; środek dnia, żeby strefa organizacji nie przesunęła daty.
const toDate = (day: string) => `${day}T12:00:00.000Z`;

export function trendSummary(points: RiskHistoryPoint[]): string | null {
  const scored = points.filter((point) => point.score !== null) as (RiskHistoryPoint & { score: number })[];
  if (scored.length < 2) return null;
  const first = scored[0];
  const last = scored[scored.length - 1];
  const delta = last.score - first.score;
  const since = formatDateShort(toDate(first.day));
  if (delta === 0) return `Bez zmian od ${since}.`;
  // Spadek ryzyka to poprawa.
  return delta < 0 ? `Spadek o ${-delta} pkt od ${since} - jest lepiej.` : `Wzrost o ${delta} pkt od ${since} - jest gorzej.`;
}

export default function RiskTrend({ points }: { points: RiskHistoryPoint[] }) {
  const summary = trendSummary(points);
  if (summary === null) {
    return <p className="text-xs text-muted">Trend pojawi się po kilku dniach - wskaźnik zapisujemy raz na dobę.</p>;
  }
  const data = points.map((point) => ({ ...point, label: formatDateShort(toDate(point.day)) }));
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs font-semibold text-muted">Trend (do 90 dni)</span>
      <div className="h-20 w-full" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: 4 }}>
            <XAxis dataKey="label" hide />
            <YAxis domain={[0, 100]} hide />
            <Tooltip {...CHART_TOOLTIP} formatter={(value) => [value === null || value === undefined ? 'Brak danych' : `${value} / 100`, 'Ryzyko']} />
            <Area type="monotone" dataKey="score" stroke={CHART.accent} strokeWidth={2} fill={CHART.accent} fillOpacity={0.12} connectNulls isAnimationActive={false} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <p className="text-sm">{summary}</p>
    </div>
  );
}
