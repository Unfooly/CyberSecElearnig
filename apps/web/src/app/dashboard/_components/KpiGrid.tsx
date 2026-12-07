import { delta } from '@/lib/dashboard-format';
import { plural } from '@/lib/plural';
import type { DashboardSummary } from '@/lib/dashboard-summary-types';
import KpiTile from './KpiTile';

// Sześć kafelków KPI (D-238): na komputerze w jednym rzędzie, na tablecie 3×2, na telefonie 2×3. Każdy ze zmianą względem poprzedniego
// okresu i mini wykresem; phishing tylko po progu (API zwraca null poniżej 3 dostarczonych wiadomości) - wtedy zdanie zamiast liczby.

const pct = (value: number | null) => (value === null ? null : String(value).replace('.', ','));
const NO_PHISHING = 'Pojawi się po kampanii, która dotrze do co najmniej 3 osób.';

export default function KpiGrid({ kpis }: { kpis: DashboardSummary['kpis'] }) {
  const { mandatoryCompletion, activeUsers, overdue, clickRate, reportRate, medianReportMinutes } = kpis;
  return (
    <section aria-labelledby="kpi-heading" className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-6">
      <h2 id="kpi-heading" className="sr-only">
        Najważniejsze liczby
      </h2>
      <KpiTile
        label="Ukończenie szkoleń obowiązkowych"
        value={pct(mandatoryCompletion.value)}
        unit="%"
        delta={delta(mandatoryCompletion.value, mandatoryCompletion.previous, 'pp', 'up')}
        series={mandatoryCompletion.series}
        emptyText="Pojawi się po przypisaniu szkoleń obowiązkowych."
      />
      <KpiTile
        label="Aktywni użytkownicy"
        value={activeUsers.value === null ? null : String(activeUsers.value)}
        unit={`/${activeUsers.total}`}
        note="rozpoczęli albo ukończyli szkolenie"
        delta={delta(activeUsers.value, activeUsers.previous, 'count', 'up')}
        series={activeUsers.series}
        emptyText="Pojawi się, gdy ktoś rozpocznie pierwsze szkolenie."
      />
      <KpiTile
        label="Zaległe szkolenia"
        value={overdue.value === null ? null : String(overdue.value)}
        note={
          !overdue.value
            ? 'nic po terminie'
            : overdue.oldestDays !== null
              ? `najstarsze ${overdue.oldestDays} ${plural(overdue.oldestDays, 'dzień', 'dni', 'dni')} po terminie`
              : 'po terminie'
        }
        delta={delta(overdue.value, overdue.previous, 'count', 'down')}
        series={overdue.series}
        emptyText="Pojawi się po ustawieniu terminów szkoleń."
      />
      <KpiTile
        label="Kliknięcia w symulacji"
        value={pct(clickRate.value)}
        unit="%"
        note={clickRate.submitRate !== null ? `dane wpisało ${pct(clickRate.submitRate)}%` : undefined}
        delta={delta(clickRate.value, clickRate.previous, 'pp', 'down')}
        series={clickRate.series}
        tone="bad"
        emptyText={NO_PHISHING}
      />
      <KpiTile
        label="Zgłaszalność symulacji"
        value={pct(reportRate.value)}
        unit="%"
        note={`cel: ${reportRate.target}%`}
        delta={delta(reportRate.value, reportRate.previous, 'pp', 'up')}
        series={reportRate.series}
        tone="good"
        emptyText={NO_PHISHING}
      />
      <KpiTile
        label="Mediana czasu do zgłoszenia"
        value={medianReportMinutes.value === null ? null : String(medianReportMinutes.value)}
        unit="min"
        note="od dostarczenia maila"
        delta={delta(medianReportMinutes.value, medianReportMinutes.previous, 'min', 'down')}
        series={medianReportMinutes.series}
        emptyText="Pojawi się po co najmniej 3 zgłoszeniach symulacji w tym okresie."
      />
    </section>
  );
}
