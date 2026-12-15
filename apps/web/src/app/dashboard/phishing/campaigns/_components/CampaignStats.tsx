import { ExternalLink, Flag, Send, ShieldAlert } from '@/components/icons';
import Pill from '@/components/ui/Pill';
import StatCard, { StatGrid } from '@/components/ui/StatCard';
import { plural } from '@/lib/plural';
import type { Campaign } from '@/lib/phishing-types';
import { nothingSent, percentOf, shownResult } from './campaign-results';

export interface CampaignTotals {
  running: number;
  /** Zakończone, z których wyszła choć jedna wiadomość („Nie wysłano” osobno - D-333). */
  completed: number;
  /** Sumy tylko z kampanii, których wynik lista pokazuje (próg minimalnej liczebności, migawka). */
  delivered: number;
  clicked: number;
  submitted: number;
  reported: number;
}

/**
 * Sumy do paska liczb nad listą (D-333) - z tych samych pól, które lista już dostaje, bez nowych zapytań. Wskaźniki liczone z sum (ważone
 * liczbą dostarczonych wiadomości), tylko z kampanii z pokazanym wynikiem: wynik ukryty progiem nie trafia do sumy, więc karty nie
 * zdradzają niczego, czego nie widać w wierszach.
 */
export function campaignTotals(campaigns: readonly Campaign[]): CampaignTotals {
  const totals: CampaignTotals = { running: 0, completed: 0, delivered: 0, clicked: 0, submitted: 0, reported: 0 };
  for (const campaign of campaigns) {
    if (campaign.status === 'RUNNING') totals.running += 1;
    if (campaign.status === 'COMPLETED' && !nothingSent(campaign)) totals.completed += 1;
    // Ten sam warunek co kolumny listy (campaign-results.ts) - ukryty wynik nie wchodzi do sumy.
    const result = shownResult(campaign);
    if (!result) continue;
    totals.delivered += result.delivered ?? 0;
    totals.clicked += result.clicked ?? 0;
    totals.submitted += result.submitted ?? 0;
    totals.reported += result.reported ?? 0;
  }
  return totals;
}

/** Procent z sum jako tekst (25%); null, gdy nie ma żadnego pokazanego wyniku. */
export function rate(part: number, delivered: number): string | null {
  const percent = percentOf(part, delivered);
  return percent === null ? null : `${percent}%`;
}

/**
 * Cztery liczby w pasku nad listą Kampanie (D-333; pasek zamiast kart D-343): liczba kampanii (trwające · zakończone), wskaźnik kliknięć, podanie danych
 * (czerwona pigułka z liczbą osób tylko > 0), wskaźnik zgłoszeń (zielona pigułka tylko > 0).
 */
export default function CampaignStats({ campaigns }: { campaigns: readonly Campaign[] }) {
  const totals = campaignTotals(campaigns);
  const noResults = totals.delivered === 0;
  const noResultsDetail = campaigns.length === 0 ? 'Wyniki pojawią się po pierwszej kampanii' : 'Brak wyników do policzenia';
  return (
    <StatGrid label="Podsumowanie kampanii">
      <StatCard
        label="Kampanie"
        icon={Send}
        value={campaigns.length}
        detail={`${totals.running} ${plural(totals.running, 'trwająca', 'trwające', 'trwających')} · ${totals.completed} ${plural(totals.completed, 'zakończona', 'zakończone', 'zakończonych')}`}
      />
      <StatCard
        label="Wskaźnik kliknięć"
        icon={ExternalLink}
        value={rate(totals.clicked, totals.delivered)}
        detail={noResults ? noResultsDetail : `${totals.clicked} z ${totals.delivered} ${plural(totals.delivered, 'dostarczonej', 'dostarczonych', 'dostarczonych')}`}
      />
      <StatCard
        label="Podanie danych"
        icon={ShieldAlert}
        value={rate(totals.submitted, totals.delivered)}
        // Suma z wielu kampanii - ta sama osoba może być w niej kilka razy, więc „podania”, nie „osoby”/„konta”.
        badge={totals.submitted > 0 && <Pill tone="danger">{`${totals.submitted} ${plural(totals.submitted, 'podanie', 'podania', 'podań')}`}</Pill>}
        detail={noResults ? noResultsDetail : totals.submitted > 0 ? 'Ryzyko przejęcia kont' : 'Nikt nie podał danych'}
      />
      <StatCard
        label="Wskaźnik zgłoszeń"
        icon={Flag}
        value={rate(totals.reported, totals.delivered)}
        badge={totals.reported > 0 && <Pill tone="ok">{`${totals.reported} ${plural(totals.reported, 'zgłoszenie', 'zgłoszenia', 'zgłoszeń')}`}</Pill>}
        detail={noResults ? noResultsDetail : 'Zgłoszone symulacje'}
      />
    </StatGrid>
  );
}
