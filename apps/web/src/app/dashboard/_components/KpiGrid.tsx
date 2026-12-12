import { formatPercent } from '@/lib/dashboard-format';
import { plural } from '@/lib/plural';
import type { DashboardSummary } from '@/lib/dashboard-summary-types';
import type { TeamReports } from '@/lib/dashboard-insights-types';
import KpiTile from './KpiTile';
import { COMPLETION_VS_COMPLIANCE } from './compliance-copy';
import { scoreTone, type Tone } from './tone';
import { COMPLETION_TARGET } from './trend-target';

// Sześć liczb dashboardu (D-299; układ D-314 wg makiety „new desig” Przegląd): w jednym rzędzie od 1400 px, niżej 3/2/1 kolumny. Phishing
// tylko po progu (API zwraca null poniżej 3 dostarczonych wiadomości) - wtedy kreska, a próg w dymku „i”. „Aktywni użytkownicy” nie mają
// już osobnego kafelka (D-314) - liczba jest w opisie ukończenia; szósty kafelek to zgłoszenia zespołu z wybranego okresu.

const pct = (value: number | null) => (value === null ? null : formatPercent(value));
const NO_PHISHING = 'Pojawi się po kampanii, która dotrze do co najmniej 3 osób.';

/** Kolor zgłaszalności względem celu organizacji: od celu zieleń, od połowy celu pomarańcz, niżej czerwień. */
function reportTone(rate: number, target: number): Tone {
  if (rate >= target) return 'good';
  return rate >= target / 2 ? 'warn' : 'bad';
}

export default function KpiGrid({
  kpis,
  reports,
  layout = 'page',
}: {
  kpis: DashboardSummary['kpis'];
  /** Liczby zgłoszeń z /dashboard/insights; null = nie przyszły (kreska). */
  reports: Pick<TeamReports, 'total' | 'realThreats' | 'awaitingReview'> | null;
  /** `preview` - podgląd w ramce na stronie głównej (D-258): najwyżej 3 kolumny, bo ramka jest węższa niż okno. */
  layout?: 'page' | 'preview';
}) {
  const { mandatoryCompletion, activeUsers, overdue, clickRate, reportRate, medianReportMinutes } = kpis;
  const completionDetail = [
    activeUsers.value === null ? null : `${activeUsers.value}/${activeUsers.total} aktywnych`,
    `cel ${COMPLETION_TARGET}%`,
  ]
    .filter(Boolean)
    .join(' · ');
  const overdueDetail =
    overdue.mandatory.count > 0
      ? [
          `${overdue.mandatory.count} ${plural(overdue.mandatory.count, 'zaległe przypisanie', 'zaległe przypisania', 'zaległych przypisań')}`,
          overdue.mandatory.oldestDays === null
            ? null
            : `najstarsze ${overdue.mandatory.oldestDays} ${plural(overdue.mandatory.oldestDays, 'dzień', 'dni', 'dni')}`,
        ]
          .filter(Boolean)
          .join(' · ')
      : null;

  return (
    <section
      aria-labelledby="kpi-heading"
      className={`grid gap-4 sm:grid-cols-2 lg:grid-cols-3 ${layout === 'page' ? 'min-[1400px]:grid-cols-6' : ''}`}
    >
      <h2 id="kpi-heading" className="sr-only">
        Najważniejsze liczby
      </h2>
      <KpiTile
        label="Ukończenie szkoleń"
        value={pct(mandatoryCompletion.value)}
        detail={completionDetail}
        progress={mandatoryCompletion.value === null ? null : { value: mandatoryCompletion.value, tone: scoreTone(mandatoryCompletion.value) }}
        info={COMPLETION_VS_COMPLIANCE}
        emptyText="Pojawi się po przypisaniu szkoleń obowiązkowych."
      />
      {/* Osoby z zaległym szkoleniem OBOWIĄZKOWYM - ta sama liczba co rekomendacja „N osób ma zaległe szkolenie” (D-305); przypisania i
          najstarsza zaległość w opisie, każda liczba z jednostką. */}
      <KpiTile
        label="Zaległe szkolenia"
        value={overdue.value === null ? null : `${overdue.mandatory.people} ${plural(overdue.mandatory.people, 'osoba', 'osoby', 'osób')}`}
        detail={overdueDetail}
        status={overdue.mandatory.people > 0 ? { tone: 'warn', label: 'są zaległości' } : null}
        emptyText="Pojawi się po ustawieniu terminów szkoleń."
      />
      <KpiTile
        label="Kliknięcia w symulacji"
        value={pct(clickRate.value)}
        detail={clickRate.submitRate === null ? null : `${pct(clickRate.submitRate)} wpisało dane`}
        emptyText={NO_PHISHING}
      />
      <KpiTile
        label="Zgłaszalność symulacji"
        value={pct(reportRate.value)}
        detail={`cel ${reportRate.target}%`}
        progress={reportRate.value === null ? null : { value: reportRate.value, tone: reportTone(reportRate.value, reportRate.target) }}
        emptyText={NO_PHISHING}
      />
      <KpiTile
        label="Mediana czasu zgłoszenia"
        value={medianReportMinutes.value === null ? null : `${medianReportMinutes.value} min`}
        detail="od dostarczenia do zgłoszenia"
        emptyText="Pojawi się po co najmniej 3 zgłoszeniach symulacji w tym okresie."
      />
      <KpiTile
        label="Zgłoszenia zespołu"
        value={reports === null ? null : String(reports.total)}
        detail={
          reports === null
            ? null
            : `${reports.awaitingReview} czeka na ocenę · ${reports.realThreats} ${plural(reports.realThreats, 'prawdziwe zagrożenie', 'prawdziwe zagrożenia', 'prawdziwych zagrożeń')}`
        }
        status={reports !== null && reports.awaitingReview > 0 ? { tone: 'warn', label: 'zgłoszenia czekają na ocenę' } : null}
        emptyText="Pojawi się po wczytaniu zgłoszeń. Odśwież stronę za chwilę."
      />
    </section>
  );
}
