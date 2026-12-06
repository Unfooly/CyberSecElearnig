// Na podstawie Tremor AreaChart [v1.0.0] - https://github.com/tremorlabs/tremor (commit ca4d588f47), Copyright Tremor Labs, Inc.,
// Apache License 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Zmienione na potrzeby Unfooly (D-259): jedna seria, bez legendy i zdarzeń
// kliknięcia, kolory z tokenów motywu zamiast palety Tailwinda, wygładzona linia, opcjonalna linia celu i kropka na ostatnim punkcie, wykres
// aria-hidden (tekst dla czytnika ekranu podaje wołający), recharts 3 (accessibilityLayer={false}).
'use client';

import { useId } from 'react';
import {
  Area,
  AreaChart as RechartsAreaChart,
  CartesianGrid,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CHART, CHART_TICK } from '@/lib/chart-theme';
import { CHART_TONE, type ChartTone } from './chart-tones';

type Row = Record<string, string | number | null>;

export interface AreaChartProps {
  data: Row[];
  /** Klucz etykiety osi X. */
  index: string;
  /** Klucz wartości serii. */
  category: string;
  /** Nazwa serii w dymku. */
  categoryLabel: string;
  tone?: ChartTone;
  valueFormatter?: (value: number) => string;
  /** Wartość w dymku; domyślnie `valueFormatter`. */
  tooltipFormatter?: (value: number) => string;
  domain?: [number, number];
  ticks?: number[];
  /** Przerywana linia celu z podpisem przy prawej krawędzi. */
  target?: { value: number; label: string };
  /** Kropka na ostatnim punkcie z danymi. */
  markLast?: boolean;
  className?: string;
}

function ChartTooltip({
  active,
  payload,
  label,
  categoryLabel,
  valueFormatter,
  tone,
}: {
  active?: boolean;
  payload?: readonly { value?: unknown }[];
  label?: string | number;
  categoryLabel: string;
  valueFormatter: (value: number) => string;
  tone: ChartTone;
}) {
  if (!active || !payload?.length) return null;
  const value = payload[0].value;
  return (
    <div className="rounded-btn border border-border-strong bg-raised text-sm text-ink shadow-md">
      <p className="border-b border-border px-3.5 py-2 font-semibold">{label}</p>
      <div className="flex items-center justify-between gap-6 px-3.5 py-2">
        <span className="flex items-center gap-2 text-muted">
          <span aria-hidden="true" className={`h-[3px] w-3.5 shrink-0 rounded-full bg-current ${CHART_TONE[tone].text}`} />
          {categoryLabel}
        </span>
        <span className="font-semibold [font-variant-numeric:tabular-nums]">
          {typeof value === 'number' ? valueFormatter(value) : 'brak danych'}
        </span>
      </div>
    </div>
  );
}

export default function AreaChart({
  data,
  index,
  category,
  categoryLabel,
  tone = 'accent',
  valueFormatter = (value) => String(value),
  tooltipFormatter = valueFormatter,
  domain,
  ticks,
  target,
  markLast = false,
  className = 'h-56 w-full',
}: AreaChartProps) {
  const gradientId = `area-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const colors = CHART_TONE[tone];
  const lastIndex = data.map((row) => row[category] !== null && row[category] !== undefined).lastIndexOf(true);
  return (
    <div className={className} aria-hidden="true">
      <ResponsiveContainer width="100%" height="100%">
        {/* accessibilityLayer={false}: wykres jest aria-hidden (dane w tekście obok), więc nie może łapać fokusu klawiatury (axe aria-hidden-focus). */}
        <RechartsAreaChart accessibilityLayer={false} data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          {/* Kolory osi i siatki jako atrybuty z tokenów (recharts 3 nie przenosi klasy osi na tekst podziałek). */}
          <CartesianGrid stroke={CHART.grid} horizontal vertical={false} />
          <XAxis
            dataKey={index}
            tickLine={false}
            axisLine={false}
            interval="preserveStartEnd"
            minTickGap={12}
            tick={{ ...CHART_TICK, transform: 'translate(0, 6)' }}
          />
          <YAxis
            width={36}
            domain={domain}
            ticks={ticks}
            tickLine={false}
            axisLine={false}
            tick={{ ...CHART_TICK, transform: 'translate(-3, 0)' }}
            tickFormatter={valueFormatter}
          />
          {target && (
            <ReferenceLine
              y={target.value}
              stroke={CHART.axis}
              strokeDasharray="3 5"
              label={{ value: target.label, position: 'insideBottomRight', fill: 'rgb(var(--c-success-ink))', fontSize: 12, fontWeight: 600 }}
            />
          )}
          <Tooltip
            wrapperStyle={{ outline: 'none' }}
            isAnimationActive={false}
            cursor={{ className: 'stroke-border-strong', strokeWidth: 1 }}
            content={({ active, payload, label }) => (
              <ChartTooltip
                active={active}
                payload={payload}
                label={label}
                categoryLabel={categoryLabel}
                valueFormatter={tooltipFormatter}
                tone={tone}
              />
            )}
          />
          <defs>
            <linearGradient id={gradientId} className={colors.text} x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="currentColor" stopOpacity={0.45} />
              <stop offset="95%" stopColor="currentColor" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <Area
            type="monotone"
            dataKey={category}
            name={categoryLabel}
            className={colors.stroke}
            stroke=""
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
            fill={`url(#${gradientId})`}
            connectNulls={false}
            isAnimationActive={false}
            dot={false}
            activeDot={{ r: 4, strokeWidth: 0, className: colors.fill }}
          />
          {markLast && lastIndex !== -1 && (
            <ReferenceDot
              x={data[lastIndex][index] as string}
              y={data[lastIndex][category] as number}
              r={4}
              fill={colors.color}
              stroke="rgb(var(--c-surface))"
              strokeWidth={2}
            />
          )}
        </RechartsAreaChart>
      </ResponsiveContainer>
    </div>
  );
}
