'use client';

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { Mail, Plus } from '@/components/icons';
import { ButtonLink, FOCUS_RING, buttonClasses } from '@/components/ui/Button';
import EmptyState from '@/components/ui/EmptyState';
import { SearchInput } from '@/components/ui/Fields';
import { Pagination } from '@/components/ui/ListControls';
import { TableFooter, rangeLabel } from '@/components/ui/Table';
import { normalizeForSearch } from '../../templates/_components/templates-url';
import PageHeader from '@/components/ui/PageHeader';
import Pill, { type PillTone } from '@/components/ui/Pill';
import { RowList, RowMenu, type RowColumn } from '@/components/ui/RowList';
import Tabs from '@/components/ui/Tabs';
import CampaignStats from './CampaignStats';
import { nothingSent, percentOf, shownResult } from './campaign-results';
import { formatDateRange, formatDateTime } from '@/lib/datetime';
import { CAMPAIGN_STATUS_LABELS, type Campaign, type CampaignStatus } from '@/lib/phishing-types';
import { untrustedText } from '@/lib/untrusted-text';
import { CAMPAIGNS_BREADCRUMBS, CAMPAIGNS_SUBTITLE, FILTER_STATUSES, MAX_CAMPAIGN_QUERY_LENGTH, campaignsSearch, parseCampaignsState, type CampaignSort, type CampaignsState, type FilterStatus } from './campaigns-url';

// Kolory stanu (D-299): trwająca fiolet z kropką „na żywo”, zaplanowana pomarańcz, zakończona zieleń, anulowana szarość.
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

/** Na liście: zakończona kampania bez ani jednej wysłanej wiadomości dostaje „Nie wysłano” (makieta „kampanie”, D-302). */
function ListStatusPill({ campaign }: { campaign: Campaign }) {
  if (campaign.status === 'COMPLETED' && nothingSent(campaign)) {
    return <Pill tone="danger">Nie wysłano</Pill>;
  }
  return <CampaignStatusPill status={campaign.status} />;
}

/**
 * Czy kampania należy do zakładki (D-333): „Nie wysłano” = zakończona bez żadnej wysłanej wiadomości (ta sama reguła co pigułka na
 * liście), a „Zakończone” tylko te, z których coś wyszło - kampania nie liczy się w obu zakładkach naraz.
 */
export function inFilter(campaign: Campaign, filter: FilterStatus): boolean {
  const notSent = campaign.status === 'COMPLETED' && nothingSent(campaign);
  if (filter === 'NOT_SENT') return notSent;
  if (filter === 'COMPLETED') return campaign.status === 'COMPLETED' && !notSent;
  return campaign.status === filter;
}

const FILTER_LABELS: Record<FilterStatus, string> = { RUNNING: 'Trwające', SCHEDULED: 'Zaplanowane', COMPLETED: 'Zakończone', NOT_SENT: 'Nie wysłano' };
/** Zakładka „Wszystkie” w komponencie `Tabs` (klucz musi być tekstem; w adresie brak `?status=`). */
const ALL = 'all' as const;
/** Próg minimalnej liczebności wyników (API podaje go w `results.minGroupSize`; ta wartość tylko na wypadek braku pola). */
const FALLBACK_MIN_GROUP = 3;
/** Limit listy w API (`MAX_LISTED_CAMPAIGNS` w phishing-campaigns.service.ts). */
const MAX_LISTED_CAMPAIGNS = 500;
const STATUS_RANK: Record<CampaignStatus, number> = { RUNNING: 0, SCHEDULED: 1, COMPLETED: 2, CANCELLED: 3 };

type Metric = 'clicked' | 'submitted' | 'reported';
const METRICS: Metric[] = ['clicked', 'submitted', 'reported'];
const METRIC_LABELS: Record<Metric, string> = { clicked: 'Kliknęło', submitted: 'Podało dane', reported: 'Zgłosiło' };

