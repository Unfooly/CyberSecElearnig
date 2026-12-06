import { ShieldAlert } from 'lucide-react';
import Card from '@/components/ui/Card';
import Pill from '@/components/ui/Pill';
import { FOCUS_RING } from '@/components/ui/Button';
import type { RiskLevel, RiskOverview } from '@/lib/dashboard-types';
import type { SummaryPeriodDays } from '@/lib/dashboard-summary-types';
import { delta, periodLabel } from '@/lib/dashboard-format';
import { DeltaBadge } from './KpiTile';
import CategoryBar from '@/components/charts/CategoryBar';
import RiskTrendChart from './RiskTrendChart';
import RiskPeople from './RiskPeople';
import { LEVEL_LABEL, LEVEL_TONE } from './risk-labels';
import { monthlyRisk, scoreAtPeriodStart } from './risk-trend';

// Karta „Ryzyko ludzkie” (D-238, wzór D-228): wskaźnik 0-100 (wyżej = gorzej), poziom, zmiana od początku okresu, trend 12 miesięcy i trzy
// składowe. „Zgłaszanie” to 100 minus zgłaszalność - pokazujemy ją osobno, choć we wzorze wchodzi do składowej phishingu.
const levelOf = (score: number): RiskLevel => (score < 34 ? 'LOW' : score < 67 ? 'MEDIUM' : 'HIGH');
const BAR: Record<RiskLevel, string> = { LOW: 'bg-success', MEDIUM: 'bg-warning', HIGH: 'bg-danger' };

function Component({ label, value, emptyText }: { label: string; value: number | null; emptyText: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5 rounded-btn border border-border bg-raised px-3.5 py-3">
      <span className="text-xs font-semibold text-muted">{label}</span>
      {value === null ? (
        <span className="text-xs text-muted">{emptyText}</span>
      ) : (
        <>
          <span className="text-lg font-extrabold leading-none [font-variant-numeric:tabular-nums]">
            {value}
            <span className="text-xs font-semibold text-muted">/100</span>
          </span>
          <span className="h-1.5 w-full rounded-full bg-border" aria-hidden="true">
            <span className={`block h-1.5 rounded-full ${BAR[levelOf(value)]}`} style={{ width: `${Math.max(value, 3)}%` }} />
          </span>
        </>
      )}
    </div>
  );
}

export default function RiskCard({ risk, days, today }: { risk: RiskOverview; days: SummaryPeriodDays; today: string }) {
  const { organization } = risk;
  const history = risk.history ?? [];
  const change = delta(organization.score, scoreAtPeriodStart(history, today, days), 'count', 'down', 'od początku okresu');
  const reporting = organization.reportRate === undefined || organization.reportRate === null ? null : Math.round(100 - organization.reportRate);

  return (
    <Card role="region" aria-labelledby="risk-heading" className="flex flex-col gap-5 p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="risk-heading" className="flex items-center gap-2 text-lg font-bold tracking-[-0.01em]">
          <ShieldAlert size={20} className="text-accent" aria-hidden="true" /> Ryzyko ludzkie
          {organization.level && (
            <Pill tone={LEVEL_TONE[organization.level]} dot>
              {LEVEL_LABEL[organization.level]}
            </Pill>
          )}
        </h2>
        <details className="group text-sm text-muted [&[open]]:basis-full">
          <summary className={`cursor-pointer list-none rounded font-semibold text-accent-ink hover:underline ${FOCUS_RING}`}>Jak liczymy?</summary>
          <p className="mt-2 max-w-prose">
            0 to brak widocznego ryzyka, 100 najwyższe. Szkolenia: udział nieukończonych szkoleń obowiązkowych (zaległe liczą się półtora
            raza). Phishing: kliknięcia i wpisane dane z symulacji z ostatnich {risk.phishingWindowDays} dni, pomniejszone o zgłoszenia.
            Phishing waży 60%, szkolenia 40%. „Zgłaszanie” to 100 minus odsetek zgłoszonych symulacji - pokazujemy je osobno, a we wzorze
            jest częścią phishingu. Działy mniejsze niż {risk.minDepartmentSize} osób pokazujemy razem, żeby wynik nie wskazywał
            konkretnych ludzi.
          </p>
        </details>
      </div>

      {organization.score === null ? (
        <p className="rounded-btn border border-dashed border-border bg-raised p-4 text-sm text-muted">
          Za mało danych. Wskaźnik pojawi się po przypisaniu szkoleń obowiązkowych albo po pierwszej kampanii phishingowej.
        </p>
      ) : (
        <div className="flex flex-col gap-5">
          <div className="flex flex-wrap items-end gap-x-3 gap-y-2">
            <p className="text-[44px] font-extrabold leading-none tracking-[-0.03em] [font-variant-numeric:tabular-nums]">
              {organization.score}
              <span className="text-base font-semibold tracking-normal text-muted">/100</span>
            </p>
            <p className="flex flex-wrap items-center gap-1.5 pb-1 text-xs text-muted">
              {change ? (
                <>
                  <DeltaBadge delta={change} pill /> <span>od początku okresu ({periodLabel(days)})</span>
                </>
              ) : (
                <span>Zmianę pokażemy, gdy zbierzemy wyniki z całego okresu.</span>
              )}
            </p>
          </div>
          <RiskTrendChart points={monthlyRisk(history, today)} />
          {/* Skala poziomów jak w API (D-228): poniżej 34 niskie, 34-66 średnie, od 67 wysokie; znacznik na bieżącym wyniku. */}
          <CategoryBar
            segments={[
              { from: 0, className: 'bg-success', label: '0 niskie' },
              { from: 34, className: 'bg-warning', label: '34 średnie' },
              { from: 67, className: 'bg-danger', label: '67 wysokie' },
            ]}
            marker={organization.score}
          />
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Component label="Szkolenia" value={organization.trainingScore} emptyText="Pojawi się po przypisaniu szkoleń obowiązkowych." />
        <Component label="Phishing" value={organization.phishingScore} emptyText="Pojawi się po pierwszej kampanii (min. 3 odbiorców)." />
        <Component label="Zgłaszanie" value={reporting} emptyText="Pojawi się po pierwszej kampanii (min. 3 odbiorców)." />
      </div>
      <p className="-mt-2 text-xs text-muted">
        Phishing i zgłaszanie w tej karcie liczymy z symulacji z ostatnich {risk.phishingWindowDays} dni, niezależnie od wybranego okresu.
      </p>

      <RiskPeople />
    </Card>
  );
}
