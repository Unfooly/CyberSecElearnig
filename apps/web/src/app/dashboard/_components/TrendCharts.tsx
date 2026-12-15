'use client';

import { useMemo, type ReactNode } from 'react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { CHART, CHART_TICK, CHART_TOOLTIP } from '@/lib/chart-theme';
import { formatMonthLabel, formatMonthShort } from '@/lib/datetime';
import type { DashboardSummary } from '@/lib/dashboard-summary-types';
import DashCard from './DashCard';
import { formatPercent } from '@/lib/dashboard-format';
import { COMPLETION_TARGET } from './trend-target';

// Dwa wykresy miesięczne dashboardu wg makiety `dashboard-pelny` (D-299): oś X od pierwszego miesiąca z danymi (bez pustych miesięcy na
// początku - przegląd właściciela). Postęp szkoleń: linia prosta 2,5 px, puste kółka z wartością przy punktach (każdy do 6 punktów, dalej
// ostatni). Phishing (D-349): para słupków na miesiąc z wartością nad słupkiem i legendą w nagłówku. W obu: siatka przygaszona, podpowiedź pod kursorem i tabela dla czytnika ekranu. Brak danych - zdanie, kiedy wykres się pojawi.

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
/** Kropka punktu w kolorze marki (D-342: paleta fioletowa; wcześniej kolor oceny wartości). */
function AccentDot(props: { cx?: number; cy?: number; index?: number; payload?: { completionRate?: number | null } }) {
  // `value` w punkcie wykresu obszarowego to para [podstawa, wartość] - bierzemy liczbę z danych punktu.
  const { cx, cy, index } = props;
  const value = props.payload?.completionRate;
  if (cx === undefined || cy === undefined || typeof value !== 'number') return <g key={index} />;
  return <circle key={index} cx={cx} cy={cy} {...DOT} stroke={CHART.accent} />;
}
/** Do tylu punktów podpisujemy każdy (jak na makiecie); przy dłuższej serii tylko ostatni - inaczej podpisy nachodzą na siebie (telefon, 12 mies.). */
export const LABEL_ALL_MAX_POINTS = 6;

/** Podpis wartości przy punkcie: każdy przy krótkiej serii, przy długiej tylko ostatni punkt z wartością. */
export function pointLabel(values: (number | null)[]) {
  const last = values.map((value) => value !== null).lastIndexOf(true);
  const all = values.length <= LABEL_ALL_MAX_POINTS;
  function PointLabel(props: { x?: number | string; y?: number | string; value?: unknown; index?: number }) {
    const { x, y, value, index } = props;
    if (value === null || value === undefined || x === undefined || y === undefined) return <g />;
    if (!all && index !== last) return <g />;
    return (
      <text x={Number(x)} y={Number(y) - 12} textAnchor="middle" fill={CHART.ink} fontSize={12} fontWeight={700}>
        {percent(value)}
      </text>
    );
  }
  return PointLabel;
}

/** Najwęższy słupek z podpisem: „32,6%” (12 px) ma ok. 36 px, a słupki pary dzielą 4 px - podpisy węższych nachodziłyby na siebie. */
export const BAR_LABEL_MIN_WIDTH = 33;

/** Podpis nad słupkiem w kolorze serii (D-349); zbyt wąski słupek (telefon, wiele miesięcy) bez podpisu - wartość jest w podpowiedzi i tabeli. */
export function barLabel(color: string) {
  function BarLabel(props: { x?: number | string; y?: number | string; width?: number | string; value?: unknown }) {
    const { x, y, width, value } = props;
    if (typeof value !== 'number' || x === undefined || y === undefined || Number(width) < BAR_LABEL_MIN_WIDTH) return <g />;
    return (
      <text x={Number(x) + Number(width) / 2} y={Number(y) - 8} textAnchor="middle" fill={color} fontSize={12} fontWeight={700}>
        {percent(value)}
      </text>
    );
  }
  return BarLabel;
}
const CLICK_LABEL = barLabel(CHART.warningInk);
const REPORT_LABEL = barLabel(CHART.accentInk);

