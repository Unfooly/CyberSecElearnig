import Link from 'next/link';
import { Mail, Plus } from 'lucide-react';
import { ButtonLink } from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import EmptyState from '@/components/ui/EmptyState';
import Pill, { type PillTone } from '@/components/ui/Pill';
import { Table, Td, Th, Tr } from '@/components/ui/Table';
import { formatDateTime, formatDateTimeCompact } from '@/lib/datetime';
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
  const next = nextCampaign(campaigns);
  const table = (
    <Card className="overflow-hidden p-0">
      <Table className="text-sm">
        <thead>
          <tr>
            {/* Układ makiety 07 (D-262): kampania, odbiorcy, wysyłka, liczniki, status na końcu. */}
            <Th>Kampania</Th>
            <Th className="hidden text-right md:table-cell">Odbiorcy</Th>
            <Th className="hidden md:table-cell">Okno wysyłki</Th>
            <Th className="hidden text-right md:table-cell">Wysłano</Th>
            <Th className="hidden text-right md:table-cell">Niepewne</Th>
            <Th>Status</Th>
          </tr>
        </thead>
        <tbody>
          {campaigns.map((campaign) => (
            <Tr key={campaign.id}>
              <Td>
                <Link href={`/dashboard/phishing/campaigns/${campaign.id}`} className="font-bold text-ink hover:text-accent-ink hover:underline">
                  {campaign.name}
                </Link>
                <div className="text-[13px] text-muted">{campaign.templateName}</div>
              </Td>
              <Td className="hidden text-right [font-variant-numeric:tabular-nums] md:table-cell">{campaign.counts.total}</Td>
              <Td className="hidden whitespace-nowrap text-muted md:table-cell">
                {formatDateTimeCompact(campaign.windowStart)}
                <br />
                <span className="text-xs">do {formatDateTimeCompact(campaign.windowEnd)}</span>
              </Td>
              <Td className="hidden text-right [font-variant-numeric:tabular-nums] md:table-cell">{campaign.counts.sent}</Td>
              <Td className="hidden text-right [font-variant-numeric:tabular-nums] md:table-cell">{campaign.counts.uncertain}</Td>
              <Td>
                <CampaignStatusPill status={campaign.status} />
              </Td>
            </Tr>
          ))}
        </tbody>
      </Table>
    </Card>
  );
  if (!next) return table;
  return (
    // Karta pierwsza w DOM (poniżej xl nad tabelą, fokus z klawiatury w tej samej kolejności co wygląd); od xl w prawej kolumnie.
    <div className="grid items-start gap-4 sm:gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
      <div className="xl:col-start-2 xl:row-start-1">
        <NextCampaignCard campaign={next} />
      </div>
      <div className="min-w-0 xl:col-start-1 xl:row-start-1">{table}</div>
    </div>
  );
}

/** Najbliższa kampania (makieta 07): trwająca, a bez niej - zaplanowana z najwcześniejszym startem okna wysyłki. */
export function nextCampaign(campaigns: readonly Campaign[]): Campaign | null {
  const running = campaigns.filter((campaign) => campaign.status === 'RUNNING');
  const pool = running.length > 0 ? running : campaigns.filter((campaign) => campaign.status === 'SCHEDULED');
  return [...pool].sort((a, b) => Date.parse(a.windowStart) - Date.parse(b.windowStart))[0] ?? null;
}

// Karta z prawej (makieta 07, D-262): nazwa, okno wysyłki, liczba odbiorców i „koperta” - nadawca i temat wiadomości z kampanii.
// Treść maila i trudność z makiety pominięte: lista kampanii ich nie podaje (B-207).
function NextCampaignCard({ campaign }: { campaign: Campaign }) {
  const sender = campaign.senderAddress ? `${campaign.senderName} <${campaign.senderAddress}>` : campaign.senderName;
  return (
    <Card className="p-5" data-testid="next-campaign">
      <p className="text-sm text-muted">{campaign.status === 'RUNNING' ? 'Trwająca kampania' : 'Najbliższa kampania'}</p>
      <h2 className="mt-1 text-[22px] font-extrabold leading-tight tracking-[-0.01em]">{campaign.name}</h2>
      <p className="mt-1 text-sm text-muted">
        {`${formatDateTime(campaign.windowStart)} do ${formatDateTime(campaign.windowEnd)}, odbiorcy: ${campaign.counts.total}`}
      </p>
      {/* Podgląd koperty na jasnym tle - jak wiadomość w skrzynce (makieta); kolory jasne wprost, niezależnie od motywu panelu. */}
      <div className="mt-4 rounded-btn bg-white px-4 py-3 text-[#1A1726]">
        <p className="break-all text-xs text-[#5B5670]">Od: {sender}</p>
        <p className="mt-1 font-bold">{campaign.subject}</p>
      </div>
      <ButtonLink href={`/dashboard/phishing/campaigns/${campaign.id}`} variant="secondary" className="mt-4 w-full">
        Szczegóły kampanii
      </ButtonLink>
    </Card>
  );
}
