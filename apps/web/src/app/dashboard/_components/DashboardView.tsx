import { plural } from '@/lib/plural';
import { periodLabel } from '@/lib/dashboard-format';
import type { RiskOverview } from '@/lib/dashboard-types';
import type { DepartmentWithDifficulty } from '@/lib/simulation-difficulty';
import type { DashboardSummary, SummaryPeriodDays } from '@/lib/dashboard-summary-types';
import type { DashboardInsights } from '@/lib/dashboard-insights-types';
import type { ReactionHistoryEntry, RiskGroupReactions } from '@/lib/risk-group-reactions';
import { DEFAULT_TIMEZONE } from '@/lib/datetime';
import RiskGroupsCard from './RiskGroupsCard';
import SimulationCalendarCard from './SimulationCalendarCard';
import TeamReportsCard from './TeamReportsCard';
import ComplianceCard from './ComplianceCard';
import DepartmentLeagueCard from './DepartmentLeagueCard';
import type { DashboardStanding } from '@/lib/dashboard-standing-types';
import PageHeader from '@/components/ui/PageHeader';
import KpiGrid from './KpiGrid';
import ModulesCard from './ModulesCard';
import PeriodSwitch from './PeriodSwitch';
import Recommendations from './Recommendations';
import ReportActions from './ReportActions';
import RiskCard from './RiskCard';
import DepartmentsRiskTable from './DepartmentsRiskTable';
import { RISK_ROW_GRID } from './dashboard-grid';
import { PhishingTrendChart, TrainingProgressChart } from './TrendCharts';
import UsersComplianceTable from './UsersComplianceTable';

