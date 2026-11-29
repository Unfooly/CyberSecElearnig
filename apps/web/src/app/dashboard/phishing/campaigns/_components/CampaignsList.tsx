import Link from 'next/link';
import { Mail, Plus } from 'lucide-react';
import { ButtonLink } from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import EmptyState from '@/components/ui/EmptyState';
import Pill, { type PillTone } from '@/components/ui/Pill';
import { formatDateTime } from '@/lib/datetime';
import { CAMPAIGN_STATUS_LABELS, type Campaign, type CampaignStatus } from '@/lib/phishing-types';

// Osobny kolor dla każdego stanu (B-190 pkt d): zaplanowana i trwająca były tym samym fioletem.
export const STATUS_TONES: Record<CampaignStatus, PillTone> = {
  SCHEDULED: 'warn',
  RUNNING: 'acc',
  COMPLETED: 'ok',
  CANCELLED: 'off',
};

/** Trwająca kampania ma kropkę - stan „na żywo” widać bez czytania etykiety. */
export function CampaignStatusPill({ status }: { status: CampaignStatus }) {
  return (
    <Pill tone={STATUS_TONES[status]} dot={status === 'RUNNING'}>
      {CAMPAIGN_STATUS_LABELS[status]}
    </Pill>
  );
}

export default function CampaignsList({ campaigns }: { campaigns: Campaign[] }) {
  if (campaigns.length === 0) {
    return (
      <Card>
        <EmptyState
          icon={Mail}
          title="Nie masz jeszcze żadnej kampanii"
          description="Wyślij pierwszą symulację phishingu - kreator przeprowadzi Cię przez szablon, odbiorców i termin."
          action={
            <ButtonLink href="/dashboard/phishing/campaigns/new" icon={<Plus size={16} strokeWidth={2.4} aria-hidden="true" />}>
              Nowa kampania
            </ButtonLink>
          }
        />
      </Card>
    );
  }
  return (
    <Card>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-border text-xs uppercase tracking-wide text-muted">
              <th className="px-5 py-3">Kampania</th>
              <th className="px-5 py-3">Status</th>
              <th className="hidden px-5 py-3 md:table-cell">Okno wysyłki</th>
              <th className="hidden px-5 py-3 text-right md:table-cell">Odbiorcy</th>
              <th className="hidden px-5 py-3 text-right md:table-cell">Wysłano</th>
              <th className="hidden px-5 py-3 text-right md:table-cell">Niepewne</th>
            </tr>
          </thead>
          <tbody>
            {campaigns.map((campaign) => (
              <tr key={campaign.id} className="border-b border-border last:border-0">
                <td className="px-5 py-3">
                  <Link href={`/dashboard/phishing/campaigns/${campaign.id}`} className="font-semibold text-accent-ink hover:underline">
                    {campaign.name}
                  </Link>
                  <div className="text-xs text-muted">{campaign.templateName}</div>
                </td>
                <td className="px-5 py-3">
                  <CampaignStatusPill status={campaign.status} />
                </td>
                <td className="hidden px-5 py-3 text-muted md:table-cell">
                  {formatDateTime(campaign.windowStart)}
                  <br />
                  <span className="text-xs">do {formatDateTime(campaign.windowEnd)}</span>
                </td>
                <td className="hidden px-5 py-3 text-right md:table-cell">{campaign.counts.total}</td>
                <td className="hidden px-5 py-3 text-right md:table-cell">{campaign.counts.sent}</td>
                <td className="hidden px-5 py-3 text-right md:table-cell">{campaign.counts.uncertain}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
