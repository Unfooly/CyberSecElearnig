'use client';

import { useMemo, type ReactNode } from 'react';
import { Area, AreaChart, CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { CHART, CHART_TICK, CHART_TOOLTIP } from '@/lib/chart-theme';
import { formatMonthLabel, formatMonthShort } from '@/lib/datetime';
import type { DashboardSummary } from '@/lib/dashboard-summary-types';
import DashCard from './DashCard';
import { scoreTone, TONE_VAR, type Tone } from './tone';
import { formatPercent } from '@/lib/dashboard-format';
import { COMPLETION_TARGET } from './trend-target';

// Dwa wykresy miesięczne dashboardu wg makiety `dashboard-pelny` (D-299): oś X od pierwszego miesiąca z danymi (bez pustych miesięcy na
// początku - przegląd właściciela), linie proste 2,5 px, puste kółka z wartością przy punktach (każdy do 6 punktów, dalej ostatni), siatka przygaszona, legenda kwadratami
// w nagłówku przy dwóch seriach, podpowiedź pod kursorem i tabela dla czytnika ekranu. Brak danych - zdanie, kiedy wykres się pojawi.

export { COMPLETION_TARGET };
const percent = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? formatPercent(value) : 'brak danych');

/** Miesiące od pierwszego z jakąkolwiek wartością (wcześniejsze puste odcinamy); brak danych - pusta lista. */
export function fromFirstData<T>(points: T[], hasData: (point: T) => boolean): T[] {
  const first = points.findIndex(hasData);
  return first === -1 ? [] : points.slice(first);
}

const DOT = { r: 5, strokeWidth: 2.5, fill: 'rgb(var(--c-surface))' };

// Obszar rysowania wykresu szkoleń w px (wysokość 260, margines górny 24, oś X 30) - gradient liczony w tych współrzędnych.
const PLOT_TOP = 24;
const PLOT_BOTTOM = 230;
/** Kolory w osi wartości (D-299): od 90% zieleń, około 70% pomarańcz, do 50% czerwień - płynne przejście między nimi. */
export const SCORE_GRADIENT: { value: number; tone: Tone }[] = [
  { value: 90, tone: 'good' },
  { value: 70, tone: 'warn' },
  { value: 50, tone: 'bad' },
];

/** Kropka punktu w kolorze oceny wartości (ukończenie: do 60 / do 80 / powyżej). */
function ToneDot(props: { cx?: number; cy?: number; index?: number; payload?: { completionRate?: number | null } }) {
  // `value` w punkcie wykresu obszarowego to para [podstawa, wartość] - bierzemy liczbę z danych punktu.
  const { cx, cy, index } = props;
  const value = props.payload?.completionRate;
  if (cx === undefined || cy === undefined || typeof value !== 'number') return <g key={index} />;
  return <circle key={index} cx={cx} cy={cy} {...DOT} stroke={TONE_VAR[scoreTone(value)]} data-tone={scoreTone(value)} />;
}
/** Do tylu punktów podpisujemy każdy (jak na makiecie); przy dłuższej serii tylko ostatni - inaczej podpisy nachodzą na siebie (telefon, 12 mies.). */
export const LABEL_ALL_MAX_POINTS = 6;

/**
 * Wygląd podpisu punktu: `plain` - sam tekst nad punktem; `chip` - pigułka nad punktem (tło karty uniesionej z ramką, tekst w kolorze treści); `chip-below` - pigułka pod
 * punktem w kolorze ostrzeżenia (makieta „new desig” Aktywność: zgłoszenia nad linią, kliknięcia pod linią, żeby się nie nakładały).
 */
export type PointLabelStyle = 'plain' | 'chip' | 'chip-below';

/** Podpis wartości przy punkcie: każdy przy krótkiej serii, przy długiej tylko ostatni punkt z wartością. */
export function pointLabel(values: (number | null)[], style: PointLabelStyle = 'plain') {
  const last = values.map((value) => value !== null).lastIndexOf(true);
  const all = values.length <= LABEL_ALL_MAX_POINTS;
  function PointLabel(props: { x?: number | string; y?: number | string; value?: unknown; index?: number }) {
    const { x, y, value, index } = props;
    if (value === null || value === undefined || x === undefined || y === undefined) return <g />;
    if (!all && index !== last) return <g />;
    const text = percent(value);
    if (style === 'plain') {
      return (
        <text x={Number(x)} y={Number(y) - 12} textAnchor="middle" fill={CHART.ink} fontSize={12} fontWeight={700}>
          {text}
        </text>
      );
    }
    // Pigułka: szerokość z liczby znaków (cyfry ~7 px przy 12 px), wysokość 22 px, 10 px od punktu.
    const width = text.length * 7 + 14;
    const below = style === 'chip-below';
    const top = below ? Number(y) + 10 : Number(y) - 32;
    return (
      <g data-point-chip={below ? 'below' : 'above'}>
        <rect
          x={Number(x) - width / 2}
          y={top}
          width={width}
          height={22}
          rx={6}
          fill={below ? 'var(--warning-soft-c)' : 'rgb(var(--c-raised))'}
          stroke={below ? 'none' : 'rgb(var(--c-border))'}
        />
        <text x={Number(x)} y={top + 15} textAnchor="middle" fill={below ? CHART.warningInk : CHART.ink} fontSize={12} fontWeight={700}>
          {text}
        </text>
      </g>
    );
  }
  return PointLabel;
}

