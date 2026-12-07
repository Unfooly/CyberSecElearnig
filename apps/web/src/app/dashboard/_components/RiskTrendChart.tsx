'use client';

import AreaChart from '@/components/charts/AreaChart';
import { formatMonthLabel, formatMonthShort } from '@/lib/datetime';
import { RISK_TARGET, type MonthlyRiskPoint } from './risk-trend';

// Trend wskaźnika ryzyka - od pierwszego miesiąca z wynikiem, do 12 miesięcy (D-238, D-281; wygląd „fiolet” D-259): jedna seria (nazwa w tytule, bez legendy), przerywana linia celu (granica
// niskiego ryzyka) z podpisem, kropka przy ostatnim punkcie bez liczby (średnia miesięczna różni się od dużego bieżącego wyniku obok - liczba
// myliłaby). Tabela dla czytnika ekranu obok.
export default function RiskTrendChart({ points }: { points: MonthlyRiskPoint[] }) {
  const data = points.map((point) => ({ label: formatMonthShort(point.month), score: point.score }));
  return (
    <figure className="min-w-0">
      <figcaption className="mb-2 flex flex-wrap items-baseline justify-between gap-2 text-xs">
        <span className="font-semibold text-muted">Średnia miesięczna</span>
        <span className="flex items-center gap-1.5 text-muted">
          <span aria-hidden="true" className="inline-block w-4 border-t-2 border-dashed border-muted" />
          Cel: niskie ryzyko (poniżej {RISK_TARGET + 1})
        </span>
      </figcaption>
      <AreaChart
        data={data}
        index="label"
        category="score"
        categoryLabel="Wskaźnik ryzyka"
        tooltipFormatter={(value) => `${value} / 100`}
        domain={[0, 100]}
        ticks={[0, 50, 100]}
        // Linia na granicy poziomu niskiego (34): cel to wynik poniżej linii, podpis jak w legendzie nad wykresem.
        target={{ value: RISK_TARGET + 1, label: `cel: poniżej ${RISK_TARGET + 1}` }}
        markLast
        className="h-48 w-full sm:h-56"
      />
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
