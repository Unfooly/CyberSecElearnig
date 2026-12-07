import { plural } from '@/lib/plural';
import { periodLabel } from '@/lib/dashboard-format';
import { dashboardHref, type DashboardTab } from '@/lib/dashboard-tabs';
import type { RiskOverview } from '@/lib/dashboard-types';
import type { DepartmentWithDifficulty } from '@/lib/simulation-difficulty';
import type { DashboardSummary, SummaryPeriodDays } from '@/lib/dashboard-summary-types';
import { toReviewCount, type DashboardInsights } from '@/lib/dashboard-insights-types';
import type { ReactionHistoryEntry, RiskGroupReactions } from '@/lib/risk-group-reactions';
import { DEFAULT_TIMEZONE } from '@/lib/datetime';
import Card from '@/components/ui/Card';
import RiskGroupsCard from './RiskGroupsCard';
import SimulationCalendarCard from './SimulationCalendarCard';
import TeamReportsCard from './TeamReportsCard';
import ComplianceCard from './ComplianceCard';
import AchievementsCard from './AchievementsCard';
import RecentCampaignsCard from './RecentCampaignsCard';
import TrainingOverdueCard from './TrainingOverdueCard';
import type { Campaign } from '@/lib/phishing-types';
import type { DashboardStanding } from '@/lib/dashboard-standing-types';
import PageHeader from '@/components/ui/PageHeader';
import ModulesCard from './ModulesCard';
import PeriodSwitch from './PeriodSwitch';
import Recommendations from './Recommendations';
import ReportActions from './ReportActions';
import RiskPeople from './RiskPeople';
import DepartmentsRiskTable from './DepartmentsRiskTable';
import DashboardTabs from './DashboardTabs';
import { PhishingTrendChart, TrainingProgressChart } from './TrendCharts';
import UsersComplianceTable from './UsersComplianceTable';
import FocusOnHash from './FocusOnHash';
import RiskTrendCard from './RiskTrendCard';
import OverviewRiskCard from './overview/OverviewRiskCard';
import WaitingCard from './overview/WaitingCard';
import OverviewKpis from './overview/OverviewKpis';
import OverviewDepartments from './overview/OverviewDepartments';
import OverviewModules from './overview/OverviewModules';
import OverviewEvidence from './overview/OverviewEvidence';

