import { LEVEL_SHORT } from '../dashboard/_components/risk-labels';
import { DEMO_RISK, DEMO_SUMMARY } from '@/lib/dashboard-demo-data';
import DashboardPreviewLazy from './DashboardPreviewLazy';

// Podgląd dashboardu na stronie głównej (makieta 00, D-258): PRAWDZIWE komponenty panelu (ryzyko, „Co zrobić najpierw”, KPI) na danych
// organizacji demo - gdy dashboard się zmieni (PR 3), podgląd zmieni się razem z nim. Ozdoba, nie interfejs: `inert` (bez fokusu i
// kliknięć), aria-hidden, przyciski rekomendacji bez linków (bez pobierania stron panelu z wyprzedzeniem); treść dla czytnika ekranu w
// podpisie. Treść ładowana leniwie (DashboardPreviewLazy), rama ma stałą wysokość; u dołu zanika w tło strony.
// React 18 nie zna `inert` - przekazujemy pusty napis (atrybut obecny). Przy React 19 (atrybut logiczny) zmienić na `inert`.
const INERT = { inert: '' } as Record<string, string>;

const percent = (value: number | null) => (value === null ? 'brak danych' : `${String(value).replace('.', ',')}%`);

/** Opis podglądu dla czytnika ekranu - z tych samych danych co obraz. */
export function previewDescription(): string {
  const { organization } = DEMO_RISK;
  const { kpis } = DEMO_SUMMARY;
  return (
    `Podgląd dashboardu na przykładowych danych: ryzyko ludzkie ${organization.score} na 100 (${organization.level ? LEVEL_SHORT[organization.level] : 'brak danych'}), ` +
    `lista „Co zrobić najpierw” i wskaźniki: ukończenie szkoleń obowiązkowych ${percent(kpis.mandatoryCompletion.value)}, ` +
    `aktywni użytkownicy ${kpis.activeUsers.value} z ${kpis.activeUsers.total}, kliknięcia w symulacji ${percent(kpis.clickRate.value)}, ` +
    `zgłaszalność ${percent(kpis.reportRate.value)}.`
  );
}

export default function DashboardPreview() {
  return (
    // Nazwa wprost przez aria-labelledby (nie wszystkie czytniki biorą ją z figcaption).
    <figure className="relative mx-auto w-full max-w-[1080px]" aria-labelledby="podglad-dashboardu">
      <figcaption id="podglad-dashboardu" className="sr-only">
        {previewDescription()}
      </figcaption>
      <div
        {...INERT}
        aria-hidden="true"
        data-testid="dashboard-preview"
        className="pointer-events-none relative h-[360px] select-none overflow-hidden rounded-[28px] border border-border bg-frame p-2.5 sm:h-[600px] sm:p-3.5"
      >
        <DashboardPreviewLazy />
        <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-b from-transparent to-paper" />
      </div>
    </figure>
  );
}
