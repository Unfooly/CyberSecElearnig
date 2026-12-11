'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useMemo } from 'react';
import { CircleCheck, Clock, Mail, Plus, Send } from 'lucide-react';
import Button, { ButtonLink, FOCUS_RING } from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import EmptyState from '@/components/ui/EmptyState';
import { FilterChips, FilterTile, ListFooter, type FilterChip } from '@/components/ui/ListControls';
import Pill, { type PillTone } from '@/components/ui/Pill';
import { formatDateRange, formatDateTime } from '@/lib/datetime';
import { CAMPAIGN_STATUS_LABELS, type Campaign, type CampaignListResult, type CampaignStatus } from '@/lib/phishing-types';
import { untrustedText } from '@/lib/untrusted-text';
import { FILTER_STATUSES, PAGE_SIZES, campaignsSearch, parseCampaignsState, type CampaignsState, type FilterStatus, type PageSize } from './campaigns-url';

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

// Kafelki-filtry (makieta kampanie-lista, D-293): ikona na miękkim tle w kolorze stanu, jak w skrzynce zgłoszeń.
const TILES: Record<FilterStatus, { icon: typeof Send; box: string; label: string }> = {
  RUNNING: { icon: Send, box: 'bg-accent-soft text-accent', label: 'Trwające' },
  SCHEDULED: { icon: Clock, box: 'bg-warning-soft text-warning', label: 'Zaplanowane' },
  COMPLETED: { icon: CircleCheck, box: 'bg-success-soft text-success', label: 'Zakończone' },
};

/** Próg minimalnej liczebności wyników (API podaje go w `results.minGroupSize`; ta wartość tylko na wypadek braku pola). */
const FALLBACK_MIN_GROUP = 3;
/** Limit listy w API (`MAX_LISTED_CAMPAIGNS` w phishing-campaigns.service.ts). */
const MAX_LISTED_CAMPAIGNS = 500;

/**
 * Lista kampanii (makieta kampanie-lista, D-293): kafelki statusów jako filtry, kafelek ostatniej zakończonej kampanii, tabela z wynikiem
 * każdej kampanii (same sumy z progiem - bez osób; bramka wyników osobowych bez zmian), stan w adresie (?status=&strona=&ile=).
 * Nazwy kampanii i szablonów to dane użytkownika: tylko tekst, obcinane.
 */
