import { PERIODS, formatPercent } from '@/lib/dashboard-format';
import { plural } from '@/lib/plural';
import type { DashboardSummary, SummaryPeriodDays } from '@/lib/dashboard-summary-types';
import type { TeamReports } from '@/lib/dashboard-insights-types';
import KpiTile from './KpiTile';
import { COMPLETION_VS_COMPLIANCE } from './compliance-copy';
import { COMPLETION_TARGET } from './trend-target';
import type { Tone } from './tone';

// Cztery liczby dashboardu (D-349, makieta „new desig” Przegląd; wcześniej sześć - D-342): w jednym rzędzie od xl, niżej 2/1 kolumny.
// Zgłaszalność symulacji i mediana czasu zgłoszenia są w opisie kafelka „Zgłoszenia zespołu”, a cel i zmiana zgłaszalności w jego dymku.
// Phishing tylko po progu (API zwraca null poniżej 3 dostarczonych wiadomości) - wtedy kreska, a próg w dymku „i”. Zmiany w punktach
// procentowych: ukończenie względem stanu sprzed N dni (`previous` = stan na początek okresu), kliknięcia i zgłaszalność względem
// poprzedniego okresu tej samej długości; `previous: null` = brak porównania (bez plakietki, D-305).

const pct = (value: number | null) => (value === null ? null : formatPercent(value));
const NO_PHISHING = 'Pojawi się po kampanii, która dotrze do co najmniej 3 osób.';
const SEP = ' · ';
const PP = new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 1, useGrouping: false });

/** Różnica w punktach procentowych zaokrąglona jak liczby na kafelku; null = brak porównania albo zmiana poniżej 0,05 pp. */
export function pointsChange(value: number | null, previous: number | null): number | null {
  if (value === null || previous === null) return null;
  const diff = Math.round((value - previous) * 10) / 10;
  return diff === 0 ? null : diff;
}

/** „wzrost o 1,4 punktu procentowego” (ułamek - dopełniacz l.p.), „o 2 punkty procentowe”, „o 5 punktów procentowych”. */
export function changeSentence(diff: number, reference = 'względem poprzedniego okresu'): string {
  const absolute = Math.abs(diff);
  const words = Number.isInteger(absolute)
    ? plural(absolute, 'punkt procentowy', 'punkty procentowe', 'punktów procentowych')
    : 'punktu procentowego';
  return `${diff > 0 ? 'wzrost' : 'spadek'} o ${PP.format(absolute)} ${words} ${reference}`;
}

