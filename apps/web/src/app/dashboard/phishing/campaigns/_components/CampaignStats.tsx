import { ExternalLink, Flag, Send, ShieldAlert } from '@/components/icons';
import Pill from '@/components/ui/Pill';
import StatCard, { StatGrid } from '@/components/ui/StatCard';
import { plural } from '@/lib/plural';
import type { Campaign } from '@/lib/phishing-types';
import { nothingSent, percentOf, shownResult } from './campaign-results';

export interface CampaignTotals {
  running: number;
  scheduled: number;
  cancelled: number;
  notSent: number;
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
  const totals: CampaignTotals = { running: 0, scheduled: 0, cancelled: 0, notSent: 0, completed: 0, delivered: 0, clicked: 0, submitted: 0, reported: 0 };
  for (const campaign of campaigns) {
    if (campaign.status === 'RUNNING') totals.running += 1;
    else if (campaign.status === 'SCHEDULED') totals.scheduled += 1;
    else if (campaign.status === 'CANCELLED') totals.cancelled += 1;
    else if (nothingSent(campaign)) totals.notSent += 1;
    else totals.completed += 1;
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

/** „1 trwająca · 4 zakończone” - stany, w których są kampanie (od czwartego razem jako „N innych”, żeby zmieściły się na karcie). */
export function statusBreakdown({ running, scheduled, completed, notSent, cancelled }: CampaignTotals): string {
  const parts: [number, string, string, string][] = [
    [running, 'trwająca', 'trwające', 'trwających'],
    [scheduled, 'zaplanowana', 'zaplanowane', 'zaplanowanych'],
    [completed, 'zakończona', 'zakończone', 'zakończonych'],
    [notSent, 'niewysłana', 'niewysłane', 'niewysłanych'],
    [cancelled, 'anulowana', 'anulowane', 'anulowanych'],
  ];
  const present = parts.filter(([count]) => count > 0);
  const others = present.slice(3).reduce((sum, [count]) => sum + count, 0);
  const shown = present.slice(0, 3);
  if (others > 0) shown.push([others, 'inna', 'inne', 'innych']);
  return shown.length > 0 ? shown.map(([count, ...forms]) => `${count} ${plural(count, ...forms)}`).join(' · ') : 'Brak kampanii';
}

/**
 * Cztery karty nad listą Kampanie (D-333, makieta D-353): liczba kampanii ze stanami, wskaźnik kliknięć (pomarańczowa pigułka), podanie
 * danych (czerwona) i wskaźnik zgłoszeń (zielona); pigułki tylko przy wartości > 0.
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
        detail={statusBreakdown(totals)}
      />
      <StatCard
        label="Wskaźnik kliknięć"
        icon={ExternalLink}
        value={rate(totals.clicked, totals.delivered)}
        badge={totals.clicked > 0 && <Pill tone="warn">{`${totals.clicked} ${plural(totals.clicked, 'kliknięcie', 'kliknięcia', 'kliknięć')}`}</Pill>}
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