/**
 * Lista kampanii (D-293; wygląd D-302, układ D-333): nagłówek z jedynym „Nowa kampania” (Szablony są w menu - D-313), karty z sumami,
 * w ramce listy zakładki statusu z licznikami i szukanie;
 * lista wspólnym wzorem (`RowList`) z kolumnami Kampania, Odbiorcy, Okno wysyłki, Kliknęło, Podało dane, Zgłosiło, Status. Wyniki to
 * WYŁĄCZNIE sumy całej kampanii z progiem minimalnej liczebności (bez osób); poniżej progu „–” z wyjaśnieniem. Stan w adresie
 * (?status=&sort=&strona=&ile=). Nazwy kampanii i szablonów to dane użytkownika: tylko tekst, obcinane.
 */
export default function CampaignsList({ campaigns, timezone }: { campaigns: Campaign[]; timezone?: string }) {
  const router = useRouter();
  const pathname = usePathname() ?? '/dashboard/phishing/campaigns';
  const params = useSearchParams();
  const state = useMemo(() => parseCampaignsState(params), [params]);
  const [query, setQuery] = useState(state.query);
  // Wstecz/dalej w przeglądarce zmienia adres - pole szukania idzie za nim.
  // Adres trzyma frazę przyciętą - spacji na końcu wpisywanej frazy („faktura ”) nie nadpisujemy.
  useEffect(() => setQuery((current) => (current.trim() === state.query ? current : state.query)), [state.query]);

  /** Stan żyje w adresie; natywne pushState (Next 14.2 synchronizuje z nim useSearchParams, jak w D-291/D-292) - bez rundy do serwera. */
  function navigate(next: CampaignsState, replace = false) {
    const url = `${pathname}${campaignsSearch(next)}`;
    if (replace) window.history.replaceState(null, '', url);
    else window.history.pushState(null, '', url);
  }

  const counts = Object.fromEntries(FILTER_STATUSES.map((status) => [status, campaigns.filter((campaign) => inFilter(campaign, status)).length])) as Record<FilterStatus, number>;

  // Pasek nad listą w jej ramce (D-314, układ D-333 wg makiety „new desig”): zakładki statusu z licznikami po lewej, szukanie w nazwie
  // kampanii i szablonu po prawej - jeden pasek dla wszystkich zakładek (przełączenie nie montuje go od nowa).
  const toolbar = (
    <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2 border-b border-border px-4 sm:px-5">
      <Tabs
        label="Status kampanii"
        inline
        value={state.status ?? ALL}
        onChange={(key) => navigate({ ...state, status: key === ALL ? null : key, page: 1 })}
        items={[
          { key: ALL, label: 'Wszystkie', count: campaigns.length },
          ...FILTER_STATUSES.map((status) => ({ key: status, label: FILTER_LABELS[status], count: counts[status] })),
        ]}
      />
      <form role="search" className="w-full pb-3 pt-1 sm:w-64 sm:pt-3" onSubmit={(event) => event.preventDefault()}>
        <label htmlFor="campaign-search" className="sr-only">
          Szukaj kampanii po nazwie albo szablonie
        </label>
        <SearchInput
          id="campaign-search"
          value={query}
          maxLength={MAX_CAMPAIGN_QUERY_LENGTH}
          placeholder="Szukaj kampanii…"
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => {
            setQuery(event.target.value);
            // Każdy znak zastępuje wpis historii (nie zaśmieca „wstecz”), wynik od pierwszej strony.
            navigate({ ...state, query: event.target.value, page: 1 }, true);
          }}
        />
      </form>
    </div>
  );

  const needle = normalizeForSearch(state.query.trim());
  const filtered = campaigns.filter(
    (campaign) =>
      (!state.status || inFilter(campaign, state.status)) &&
      (!needle || normalizeForSearch(campaign.name).includes(needle) || normalizeForSearch(campaign.templateName).includes(needle)),
  );
  const isFiltered = state.status !== null || needle !== '';
  const sorted = state.sort ? sortCampaigns(filtered, state.sort) : filtered;
  const pages = Math.max(1, Math.ceil(sorted.length / state.pageSize));
  const page = Math.min(state.page, pages);
  const visible = sorted.slice((page - 1) * state.pageSize, page * state.pageSize);
  const firstResult = campaigns.find((campaign) => campaign.results)?.results;
  const minGroup = firstResult?.minGroupSize ?? FALLBACK_MIN_GROUP;
  // API zwraca najwyżej MAX_LISTED_CAMPAIGNS najnowszych - przy limicie mówimy wprost, że starsze nie są liczone.
  const truncated = campaigns.length >= MAX_LISTED_CAMPAIGNS;

  const columns: RowColumn<Campaign>[] = [
    { key: 'name', header: 'Kampania', sortKey: 'name', cell: (campaign) => <CampaignName campaign={campaign} timezone={timezone} /> },
    {
      key: 'recipients',
      header: 'Odbiorcy',
      sortKey: 'recipients',
      hideOnPhone: true,
      className: 'whitespace-nowrap md:w-[104px]',
      // Makieta D-333: liczby wyrównane do lewej pod nagłówkiem, zwykła grubość (jak kolumny wyników).
      cellClassName: 'tabular-nums',
      cell: (campaign) => campaign.counts.total,
    },
    {
      key: 'window',
      header: 'Okno wysyłki',
      sortKey: 'window',
      hideOnPhone: true,
      className: 'whitespace-nowrap md:w-[19%]',
      cellClassName: 'truncate tabular-nums',
      cell: (campaign) => formatDateRange(campaign.windowStart, campaign.windowEnd, timezone),
    },
    ...METRICS.map(
      (metric): RowColumn<Campaign> => ({
        key: metric,
        header: METRIC_LABELS[metric],
        sortKey: metric,
        hideOnPhone: true,
        className: `whitespace-nowrap ${metric === 'submitted' ? 'md:w-[136px]' : 'md:w-[118px]'}`,
        cellClassName: 'tabular-nums',
        cell: (campaign) => <MetricCell campaign={campaign} metric={metric} />,
      }),
    ),
    { key: 'status', header: 'Status', sortKey: 'status', className: 'w-[112px] sm:w-[136px]', cell: (campaign) => <ListStatusPill campaign={campaign} /> },
  ];

  return (
    <div>
      <PageHeader
        title="Kampanie"
        breadcrumbs={CAMPAIGNS_BREADCRUMBS}
        subtitle={CAMPAIGNS_SUBTITLE}
        info={
          <>
            Wyniki to same sumy całej kampanii, bez nazwisk; gdy wiadomość dostało mniej niż {minGroup} osoby, są ukryte („–”, powód w dymku po
            najechaniu).
            {firstResult?.dataAsOf ? ` Wyniki z ${formatDateTime(firstResult.dataAsOf, timezone)}, odświeżane co godzinę.` : ''}
            {truncated ? ` Lista obejmuje ${MAX_LISTED_CAMPAIGNS} najnowszych kampanii.` : ''}
          </>
        }
        actions={
          <Link href="/dashboard/phishing/campaigns/new" className={buttonClasses('primary')}>
            <Plus size={16} strokeWidth={2.4} aria-hidden="true" />
            Nowa kampania
          </Link>
        }
      />

      <CampaignStats campaigns={campaigns} />

      {campaigns.length === 0 ? (
        <div className="rounded-card bg-surface">
          <EmptyState
            icon={Mail}
            headingLevel={2}
            title="Nie masz jeszcze żadnej kampanii"
            description="Wyślij pierwszą symulację phishingu - kreator przeprowadzi Cię przez szablon, odbiorców i termin."
            action={
              // Neutralny: jedyny pełny fiolet na ekranie to „Nowa kampania” w nagłówku (D-333).
              <ButtonLink variant="secondary" href="/dashboard/phishing/campaigns/new" icon={<Plus size={16} strokeWidth={2.4} aria-hidden="true" />}>
                Nowa kampania
              </ButtonLink>
            }
          />
        </div>
      ) : (
        <RowList
          label="Kampanie phishingowe"
          columns={columns}
          rows={visible}
          rowKey={(campaign) => campaign.id}
          rowClassName="relative hover:[&>td]:bg-raised"
          rowTestId="campaign-row"
          sort={state.sort}
          onSort={(next) => navigate({ ...state, sort: next as CampaignSort, page: 1 })}
          toolbar={toolbar}
          // Pusty wynik filtra w tej samej ramce pod tym samym paskiem - pole szukania nie traci fokusu, frazę da się poprawić.
          empty={
          <div className="px-5 py-12 text-center">
            <h2 className="text-base font-bold text-ink">{needle ? 'Brak kampanii pasujących do filtrów' : 'Brak kampanii o tym statusie'}</h2>
            <p className="mx-auto mt-1.5 max-w-xl text-sm text-muted">{needle ? 'Zmień frazę albo status.' : 'Wybierz inny status albo pokaż wszystkie kampanie.'}</p>
            <button
              type="button"
              className={`${buttonClasses('secondary')} mt-4`}
              onClick={() => {
                setQuery('');
                navigate({ ...state, status: null, query: '', page: 1 });
              }}
            >
              Pokaż wszystkie
            </button>
          </div>
          }
          footer={
            <TableFooter
              summary={rangeLabel(page, state.pageSize, visible.length, sorted.length, 'kampanii')}
              pagination={pages > 1 ? <Pagination page={page} pages={pages} onPage={(next) => navigate({ ...state, page: next })} label="Strony listy kampanii" /> : undefined}
            />
          }
          actions={(campaign) => (
            <RowMenu label={untrustedText(campaign.name)} items={[{ label: 'Otwórz kampanię', onSelect: () => router.push(`/dashboard/phishing/campaigns/${campaign.id}`) }]} />
          )}
        />
      )}
      {/* Liczba wyników dla czytnika ekranu po zmianie filtra (na ekranie liczby są w zakładkach statusu). */}
      <p role="status" aria-live="polite" className="sr-only">
        {campaigns.length > 0 ? (isFiltered ? `${filtered.length} z ${campaigns.length} kampanii` : `${campaigns.length} kampanii`) : ''}
      </p>
    </div>
  );
}