/** „Brak danych” nad osią w miesiącu bez wyniku (mniej niż 3 dostarczone wiadomości) - na telefonie pomijane, wartości są w tabeli. */
function NoDataLabel({ viewBox }: { viewBox?: { x?: number; y?: number; width?: number } }) {
  if (viewBox?.x === undefined || viewBox.y === undefined) return <g />;
  return (
    <text x={viewBox.x + (viewBox.width ?? 0) / 2} y={viewBox.y - 14} textAnchor="middle" fill={CHART.axis} fontSize={12} className="max-sm:hidden">
      Brak danych
    </text>
  );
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
                  {/* Paleta fioletowa (D-342, zastępuje kolory ocen z D-299): linia w kolorze marki, wypełnienie wygasające ku osi X. */}
                  <linearGradient id="training-fill" gradientUnits="userSpaceOnUse" x1="0" y1={PLOT_TOP} x2="0" y2={PLOT_BOTTOM}>
                    <stop offset="0%" stopColor={CHART.accent} stopOpacity={0.4} />
                    <stop offset="100%" stopColor={CHART.accent} stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke={CHART.grid} />
                <XAxis dataKey="label" tick={CHART_TICK} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={8} padding={{ left: 16, right: 16 }} />
                <YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} unit="%" tick={CHART_TICK} axisLine={false} tickLine={false} />
                <ReferenceLine
                  y={COMPLETION_TARGET}
                  stroke={CHART.axis}
                  strokeOpacity={0.6}
                  strokeDasharray="5 5"
                  label={{ value: `Cel: ${COMPLETION_TARGET}%`, position: 'right', fill: CHART.ink, fontSize: 12, fontWeight: 600 }}
                />
                <Tooltip {...CHART_TOOLTIP} formatter={(value) => [percent(value), 'Ukończenie']} />
                <Area
                  type="linear"
                  dataKey="completionRate"
                  stroke={CHART.accent}
                  strokeWidth={2.5}
                  fill="url(#training-fill)"
                  connectNulls={false}
                  isAnimationActive={false}
                  dot={AccentDot}
                  activeDot={AccentDot}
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
  const empty = data.length <= LABEL_ALL_MAX_POINTS ? data.filter((point) => point.clickRate === null && point.reportRate === null) : [];
  const highest = Math.max(0, ...visible.flatMap((point) => [point.clickRate ?? 0, point.reportRate ?? 0]));
  const { top: phishingTop, ticks: phishingTicks } = phishingAxis(highest);
  // Makieta „new desig” Aktywność (D-314): kliknięcia bursztynowe, zgłoszenia fioletowe, kropki legendy w kolorach słupków.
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
              {/* Słupki zamiast linii (D-349, makieta „new desig” Aktywność): miesiące bez symulacji przerywały linię na pojedyncze punkty. */}
              <BarChart accessibilityLayer={false} data={data} margin={{ top: 28, right: 12, bottom: 8, left: -14 }} barGap={4} barCategoryGap={data.length <= LABEL_ALL_MAX_POINTS ? '16%' : '8%'}>
                <CartesianGrid vertical={false} stroke={CHART.grid} />
                <XAxis dataKey="label" tick={CHART_TICK} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={8} />
                <YAxis domain={[0, phishingTop]} ticks={phishingTicks} unit="%" tick={CHART_TICK} axisLine={false} tickLine={false} />
                <Tooltip
                  {...CHART_TOOLTIP}
                  cursor={{ fill: 'rgb(var(--c-raised))' }}
                  formatter={(value, name) => [percent(value), name === 'clickRate' ? 'Kliknięcia w symulacji' : 'Zgłoszenia symulacji']}
                />
                <Bar dataKey="clickRate" fill={CHART.warning} radius={[5, 5, 0, 0]} maxBarSize={72} label={CLICK_LABEL} isAnimationActive={false} />
                <Bar dataKey="reportRate" fill={CHART.accent} radius={[5, 5, 0, 0]} maxBarSize={72} label={REPORT_LABEL} isAnimationActive={false} />
                {empty.map((point) => (
                  <ReferenceDot key={point.month} x={point.label} y={0} r={0} label={<NoDataLabel />} />
                ))}
              </BarChart>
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
