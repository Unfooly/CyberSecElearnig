import Link from 'next/link';
import { Send } from 'lucide-react';
import Card from '@/components/ui/Card';
import { FOCUS_RING } from '@/components/ui/Button';
import { formatDayTimeShort } from '@/lib/datetime';
import type { Campaign } from '@/lib/phishing-types';
import { CampaignStatusPill } from '../phishing/campaigns/_components/CampaignsList';

// „Ostatnie kampanie” w zakładce Symulacje (D-281): skrót listy kampanii z GET /phishing/campaigns (ta sama lista co strona
// Kampanie, już pod RLS organizacji, ostatnio utworzone - API sortuje po dacie utworzenia) - nazwa, status, start okna wysyłki i ile wiadomości wyszło. Bez kliknięć i zgłoszeń: wyniki z progiem
// prywatności i opóźnieniem widoczności są na stronie kampanii i w wykresie „Phishing w czasie” obok.

export const RECENT_CAMPAIGNS = 3;

export default function RecentCampaignsCard({ campaigns, timezone }: { campaigns: Campaign[] | null; timezone: string }) {
  const recent = (campaigns ?? []).slice(0, RECENT_CAMPAIGNS);
  return (
    <Card role="region" aria-labelledby="recent-campaigns-heading" className="flex min-w-0 flex-col gap-3 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <h2 id="recent-campaigns-heading" className="flex items-center gap-2 text-lg font-bold tracking-[-0.01em]">
          <Send size={20} className="text-accent" aria-hidden="true" /> Ostatnie kampanie
        </h2>
        <Link href="/dashboard/phishing/campaigns" className={`shrink-0 rounded text-sm font-semibold text-accent-ink hover:underline ${FOCUS_RING}`}>
          Wszystkie kampanie →
        </Link>
      </div>
      {campaigns === null ? (
        <p className="text-sm text-muted">Nie udało się wczytać kampanii. Odśwież stronę za chwilę.</p>
      ) : recent.length === 0 ? (
        // Bez drugiego „Zaplanuj” - przycisk jest w kalendarzu nad tą kartą.
        <p className="text-sm text-muted">Nie ma jeszcze żadnej kampanii.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border">
          {recent.map((campaign) => (
            <li key={campaign.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
              <span className="min-w-0 flex-1">
                <Link
                  href={`/dashboard/phishing/campaigns/${campaign.id}`}
                  className={`block break-words rounded text-sm font-semibold hover:underline ${FOCUS_RING}`}
                >
                  {campaign.name}
                </Link>
                <span className="block text-xs text-muted">
                  start {formatDayTimeShort(campaign.windowStart, timezone)}, wysłano {campaign.counts.sent} z {campaign.counts.total} wiadomości
                </span>
              </span>
              <CampaignStatusPill status={campaign.status} />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