/** „203” → „3 h 23 min”, „45” → „45 min”, „120” → „2 h”. */
export function formatMinutes(minutes: number): string {
  const total = Math.round(minutes);
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

/** Plakietka zmiany „↑ +4 pp vs 90 dni temu”: zielona, gdy zmiana jest dobra, czerwona, gdy zła; czytnik słyszy pełne zdanie. */
function changeChip(diff: number | null, goodWhen: 'up' | 'down', short: string, sentence: string): { tone: Tone; content: JSX.Element } | null {
  if (diff === null) return null;
  const up = diff > 0;
  return {
    tone: up === (goodWhen === 'up') ? 'good' : 'bad',
    content: (
      <>
        <span aria-hidden="true">{`${up ? '↑ +' : '↓ −'}${PP.format(Math.abs(diff))} pp ${short}`}</span>
        <span className="sr-only">{changeSentence(diff, sentence)}</span>
      </>
    ),
  };
}

const joinParts = (parts: (string | null)[]) => parts.filter((part) => part !== null).join(SEP) || null;

export default function KpiGrid({
  kpis,
  reports,
  days,
  layout = 'page',
}: {
  kpis: DashboardSummary['kpis'];
  /** Liczby zgłoszeń z /dashboard/insights; null = nie przyszły (kreska). */
  reports: Pick<TeamReports, 'total' | 'realThreats' | 'awaitingReview'> | null;
  /** Wybrany okres - do opisu porównania („vs poprz. 90 dni”). */
  days: SummaryPeriodDays;
  /** `preview` - podgląd w ramce na stronie głównej (D-258): bez menu bocznego i pomniejszony, więc cztery kolumny już od lg. */
  layout?: 'page' | 'preview';
}) {
  const { mandatoryCompletion, activeUsers, overdue, clickRate, reportRate, medianReportMinutes } = kpis;
  const period = PERIODS.find((item) => item.days === days)?.label ?? `${days} dni`;
  const reportChange = pointsChange(reportRate.value, reportRate.previous);
  const { count, people, oldestDays } = overdue.mandatory;
  const attention =
    reports === null
      ? []
      : [
          reports.awaitingReview > 0 && `${reports.awaitingReview} ${plural(reports.awaitingReview, 'oczekujące', 'oczekujące', 'oczekujących')}`,
          reports.realThreats > 0 && `${reports.realThreats} ${plural(reports.realThreats, 'zagrożenie', 'zagrożenia', 'zagrożeń')}`,
        ].filter((part): part is string => part !== false);

  return (
    <section
      aria-labelledby="kpi-heading"
      className={`grid grid-cols-1 gap-4 sm:grid-cols-2 ${layout === 'page' ? 'xl:grid-cols-4' : 'lg:grid-cols-4'}`}
    >
      <h2 id="kpi-heading" className="sr-only">
        Najważniejsze liczby
      </h2>
      <KpiTile
        label="Ukończenie szkoleń"
        value={pct(mandatoryCompletion.value)}
        chip={changeChip(pointsChange(mandatoryCompletion.value, mandatoryCompletion.previous), 'up', `vs ${period} temu`, `względem stanu sprzed ${days === 365 ? '12 miesięcy' : `${days} dni`}`)}
        detail={joinParts([activeUsers.value === null ? null : `${activeUsers.value}/${activeUsers.total} aktywnych`, `Cel: ${COMPLETION_TARGET}%`])}
        info={COMPLETION_VS_COMPLIANCE}
        emptyText="Pojawi się po przypisaniu szkoleń obowiązkowych."
      />
      {/* Osoby z zaległym szkoleniem OBOWIĄZKOWYM - ta sama liczba co rekomendacja „N osób ma zaległe szkolenie” (D-305). */}
      <KpiTile
        label="Zaległe szkolenia"
        value={overdue.value === null ? null : `${people} ${plural(people, 'osoba', 'osoby', 'osób')}`}
        chip={count > 0 && oldestDays !== null ? { tone: 'warn', content: `Najstarsze: ${oldestDays} ${plural(oldestDays, 'dzień', 'dni', 'dni')}` } : null}
        detail={count > 0 ? `${count} ${plural(count, 'zaległe przypisanie', 'zaległe przypisania', 'zaległych przypisań')}` : null}
        status={people > 0 ? { tone: 'warn', label: 'są zaległości' } : null}
        emptyText="Pojawi się po ustawieniu terminów szkoleń."
      />
      <KpiTile
        label="Kliknięcia w symulacji"
        value={pct(clickRate.value)}
        chip={changeChip(pointsChange(clickRate.value, clickRate.previous), 'down', `vs poprz. ${period}`, 'względem poprzedniego okresu')}
        detail={clickRate.submitRate === null ? null : `${pct(clickRate.submitRate)} wpisało poufne dane`}
        emptyText={NO_PHISHING}
      />
      <KpiTile
        label="Zgłoszenia zespołu"
        value={reports === null ? null : String(reports.total)}
        chip={attention.length > 0 ? { tone: 'warn', content: attention.join(SEP) } : null}
        detail={joinParts([
          `Zgłaszalność: ${pct(reportRate.value) ?? 'za mało danych'}`,
          medianReportMinutes.value === null ? null : `Mediana: ${formatMinutes(medianReportMinutes.value)}`,
        ])}
        info={
          <>
            Zgłaszalność to odsetek dostarczonych symulacji, które ktoś zgłosił (od 3 dostarczonych wiadomości, cel: {reportRate.target}%
            {reportChange === null ? '' : `, ${changeSentence(reportChange)}`}). Mediana to czas od dostarczenia symulacji do zgłoszenia (od 3
            zgłoszeń).
          </>
        }
        status={reports !== null && reports.awaitingReview > 0 ? { tone: 'warn', label: 'zgłoszenia czekają na ocenę' } : null}
        emptyText="Pojawi się po wczytaniu zgłoszeń. Odśwież stronę za chwilę."
      />
    </section>
  );
}