export default function CampaignsList({ campaigns, timezone }: { campaigns: Campaign[]; timezone?: string }) {
  const pathname = usePathname() ?? '/dashboard/phishing/campaigns';
  const params = useSearchParams();
  const state = useMemo(() => parseCampaignsState(params), [params]);

  /** Stan żyje w adresie; natywne pushState (Next 14.2 synchronizuje z nim useSearchParams, jak w D-291/D-292) - bez rundy do serwera. */
  function navigate(next: CampaignsState) {
    window.history.pushState(null, '', `${pathname}${campaignsSearch(next)}`);
  }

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

  const counts = Object.fromEntries(FILTER_STATUSES.map((status) => [status, campaigns.filter((campaign) => campaign.status === status).length])) as Record<FilterStatus, number>;
  const filtered = state.status ? campaigns.filter((campaign) => campaign.status === state.status) : campaigns;
  const pages = Math.max(1, Math.ceil(filtered.length / state.pageSize));
  const page = Math.min(state.page, pages);
  const visible = filtered.slice((page - 1) * state.pageSize, page * state.pageSize);
  const clear = () => navigate({ ...state, status: null, page: 1 });
  const chips: FilterChip[] = state.status
    ? [{ key: 'status', name: `Status: ${TILES[state.status].label}`, label: <>Status: <strong>{TILES[state.status].label}</strong></>, remove: clear }]
    : [];
  const dataAsOf = campaigns.find((campaign) => campaign.results)?.results?.dataAsOf;
  // API zwraca najwyżej MAX_LISTED_CAMPAIGNS najnowszych - przy limicie mówimy wprost, że starsze nie są liczone w kafelkach.
  const truncated = campaigns.length >= MAX_LISTED_CAMPAIGNS ? ` (${MAX_LISTED_CAMPAIGNS} najnowszych)` : '';
  const summary = `${state.status ? `${filtered.length} z ${campaigns.length}` : campaigns.length} ${plural(campaigns.length)}${truncated}${dataAsOf ? ` · wyniki z ${formatDateTime(dataAsOf, timezone)}, odświeżane co godzinę` : ''}`;

  return (
    <div className="space-y-5">
      <div className="grid gap-3 lg:grid-cols-[3fr_1.7fr] lg:gap-4">
        {/* Zagnieżdżona siatka zamiast display:contents - starsze WebKit gubiły rolę grupy na elemencie z contents. */}
        <div role="group" aria-label="Filtr statusu" className="grid grid-cols-3 gap-3 lg:gap-4">
          {FILTER_STATUSES.map((status) => {
            const active = state.status === status;
            return (
              <FilterTile
                key={status}
                icon={TILES[status].icon}
                iconClass={TILES[status].box}
                count={counts[status]}
                label={TILES[status].label}
                pressed={active}
                onClick={() => navigate({ ...state, status: active ? null : status, page: 1 })}
                compactOnPhone
              />
            );
          })}
        </div>
        <LastCampaignTile campaigns={campaigns} />
      </div>

      <section aria-label="Lista kampanii" className="overflow-hidden rounded-[22px] border border-border bg-surface">
        {chips.length > 0 && (
          <div className="border-b border-border p-4 sm:px-5">
            <FilterChips chips={chips} onClear={clear} />
          </div>
        )}

        {visible.length === 0 ? (
          <div className="px-5 py-12 text-center">
            <p className="text-base font-bold text-ink">Brak kampanii o tym statusie</p>
            <p className="mx-auto mt-1.5 max-w-xl text-sm text-muted">Wybierz inny kafelek albo pokaż wszystkie kampanie.</p>
            <Button variant="secondary" className="mt-4" onClick={clear}>
              Pokaż wszystkie
            </Button>
          </div>
        ) : (
          <>
            <table className="w-full table-fixed border-collapse text-sm max-lg:hidden">
              <caption className="sr-only">Kampanie phishingowe</caption>
              <colgroup>
                <col />
                <col className="w-[104px]" />
                <col className="w-[176px]" />
                <col className="w-[300px]" />
                <col className="w-[148px]" />
              </colgroup>
              <thead>
                <tr className="border-b border-border text-left text-[13px] font-semibold">
                  <th scope="col" className="px-5 py-3">
                    Kampania
                  </th>
                  <th scope="col" className="px-3 py-3 text-right">
                    Odbiorcy
                  </th>
                  <th scope="col" className="px-3 py-3">
                    Okno wysyłki
                  </th>
                  <th scope="col" className="px-3 py-3">
                    Wynik
                  </th>
                  <th scope="col" className="px-3 py-3">
                    Status
                  </th>
                </tr>
              </thead>
              <tbody>
                {visible.map((campaign) => (
                  <tr key={campaign.id} className="relative border-b border-border last:border-b-0 hover:bg-raised" data-testid="campaign-row">
                    <td className="px-5 py-3.5 align-middle">
                      <CampaignName campaign={campaign} />
                    </td>
                    <td className="px-3 py-3.5 text-right align-middle tabular-nums">{campaign.counts.total}</td>
                    <td className="px-3 py-3.5 align-middle text-[13px] text-muted">{formatDateRange(campaign.windowStart, campaign.windowEnd, timezone)}</td>
                    <td className="px-3 py-3.5 align-middle">
                      <CampaignResult campaign={campaign} timezone={timezone} />
                    </td>
                    <td className="px-3 py-3.5 align-middle">
                      <CampaignStatusPill status={campaign.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Telefon i wąskie okno: lista zamiast tabeli (te same dane). */}
            <ul className="divide-y divide-border lg:hidden" aria-label="Kampanie phishingowe">
              {visible.map((campaign) => (
                <li key={campaign.id} className="relative space-y-2.5 px-4 py-3.5 hover:bg-raised">
                  <div className="flex items-start justify-between gap-3">
                    <CampaignName campaign={campaign} />
                    <CampaignStatusPill status={campaign.status} />
                  </div>
                  <p className="text-[13px] text-muted">
                    <span className="tabular-nums">{campaign.counts.total}</span> {recipientsWord(campaign.counts.total)} · {formatDateRange(campaign.windowStart, campaign.windowEnd, timezone)}
                  </p>
                  <CampaignResult campaign={campaign} timezone={timezone} />
                </li>
              ))}
            </ul>
          </>
        )}

        <ListFooter<PageSize>
          summary={summary}
          pageSize={state.pageSize}
          pageSizes={PAGE_SIZES}
          onPageSize={(pageSize) => navigate({ ...state, pageSize, page: 1 })}
          page={page}
          pages={pages}
          onPage={(next) => navigate({ ...state, page: next })}
          paginationLabel="Strony listy kampanii"
        />
      </section>
    </div>
  );
}

function plural(count: number): string {
  if (count === 1) return 'kampania';
  const lastTwo = count % 100;
  const last = count % 10;
  return last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14) ? 'kampanie' : 'kampanii';
}

const recipientsWord = (count: number) => (count === 1 ? 'odbiorca' : 'odbiorców');

/** Nazwa (link na cały wiersz - Ctrl+klik otwiera nową kartę) i szablon; długie nazwy obcięte. */
function CampaignName({ campaign }: { campaign: Campaign }) {
  return (
    <div className="min-w-0">
      <Link
        href={`/dashboard/phishing/campaigns/${campaign.id}`}
        className={`line-clamp-2 font-bold text-ink [overflow-wrap:anywhere] after:absolute after:inset-0 after:content-[''] hover:text-accent ${FOCUS_RING}`}
      >
        <bdi>{untrustedText(campaign.name)}</bdi>
      </Link>
      <p className="mt-0.5 truncate text-[13px] text-muted">
        <bdi>{untrustedText(campaign.templateName)}</bdi>
      </p>
    </div>
  );
}

/**
 * Kolumna „Wynik”: same sumy całej kampanii (bez osób) z progiem minimalnej liczebności i z migawki odświeżanej co godzinę. Pasek ma
 * obok liczby słownie (nie polega na kolorze), więc sam jest dla czytnika ekranu ukryty.
 */
export function CampaignResult({ campaign, timezone }: { campaign: Campaign; timezone?: string }) {
  const { status, counts } = campaign;
  if (status === 'SCHEDULED') {
    return <p className="text-[13px] text-muted">Start: {formatDateTime(campaign.windowStart, timezone)}</p>;
  }
  if (counts.sent === 0 && status !== 'RUNNING') {
    return <p className="text-[13px] font-semibold text-warning">{hiddenReason(campaign)}</p>;
  }
  const visible = shownResult(campaign);
  const hidden = visible ? null : hiddenReason(campaign);
  return (
    <div className="min-w-0">
      {status === 'RUNNING' && (
        <p className="mb-1 text-[13px] text-muted">
          Wysłano <span className="tabular-nums">{counts.sent}</span> z <span className="tabular-nums">{counts.total}</span>
        </p>
      )}
      {visible ? <ResultBar delivered={visible.delivered ?? 0} clicked={visible.clicked ?? 0} submitted={visible.submitted ?? 0} reported={visible.reported ?? 0} /> : <p className="text-[13px] text-muted">{hidden}</p>}
    </div>
  );
}

/** Wynik do pokazania - albo null, gdy API go ukryło (próg) lub migawka jeszcze nie zna kampanii. */
function shownResult({ results }: Campaign): CampaignListResult | null {
  return results && !results.insufficientData && results.delivered !== null ? results : null;
}

/** Dlaczego wyniku nie widać - ten sam powód w tabeli i w kafelku „Ostatnia kampania”. */
function hiddenReason({ status, counts, results }: Campaign): string {
  const min = results?.minGroupSize ?? FALLBACK_MIN_GROUP;
  if (status !== 'RUNNING' && status !== 'SCHEDULED' && counts.sent === 0) return 'Nie wysłano żadnej wiadomości';
  if (counts.total < min) return `Wynik ukryty: mniej niż ${min} odbiorców`;
  if (counts.sent < min) return status === 'RUNNING' ? `Wynik pojawi się, gdy wiadomość dostaną co najmniej ${min} osoby` : `Wynik ukryty: dostarczono mniej niż ${min} wiadomości`;
  return 'Wynik pojawi się w ciągu godziny';
}

function ResultBar({ delivered, clicked, submitted, reported }: { delivered: number; clicked: number; submitted: number; reported: number }) {
  // Zgłosić mógł też ktoś, kto kliknął - przy nakładaniu się obu grup pasek skaluje je do pełnej szerokości (liczby obok są dokładne).
  const scale = Math.max(delivered, clicked + reported, 1);
  const width = (value: number) => `${(value / scale) * 100}%`;
  return (
    <div>
      <div aria-hidden="true" className="flex h-2 gap-0.5 overflow-hidden rounded-full bg-raised">
        {/* Para serii jak na wykresie phishingu (D-299): kliknięcia czerwień, zgłoszenia czerń/biel - czerwień i zieleń mają podobną jasność. */}
        {clicked > 0 && <span className="h-full bg-[rgb(var(--c-series-bad))]" style={{ width: width(clicked) }} />}
        {reported > 0 && <span className="h-full bg-[rgb(var(--c-series-good))]" style={{ width: width(reported) }} />}
      </div>
      <p className="mt-1.5 flex flex-wrap gap-x-3.5 text-[13px] text-muted">
        <span>
          <strong className="font-bold text-ink tabular-nums">{clicked}</strong> kliknęło
        </span>
        <span>
          <strong className="font-bold text-ink tabular-nums">{submitted}</strong> podało dane
        </span>
        <span>
          <strong className="font-bold text-ink tabular-nums">{reported}</strong> zgłosiło
        </span>
      </p>
    </div>
  );
}

/** Ostatnia zakończona kampania (najpóźniejszy koniec okna): % kliknęło, % zgłosiło, odbiorcy - te same progi co kolumna „Wynik”. */
function LastCampaignTile({ campaigns }: { campaigns: Campaign[] }) {
  const last = campaigns
    .filter((campaign) => campaign.status === 'COMPLETED')
    .sort((a, b) => Date.parse(b.windowEnd) - Date.parse(a.windowEnd))[0];
  if (!last) {
    return (
      <div className="flex min-h-[84px] flex-col justify-center rounded-[18px] border border-border bg-surface px-5 py-3" data-testid="last-campaign">
        <p className="text-[13px] text-muted">Ostatnia kampania</p>
        <p className="mt-0.5 font-bold text-ink">Jeszcze nie było kampanii</p>
      </div>
    );
  }
  const rate = (value: number | null | undefined) => (value === null || value === undefined ? null : `${Math.round(value)}%`);
  const shown = shownResult(last);
  return (
    <div className="relative flex min-h-[84px] flex-wrap items-center gap-x-6 gap-y-2 rounded-[18px] border border-border bg-surface px-5 py-3 hover:bg-raised" data-testid="last-campaign">
      <div className="min-w-0 flex-1 basis-40">
        <p className="text-[13px] text-muted">Ostatnia kampania</p>
        <Link
          href={`/dashboard/phishing/campaigns/${last.id}`}
          className={`line-clamp-2 font-bold leading-snug text-ink [overflow-wrap:anywhere] after:absolute after:inset-0 after:content-[''] hover:text-accent ${FOCUS_RING}`}
        >
          <bdi>{untrustedText(last.name)}</bdi>
        </Link>
      </div>
      <dl className="flex items-center gap-5">
        {shown ? (
          <>
            <TileStat value={rate(shown.clickRate) ?? '–'} label="kliknęło" valueClass="text-danger" />
            <TileStat value={rate(shown.reportRate) ?? '–'} label="zgłosiło" valueClass="text-success" />
          </>
        ) : (
          <div className={`max-w-[11rem] text-[13px] ${last.counts.sent === 0 ? 'font-semibold text-warning' : 'text-muted'}`}>
            <dt className="sr-only">Wynik</dt>
            <dd>{hiddenReason(last)}</dd>
          </div>
        )}
        <TileStat value={String(last.counts.total)} label={recipientsWord(last.counts.total)} />
      </dl>
    </div>
  );
}

function TileStat({ value, label, valueClass = 'text-ink' }: { value: string; label: string; valueClass?: string }) {
  return (
    <div className="flex flex-col-reverse">
      <dt className="text-[13px] text-muted">{label}</dt>
      <dd className={`text-[24px] font-extrabold leading-none tabular-nums ${valueClass}`}>{value}</dd>
    </div>
  );
}
