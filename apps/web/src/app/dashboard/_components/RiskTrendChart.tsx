'use client';

import { Area, AreaChart, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { CHART, CHART_TICK, CHART_TOOLTIP } from '@/lib/chart-theme';
import { formatMonthLabel, formatMonthShort } from '@/lib/datetime';
import { RISK_TARGET, type MonthlyRiskPoint } from './risk-trend';

// Trend wskaźnika ryzyka - 12 miesięcy (D-238): jedna seria (nazwa w tytule, bez legendy), przerywana linia celu (granica niskiego ryzyka),
// kropka przy ostatnim punkcie bez liczby (średnia miesięczna różni się od dużego bieżącego wyniku obok - liczba myliłaby).
// Tabela dla czytnika ekranu obok.
export default function RiskTrendChart({ points }: { points: MonthlyRiskPoint[] }) {
  const data = points.map((point) => ({ ...point, label: formatMonthShort(point.month) }));
  const lastIndex = data.map((point) => point.score !== null).lastIndexOf(true);
  return (
    <figure className="min-w-0">
      <figcaption className="mb-1 flex flex-wrap items-baseline justify-between gap-2 text-xs">
        <span className="font-bold uppercase tracking-[0.06em] text-muted">Trend · 12 miesięcy</span>
        <span className="flex items-center gap-1.5 text-muted">
          <span aria-hidden="true" className="inline-block w-4 border-t-2 border-dashed border-muted" />
          Cel: niskie ryzyko (poniżej {RISK_TARGET + 1})
        </span>
      </figcaption>
      <div className="h-36 w-full" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%">
          {/* accessibilityLayer={false}: wykres jest aria-hidden (dane w tekście obok), więc nie może łapać fokusu klawiatury (axe aria-hidden-focus). */}
          <AreaChart accessibilityLayer={false} data={data} margin={{ top: 14, right: 22, bottom: 0, left: -18 }}>
            <XAxis dataKey="label" tick={CHART_TICK} stroke={CHART.grid} tickLine={false} interval="preserveStartEnd" minTickGap={18} />
            <YAxis domain={[0, 100]} ticks={[0, 50, 100]} tick={CHART_TICK} stroke={CHART.grid} tickLine={false} axisLine={false} />
            <ReferenceLine y={RISK_TARGET} stroke={CHART.axis} strokeDasharray="4 4" />
            <Tooltip {...CHART_TOOLTIP} formatter={(value) => [value === null || value === undefined ? 'Brak danych' : `${value} / 100`, 'Wskaźnik ryzyka']} />
            <Area
              type="monotone"
              dataKey="score"
              stroke={CHART.accent}
              strokeWidth={2}
              fill={CHART.accent}
              fillOpacity={0.1}
              connectNulls={false}
              isAnimationActive={false}
              dot={false}
              activeDot={{ r: 4, strokeWidth: 0 }}
            />
            {lastIndex !== -1 && (
              <ReferenceDot
                x={data[lastIndex].label}
                y={data[lastIndex].score as number}
                r={3.5}
                fill={CHART.accent}
                stroke="none"
              />
            )}
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <table className="sr-only">
        <caption>Wskaźnik ryzyka, średnia miesięczna</caption>
        <tbody>
          {points.map((point) => (
            <tr key={point.month}>
              <th scope="row">{formatMonthLabel(point.month)}</th>
              <td>{point.score === null ? 'brak danych' : `${point.score} na 100`}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
