'use client';

import { LineChart as LineIcon, Mail } from 'lucide-react';
import { Area, AreaChart, CartesianGrid, Line, LineChart, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import Card from '@/components/ui/Card';
import { CHART, CHART_TICK, CHART_TOOLTIP } from '@/lib/chart-theme';
import { formatMonthLabel, formatMonthName, formatMonthShort } from '@/lib/datetime';
import type { DashboardSummary } from '@/lib/dashboard-summary-types';
import InfoTip from './InfoTip';
import { countWithData, fromFirstData, lastWithData, MIN_CHART_POINTS } from './chart-range';

// Dwa wykresy w czasie dashboardu (D-238, wytyczne dataviz): jedna oś Y w %, cienkie linie 2 px, siatka przygaszona, etykieta tylko przy
// ostatnim punkcie każdej serii, legenda przy dwóch seriach, kursor z podpowiedzią i tabela dla czytnika ekranu. Brak danych - opis, kiedy
// wykres się pojawi, zamiast pustej siatki. Oś od pierwszego miesiąca z danymi (do 12), przy jednym miesiącu liczba i zdanie (D-281).

export const COMPLETION_TARGET = 90;
const percent = (value: unknown) => (value === null || value === undefined ? 'brak danych' : `${String(value).replace('.', ',')}%`);

/** Kropka z etykietą przy ostatnim punkcie serii (dataviz: etykieta selektywnie, nie przy każdym punkcie). */
function lastValueDot(label: string | undefined, value: number | null | undefined, color: string, position: 'top' | 'bottom') {
  if (label === undefined || value === null || value === undefined) return null;
  return (
    <ReferenceDot
      x={label}
      y={value}
      r={4}
      fill={color}
      stroke="rgb(var(--c-surface))"
      strokeWidth={2}
      label={{ value: percent(value), position, fill: CHART.ink, fontSize: 12, fontWeight: 700, offset: 8 }}
    />
  );
}

function ChartCard({
  id,
  icon: Icon,
  title,
  subtitle,
  info,
  legend,
  children,
}: {
  id: string;
  icon: typeof Mail;
  title: string;
  subtitle: string;
  /** Wyjaśnienie metodyczne pod ikoną „i” przy tytule (D-281). */
  info?: string;
  legend?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Card role="region" aria-labelledby={id} className="flex min-w-0 flex-col gap-4 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <Icon size={20} className="mt-0.5 text-accent" aria-hidden="true" />
          <div>
            <div className="flex items-center gap-1.5">
              <h2 id={id} className="text-lg font-bold tracking-[-0.01em]">
                {title}
              </h2>
              {info && (
                <InfoTip label={`Jak liczymy: ${title}`} icon>
                  {info}
                </InfoTip>
              )}
            </div>
            <p className="text-xs text-muted">{subtitle}</p>
          </div>
        </div>
        {legend}
      </div>
      {children}
    </Card>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="flex min-h-[180px] items-center justify-center rounded-btn border border-dashed border-border bg-raised p-6 text-center text-sm text-muted">{text}</p>;
}

/** Mniej niż 2 miesiące z danymi: liczba i zdanie zamiast wykresu z jednym punktem (D-281). */
function SinglePoint({ values, sentence }: { values: { label: string; value: string }[]; sentence: string }) {
  return (
    <div className="flex flex-col gap-2 rounded-btn border border-border bg-raised p-5" data-single-point>
      <dl className="flex flex-wrap gap-x-8 gap-y-2">
        {values.map((item) => (
          <div key={item.label}>
            <dt className="text-xs text-muted">{item.label}</dt>
            <dd className="text-3xl font-extrabold leading-tight [font-variant-numeric:tabular-nums]">{item.value}</dd>
          </div>
        ))}
      </dl>
      <p className="text-sm text-muted">{sentence}</p>
    </div>
  );
}

/** „listopad 2026” - podpis liczby, która zastępuje wykres. */
const monthWithYear = (month: string) => `${formatMonthName(month)} ${month.slice(0, 4)}`;

const SECOND_MONTH = 'Wykres pojawi się, gdy dane będą z co najmniej dwóch miesięcy.';

export function TrainingProgressChart({ points: allPoints }: { points: DashboardSummary['trainingTrend'] }) {
  const hasValue = (point: DashboardSummary['trainingTrend'][number]) => point.completionRate !== null;
  // Oś od pierwszego miesiąca z danymi (D-281), nie sztywne 12 miesięcy.
  const points = fromFirstData(allPoints, hasValue);
  const data = points.map((point) => ({ ...point, label: formatMonthShort(point.month) }));
  const lastIndex = data.map((point) => point.completionRate !== null).lastIndexOf(true);
  const last = lastWithData(points, hasValue);
  return (
    <ChartCard id="training-trend" icon={LineIcon} title="Postęp szkoleń obowiązkowych" subtitle="% ukończonych na koniec miesiąca">
      {lastIndex === -1 ? (
        <Empty text="Wykres pojawi się po pierwszym przypisaniu szkolenia obowiązkowego." />
      ) : countWithData(points, hasValue) < MIN_CHART_POINTS && last ? (
        <SinglePoint values={[{ label: `Ukończone, ${monthWithYear(last.month)}`, value: percent(last.completionRate) }]} sentence={`Cel to ${COMPLETION_TARGET}%. ${SECOND_MONTH}`} />
      ) : (
        <>
          <div className="h-56 w-full" aria-hidden="true">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart accessibilityLayer={false} data={data} margin={{ top: 18, right: 30, bottom: 0, left: -14 }}>
                <CartesianGrid vertical={false} stroke={CHART.grid} />
                <XAxis dataKey="label" tick={CHART_TICK} stroke={CHART.grid} tickLine={false} minTickGap={16} />
                <YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} unit="%" tick={CHART_TICK} axisLine={false} tickLine={false} />
                <ReferenceLine
                  y={COMPLETION_TARGET}
                  stroke={CHART.axis}
                  strokeDasharray="4 4"
                  label={{ value: `cel ${COMPLETION_TARGET}%`, position: 'insideTopLeft', fill: CHART.axis, fontSize: 12 }}
                />
                <Tooltip {...CHART_TOOLTIP} formatter={(value) => [percent(value), 'Ukończenie']} />
                <Area
                  type="monotone"
                  dataKey="completionRate"
                  stroke={CHART.accent}
                  strokeWidth={2}
                  fill={CHART.accent}
                  fillOpacity={0.1}
                  connectNulls={false}
                  isAnimationActive={false}
                  dot={false}
                  activeDot={{ r: 4, strokeWidth: 2, stroke: 'rgb(var(--c-surface))' }}
                />
                {lastValueDot(data[lastIndex]?.label, data[lastIndex]?.completionRate, CHART.accent, 'top')}
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <table className="sr-only">
            <caption>Postęp szkoleń obowiązkowych, cel {COMPLETION_TARGET}%</caption>
            <tbody>
              {points.map((point) => (
                <tr key={point.month}>
                  <th scope="row">{formatMonthLabel(point.month)}</th>
                  <td>{percent(point.completionRate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </ChartCard>
  );
}

/**
 * Oś Y wykresu phishingu: od 0 do co najmniej 50%, krok 10 pp (szczyt ≤ 50) albo 20 pp; szczyt zaokrąglony W GÓRĘ do wielokrotności
 * kroku, żeby ostatnia kreska była dokładnie na szczycie (np. 64% → 0-80 co 20, nie 0-70 z kreskami 0-60).
 */
export function phishingAxis(highest: number): { top: number; ticks: number[] } {
  const roughTop = Math.max(50, Math.ceil(highest / 10) * 10);
  const step = roughTop > 50 ? 20 : 10;
  const top = Math.min(100, Math.ceil(roughTop / step) * step);
  return { top, ticks: Array.from({ length: Math.floor(top / step) + 1 }, (_, index) => index * step) };
}

export function PhishingTrendChart({ points: allPoints }: { points: DashboardSummary['phishingTrend'] }) {
  const hasValue = (point: DashboardSummary['phishingTrend'][number]) => point.clickRate !== null || point.reportRate !== null;
  const points = fromFirstData(allPoints, hasValue);
  const last = lastWithData(points, hasValue);
  const single = countWithData(points, hasValue) < MIN_CHART_POINTS;
  const data = points.map((point) => ({ ...point, label: formatMonthShort(point.month) }));
  const lastClick = data.map((point) => point.clickRate !== null).lastIndexOf(true);
  const lastReport = data.map((point) => point.reportRate !== null).lastIndexOf(true);
  const empty = lastClick === -1 && lastReport === -1;
  // Oś Y: od 0 do co najmniej 50%, równe kroki (10 albo 20 pp) - bez „15/30”, które daje automatyczny podział recharts.
  const highest = Math.max(0, ...points.flatMap((point) => [point.clickRate ?? 0, point.reportRate ?? 0]));
  const { top: phishingTop, ticks: phishingTicks } = phishingAxis(highest);
  const legend = !empty && !single && (
    <ul className="flex items-center gap-4 text-xs text-muted" aria-label="Legenda">
      <li className="flex items-center gap-1.5">
        <span aria-hidden="true" className="inline-block h-0.5 w-4 rounded-full bg-[rgb(var(--c-series-bad))]" /> Kliknięcia
      </li>
      <li className="flex items-center gap-1.5">
        <span aria-hidden="true" className="inline-block h-0.5 w-4 rounded-full bg-[rgb(var(--c-series-good))]" /> Zgłoszenia
      </li>
    </ul>
  );
  return (
    <ChartCard
      id="phishing-trend"
      icon={Mail}
      title="Phishing w czasie"
      subtitle="kliknięcia i zgłoszenia, % dostarczonych symulacji"
      info="Miesiąc pokazujemy od 3 dostarczonych symulacji, żeby nie dało się wskazać konkretnej osoby. Procent liczymy od dostarczonych wiadomości, nie od wysłanych."
      legend={legend}
    >
      {empty ? (
        <Empty text="Wykres pojawi się po kampanii, która dotrze do co najmniej 3 osób w danym miesiącu." />
      ) : single && last ? (
        <SinglePoint
          values={[
            { label: `Klika, ${monthWithYear(last.month)}`, value: percent(last.clickRate) },
            { label: `Zgłasza, ${monthWithYear(last.month)}`, value: percent(last.reportRate) },
          ]}
          sentence={SECOND_MONTH}
        />
      ) : (
        <>
          <div className="h-56 w-full" aria-hidden="true">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart accessibilityLayer={false} data={data} margin={{ top: 18, right: 30, bottom: 0, left: -14 }}>
                <CartesianGrid vertical={false} stroke={CHART.grid} />
                <XAxis dataKey="label" tick={CHART_TICK} stroke={CHART.grid} tickLine={false} minTickGap={16} />
                <YAxis domain={[0, phishingTop]} ticks={phishingTicks} unit="%" tick={CHART_TICK} axisLine={false} tickLine={false} />
                <Tooltip
                  {...CHART_TOOLTIP}
                  formatter={(value, name) => [percent(value), name === 'clickRate' ? 'Kliknięcia' : 'Zgłoszenia']}
                />
                <Line
                  type="monotone"
                  dataKey="clickRate"
                  stroke={CHART.seriesBad}
                  strokeWidth={2}
                  dot={false}
                  activeDot={{ r: 4, strokeWidth: 2, stroke: 'rgb(var(--c-surface))' }}
                  connectNulls={false}
                  isAnimationActive={false}
                />
                <Line
                  type="monotone"
                  dataKey="reportRate"
                  stroke={CHART.seriesGood}
                  strokeWidth={2}
                  dot={false}
                  activeDot={{ r: 4, strokeWidth: 2, stroke: 'rgb(var(--c-surface))' }}
                  connectNulls={false}
                  isAnimationActive={false}
                />
                {/* Etykiety ostatnich punktów: wyższa seria nad linią, niższa pod - bez nachodzenia. */}
                {lastValueDot(
                  data[lastClick]?.label,
                  data[lastClick]?.clickRate,
                  CHART.seriesBad,
                  (data[lastClick]?.clickRate ?? 0) >= (data[lastReport]?.reportRate ?? -1) ? 'top' : 'bottom',
                )}
                {lastValueDot(
                  data[lastReport]?.label,
                  data[lastReport]?.reportRate,
                  CHART.seriesGood,
                  (data[lastReport]?.reportRate ?? 0) > (data[lastClick]?.clickRate ?? -1) ? 'top' : 'bottom',
                )}
              </LineChart>
            </ResponsiveContainer>
          </div>
          <table className="sr-only">
            <caption>Phishing w czasie: kliknięcia i zgłoszenia</caption>
            <thead>
              <tr>
                <th scope="col">Miesiąc</th>
                <th scope="col">Kliknięcia</th>
                <th scope="col">Zgłoszenia</th>
              </tr>
            </thead>
            <tbody>
              {points.map((point) => (
                <tr key={point.month}>
                  <th scope="row">{formatMonthLabel(point.month)}</th>
                  <td>{percent(point.clickRate)}</td>
                  <td>{percent(point.reportRate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </ChartCard>
  );
}