function Empty({ text }: { text: string }) {
  return <p className="flex min-h-[200px] items-center justify-center rounded-btn bg-raised p-6 text-center text-sm text-muted">{text}</p>;
}

/** Ramka wykresu postępu: własna karta albo (embedded) sekcja z h3 w cudzej karcie. Komponent na poziomie modułu - stały typ między renderami. */
function TrainingFrame({ embedded, children }: { embedded: boolean; children: ReactNode }) {
  if (!embedded) {
    return (
      <DashCard title="Postęp szkoleń obowiązkowych" titleId="training-trend">
        {children}
      </DashCard>
    );
  }
  return (
    <section aria-labelledby="training-trend" className="flex min-w-0 flex-col">
      <h3 id="training-trend" className="mb-3 text-sm font-semibold">
        Postęp szkoleń obowiązkowych
      </h3>
      {children}
    </section>
  );
}

/**
 * Postęp szkoleń obowiązkowych. `embedded` (D-314) - bez własnej karty: tytuł jako h3 w sekcji, do połączonej karty „Ryzyko ludzkie & Postęp
 * szkoleń” (`RiskProgressCard`).
 */
export function TrainingProgressChart({ points, embedded = false }: { points: DashboardSummary['trainingTrend']; embedded?: boolean }) {
  const visible = fromFirstData(points, (point) => point.completionRate !== null);
  const data = visible.map((point) => ({ ...point, label: formatMonthShort(point.month) }));
  // Stały komponent podpisu między renderami - inaczej recharts montuje etykiety od nowa przy każdym renderze.
  const label = useMemo(() => pointLabel(visible.map((point) => point.completionRate)), [points]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <TrainingFrame embedded={embedded}>
      {data.length === 0 ? (
        <Empty text="Wykres pojawi się po pierwszym przypisaniu szkolenia obowiązkowego." />
      ) : (
        <>
          <div className="h-[260px] w-full" aria-hidden="true">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart accessibilityLayer={false} data={data} margin={{ top: 24, right: 64, bottom: 0, left: -14 }}>
                <defs>
                  {/* Gradient w osi wartości (D-299): współrzędne obszaru wykresu, więc kolor zależy od wartości, nie od zakresu danych. */}
                  <linearGradient id="training-stroke" gradientUnits="userSpaceOnUse" x1="0" y1={PLOT_TOP} x2="0" y2={PLOT_BOTTOM}>
                    {SCORE_GRADIENT.map((stop) => (
                      <stop key={stop.value} offset={`${100 - stop.value}%`} stopColor={TONE_VAR[stop.tone]} />
                    ))}
                  </linearGradient>
                  <linearGradient id="training-fill" gradientUnits="userSpaceOnUse" x1="0" y1={PLOT_TOP} x2="0" y2={PLOT_BOTTOM}>
                    {SCORE_GRADIENT.map((stop) => (
                      <stop key={stop.value} offset={`${100 - stop.value}%`} stopColor={TONE_VAR[stop.tone]} stopOpacity={0.16} />
                    ))}
                    <stop offset="100%" stopColor={TONE_VAR.bad} stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke={CHART.grid} />
                <XAxis dataKey="label" tick={CHART_TICK} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={8} padding={{ left: 16, right: 16 }} />
                <YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} unit="%" tick={CHART_TICK} axisLine={false} tickLine={false} />
                <ReferenceLine
                  y={COMPLETION_TARGET}
                  stroke={CHART.ink}
                  strokeDasharray="5 5"
                  label={{ value: `Cel: ${COMPLETION_TARGET}%`, position: 'right', fill: CHART.ink, fontSize: 12, fontWeight: 700 }}
                />
                <Tooltip {...CHART_TOOLTIP} formatter={(value) => [percent(value), 'Ukończenie']} />
                <Area
                  type="linear"
                  dataKey="completionRate"
                  stroke="url(#training-stroke)"
                  strokeWidth={2.5}
                  fill="url(#training-fill)"
                  connectNulls={false}
                  isAnimationActive={false}
                  dot={ToneDot}
                  activeDot={ToneDot}
                  label={label}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          {/* `sr-only` na otoczce, nie na tabeli: tabela z `width: 1px` i tak rozpycha się do treści i wystaje poza ekran telefonu. */}
          <div className="sr-only">
            <table>
              <caption>Postęp szkoleń obowiązkowych, % ukończonych na koniec miesiąca, cel {COMPLETION_TARGET}%</caption>
              <tbody>
                {visible.map((point) => (
                  <tr key={point.month}>
                    <th scope="row">{formatMonthLabel(point.month)}</th>
                    <td>{percent(point.completionRate)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </TrainingFrame>
  );
}

/**
 * Oś Y wykresu phishingu: od 0 do co najmniej 40%, krok 10 pp (szczyt ≤ 50) albo 20 pp; szczyt zaokrąglony W GÓRĘ do wielokrotności
 * kroku, żeby ostatnia kreska była dokładnie na szczycie (np. 64% → 0-80 co 20, nie 0-70 z kreskami 0-60).
 */
export function phishingAxis(highest: number): { top: number; ticks: number[] } {
  const roughTop = Math.max(40, Math.ceil(highest / 10) * 10);
  const step = roughTop > 50 ? 20 : 10;
  const top = Math.min(100, Math.ceil(roughTop / step) * step);
  return { top, ticks: Array.from({ length: Math.floor(top / step) + 1 }, (_, index) => index * step) };
}

export function PhishingTrendChart({ points }: { points: DashboardSummary['phishingTrend'] }) {
  const visible = fromFirstData(points, (point) => point.clickRate !== null || point.reportRate !== null);
  const data = visible.map((point) => ({ ...point, label: formatMonthShort(point.month) }));
  const clickLabel = useMemo(() => pointLabel(visible.map((point) => point.clickRate), 'chip-below'), [points]); // eslint-disable-line react-hooks/exhaustive-deps
  const reportLabel = useMemo(() => pointLabel(visible.map((point) => point.reportRate), 'chip'), [points]); // eslint-disable-line react-hooks/exhaustive-deps
  const highest = Math.max(0, ...visible.flatMap((point) => [point.clickRate ?? 0, point.reportRate ?? 0]));
  const { top: phishingTop, ticks: phishingTicks } = phishingAxis(highest);
  // Makieta „new desig” Aktywność (D-314): kliknięcia bursztynowe, zgłoszenia fioletowe, kropki legendy w kolorach linii.
  const legend = data.length > 0 && (
    <ul className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[13px] text-muted" aria-label="Legenda">
      <li className="flex items-center gap-2">
        <span aria-hidden="true" className="inline-block h-2.5 w-2.5 rounded-full bg-warning" /> Kliknięcia w symulacji
      </li>
      <li className="flex items-center gap-2">
        <span aria-hidden="true" className="inline-block h-2.5 w-2.5 rounded-full bg-accent" /> Zgłoszenia symulacji
      </li>
    </ul>
  );
  return (
    <DashCard title="Phishing w czasie" titleId="phishing-trend" action={legend || undefined}>
      {data.length === 0 ? (
        <Empty text="Wykres pojawi się po kampanii, która dotrze do co najmniej 3 osób w danym miesiącu." />
      ) : (
        <>
          <div className="h-[300px] w-full" aria-hidden="true">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart accessibilityLayer={false} data={data} margin={{ top: 36, right: 28, bottom: 8, left: -14 }}>
                <CartesianGrid vertical={false} stroke={CHART.grid} />
                <XAxis dataKey="label" tick={CHART_TICK} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={8} padding={{ left: 24, right: 24 }} />
                <YAxis domain={[0, phishingTop]} ticks={phishingTicks} unit="%" tick={CHART_TICK} axisLine={false} tickLine={false} />
                <Tooltip
                  {...CHART_TOOLTIP}
                  formatter={(value, name) => [percent(value), name === 'clickRate' ? 'Kliknięcia w symulacji' : 'Zgłoszenia symulacji']}
                />
                <Line
                  type="monotone"
                  dataKey="clickRate"
                  stroke={CHART.warning}
                  strokeWidth={2.5}
                  dot={{ ...DOT, stroke: CHART.warning }}
                  activeDot={{ ...DOT, stroke: CHART.warning }}
                  label={clickLabel}
                  connectNulls={false}
                  isAnimationActive={false}
                />
                <Line
                  type="monotone"
                  dataKey="reportRate"
                  stroke={CHART.accent}
                  strokeWidth={2.5}
                  dot={{ ...DOT, stroke: CHART.accent }}
                  activeDot={{ ...DOT, stroke: CHART.accent }}
                  label={reportLabel}
                  connectNulls={false}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <div className="sr-only">
            <table>
              <caption>Phishing w czasie: kliknięcia i zgłoszenia, % dostarczonych symulacji</caption>
              <thead>
                <tr>
                  <th scope="col">Miesiąc</th>
                  <th scope="col">Kliknięcia</th>
                  <th scope="col">Zgłoszenia</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((point) => (
                  <tr key={point.month}>
                    <th scope="row">{formatMonthLabel(point.month)}</th>
                    <td>{percent(point.clickRate)}</td>
                    <td>{percent(point.reportRate)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </DashCard>
  );
}
