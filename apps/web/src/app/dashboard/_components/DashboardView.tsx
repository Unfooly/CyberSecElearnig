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
import DashboardBand from './DashboardBand';
import { RISK_ROW_GRID } from './dashboard-grid';
import { PhishingTrendChart, TrainingProgressChart } from './TrendCharts';
import UsersComplianceTable from './UsersComplianceTable';

// Widok dashboardu administratora (D-238, etap A2) bez pobierania danych - używa go /dashboard i podgląd /dev/dashboard-harness (zrzuty
// bez backendu). Kolejność jak na makiecie właściciela: ryzyko i „co zrobić” -> KPI -> grupy ryzyka i kalendarz symulacji (B1) -> wykresy ->
// działy -> zgłoszenia od zespołu (B1) i moduły -> zgodność i audyt oraz liga działów (B2) -> status pracowników.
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

      {/* Grupy kart w pasach sekcji (D-243): co druga grupa ma jaśniejszy ton na całą szerokość okna. */}
      <div>
        <DashboardBand>
          <div className={RISK_ROW_GRID}>
            {risk ? (
              <RiskCard risk={risk} days={days} today={today} />
            ) : (
              <p role="alert" className="rounded-card border border-border bg-surface p-5 text-sm text-muted">
                Nie udało się wczytać wskaźnika ryzyka. Odśwież stronę za chwilę.
              </p>
            )}
            <Recommendations items={summary ? summary.recommendations : null} />
          </div>
        </DashboardBand>

        <DashboardBand tone="alt">
          {summary ? (
            <KpiGrid kpis={summary.kpis} />
          ) : (
            <p role="alert" className="rounded-card border border-border bg-danger-soft p-4 text-sm text-danger-ink">
              Nie udało się wczytać liczb dashboardu. Spróbuj odświeżyć stronę za chwilę.
            </p>
          )}
        </DashboardBand>

        <DashboardBand>
          <div className="grid gap-4 sm:gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
            <RiskGroupsCard
              riskGroups={insights ? insights.riskGroups : null}
              delayMinutes={delayMinutes}
              autoReactions={insights?.riskGroupReactions ?? []}
              timezone={timezone}
              reactionsPreview={reactionsPreview}
            />
            <SimulationCalendarCard calendar={insights ? insights.calendar : null} timezone={timezone} delayMinutes={delayMinutes} />
          </div>
        </DashboardBand>

        {summary && (
          <DashboardBand tone="alt">
            <div className="grid gap-4 sm:gap-5 lg:grid-cols-2">
              <TrainingProgressChart points={summary.trainingTrend} />
              <PhishingTrendChart points={summary.phishingTrend} />
            </div>
          </DashboardBand>
        )}

        <DashboardBand>
          <DepartmentsRiskTable risk={risk} difficultyPreview={difficultyPreview} />
        </DashboardBand>

        <DashboardBand tone="alt">
          <div className="grid gap-4 sm:gap-5 lg:grid-cols-2">
            <TeamReportsCard reports={insights ? insights.reports : null} days={days} timezone={timezone} delayMinutes={delayMinutes} />
            <ModulesCard modules={summary ? summary.modules : null} hardest={summary?.hardestQuestion ?? null} />
          </div>
        </DashboardBand>

        <DashboardBand>
          <div className="grid gap-4 sm:gap-5 lg:grid-cols-2">
            <ComplianceCard compliance={standing ? standing.compliance : null} />
            <DepartmentLeagueCard league={standing ? standing.league : null} />
          </div>
        </DashboardBand>

        <DashboardBand tone="alt">
          {/* tabIndex=-1: po kliknięciu „Zobacz zaległe” fokus trafia tutaj, więc kolejny Tab zaczyna od tabeli. */}
          <div id="status-pracownikow" tabIndex={-1} className="scroll-mt-24 focus:outline-none">
            <UsersComplianceTable departments={departmentOptions} />
          </div>
        </DashboardBand>
      </div>
    </>
  );
}
