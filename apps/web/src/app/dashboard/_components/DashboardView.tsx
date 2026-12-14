import type { ReactNode } from 'react';
import { Activity, LineChart, ShieldCheck } from '@/components/icons';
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
import Tabs from '@/components/ui/Tabs';
import AuditMaterialsCard from './AuditMaterialsCard';
import KpiGrid from './KpiGrid';
import ModulesCard from './ModulesCard';
import PeriodSwitch from './PeriodSwitch';
import Recommendations from './Recommendations';
import ReportActions from './ReportActions';
import { RiskProgressCard } from './RiskCard';
import DepartmentsRiskTable from './DepartmentsRiskTable';
import { PhishingTrendChart, TrainingProgressChart } from './TrendCharts';
import UsersComplianceTable from './UsersComplianceTable';

/** Zakładki dashboardu (D-314): adres `?tab=` (domyślnie przegląd - bez parametru). */
export type DashboardTab = 'przeglad' | 'aktywnosc' | 'zgodnosc';

export const TABS: { key: DashboardTab; label: string; icon: ReactNode; crumb: string; subtitle: string }[] = [
  {
    key: 'przeglad',
    label: 'Przegląd',
    icon: <LineChart size={16} strokeWidth={2} />,
    crumb: 'Przegląd',
    subtitle: 'Ogólny stan świadomości zagrożeń, ryzyko ludzkie i priorytety organizacji',
  },
  {
    key: 'aktywnosc',
    label: 'Aktywność i symulacje',
    icon: <Activity size={16} strokeWidth={2} />,
    crumb: 'Aktywność',
    subtitle: 'Analiza aktywności, zgłoszenia incydentów i kampanie symulowane',
  },
  {
    key: 'zgodnosc',
    label: 'Zgodność i audyt',
    icon: <ShieldCheck size={16} strokeWidth={2} />,
    crumb: 'Zgodność i audyt',
    // Nie „stan spełnienia wymagań” z makiety - Unfooly nie ocenia zgodności, tylko zbiera dowody szkoleń (compliance-copy.ts).
    subtitle: 'Dowody szkoleń wymaganych przez regulacje (NIS2, RODO, ISO 27001, DORA) i materiały do audytu',
  },
];

export function parseDashboardTab(value: string | string[] | undefined): DashboardTab {
  const raw = Array.isArray(value) ? value[0] : value;
  return TABS.some((tab) => tab.key === raw) ? (raw as DashboardTab) : 'przeglad';
}

/** Adres dashboardu z zakładką i okresem (przegląd bez `tab`, jak dotąd). */
export function dashboardHref(tab: DashboardTab, days: SummaryPeriodDays): string {
  return tab === 'przeglad' ? `/dashboard?days=${days}` : `/dashboard?tab=${tab}&days=${days}`;
}

const STACK = 'flex flex-col gap-6 print:gap-3';

// Siatka rzędów kart (D-342): 12 kolumn, karty w rzędzie równej wysokości; komórka to siatka, więc karta rozciąga się na jej wysokość.
// Rząd 7/5 od xl. Dolny rząd 6/3/3 dopiero od 2xl: przy xl i menu bocznym 228 px kolumna 3/12 ma ~230 px (za wąsko na grupy ryzyka
// z przyciskami); między md a 2xl działy na całą szerokość, grupy i liga obok siebie.
const ROW = 'grid items-stretch gap-6 xl:grid-cols-12';
const SPAN_7 = 'grid min-w-0 xl:col-span-7';
const SPAN_5 = 'grid min-w-0 xl:col-span-5';
const BOTTOM_ROW = 'grid items-stretch gap-6 md:grid-cols-2 2xl:grid-cols-12';
const SPAN_6_WIDE = 'grid min-w-0 md:col-span-2 2xl:col-span-6';
const SPAN_3 = 'grid min-w-0 2xl:col-span-3';