/** Wartość do sortowania: ukryty wynik jako −1 (na końcu przy malejącym, na początku przy rosnącym). */
function metricValue(campaign: Campaign, metric: Metric): number {
  return shownResult(campaign)?.[metric] ?? -1;
}

function sortCampaigns(campaigns: Campaign[], sort: CampaignSort): Campaign[] {
  const desc = sort.startsWith('-');
  const key = (desc ? sort.slice(1) : sort) as 'name' | 'recipients' | 'window' | 'status' | Metric;
  const compare = (a: Campaign, b: Campaign): number => {
    switch (key) {
      case 'name':
        return a.name.localeCompare(b.name, 'pl');
      case 'recipients':
        return a.counts.total - b.counts.total;
      case 'window':
        return Date.parse(a.windowStart) - Date.parse(b.windowStart);
      case 'status':
        return STATUS_RANK[a.status] - STATUS_RANK[b.status];
      default:
        return metricValue(a, key) - metricValue(b, key);
    }
  };
  // Stabilnie: remis zostaje w kolejności z API (najnowsze).
  return campaigns
    .map((campaign, index) => ({ campaign, index }))
    .sort((a, b) => (desc ? -compare(a.campaign, b.campaign) : compare(a.campaign, b.campaign)) || a.index - b.index)
    .map(({ campaign }) => campaign);
}

