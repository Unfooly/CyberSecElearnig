'use client';

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Mail, Plus } from '@/components/icons';
import Button, { ButtonLink, FOCUS_RING, buttonClasses } from '@/components/ui/Button';
import Checkbox from '@/components/ui/Checkbox';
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
import CancelCampaignModal from './CancelCampaignModal';
import { FALLBACK_MIN_GROUP, isTestCampaign, nothingSent, percentOf, shownResult } from './campaign-results';
import { downloadCsv, toCsv } from '@/lib/csv';
import { formatDateRange, formatDateTime, zonedDayKey } from '@/lib/datetime';
import { plural } from '@/lib/plural';
import { CAMPAIGN_STATUS_LABELS, type Campaign, type CampaignDraftListItem, type CampaignStatus } from '@/lib/phishing-types';
import CampaignDrafts from './CampaignDrafts';
import { untrustedText } from '@/lib/untrusted-text';
import { CAMPAIGNS_SUBTITLE, FILTER_STATUSES, MAX_CAMPAIGN_QUERY_LENGTH, campaignsSearch, parseCampaignsState, type CampaignSort, type CampaignsState, type FilterStatus } from './campaigns-url';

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
/** Zakładka „Szkice” (D-357; w adresie `?status=szkice`). */
const DRAFTS = 'drafts' as const;
const SEARCH_ID = 'campaign-search';
/** Limit listy w API (`MAX_LISTED_CAMPAIGNS` w phishing-campaigns.service.ts). */
const MAX_LISTED_CAMPAIGNS = 500;
const STATUS_RANK: Record<CampaignStatus, number> = { RUNNING: 0, SCHEDULED: 1, COMPLETED: 2, CANCELLED: 3 };

type Metric = 'clicked' | 'submitted' | 'reported';
const METRICS: Metric[] = ['clicked', 'submitted', 'reported'];
const METRIC_LABELS: Record<Metric, string> = { clicked: 'Kliknęło', submitted: 'Podało dane', reported: 'Zgłosiło' };

const isActive = ({ status }: Campaign) => status === 'SCHEDULED' || status === 'RUNNING';

/** CSV zaznaczonych kampanii: dokładnie to, co widać na liście - sumy, a wynik ukryty progiem zostaje pusty. */
export function campaignsCsv(campaigns: readonly Campaign[], timezone?: string): string {
  return toCsv(
    ['Kampania', 'Szablon', 'Odbiorcy', 'Początek okna', 'Koniec okna', 'Status', 'Dostarczono', 'Kliknęło', 'Podało dane', 'Zgłosiło'],
    campaigns.map((campaign) => {
      const shown = shownResult(campaign);
      return [
        untrustedText(campaign.name),
        untrustedText(campaign.templateName),
        campaign.counts.total,
        formatDateTime(campaign.windowStart, timezone),
        formatDateTime(campaign.windowEnd, timezone),
        campaign.status === 'COMPLETED' && nothingSent(campaign) ? 'Nie wysłano' : CAMPAIGN_STATUS_LABELS[campaign.status],
        shown?.delivered,
        shown?.clicked,
        shown?.submitted,
        shown?.reported,
      ];
    }),
  );
}

/**
 * Lista kampanii (D-293; wygląd D-302, układ D-333, makieta z 2026-12-16 D-353: zaznaczanie z eksportem CSV, „Test” i „Ukryj testowe”,
 * „Raport →” w wierszu): nagłówek z jedynym „Nowa kampania” (Szablony są w menu - D-313), karty z sumami,
 * w ramce listy zakładki statusu z licznikami i szukanie;
 * lista wspólnym wzorem (`RowList`) z kolumnami Kampania, Odbiorcy, Okno wysyłki, Kliknęło, Podało dane, Zgłosiło, Status. Wyniki to
 * WYŁĄCZNIE sumy całej kampanii z progiem minimalnej liczebności (bez osób); poniżej progu „–” z wyjaśnieniem. Stan w adresie
 * (?status=&sort=&strona=&ile=). Nazwy kampanii i szablonów to dane użytkownika: tylko tekst, obcinane.
 */