/**
 * Nieaktywny panel: niewidoczny i bez wysokości, ale ułożony na pełną szerokość. NIE `display:none` - wykresy recharts
 * (`ResponsiveContainer`) mierzyłyby wtedy szerokość 0 i na wydruku zostałyby puste (rozmiar po `beforeprint` przychodzi asynchronicznie,
 * po złożeniu strony do druku). `visibility:hidden` zdejmuje panel z drzewa dostępności i z kolejki Tab.
 */
export const INACTIVE_PANEL =
  'invisible absolute inset-x-0 top-0 h-0 overflow-hidden print:visible print:static print:h-auto print:overflow-visible';

/**
 * Panel zakładki: na ekranie widać tylko aktywny, na wydruku („Raport dla zarządu”) wszystkie po kolei - raport zostaje kompletny
 * (D-314). Tytuł panelu tylko na wydruku, żeby na papierze było widać, gdzie zaczyna się sekcja.
 */
function Panel({ id, label, active, children }: { id: DashboardTab; label: string; active: boolean; children: ReactNode }) {
  return (
    <section id={`panel-${id}`} data-tab-panel={id} className={`${STACK} ${active ? '' : INACTIVE_PANEL}`}>
      <h2 className="hidden text-lg font-bold print:block">{label}</h2>
      {children}
    </section>
  );
}

function LoadError({ children }: { children: ReactNode }) {
  return <p className="rounded-card border border-border bg-surface p-5 text-sm text-muted">{children}</p>;
}