/**
 * Nazwa (link na cały wiersz - Ctrl+klik otwiera nową kartę) i szablon; długie nazwy obcięte. Na telefonie (kolumny schowane) pod
 * szablonem okno wysyłki i skrót wyniku.
 */
function CampaignName({ campaign, timezone }: { campaign: Campaign; timezone?: string }) {
  const shown = shownResult(campaign);
  return (
    <div className="min-w-0">
      <Link
        href={`/dashboard/phishing/campaigns/${campaign.id}`}
        className={`line-clamp-1 font-semibold text-ink [overflow-wrap:anywhere] after:absolute after:inset-0 after:content-[''] hover:text-accent ${FOCUS_RING}`}
      >
        <bdi>{untrustedText(campaign.name)}</bdi>
      </Link>
      <p className="mt-0.5 truncate text-[13px] text-muted">
        <bdi>{untrustedText(campaign.templateName)}</bdi>
      </p>
      {/* Telefon: wynik (albo powód jego braku) w osobnej linii, żeby obcięcie okna wysyłki go nie zjadało. */}
      <p className="mt-0.5 truncate text-[13px] text-muted md:hidden" data-testid="phone-result">
        {shown ? (
          <span className="tabular-nums">
            {shown.clicked ?? 0} kliknęło · {shown.reported ?? 0} zgłosiło
          </span>
        ) : (
          shortHiddenReason(campaign)
        )}
      </p>
      <p className="mt-0.5 truncate text-[13px] text-muted md:hidden">
        <span className="tabular-nums">{formatDateRange(campaign.windowStart, campaign.windowEnd, timezone)}</span>
        {' · '}
        <span className="tabular-nums">{campaign.counts.total}</span> {campaign.counts.total === 1 ? 'odbiorca' : 'odbiorców'}
      </p>
    </div>
  );
}

