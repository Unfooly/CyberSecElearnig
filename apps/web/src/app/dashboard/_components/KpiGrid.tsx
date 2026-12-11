import { CircleCheck, Clock, Flag, Send, Timer, Users } from 'lucide-react';
import { formatPercent } from '@/lib/dashboard-format';
import { plural } from '@/lib/plural';
import type { DashboardSummary } from '@/lib/dashboard-summary-types';
import KpiTile from './KpiTile';
import { COMPLETION_VS_COMPLIANCE } from './compliance-copy';

// Sześć liczb dashboardu wg makiety `dashboard-pelny` (D-299): 3 kolumny na komputerze, 2 na tablecie, 1 na telefonie. Phishing tylko po
// progu (API zwraca null poniżej 3 dostarczonych wiadomości) - wtedy kreska, a próg w dymku „i”.

const pct = (value: number | null) => (value === null ? null : formatPercent(value));
const NO_PHISHING = 'Pojawi się po kampanii, która dotrze do co najmniej 3 osób.';

export default function KpiGrid({ kpis }: { kpis: DashboardSummary['kpis'] }) {
  const { mandatoryCompletion, activeUsers, overdue, clickRate, reportRate, medianReportMinutes } = kpis;
  return (
    <section aria-labelledby="kpi-heading" className="grid gap-4 sm:grid-cols-2 sm:gap-[26px] lg:grid-cols-3">
      <h2 id="kpi-heading" className="sr-only">
        Najważniejsze liczby
      </h2>
      <KpiTile
        icon={CircleCheck}
        label="Ukończenie szkoleń"
        value={pct(mandatoryCompletion.value)}
        info={COMPLETION_VS_COMPLIANCE}
        emptyText="Pojawi się po przypisaniu szkoleń obowiązkowych."
      />
      <KpiTile
        icon={Users}
        dark
        label="Aktywni użytkownicy"
        value={activeUsers.value === null ? null : `${activeUsers.value}/${activeUsers.total}`}
        emptyText="Pojawi się, gdy ktoś rozpocznie pierwsze szkolenie."
      />
      {/* Osoby z zaległym szkoleniem OBOWIĄZKOWYM - ta sama liczba co rekomendacja „N osób ma zaległe szkolenie” (D-305: wcześniej
          kafelek liczył wszystkie przypisania, 45 obok 24 osób); przypisania jako wartość dodatkowa, każda liczba z jednostką. */}
      <KpiTile
        icon={Clock}
        label="Zaległe szkolenia"
        value={overdue.value === null ? null : `${overdue.mandatory.people} ${plural(overdue.mandatory.people, 'osoba', 'osoby', 'osób')}`}
        detail={
          overdue.mandatory.count > 0
            ? `${overdue.mandatory.count} ${plural(overdue.mandatory.count, 'zaległe przypisanie', 'zaległe przypisania', 'zaległych przypisań')}`
            : null
        }
        side={
          overdue.mandatory.count > 0 && overdue.mandatory.oldestDays !== null
            ? { value: `${overdue.mandatory.oldestDays} ${plural(overdue.mandatory.oldestDays, 'dzień', 'dni', 'dni')}`, label: 'najstarsze' }
            : null
        }
        emptyText="Pojawi się po ustawieniu terminów szkoleń."
      />
      <KpiTile
        icon={Send}
        dark
        label="Kliknięcia w symulacji"
        value={pct(clickRate.value)}
        side={clickRate.submitRate !== null ? { value: pct(clickRate.submitRate)!, label: 'wpisało dane' } : null}
        emptyText={NO_PHISHING}
      />
      <KpiTile
        icon={Flag}
        label="Zgłaszalność symulacji"
        value={pct(reportRate.value)}
        side={{ value: `${reportRate.target}%`, label: 'cel' }}
        emptyText={NO_PHISHING}
      />
      <KpiTile
        icon={Timer}
        dark
        label="Mediana czasu zgłoszenia"
        value={medianReportMinutes.value === null ? null : `${medianReportMinutes.value} min`}
        emptyText="Pojawi się po co najmniej 3 zgłoszeniach symulacji w tym okresie."
      />
    </section>
  );
}
