// Na podstawie Tremor SparkAreaChart [v1.0.0] - https://github.com/tremorlabs/tremor (commit ca4d588f47), Copyright Tremor Labs, Inc.,
// Apache License 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Zmienione na potrzeby Unfooly (D-259): jedna seria podana jako lista
// wartości, kolory z tokenów motywu, oś Y dopasowana do zakresu danych (sam kształt trendu), pojedynczy punkt między przerwami jako kropka,
// recharts 3 (accessibilityLayer={false}). Ozdoba (aria-hidden) - liczbę i zmianę podaje kafelek.
'use client';

import { useId } from 'react';
import { Area, AreaChart, ResponsiveContainer, XAxis, YAxis } from 'recharts';
import { CHART_TONE, type ChartTone } from './chart-tones';
import { isIsolated, sparkDomain } from './spark';

export default function SparkAreaChart({
  values,
  tone = 'accent',
  label,
  className = 'h-12 w-full',
}: {
  values: (number | null)[];
  tone?: ChartTone;
  /** Atrybut `data-sparkline` (testy, zrzuty). */
  label?: string;
  className?: string;
}) {
  const gradientId = `spark-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const domain = sparkDomain(values);
  if (domain === null) return null;
  const data = values.map((value, index) => ({ index, value }));
  const colors = CHART_TONE[tone];
  return (
    <div className={className} aria-hidden="true" data-sparkline={label}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart accessibilityLayer={false} data={data} margin={{ top: 3, right: 3, bottom: 1, left: 3 }}>
          <XAxis hide dataKey="index" />
          <YAxis hide domain={domain} />
          <defs>
            <linearGradient id={gradientId} className={colors.text} x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="currentColor" stopOpacity={0.4} />
              <stop offset="95%" stopColor="currentColor" stopOpacity={0} />
            </linearGradient>
          </defs>
          <Area
            type="linear"
            dataKey="value"
            className={colors.stroke}
            stroke=""
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
            fill={`url(#${gradientId})`}
            connectNulls={false}
            isAnimationActive={false}
            dot={(props: { cx?: number; cy?: number; index?: number }) =>
              props.index !== undefined && isIsolated(values, props.index) && props.cx !== undefined && props.cy !== undefined ? (
                <circle key={props.index} cx={props.cx} cy={props.cy} r={2} className={colors.fill} />
              ) : (
                <g key={props.index} />
              )
            }
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