export default function CampaignsList({
  campaigns,
  drafts = [],
  timezone,
}: {
  campaigns: Campaign[];
  /** Szkice kampanii (D-357) - zakładka „Szkice”; pusta lista także, gdy nie udało się ich wczytać. */
  drafts?: CampaignDraftListItem[];
  timezone?: string;
}) {
  const router = useRouter();
  const pathname = usePathname() ?? '/dashboard/phishing/campaigns';
  const params = useSearchParams();
  const state = useMemo(() => parseCampaignsState(params), [params]);
  const [query, setQuery] = useState(state.query);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [cancelling, setCancelling] = useState<Campaign | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // Okno anulowania otwiera pozycja menu, której po zamknięciu już nie ma - fokus wraca na „•••” tego wiersza (jak w Zespole, B-190).
  const menuWrappers = useRef(new Map<string, HTMLDivElement>());
  const cancelledRow = useRef<string | null>(null);
  useEffect(() => {
    if (cancelling) cancelledRow.current = cancelling.id;
    else if (cancelledRow.current) {
      menuWrappers.current.get(cancelledRow.current)?.querySelector('button')?.focus();
      cancelledRow.current = null;
    }
  }, [cancelling]);
  // Wstecz/dalej w przeglądarce zmienia adres - pole szukania idzie za nim.
  // Adres trzyma frazę przyciętą - spacji na końcu wpisywanej frazy („faktura ”) nie nadpisujemy.
  useEffect(() => setQuery((current) => (current.trim() === state.query ? current : state.query)), [state.query]);

  /** Stan żyje w adresie; natywne pushState (Next 14.2 synchronizuje z nim useSearchParams, jak w D-291/D-292) - bez rundy do serwera. */
  function navigate(next: CampaignsState, replace = false) {
    // Inny widok listy = nowe zaznaczenie - eksport nie obejmie kampanii, których nie widać.
    setSelected(new Set());
    setNotice(null);
    const url = `${pathname}${campaignsSearch(next)}`;
    if (replace) window.history.replaceState(null, '', url);
    else window.history.pushState(null, '', url);
  }

  const firstResult = campaigns.find((campaign) => campaign.results)?.results;
  const minGroup = firstResult?.minGroupSize ?? FALLBACK_MIN_GROUP;
  // „Ukryj testowe” działa przed zakładkami, więc ich liczniki zgadzają się z listą.
  const listed = state.hideTests ? campaigns.filter((campaign) => !isTestCampaign(campaign)) : campaigns;
  const counts = Object.fromEntries(FILTER_STATUSES.map((status) => [status, listed.filter((campaign) => inFilter(campaign, status)).length])) as Record<FilterStatus, number>;

  // Pasek nad listą w jej ramce (D-314, układ D-333 wg makiety „new desig”): zakładki statusu z licznikami po lewej, szukanie w nazwie
  // kampanii i szablonu po prawej - jeden pasek dla wszystkich zakładek (przełączenie nie montuje go od nowa).
  const toolbar = (
    <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2 border-b border-border px-4 sm:px-5">
      <Tabs
        label="Status kampanii"
        inline
        value={state.drafts ? DRAFTS : (state.status ?? ALL)}
        onChange={(key) => navigate({ ...state, drafts: key === DRAFTS, status: key === ALL || key === DRAFTS ? null : key, page: 1 })}
        items={[
          { key: ALL, label: 'Wszystkie', count: listed.length },
          ...FILTER_STATUSES.map((status) => ({ key: status, label: FILTER_LABELS[status], count: counts[status] })),
          // Szkice (D-357) to nie kampanie: nie liczą się we „Wszystkich” ani w kartach z sumami.
          { key: DRAFTS, label: 'Szkice', count: drafts.length },
        ]}
      />
      <div className="flex w-full flex-wrap items-center gap-x-5 gap-y-1 pb-3 sm:w-auto sm:pt-3">
        {/* „Testowe” to cecha kampanii z odbiorcami - na liście szkiców przełącznika nie ma. */}
        {!state.drafts && (
        <label
          title={`Kampanie, które mają mniej niż ${minGroup} odbiorców`}
          className="inline-flex min-h-11 cursor-pointer items-center gap-2.5 text-sm sm:min-h-10"
        >
          <Checkbox
            checked={state.hideTests}
            aria-describedby="hide-tests-hint"
            onChange={(event) => navigate({ ...state, hideTests: event.target.checked, page: 1 })}
          />
          Ukryj testowe
        </label>
        )}
        <span id="hide-tests-hint" className="sr-only">
          Kampanie, które mają mniej niż {minGroup} odbiorców
        </span>
        <form role="search" className="w-full sm:w-60 2xl:w-80" onSubmit={(event) => event.preventDefault()}>
          <label htmlFor={SEARCH_ID} className="sr-only">
            {state.drafts ? 'Szukaj szkicu po nazwie albo szablonie' : 'Szukaj kampanii po nazwie albo szablonie'}
          </label>
          <SearchInput
            id={SEARCH_ID}
            value={query}
            maxLength={MAX_CAMPAIGN_QUERY_LENGTH}
            placeholder={state.drafts ? 'Szukaj szkicu…' : 'Szukaj kampanii…'}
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
    </div>
  );

  const needle = normalizeForSearch(state.query.trim());
  const filtered = listed.filter(
    (campaign) =>
      (!state.status || inFilter(campaign, state.status)) &&
      (!needle || normalizeForSearch(campaign.name).includes(needle) || normalizeForSearch(campaign.templateName).includes(needle)),
  );
  const isFiltered = state.status !== null || needle !== '' || state.hideTests;
  const shownDrafts = needle
    ? drafts.filter((draft) => normalizeForSearch(draft.name).includes(needle) || normalizeForSearch(draft.templateName ?? '').includes(needle))
    : drafts;
  const sorted = state.sort ? sortCampaigns(filtered, state.sort) : filtered;
  const pages = Math.max(1, Math.ceil(sorted.length / state.pageSize));
  const page = Math.min(state.page, pages);
  const visible = sorted.slice((page - 1) * state.pageSize, page * state.pageSize);
  const marked = visible.filter((campaign) => selected.has(campaign.id));
  // API zwraca najwyżej MAX_LISTED_CAMPAIGNS najnowszych - przy limicie mówimy wprost, że starsze nie są liczone.
  const truncated = campaigns.length >= MAX_LISTED_CAMPAIGNS;

  const columns: RowColumn<Campaign>[] = [
    { key: 'name', header: 'Kampania', sortKey: 'name', cell: (campaign) => <CampaignName campaign={campaign} timezone={timezone} /> },
    {
      key: 'recipients',
      header: 'Odbiorcy',
      sortKey: 'recipients',
      wideOnly: true,
      className: 'whitespace-nowrap w-[112px]',
      // Makieta D-333: liczby wyrównane do lewej pod nagłówkiem, zwykła grubość (jak kolumny wyników).
      cellClassName: 'tabular-nums',
      cell: (campaign) => campaign.counts.total,
    },
    {
      key: 'window',
      header: 'Okno wysyłki',
      sortKey: 'window',
      // Węziej okno wysyłki jest pod nazwą szablonu - inaczej na nazwę kampanii zostawało kilkadziesiąt pikseli.
      extraWideOnly: true,
      className: 'whitespace-nowrap w-[17%]',
      cellClassName: 'truncate tabular-nums',
      cell: (campaign) => formatDateRange(campaign.windowStart, campaign.windowEnd, timezone),
    },
    ...METRICS.map(
      (metric): RowColumn<Campaign> => ({
        key: metric,
        header: METRIC_LABELS[metric],
        sortKey: metric,
        // „Podało dane” dopiero od xl - na tablecie nazwa kampanii miałaby niecałe 100 px; liczba jest w raporcie kampanii.
        hideOnPhone: metric !== 'submitted',
        className: `whitespace-nowrap ${metric === 'submitted' ? 'hidden w-[132px] xl:table-cell 2xl:w-[10%]' : 'md:w-[112px] 2xl:w-[9%]'}`,
        cellClassName: 'tabular-nums',
        cell: (campaign) => <MetricCell campaign={campaign} metric={metric} />,
      }),
    ),
    { key: 'status', header: 'Status', sortKey: 'status', className: 'w-[112px] sm:w-[136px]', cell: (campaign) => <ListStatusPill campaign={campaign} /> },
  ];

  return (
    <div className="[--r-card:12px]">
      <PageHeader
        large
        title="Kampanie"
        subtitle={CAMPAIGNS_SUBTITLE}
        info={
          <>
            Wyniki to same sumy całej kampanii, bez nazwisk; gdy wiadomość dostało mniej niż {minGroup} osoby, są ukryte („–”, powód w dymku po
            najechaniu), a kampania z tak małą liczbą odbiorców ma oznaczenie „Test”.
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

      {notice && (
        <p role="status" className="mb-4 rounded-btn bg-success-soft px-3 py-2 text-sm font-semibold text-success-ink">
          {notice}
        </p>
      )}

      {state.drafts ? (
        <CampaignDrafts
          drafts={shownDrafts}
          total={drafts.length}
          timezone={timezone}
          toolbar={toolbar}
          onDeleted={(name) => {
            setNotice(`Szkic „${name}” usunięty.`);
            router.refresh();
            // Wiersz (i jego „•••”, na które okno oddało fokus) zaraz zniknie - fokus na pole szukania, nie na <body>.
            window.requestAnimationFrame(() => document.getElementById(SEARCH_ID)?.focus());
          }}
          onClearSearch={() => {
            setQuery('');
            navigate({ ...state, query: '', page: 1 });
            document.getElementById(SEARCH_ID)?.focus();
          }}
        />
      ) : campaigns.length === 0 && drafts.length === 0 ? (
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
          selection={{ selected, onChange: setSelected, rowLabel: (campaign) => untrustedText(campaign.name) }}
          toolbar={
            <>
              {toolbar}
              {marked.length > 0 && (
                <div role="group" aria-label="Zaznaczone kampanie" className="flex flex-wrap items-center gap-2.5 border-b border-border bg-raised px-4 py-3 sm:px-5">
                  <p className="mr-auto text-sm font-semibold tabular-nums">
                    Zaznaczono: {marked.length} {plural(marked.length, 'kampania', 'kampanie', 'kampanii')}
                  </p>
                  <Button variant="secondary" onClick={() => downloadCsv(`kampanie-${zonedDayKey(new Date(), timezone)}.csv`, campaignsCsv(marked, timezone))}>
                    Pobierz CSV
                  </Button>
                  <Button
                    variant="ghost"
                    onClick={() => {
                      setSelected(new Set());
                      document.getElementById(SEARCH_ID)?.focus();
                    }}
                  >
                    Odznacz
                  </Button>
                </div>
              )}
            </>
          }
          // Pusty wynik filtra w tej samej ramce pod tym samym paskiem - pole szukania nie traci fokusu, frazę da się poprawić.
          empty={
          campaigns.length === 0 ? (
            // Są tylko szkice (D-357): nic nie jest filtrowane, więc zamiast „pokaż wszystkie” odsyłamy do szkiców.
            <div className="px-5 py-12 text-center">
              <h2 className="text-base font-bold text-ink">Nie masz jeszcze żadnej kampanii</h2>
              <p className="mx-auto mt-1.5 max-w-xl text-sm text-muted">Masz zapisane szkice - dokończ jeden z nich albo zacznij nową kampanię.</p>
              <button type="button" className={`${buttonClasses('secondary')} mt-4`} onClick={() => { navigate({ ...state, drafts: true, status: null, page: 1 }); document.getElementById(SEARCH_ID)?.focus(); }}>
                Pokaż szkice
              </button>
            </div>
          ) : (
          <div className="px-5 py-12 text-center">
            <h2 className="text-base font-bold text-ink">{needle || state.hideTests ? 'Brak kampanii pasujących do filtrów' : 'Brak kampanii o tym statusie'}</h2>
            <p className="mx-auto mt-1.5 max-w-xl text-sm text-muted">{needle || state.hideTests ? 'Zmień frazę, status albo pokaż testowe.' : 'Wybierz inny status albo pokaż wszystkie kampanie.'}</p>
            <button
              type="button"
              className={`${buttonClasses('secondary')} mt-4`}
              onClick={() => {
                setQuery('');
                navigate({ ...state, status: null, query: '', hideTests: false, page: 1 });
                // Przycisk znika razem z pustym stanem - fokus na pole szukania, nie na <body>.
                document.getElementById(SEARCH_ID)?.focus();
              }}
            >
              Pokaż wszystkie
            </button>
          </div>
          )
          }
          footer={
            <TableFooter
              summary={rangeLabel(page, state.pageSize, visible.length, sorted.length, 'kampanii')}
              pagination={pages > 1 ? <Pagination page={page} pages={pages} onPage={(next) => navigate({ ...state, page: next })} label="Strony listy kampanii" /> : undefined}
            />
          }
          actionsClassName="w-[52px] sm:w-[60px] xl:w-[190px]"
          actionsHeaderClassName="sr-only xl:not-sr-only xl:block xl:px-3 xl:text-left xl:text-[13px] xl:font-medium xl:text-muted"
          actions={(campaign) => {
            const href = `/dashboard/phishing/campaigns/${campaign.id}`;
            const name = untrustedText(campaign.name);
            // „Raport” tylko, gdy są wyniki do obejrzenia albo mogą się pojawić; zaplanowana i niewysłana mają same szczegóły.
            const label = campaign.status === 'SCHEDULED' || (campaign.status !== 'RUNNING' && nothingSent(campaign)) ? 'Szczegóły' : 'Raport';
            return (
              // relative z-10: nad linkiem na cały wiersz.
              <div
                ref={(element) => {
                  if (element) menuWrappers.current.set(campaign.id, element);
                  else menuWrappers.current.delete(campaign.id);
                }}
                className="relative flex items-center justify-end gap-1 xl:justify-between"
              >
                <Link href={href} aria-label={`${label}: ${name}`} className={`${buttonClasses('secondary', 'sm')} z-10 hidden xl:inline-flex`}>
                  {label}
                  <ArrowRight size={14} aria-hidden="true" />
                </Link>
                <RowMenu
                  label={name}
                  items={[
                    { label: 'Otwórz kampanię', onSelect: () => router.push(href) },
                    { label: 'Pobierz CSV', onSelect: () => downloadCsv(`kampania-${campaign.id}.csv`, campaignsCsv([campaign], timezone)) },
                    ...(isActive(campaign)
                      ? [
                          {
                            label: 'Anuluj kampanię',
                            danger: true,
                            onSelect: () => {
                              setNotice(null);
                              setCancelling(campaign);
                            },
                          },
                        ]
                      : []),
                  ]}
                />
              </div>
            );
          }}
        />
      )}
      {cancelling && (
        <CancelCampaignModal
          campaign={cancelling}
          onClose={() => setCancelling(null)}
          onCancelled={() => {
            setCancelling(null);
            setNotice('Kampania anulowana.');
            router.refresh();
          }}
        />
      )}
      {/* Liczba wyników dla czytnika ekranu po zmianie filtra (na ekranie liczby są w zakładkach statusu). */}
      <p role="status" aria-live="polite" className="sr-only">
        {state.drafts
          ? `${shownDrafts.length} ${plural(shownDrafts.length, 'szkic', 'szkice', 'szkiców')}`
          : campaigns.length > 0
            ? isFiltered
              ? `${filtered.length} z ${campaigns.length} kampanii`
              : `${campaigns.length} kampanii`
            : ''}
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
 * Nazwa (link na cały wiersz - Ctrl+klik otwiera nową kartę) z pigułką „Test” i szablon; długie nazwy obcięte. Gdy kolumny są schowane,
 * pod szablonem jest okno wysyłki (do 1680 px), liczba odbiorców (do 1360 px) i skrót wyniku (telefon).
 */
function CampaignName({ campaign, timezone }: { campaign: Campaign; timezone?: string }) {
  const shown = shownResult(campaign);
  return (
    <div className="min-w-0 py-2.5">
      <div className="flex min-w-0 items-center gap-2.5">
        <Link
          href={`/dashboard/phishing/campaigns/${campaign.id}`}
          className={`line-clamp-2 min-w-0 font-semibold text-ink [overflow-wrap:anywhere] after:absolute after:inset-0 after:content-[''] hover:text-accent ${FOCUS_RING}`}
        >
          <bdi>{untrustedText(campaign.name)}</bdi>
        </Link>
        {isTestCampaign(campaign) && <Pill>Test</Pill>}
      </div>
      <p className="mt-0.5 truncate text-[13px] text-muted">
        <bdi>{untrustedText(campaign.templateName)}</bdi>
      </p>
      {/* Telefon: wynik (albo powód jego braku) w osobnej linii, żeby obcięcie okna wysyłki go nie zjadało. */}
      <p className="mt-0.5 text-[13px] text-muted md:hidden" data-testid="phone-result">
        {shown ? (
          <span className="tabular-nums">
            {shown.clicked ?? 0} kliknęło · {shown.reported ?? 0} zgłosiło
          </span>
        ) : (
          shortHiddenReason(campaign)
        )}
      </p>
      <p className="mt-0.5 text-[13px] tabular-nums text-muted [@media(min-width:1680px)]:hidden">
        {formatDateRange(campaign.windowStart, campaign.windowEnd, timezone)}
        <span className="[@media(min-width:1360px)]:hidden">
          {' · '}
          {campaign.counts.total} {campaign.counts.total === 1 ? 'odbiorca' : 'odbiorców'}
        </span>
      </p>
    </div>
  );
}

/**
 * Liczba z wyniku z procentem dostarczonych w nawiasie (makieta D-333: „7 (18%)”) albo „–” z powodem (dymek `title` i tekst dla czytnika -
 * sam znak „–” nic nie mówi). Wartość > 0 w kolorze stanu: kliknęło pomarańcz, podało dane czerwień, zgłosiło zieleń (D-353); zero szare.
 */
const METRIC_TONES: Record<Metric, string> = { clicked: 'text-warning-ink', submitted: 'text-danger-ink', reported: 'text-success-ink' };

function MetricCell({ campaign, metric }: { campaign: Campaign; metric: Metric }) {
  const shown = shownResult(campaign);
  if (shown) {
    const value = shown[metric] ?? 0;
    const percent = percentOf(value, shown.delivered);
    const tone = value > 0 ? METRIC_TONES[metric] : 'text-muted';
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