// Widok dashboardu administratora bez pobierania danych - używa go /dashboard i podgląd /dev/dashboard-harness (zrzuty bez backendu).
// Przebudowa 2026-12-07 (makieta `dashboard-przeglad`): zakładki w adresie (`?widok=`), okres, CSV i raport wspólne dla wszystkich.
// Przegląd mieści się na jednym ekranie komputera; pozostałe zakładki to dotychczasowe karty bez zmian logiki (część 4: zaległości w
// Szkoleniach, skrót ostatnich kampanii w Symulacjach, punkty ligi w tabeli działów i liczniki osiągnięć zamiast osobnej karty ligi).
// `null` = dane nie przyszły (błąd API) - karta pokazuje komunikat, reszta strony działa.
export default function DashboardView({
  summary,
  risk,
  insights,
  standing,
  campaigns = null,
  days,
  tab,
  basePath = '/dashboard',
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
  /** Ostatnie kampanie (GET /phishing/campaigns) - pobierane tylko dla zakładki Symulacje. */
  campaigns?: Campaign[] | null;
  days: SummaryPeriodDays;
  tab: DashboardTab;
  /** Strona, do której prowadzą zakładki i okres (podgląd: /dev/dashboard-harness). */
  basePath?: string;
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
  const href = (target: DashboardTab, hash = '') => dashboardHref(target, days, basePath, hash);
  // Okres tylko na wydruku - na ekranie widać go w przełączniku.
  const subtitle = (
    <>
      {todayLabel}
      {summary &&
        `, ${summary.people} ${plural(summary.people, 'osoba', 'osoby', 'osób')}, ${summary.departmentsCount} ${plural(summary.departmentsCount, 'dział', 'działy', 'działów')}`}
      <span className="hidden print:inline">, {periodLabel(days)}</span>
    </>
  );

  return (
    <>
      <PageHeader
        title="Dashboard"
        subtitle={subtitle}
        compact
        actions={
          <>
            <PeriodSwitch value={days} basePath={basePath} tab={tab} />
            <ReportActions />
          </>
        }
      />
      <DashboardTabs active={tab} days={days} basePath={basePath} toReview={insights ? toReviewCount(insights.reports) : null} />

      {tab === 'przeglad' && (
        <div className="flex flex-col gap-3">
          {/* Kolejność w DOM (czytnik, Tab) = telefon: najpierw to, co do zrobienia, potem wynik. Na komputerze wizualnie
              ryzyko | co zrobić | czeka (makieta) - przez xl:order. */}
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1.05fr)_minmax(0,1.25fr)_minmax(0,0.9fr)] xl:items-start">
            <div className="min-w-0 xl:order-2">
              <Recommendations items={summary ? summary.recommendations : null} compact overdueHref={href('dzialy', '#status-pracownikow')} />
            </div>
            <div className="min-w-0 xl:order-3">
              <WaitingCard
                reports={insights ? insights.reports : null}
                management={standing ? standing.compliance.management : null}
                timezone={timezone}
                reportsHref={href('zgloszenia')}
              />
            </div>
            <div className="min-w-0 xl:order-1">
              <OverviewRiskCard risk={risk} today={today} />
            </div>
          </div>
          {summary ? (
            <OverviewKpis summary={summary} />
          ) : (
            <p role="alert" className="rounded-card border border-border bg-danger-soft p-4 text-sm text-danger-ink">
              Nie udało się wczytać liczb dashboardu. Spróbuj odświeżyć stronę za chwilę.
            </p>
          )}
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
            <OverviewDepartments risk={risk} league={standing ? standing.league : null} allHref={href('dzialy')} />
            <div className="flex min-w-0 flex-col gap-3">
              <OverviewModules modules={summary ? summary.modules : null} detailsHref={href('szkolenia')} />
              <OverviewEvidence compliance={standing ? standing.compliance : null} />
            </div>
          </div>
        </div>
      )}

      {tab === 'szkolenia' && (
        <div className="flex flex-col gap-4 sm:gap-5">
          <div className="grid gap-4 sm:gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] xl:items-start">
            {summary && <TrainingProgressChart points={summary.trainingTrend} />}
            <TrainingOverdueCard overdue={summary ? summary.kpis.overdue : null} listHref={href('dzialy', '#status-pracownikow')} />
          </div>
          <ModulesCard modules={summary ? summary.modules : null} hardest={summary?.hardestQuestion ?? null} />
        </div>
      )}

      {tab === 'symulacje' && (
        <div className="grid gap-4 sm:gap-5 lg:grid-cols-2 lg:items-start">
          <div className="flex min-w-0 flex-col gap-4 sm:gap-5">
            <SimulationCalendarCard calendar={insights ? insights.calendar : null} timezone={timezone} delayMinutes={delayMinutes} showAllLink={false} />
            <RecentCampaignsCard campaigns={campaigns} timezone={timezone} />
          </div>
          {summary && <PhishingTrendChart points={summary.phishingTrend} />}
        </div>
      )}

      {tab === 'dzialy' && (
        <div className="flex flex-col gap-4 sm:gap-5">
          <RiskTrendCard risk={risk} days={days} today={today} />
          <DepartmentsRiskTable risk={risk} league={standing ? standing.league : null} difficultyPreview={difficultyPreview} />
          <div className="grid gap-4 sm:gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:items-start">
            <RiskGroupsCard
              riskGroups={insights ? insights.riskGroups : null}
              delayMinutes={delayMinutes}
              autoReactions={insights?.riskGroupReactions ?? []}
              timezone={timezone}
              reactionsPreview={reactionsPreview}
            />
            <AchievementsCard league={standing ? standing.league : null} />
          </div>
          <Card className="p-5 sm:p-6">
            <RiskPeople standalone />
          </Card>
          {/* tabIndex=-1 + FocusOnHash: po „Zobacz zaległe” (adres z #status-pracownikow) fokus trafia tutaj, kolejny Tab zaczyna od tabeli. */}
          <div id="status-pracownikow" tabIndex={-1} className="scroll-mt-24 focus:outline-none">
            <FocusOnHash id="status-pracownikow" />
            <UsersComplianceTable departments={departmentOptions} />
          </div>
        </div>
      )}

      {tab === 'zgloszenia' && (
        <div className="max-w-3xl">
          <TeamReportsCard reports={insights ? insights.reports : null} days={days} timezone={timezone} delayMinutes={delayMinutes} />
        </div>
      )}

      {tab === 'dowody' && <ComplianceCard compliance={standing ? standing.compliance : null} />}
    </>
  );
}
