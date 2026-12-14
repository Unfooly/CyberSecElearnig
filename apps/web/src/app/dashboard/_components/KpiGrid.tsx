import type { ReactNode } from 'react';
import { formatPercent } from '@/lib/dashboard-format';
import { plural } from '@/lib/plural';
import type { DashboardSummary } from '@/lib/dashboard-summary-types';
import type { TeamReports } from '@/lib/dashboard-insights-types';
import KpiTile from './KpiTile';
import { COMPLETION_VS_COMPLIANCE } from './compliance-copy';
import { COMPLETION_TARGET } from './trend-target';

// Sześć liczb dashboardu (D-299; układ D-314, siatka D-342): w jednym rzędzie od 2xl (1536 px; przy xl i menu bocznym
// 228 px kafelek miałby ~110 px wnętrza - „24 osoby” w 30 px by się nie zmieściło), niżej 3/2/1 kolumny. Phishing
// tylko po progu (API zwraca null poniżej 3 dostarczonych wiadomości) - wtedy kreska, a próg w dymku „i”. „Aktywni użytkownicy” nie mają
// osobnego kafelka (D-314) - liczba jest w opisie ukończenia; szósty kafelek to zgłoszenia zespołu z wybranego okresu. Kliknięcia
// i zgłaszalność pokazują zmianę względem poprzedniego okresu tej samej długości (`previous`), w punktach procentowych; `previous: null`
// = brak porównania (bez dopisku, D-305).

const pct = (value: number | null) => (value === null ? null : formatPercent(value));
const NO_PHISHING = 'Pojawi się po kampanii, która dotrze do co najmniej 3 osób.';
const SEP = ' • ';
const PP = new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 1, useGrouping: false });

/** Różnica w punktach procentowych zaokrąglona jak liczby na kafelku; null = brak porównania albo zmiana poniżej 0,05 pp. */
export function pointsChange(value: number | null, previous: number | null): number | null {
  if (value === null || previous === null) return null;
  const diff = Math.round((value - previous) * 10) / 10;
  return diff === 0 ? null : diff;
}

/** Zdanie dla czytnika: „wzrost o 1,4 punktu procentowego” (ułamek - dopełniacz l.p.), „o 2 punkty procentowe”, „o 5 punktów procentowych”. */
export function changeSentence(diff: number): string {
  const absolute = Math.abs(diff);
  const words = Number.isInteger(absolute)
    ? plural(absolute, 'punkt procentowy', 'punkty procentowe', 'punktów procentowych')
    : 'punktu procentowego';
  return `${diff > 0 ? 'wzrost' : 'spadek'} o ${PP.format(absolute)} ${words} względem poprzedniego okresu`;
}

/** „+1,4 pp vs poprz.” - kliknięcia: neutralny tekst (makieta), czytnik słyszy pełne zdanie. */
function ChangeText({ diff }: { diff: number }) {
  const abs = PP.format(Math.abs(diff));
  return (
    <>
      <span aria-hidden="true">{`${diff > 0 ? '+' : '−'}${abs} pp vs poprz.`}</span>
      <span className="sr-only">{changeSentence(diff)}</span>
    </>
  );
}

/** „▲ 4,2 pp” - zgłaszalność: wzrost jest dobry (zieleń), spadek zły (czerwień). */
function TrendText({ diff }: { diff: number }) {
  const abs = PP.format(Math.abs(diff));
  return (
    <span className={`font-semibold ${diff > 0 ? 'text-success-ink' : 'text-danger-ink'}`}>
      <span aria-hidden="true">{`${diff > 0 ? '▲' : '▼'} ${abs} pp`}</span>
      <span className="sr-only">{changeSentence(diff)}</span>
    </span>
  );
}

/** Części opisu rozdzielone „ • ” (puste pomijane). */
function joinParts(parts: ReactNode[]): ReactNode {
  const present = parts.filter((part) => part !== null && part !== undefined && part !== false && part !== '');
  return present.length === 0
    ? null
    : present.map((part, index) => (
        <span key={index}>
          {index > 0 && SEP}
          {part}
        </span>
      ));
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
  const clickChange = pointsChange(clickRate.value, clickRate.previous);
  const reportChange = pointsChange(reportRate.value, reportRate.previous);
  const overdueDetail =
    overdue.mandatory.count > 0
      ? joinParts([
          `${overdue.mandatory.count} ${plural(overdue.mandatory.count, 'zaległe przypisanie', 'zaległe przypisania', 'zaległych przypisań')}`,
          overdue.mandatory.oldestDays === null
            ? null
            : `najstarsze ${overdue.mandatory.oldestDays} ${plural(overdue.mandatory.oldestDays, 'dzień', 'dni', 'dni')}`,
        ])
      : null;

  return (
    <section
      aria-labelledby="kpi-heading"
      className={`grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 ${layout === 'page' ? '2xl:grid-cols-6' : ''}`}
    >
      <h2 id="kpi-heading" className="sr-only">
        Najważniejsze liczby
      </h2>
      <KpiTile
        label="Ukończenie szkoleń"
        value={pct(mandatoryCompletion.value)}
        detail={joinParts([
          activeUsers.value === null ? null : `${activeUsers.value}/${activeUsers.total} aktywnych`,
          `Cel: ${COMPLETION_TARGET}%`,
        ])}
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
        detail={joinParts([
          clickRate.submitRate === null ? null : `${pct(clickRate.submitRate)} wpisało dane`,
          clickChange === null ? null : <ChangeText diff={clickChange} />,
        ])}
        emptyText={NO_PHISHING}
      />
      <KpiTile
        label="Zgłaszalność symulacji"
        value={pct(reportRate.value)}
        detail={joinParts([`Cel: ${reportRate.target}%`, reportChange === null ? null : <TrendText diff={reportChange} />])}
        emptyText={NO_PHISHING}
      />
      <KpiTile
        label="Mediana czasu zgłoszenia"
        value={medianReportMinutes.value === null ? null : `${medianReportMinutes.value} min`}
        detail="Od dostarczenia do zgłoszenia"
        emptyText="Pojawi się po co najmniej 3 zgłoszeniach symulacji w tym okresie."
      />
      <KpiTile
        label="Zgłoszenia zespołu"
        value={reports === null ? null : String(reports.total)}
        detail={
          reports === null
            ? null
            : joinParts([
                `${reports.awaitingReview} czeka na ocenę`,
                `${reports.realThreats} ${plural(reports.realThreats, 'prawdziwe zagrożenie', 'prawdziwe zagrożenia', 'prawdziwych zagrożeń')}`,
              ])
        }
        status={reports !== null && reports.awaitingReview > 0 ? { tone: 'warn', label: 'zgłoszenia czekają na ocenę' } : null}
        emptyText="Pojawi się po wczytaniu zgłoszeń. Odśwież stronę za chwilę."
      />
    </section>
  );
}