// Widok dashboardu administratora (D-238, etap A2) bez pobierania danych - używa go /dashboard i podgląd /dev/dashboard-harness (zrzuty
// bez backendu). Kolejność wg makiety `dashboard-pelny` (D-299): KPI -> ryzyko i „co zrobić” -> postęp szkoleń i grupy ryzyka -> phishing i
// kalendarz -> działy i liga -> zgłoszenia i moduły -> zgodność i audyt -> status pracowników.
// `null` = dane nie przyszły (błąd API) - karta pokazuje komunikat, reszta strony działa.
export default function DashboardView({
  summary,
  risk,
  insights,
  standing,
  days,
  today,
  todayLabel,
  departmentOptions,
  difficultyPreview,
  reactionsPreview,
}: {
  summary: DashboardSummary | null;
  risk: RiskOverview | null;
  /** Karty etapu B1 (D-239): grupy ryzyka, kalendarz symulacji, zgłoszenia. */
  insights: DashboardInsights | null;
  /** Karty etapu B2 (D-240): zgodność i audyt, liga działów. */
  standing: DashboardStanding | null;
  days: SummaryPeriodDays;
  /** 'YYYY-MM-DD' (UTC) - dzień „dziś” dla trendu ryzyka. */
  today: string;
  todayLabel: string;
  departmentOptions: { id: string; name: string }[];
  /** Tylko /dev/dashboard-harness: okno „Ustaw trudność symulacji” z danymi podglądu (D-242). */
  difficultyPreview?: { departments: DepartmentWithDifficulty[]; open: boolean };
  /** Tylko /dev/dashboard-harness: okno „Reakcje automatyczne” z danymi podglądu (D-244). */
  reactionsPreview?: { data: RiskGroupReactions; history: ReactionHistoryEntry[]; open?: boolean };
}) {
  const timezone = insights?.timezone ?? DEFAULT_TIMEZONE;
  const delayMinutes = insights?.visibilityDelayMinutes ?? 0;
  // Okres na końcu - na wydruku nie widać przełącznika okresu.
  const subtitle = summary
    ? `Stan organizacji na dziś, ${todayLabel} · ${summary.people} ${plural(summary.people, 'osoba', 'osoby', 'osób')}, ${summary.departmentsCount} ${plural(summary.departmentsCount, 'dział', 'działy', 'działów')} · ${periodLabel(days)}`
    : `Stan organizacji na dziś, ${todayLabel} · ${periodLabel(days)}`;
  return (
    <>
      <PageHeader
        title="Dashboard"
        info={subtitle}
        actions={
          <>
            <PeriodSwitch value={days} />
            <ReportActions />
          </>
        }
      />
      {/* Na wydruku raportu dymka nie ma - stan i okres pod tytułem (raport bez kontekstu daty byłby nieczytelny). */}
      <p className="-mt-4 mb-4 hidden text-sm text-muted print:block">{subtitle}</p>

      {/* Kolejność i siatka wg makiety `dashboard-pelny` (D-299): sześć liczb, potem rzędy dwóch kart w proporcji 732:454 (1,6 : 1), zgodność i
          status pracowników na całą szerokość. Odstęp 26 px, bez pasów tła. */}
      {/* print-color-adjust (dziedziczone): przeglądarka domyślnie nie drukuje teł - bez tego paski, skala ryzyka, dzisiejszy dzień i
          statusy z białym tekstem znikają z raportu dla zarządu. */}
      <div className="flex flex-col gap-4 [-webkit-print-color-adjust:exact] [print-color-adjust:exact] sm:gap-[26px] print:gap-3">
        {summary ? (
          <KpiGrid kpis={summary.kpis} />
        ) : (
          <p role="alert" className="rounded-card bg-danger-soft p-4 text-sm text-danger-ink">
            Nie udało się wczytać liczb dashboardu. Spróbuj odświeżyć stronę za chwilę.
          </p>
        )}

        <div className={RISK_ROW_GRID}>
          {risk ? (
            <RiskCard risk={risk} today={today} />
          ) : (
            <p role="alert" className="rounded-card bg-surface p-5 text-sm text-muted">
              Nie udało się wczytać wskaźnika ryzyka. Odśwież stronę za chwilę.
            </p>
          )}
          <Recommendations items={summary ? summary.recommendations : null} />
        </div>

        <div className={RISK_ROW_GRID}>
          {summary ? (
            <TrainingProgressChart points={summary.trainingTrend} />
          ) : (
            <p className="rounded-card bg-surface p-5 text-sm text-muted">Nie udało się wczytać postępu szkoleń.</p>
          )}
          <RiskGroupsCard
            riskGroups={insights ? insights.riskGroups : null}
            delayMinutes={delayMinutes}
            autoReactions={insights?.riskGroupReactions ?? []}
            timezone={timezone}
            reactionsPreview={reactionsPreview}
          />
        </div>

        <div className={RISK_ROW_GRID}>
          {summary ? (
            <PhishingTrendChart points={summary.phishingTrend} />
          ) : (
            <p className="rounded-card bg-surface p-5 text-sm text-muted">Nie udało się wczytać wykresu phishingu.</p>
          )}
          <SimulationCalendarCard calendar={insights ? insights.calendar : null} timezone={timezone} delayMinutes={delayMinutes} />
        </div>

        <div className={RISK_ROW_GRID}>
          <DepartmentsRiskTable risk={risk} difficultyPreview={difficultyPreview} />
          <DepartmentLeagueCard league={standing ? standing.league : null} />
        </div>

        <div className={RISK_ROW_GRID}>
          <TeamReportsCard reports={insights ? insights.reports : null} days={days} timezone={timezone} delayMinutes={delayMinutes} />
          <ModulesCard modules={summary ? summary.modules : null} hardest={summary?.hardestQuestion ?? null} />
        </div>

        <ComplianceCard compliance={standing ? standing.compliance : null} />

        {/* tabIndex=-1: po kliknięciu „Zobacz zaległe” fokus trafia tutaj, więc kolejny Tab zaczyna od tabeli. */}
        <div id="status-pracownikow" tabIndex={-1} className="scroll-mt-24 focus:outline-none">
          <UsersComplianceTable departments={departmentOptions} />
        </div>
      </div>
    </>
  );
}
