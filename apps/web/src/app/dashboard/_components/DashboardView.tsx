import { plural } from '@/lib/plural';
import { periodLabel } from '@/lib/dashboard-format';
import type { RiskOverview } from '@/lib/dashboard-types';
import type { DashboardSummary, SummaryPeriodDays } from '@/lib/dashboard-summary-types';
import PageHeader from '@/components/ui/PageHeader';
import KpiGrid from './KpiGrid';
import ModulesCard from './ModulesCard';
import PeriodSwitch from './PeriodSwitch';
import Recommendations from './Recommendations';
import ReportActions from './ReportActions';
import RiskCard from './RiskCard';
import DepartmentsRiskTable from './DepartmentsRiskTable';
import { PhishingTrendChart, TrainingProgressChart } from './TrendCharts';
import UsersComplianceTable from './UsersComplianceTable';

// Widok dashboardu administratora (D-238, etap A2) bez pobierania danych - używa go /dashboard i podgląd /dev/dashboard-harness (zrzuty
// bez backendu). Kolejność jak na makiecie właściciela: ryzyko i „co zrobić” -> KPI -> wykresy -> działy -> moduły -> status pracowników.
// `null` = dane nie przyszły (błąd API) - karta pokazuje komunikat, reszta strony działa.
export default function DashboardView({
  summary,
  risk,
  days,
  today,
  todayLabel,
  departmentOptions,
}: {
  summary: DashboardSummary | null;
  risk: RiskOverview | null;
  days: SummaryPeriodDays;
  /** 'YYYY-MM-DD' (UTC) - dzień „dziś” dla trendu ryzyka. */
  today: string;
  todayLabel: string;
  departmentOptions: { id: string; name: string }[];
}) {
  // Okres na końcu - na wydruku nie widać przełącznika okresu.
  const subtitle = summary
    ? `Stan organizacji na dziś, ${todayLabel} · ${summary.people} ${plural(summary.people, 'osoba', 'osoby', 'osób')}, ${summary.departmentsCount} ${plural(summary.departmentsCount, 'dział', 'działy', 'działów')} · ${periodLabel(days)}`
    : `Stan organizacji na dziś, ${todayLabel} · ${periodLabel(days)}`;
  return (
    <>
      <PageHeader
        title="Dashboard"
        subtitle={subtitle}
        actions={
          <>
            <PeriodSwitch value={days} />
            <ReportActions />
          </>
        }
      />

      <div className="flex flex-col gap-4 sm:gap-5">
        <div className="grid gap-4 sm:gap-5 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
          {risk ? (
            <RiskCard risk={risk} days={days} today={today} />
          ) : (
            <p role="alert" className="rounded-card border border-border bg-surface p-5 text-sm text-muted">
              Nie udało się wczytać wskaźnika ryzyka. Odśwież stronę za chwilę.
            </p>
          )}
          <Recommendations items={summary ? summary.recommendations : null} />
        </div>

        {summary ? (
          <KpiGrid kpis={summary.kpis} />
        ) : (
          <p role="alert" className="rounded-card border border-border bg-danger-soft p-4 text-sm text-danger-ink">
            Nie udało się wczytać liczb dashboardu. Spróbuj odświeżyć stronę za chwilę.
          </p>
        )}

        {summary && (
          <div className="grid gap-4 sm:gap-5 lg:grid-cols-2">
            <TrainingProgressChart points={summary.trainingTrend} />
            <PhishingTrendChart points={summary.phishingTrend} />
          </div>
        )}

        <DepartmentsRiskTable risk={risk} />

        <ModulesCard modules={summary ? summary.modules : null} hardest={summary?.hardestQuestion ?? null} />

        {/* tabIndex=-1: po kliknięciu „Zobacz zaległe” fokus trafia tutaj, więc kolejny Tab zaczyna od tabeli. */}
        <div id="status-pracownikow" tabIndex={-1} className="scroll-mt-24 focus:outline-none">
          <UsersComplianceTable departments={departmentOptions} />
        </div>
      </div>
    </>
  );
}