// Widok dashboardu administratora (D-238; zakładki D-314 wg makiet „new desig”) bez pobierania danych - używa go /dashboard i podgląd
// /dev/dashboard-harness. Trzy zakładki zamiast jednej długiej strony:
//  - Przegląd: sześć liczb; „Ryzyko ludzkie & Postęp szkoleń” i „Co zrobić najpierw”; działy obok grup ryzyka i ligi działów,
//  - Aktywność i symulacje: phishing w czasie i kalendarz; zgłoszenia od zespołu i moduły,
//  - Zgodność i audyt: status wymogów regulacyjnych; status pracowników i materiały audytowe.
// W nagłówku przełącznik okresu, neutralny „Eksport CSV” i jedno fioletowe CTA (raport dla zarządu, w zgodności - pakiet dowodów).
// `null` = dane nie przyszły (błąd API) - karta pokazuje komunikat, reszta strony działa.
export default function DashboardView({
  summary,
  risk,
  insights,
  standing,
  days,
  tab = 'przeglad',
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
  tab?: DashboardTab;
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
  // Stan na dziś (data, osoby, działy, okres): na ekranie w dymku „i” przy tytule, na wydruku zamiast podtytułu zakładki - raport dla
  // zarządu musi mówić, z jakiego dnia i okresu są liczby.
  const stateLine = summary
    ? `Stan organizacji na dziś, ${todayLabel} · ${summary.people} ${plural(summary.people, 'osoba', 'osoby', 'osób')}, ${summary.departmentsCount} ${plural(summary.departmentsCount, 'dział', 'działy', 'działów')} · ${periodLabel(days)}`
    : `Stan organizacji na dziś, ${todayLabel} · ${periodLabel(days)}`;
  const tabParam = tab === 'przeglad' ? undefined : tab;
  const current = TABS.find((item) => item.key === tab) ?? TABS[0];
  const breadcrumbs =
    tab === 'przeglad'
      ? [{ label: 'Analityka' }, { label: 'Dashboard' }]
      : [{ label: 'Analityka' }, { label: 'Dashboard', href: dashboardHref('przeglad', days) }, { label: current.crumb }];

  return (
    <>
      <PageHeader
        title="Dashboard"
        large
        breadcrumbs={breadcrumbs}
        info={stateLine}
        subtitle={
          <>
            <span className="print:hidden">{current.subtitle}</span>
            <span className="hidden print:inline">{stateLine}</span>
          </>
        }
        actions={
          <>
            <PeriodSwitch value={days} tab={tabParam} />
            <ReportActions primary={tab === 'zgodnosc' ? 'evidence' : 'report'} days={days} />
          </>
        }
      />
      <div className="print:hidden">
        <Tabs label="Widok dashboardu" accentActive value={tab} items={TABS.map((item) => ({ ...item, href: dashboardHref(item.key, days) }))} />
      </div>

      {/* print-color-adjust (dziedziczone): przeglądarka domyślnie nie drukuje teł - bez tego paski, skala ryzyka, dzisiejszy dzień i
          statusy z białym tekstem znikają z raportu dla zarządu. */}
      <div className={`relative ${STACK} [-webkit-print-color-adjust:exact] [print-color-adjust:exact]`}>
        <Panel id="przeglad" label="Przegląd" active={tab === 'przeglad'}>
          {summary ? (
            <KpiGrid kpis={summary.kpis} reports={insights ? insights.reports : null} />
          ) : (
            <p role="alert" className="rounded-card bg-danger-soft p-4 text-sm text-danger-ink">
              Nie udało się wczytać liczb dashboardu. Spróbuj odświeżyć stronę za chwilę.
            </p>
          )}
          <div className={ROW}>
            <div className={SPAN_7}>
              <RiskProgressCard
                risk={risk}
                today={today}
                trainingChart={
                  summary ? (
                    <TrainingProgressChart points={summary.trainingTrend} embedded />
                  ) : (
                    <p className="text-sm text-muted">Nie udało się wczytać postępu szkoleń.</p>
                  )
                }
              />
            </div>
            <div className={SPAN_5}>
              <Recommendations
                items={summary ? summary.recommendations : null}
                overdueHref={`${dashboardHref('zgodnosc', days)}#status-pracownikow`}
              />
            </div>
          </div>
          <div className={BOTTOM_ROW}>
            <div className={SPAN_6_WIDE}>
              <DepartmentsRiskTable risk={risk} difficultyPreview={difficultyPreview} />
            </div>
            <div className={SPAN_3}>
              <RiskGroupsCard
                riskGroups={insights ? insights.riskGroups : null}
                delayMinutes={delayMinutes}
                autoReactions={insights?.riskGroupReactions ?? []}
                timezone={timezone}
                reactionsPreview={reactionsPreview}
              />
            </div>
            <div className={SPAN_3}>
              <DepartmentLeagueCard league={standing ? standing.league : null} />
            </div>
          </div>
        </Panel>

        <Panel id="aktywnosc" label="Aktywność i symulacje" active={tab === 'aktywnosc'}>
          <div className={ROW}>
            <div className={SPAN_7}>
              {summary ? <PhishingTrendChart points={summary.phishingTrend} /> : <LoadError>Nie udało się wczytać wykresu phishingu.</LoadError>}
            </div>
            <div className={SPAN_5}>
              <SimulationCalendarCard calendar={insights ? insights.calendar : null} timezone={timezone} delayMinutes={delayMinutes} />
            </div>
          </div>
          <div className={ROW}>
            <div className={SPAN_7}>
              <TeamReportsCard reports={insights ? insights.reports : null} days={days} timezone={timezone} delayMinutes={delayMinutes} />
            </div>
            <div className={SPAN_5}>
              <ModulesCard modules={summary ? summary.modules : null} hardest={summary?.hardestQuestion ?? null} />
            </div>
          </div>
        </Panel>

        <Panel id="zgodnosc" label="Zgodność i audyt" active={tab === 'zgodnosc'}>
          <ComplianceCard compliance={standing ? standing.compliance : null} />
          <div className={ROW}>
            {/* tabIndex=-1: „Zobacz zaległe” to zwykły link z kotwicą (pełne wczytanie strony, nie next/link), więc przeglądarka przewija
                tutaj i stąd zaczyna kolejny Tab. */}
            <div id="status-pracownikow" tabIndex={-1} className={`${SPAN_7} scroll-mt-24 focus:outline-none`}>
              <UsersComplianceTable departments={departmentOptions} />
            </div>
            <div className={SPAN_5}>
              <AuditMaterialsCard days={days} />
            </div>
          </div>
        </Panel>
      </div>
    </>
  );
}