/**
 * Liczba z wyniku z procentem dostarczonych w nawiasie (makieta D-333: „7 (18%)”) albo „–” z powodem (dymek `title` i tekst dla czytnika -
 * sam znak „–” nic nie mówi). Podało dane > 0 w czerwieni, zgłosiło > 0 w zieleni (kolory tekstu stanu, D-290).
 */
function MetricCell({ campaign, metric }: { campaign: Campaign; metric: Metric }) {
  const shown = shownResult(campaign);
  if (shown) {
    const value = shown[metric] ?? 0;
    const percent = percentOf(value, shown.delivered);
    const tone = value > 0 && metric === 'submitted' ? 'font-semibold text-danger' : value > 0 && metric === 'reported' ? 'font-semibold text-success' : 'text-ink';
    return (
      <span className={tone}>
        {value}
        {percent !== null && <span> ({percent}%)</span>}
      </span>
    );
  }
  const reason = hiddenReason(campaign);
  return (
    // relative z-10: ponad nakładką linku wiersza (after:inset-0) - inaczej dymek `title` nie pokazuje się pod kursorem.
    <span title={reason} className="relative z-10 cursor-help font-normal text-muted">
      <span aria-hidden="true">–</span>
      <span className="sr-only">{reason}</span>
    </span>
  );
}

/** Skrót powodu na wąski podpis telefonu (pełny powód: dymek na komputerze, szczegóły kampanii). */
function shortHiddenReason(campaign: Campaign): string {
  if (campaign.status === 'SCHEDULED') return 'Jeszcze się nie zaczęła';
  if (campaign.status !== 'RUNNING' && nothingSent(campaign)) return 'Nic nie wysłano';
  return 'Wynik ukryty';
}

/** Dlaczego wyniku nie widać. */
function hiddenReason(campaign: Campaign): string {
  const { status, counts, results } = campaign;
  const min = results?.minGroupSize ?? FALLBACK_MIN_GROUP;
  if (status === 'SCHEDULED') return 'Kampania jeszcze się nie zaczęła';
  if (status !== 'RUNNING' && nothingSent(campaign)) return 'Nie wysłano żadnej wiadomości';
  if (counts.total < min) return `Wynik ukryty: mniej niż ${min} odbiorców`;
  if (counts.sent < min) return status === 'RUNNING' ? `Wynik pojawi się, gdy wiadomość dostaną co najmniej ${min} osoby` : `Wynik ukryty: dostarczono mniej niż ${min} wiadomości`;
  return 'Wynik pojawi się w ciągu godziny';
}
