import Card from '@/components/ui/Card';
import type { RiskOverview } from '@/lib/dashboard-types';
import type { SummaryPeriodDays } from '@/lib/dashboard-summary-types';
import { delta, periodLabel } from '@/lib/dashboard-format';
import { DeltaBadge } from './KpiTile';
import RiskTrendChart from './RiskTrendChart';
import { monthlyRisk, scoreAtPeriodStart, type MonthlyRiskPoint } from './risk-trend';
import { countWithData, fromFirstData, MIN_CHART_POINTS } from './chart-range';

const hasScore = (point: MonthlyRiskPoint) => point.score !== null;

// „Trend ryzyka” w zakładce Działy i ludzie (D-280): pełny wykres z 12 miesięcy i zmiana wskaźnika od początku wybranego okresu - to, co
// dawniej było w karcie „Ryzyko ludzkie”. Przegląd ma tylko mały trend (makieta), ten wykres zostaje dla szczegółów.
export default function RiskTrendCard({ risk, days, today }: { risk: RiskOverview | null; days: SummaryPeriodDays; today: string }) {
  const score = risk?.organization.score ?? null;
  const history = risk?.history ?? [];
  // Oś od pierwszego miesiąca z wynikiem (D-281), nie sztywne 12 miesięcy.
  const months = fromFirstData(monthlyRisk(history, today), hasScore);
  const change = risk ? delta(score, scoreAtPeriodStart(history, today, days), 'count', 'down', 'od początku okresu') : null;

  return (
    <Card role="region" aria-labelledby="risk-trend-heading" className="flex min-w-0 flex-col gap-4 p-5 sm:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="risk-trend-heading" className="text-base font-extrabold">
          Trend ryzyka
        </h2>
        {score !== null && (
          <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
            <span>
              Teraz <strong className="font-bold text-ink [font-variant-numeric:tabular-nums]">{score}</strong> na 100.
            </span>
            {change ? (
              <>
                <DeltaBadge delta={change} pill /> <span>od początku okresu ({periodLabel(days)})</span>
              </>
            ) : (
              <span>Zmianę pokażemy, gdy zbierzemy wyniki z całego okresu.</span>
            )}
          </p>
        )}
      </div>
      {risk === null ? (
        <p role="alert" className="text-sm text-muted">
          Nie udało się wczytać wskaźnika ryzyka. Odśwież stronę za chwilę.
        </p>
      ) : score === null ? (
        <p className="text-sm text-muted">Wykres pojawi się, gdy będzie wskaźnik ryzyka (po przypisaniu szkoleń obowiązkowych albo pierwszej kampanii).</p>
      ) : countWithData(months, hasScore) < MIN_CHART_POINTS ? (
        // Jeden miesiąc z wynikiem: liczba jest już w nagłówku karty - samo zdanie zamiast wykresu z jednym punktem (D-281).
        <p className="text-sm text-muted" data-single-point>
          Wykres pojawi się, gdy wskaźnik będzie z co najmniej dwóch miesięcy.
        </p>
      ) : (
        <RiskTrendChart points={months} />
      )}
    </Card>
  );
}
