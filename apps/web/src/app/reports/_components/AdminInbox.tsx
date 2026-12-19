'use client';

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Download, LayoutGrid, Mail } from '@/components/icons';
import Button, { FOCUS_RING, buttonClasses } from '@/components/ui/Button';
import { downloadCsv, toCsv } from '@/lib/csv';
import { SearchInput, SelectField } from '@/components/ui/Fields';
import { FilterChips, Pagination, type FilterChip } from '@/components/ui/ListControls';
import PageHeader from '@/components/ui/PageHeader';
import Pill from '@/components/ui/Pill';
import { RowList, RowListSkeleton, RowMenu, type RowColumn, type RowMenuItem } from '@/components/ui/RowList';
import { TableFooter, rangeLabel } from '@/components/ui/Table';
import Tabs from '@/components/ui/Tabs';
import { formatDateTime, zonedDayKey } from '@/lib/datetime';
import { plural } from '@/lib/plural';
import {
  INBOX_SEARCH_MAX,
  REPORT_STATUSES,
  SOURCE_LABELS,
  STATUS_LABELS,
  STATUS_TONES,
  type AdminInbox as AdminInboxData,
  type AdminInboxExport,
  type AdminInboxItem,
  type InboxPeriod,
  type InboxSort,
  type ReportSource,
  type ReportStatus,
} from '@/lib/threat-report-types';
import {
  DEFAULT_PERIOD,
  DEFAULT_SORT,
  MAX_PAGE,
  REPORTS_SUBTITLE,
  hasActiveFilters,
  inboxApiQuery,
  inboxExportQuery,
  inboxSearch,
  parseInboxState,
  untrustedText,
  type InboxState,
} from './inbox-url';
import ExportHistory from './ExportHistory';
import ReportStats from './ReportStats';

/** Zakładka „Wszystkie” w `Tabs` (klucz musi być tekstem; w adresie brak `?status=`). */
const ALL = 'all' as const;
const PERIOD_LABELS: Record<InboxPeriod, string> = { '30': 'Ostatnie 30 dni', '90': 'Ostatnie 90 dni', '365': 'Ostatni rok', all: 'Cały okres' };
const SEARCH_DEBOUNCE_MS = 300;
const PURGED_SUBJECT = '(treść usunięta po 90 dniach)';
const SEARCH_ID = 'zgloszenia-szukaj';
const SOURCE_ICONS: Record<ReportSource, typeof Mail> = { WEB: LayoutGrid, OUTLOOK_ADDIN: Mail };
const isOpen = (item: AdminInboxItem) => item.status === 'NEW' || item.status === 'IN_REVIEW';
/** Zgłoszenie do weryfikacji (D-355, makieta): pomarańczowe tło i pasek z lewej; stan i tak podaje plakietka statusu. */
const OPEN_ROW = '[&>td]:bg-warning-soft [&>td:first-child]:shadow-[inset_3px_0_0_var(--warning)]';
const CLOSED_ROW = 'hover:[&>td]:bg-raised';

/** CSV zgłoszeń (zaznaczonych albo całej listy z eksportu): to, co widać w wierszu - bez treści i bez zgłaszającego. */
export function reportsCsv(items: readonly AdminInboxItem[], timezone?: string): string {
  return toCsv(
    ['Temat', 'Nadawca', 'Domena nadawcy', 'Źródło', 'Zgłoszono', 'Status'],
    items.map((item) => [
      item.subject ? untrustedText(item.subject) : PURGED_SUBJECT,
      item.senderText ? untrustedText(item.senderText) : '',
      item.senderDomain ? untrustedText(item.senderDomain) : '',
      SOURCE_LABELS[item.source ?? 'WEB'],
      formatDateTime(item.createdAt, timezone),
      STATUS_LABELS[item.status],
    ]),
  );
}

/**
 * Skrzynka zgłoszeń ORG_ADMIN (D-292; wygląd D-301, ramka D-314, makieta D-355): jedna ramka listy z paskiem - zakładki statusu z
 * licznikami (liczby w wybranym okresie), szukanie po temacie i nadawcy, źródło, okres - tabela i stopka z licznikiem i stronicowaniem.
 * Sortowanie i stronicowanie po stronie serwera, stan w adresie; domyślnie zgłoszenia do weryfikacji na górze. W wierszu „Analizuj”
 * (do weryfikacji) albo „Szczegóły” i „•••” (zmiana statusu tym samym API co w szczegółach); pola wyboru i „Eksportuj raport” dają CSV.
 * BEZ zgłaszającego (decyzja właściciela 2026-12-10: tożsamość tylko w audytowanych szczegółach - kolumny z makiety nie ma). Treść z
 * cudzych maili wyłącznie jako tekst (React escapuje), bez znaków sterujących i wymuszeń kierunku, w <bdi>; żadnych linków z adresów.
 */
export default function AdminInbox({ timezone }: { timezone?: string }) {
  const pathname = usePathname() ?? '/reports';
  const params = useSearchParams();
  const state = useMemo(() => parseInboxState(params), [params]);
  const apiQuery = inboxApiQuery(state);
  // Aktualny stan adresu dla timera szukania (nie stan z domknięcia renderu, w którym timer ruszył).
  const stateRef = useRef(state);
  stateRef.current = state;

  const [data, setData] = useState<AdminInboxData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  const [search, setSearch] = useState(state.q);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Ostatnie q wysłane do adresu przez sam komponent - jego dotarcie do useSearchParams nie jest zmianą „z zewnątrz”. */
  const sentQuery = useRef(state.q);
  // Szybka zmiana statusu z menu „•••”: blokada drugiego zapisu, błąd i komunikat sukcesu (oba znikają przy zmianie listy).
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const noticeRef = useRef<HTMLParagraphElement>(null);
  const router = useRouter();
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [exporting, setExporting] = useState(false);

  function cancelPendingSearch() {
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = null;
  }
  /**
   * Stan listy żyje wyłącznie w adresie. Natywne pushState/replaceState (Next 14.2 synchronizuje z nimi useSearchParams, jak w D-291):
   * bez rundy do serwera, więc liczniki, lista i chipy zmieniają się od razu, a filtr nie ściga się z nawigacją routera.
   */
  function navigate(next: InboxState, mode: 'push' | 'replace' = 'push') {
    sentQuery.current = next.q.trim();
    // Tylko gdy jest co zdjąć - zbędny setState z timera szukania (poza zdarzeniem) dokładałby render przed zmianą adresu.
    if (actionError) setActionError(null);
    if (notice) setNotice(null);
    const url = `${pathname}${inboxSearch(next)}`;
    if (mode === 'push') window.history.pushState(null, '', url);
    else window.history.replaceState(null, '', url);
  }
  /** Zmiana filtra zawsze wraca na pierwszą stronę; wpisane, jeszcze niewysłane szukanie idzie razem z nią. */
  const filter = (patch: Partial<InboxState>) => {
    cancelPendingSearch();
    navigate({ ...state, q: search.trim(), ...patch, page: 1 });
  };

  function onSearchChange(value: string) {
    setSearch(value);
    cancelPendingSearch();
    // Szukanie z opóźnieniem ~300 ms (adres zmienia się po przerwie w pisaniu, bez wpisu w historii przy każdej literze).
    searchTimer.current = setTimeout(() => {
      searchTimer.current = null;
      const current = stateRef.current;
      if (value.trim() !== current.q) navigate({ ...current, q: value.trim(), page: 1 }, 'replace');
    }, SEARCH_DEBOUNCE_MS);
  }
  useEffect(() => cancelPendingSearch, []);

  // Wstecz/dalej zmienia q w adresie - pole idzie za adresem (porównanie po przycięciu: spacja na końcu pisanego słowa zostaje).
  // Własna nawigacja (timer szukania, filtr) nie kasuje nowszego wpisywania - tylko zmiana z zewnątrz (wstecz/dalej).
  useEffect(() => {
    if (state.q === sentQuery.current) return;
    sentQuery.current = state.q;
    cancelPendingSearch();
    setSearch((value) => (value.trim() === state.q ? value : state.q));
  }, [state.q]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    // Zaznaczenie dotyczy tego, co widać - każde nowe wczytanie listy (filtr, strona, wstecz/dalej, zmiana statusu) zaczyna je od nowa.
    setSelected((current) => (current.size ? new Set() : current));
    (async () => {
      try {
        const response = await fetch(`/api/threat-reports/inbox?${apiQuery}`, { signal: controller.signal, cache: 'no-store' });
        const body = await response.json().catch(() => null);
        if (controller.signal.aborted) return;
        if (!response.ok || !body || !Array.isArray(body.items)) {
          setError(typeof body?.message === 'string' ? body.message : 'Nie udało się pobrać zgłoszeń.');
          return;
        }
        setData(body as AdminInboxData);
      } catch {
        if (!controller.signal.aborted) setError('Nie udało się połączyć z serwerem. Sprawdź połączenie i spróbuj ponownie.');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();
    return () => controller.abort();
  }, [apiQuery, reloadKey]);

  const pages = data ? Math.min(MAX_PAGE, Math.max(1, Math.ceil(data.total / data.pageSize))) : 1;
  const page = Math.min(state.page, pages);
  // Strona spoza zakresu (np. ze starego linku) - przejście na ostatnią istniejącą (do tego czasu szkielet, nie „nic nie pasuje”).
  const pageOutOfRange = Boolean(data && data.items.length === 0 && data.total > 0 && state.page > pages);
  useEffect(() => {
    if (pageOutOfRange) navigate({ ...state, page: pages }, 'replace');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageOutOfRange, pages]);

  const periodTotal = data ? REPORT_STATUSES.reduce((sum, status) => sum + (data.counts?.[status] ?? 0), 0) : null;
  /** Liczniki okresu dla kart i zakładek - przy błędzie API brak (kreski), nie liczby z poprzedniego wczytania. */
  const counts = error ? null : (data?.counts ?? null);
  const filtersActive = hasActiveFilters(state);
  const clearFilters = () => {
    cancelPendingSearch();
    setSearch('');
    // Razem z filtrami wraca domyślna kolejność (do weryfikacji na górze) - z nagłówków tabeli nie da się jej wybrać.
    navigate({ ...state, status: null, q: '', source: null, period: DEFAULT_PERIOD, sort: DEFAULT_SORT, page: 1 });
  };

  const chips: FilterChip[] = [];
  // Status nie ma chipa - wybrany status widać w przełączniku w pasku listy.
  if (state.q.trim())
    chips.push({
      key: 'q',
      name: `Szukaj: ${state.q.trim()}`,
      label: (
        <>
          Szukaj:{' '}
          <strong className="max-w-[16rem] truncate">
            „<bdi>{untrustedText(state.q.trim())}</bdi>”
          </strong>
        </>
      ),
      remove: () => {
        setSearch('');
        filter({ q: '' });
      },
    });
  if (state.source) chips.push({ key: 'source', name: `Źródło: ${SOURCE_LABELS[state.source]}`, label: <>Źródło: <strong>{SOURCE_LABELS[state.source]}</strong></>, remove: () => filter({ source: null }) });
  if (state.period !== DEFAULT_PERIOD) chips.push({ key: 'period', name: `Okres: ${PERIOD_LABELS[state.period]}`, label: <>Okres: <strong>{PERIOD_LABELS[state.period]}</strong></>, remove: () => filter({ period: DEFAULT_PERIOD }) });

  const items = data?.items ?? [];
  const showSkeleton = (loading && !data && !error) || pageOutOfRange;

  // To samo API co w szczegółach (zapis z dziennikiem; 409, gdy status już jest taki albo zmienił się w trakcie zapisu).
  async function changeStatus(item: AdminInboxItem, status: ReportStatus) {
    if (busyId) return;
    setBusyId(item.id);
    setActionError(null);
    setNotice(null);
    try {
      const response = await fetch(`/api/threat-reports/inbox/${item.id}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        setActionError(typeof body?.message === 'string' ? body.message : 'Nie udało się zmienić statusu.');
      } else {
        // Wiersz może zniknąć z listy (filtr statusu) - fokus na komunikat, nie na <body>.
        setNotice(`Oznaczono: ${STATUS_LABELS[status]}`);
        requestAnimationFrame(() => noticeRef.current?.focus());
      }
      // Sukces i konflikt: lista i liczniki od nowa (konflikt = pokazujemy aktualny stan).
      setReloadKey((key) => key + 1);
    } catch {
      setActionError('Nie udało się połączyć z serwerem. Spróbuj ponownie.');
    } finally {
      setBusyId(null);
    }
  }

  // Zaznaczone wiersze tej strony (zaznaczenie nie przeżywa zmiany listy - po zmianie statusu wiersz może zniknąć).
  const marked = items.filter((item) => selected.has(item.id));
  const csvName = () => `zgloszenia-${zonedDayKey(new Date(), timezone)}.csv`;

  /** „Eksportuj raport”: wszystkie zgłoszenia pasujące do filtrów (nie tylko bieżąca strona) - osobne zapytanie do API. */
  async function exportAll() {
    if (exporting) return;
    // Wpisane, jeszcze niewysłane szukanie idzie razem z eksportem (jak przy zmianie filtra) - plik zgadza się z tym, co w polu.
    const current = { ...state, q: search.trim() };
    if (current.q !== state.q) filter({});
    setExporting(true);
    setActionError(null);
    setNotice(null);
    try {
      const response = await fetch(`/api/threat-reports/inbox/export?${inboxExportQuery(current)}`, { cache: 'no-store' });
      const body = (await response.json().catch(() => null)) as (AdminInboxExport & { message?: string }) | null;
      if (!response.ok || !body || !Array.isArray(body.items)) {
        setActionError(typeof body?.message === 'string' ? body.message : 'Nie udało się przygotować raportu.');
        return;
      }
      downloadCsv(csvName(), reportsCsv(body.items, timezone));
      setNotice(
        body.truncated
          ? `Pobrano pierwsze ${body.items.length} z ${body.total} zgłoszeń. Zawęź filtry, żeby pobrać pozostałe.`
          : `Pobrano raport: ${body.items.length} ${reportsWord(body.items.length)}.`,
      );
      requestAnimationFrame(() => noticeRef.current?.focus());
    } catch {
      setActionError('Nie udało się połączyć z serwerem. Spróbuj ponownie.');
    } finally {
      setExporting(false);
    }
  }

  const columns: RowColumn<AdminInboxItem>[] = [
    { key: 'message', header: 'Wiadomość', cell: (item) => <Subject item={item} timezone={timezone} /> },
    {
      key: 'source',
      header: 'Źródło',
      // Od 1360 px; węziej źródło stoi pod tematem (`Subject`) - inaczej kolumna wiadomości nie miałaby miejsca obok menu bocznego.
      className: 'hidden [@media(min-width:1360px)]:table-cell w-[210px]',
      cell: (item) => {
        const source = item.source ?? 'WEB';
        const Icon = SOURCE_ICONS[source];
        return (
          <span className="flex items-center gap-2">
            <Icon size={16} aria-hidden="true" className="shrink-0 text-muted" />
            {SOURCE_LABELS[source]}
          </span>
        );
      },
    },
    {
      key: 'createdAt',
      header: 'Zgłoszono',
      sortKey: 'createdAt',
      hideOnPhone: true,
      className: 'md:w-[180px]',
      cellClassName: 'tabular-nums',
      cell: (item) => <time dateTime={item.createdAt}>{formatDateTime(item.createdAt, timezone)}</time>,
    },
    {
      key: 'status',
      header: 'Status',
      sortKey: 'status',
      className: 'w-[108px] sm:w-[136px]',
      cell: (item) => <Pill tone={STATUS_TONES[item.status]}>{STATUS_LABELS[item.status]}</Pill>,
    },
  ];

  // Pasek w ramce listy (D-314): status z licznikami po lewej, szukanie, źródło i okres po prawej; chipy aktywnych filtrów pod spodem.
  // Układ D-338 (makieta „new desig”, jak Kampanie D-333): zakładki statusu z licznikami zamiast przełącznika segmentowego.
  const toolbar = (
    <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2 border-b border-border px-4 sm:px-5">
      <Tabs
        label="Filtr statusu"
        inline
        value={state.status ?? ALL}
        // Drugi klik w wybraną zakładkę zdejmuje filtr - jak w dawnym przełączniku (D-292).
        // Klik w aktywne „Wszystkie” nic nie robi (bez pustego wpisu w historii i powrotu na stronę 1 - jak SegmentFilter).
        onChange={(key) => {
          if (key === ALL && state.status === null) return;
          filter({ status: key === ALL || key === state.status ? null : key });
        }}
        // Liczba nieznana (wczytywanie, błąd) = „–”, nie brak licznika - zakładki nie zmieniają szerokości po nadejściu danych.
        items={[
          { key: ALL, label: 'Wszystkie', count: counts ? periodTotal : '–' },
          ...REPORT_STATUSES.map((status) => ({ key: status, label: STATUS_LABELS[status], count: counts ? counts[status] : ('–' as const) })),
        ]}
      />
      <div className="grid w-full grid-cols-2 gap-2.5 pb-3 pt-1 sm:w-auto sm:pt-3 lg:flex">
        <div className="col-span-2 lg:w-[240px]">
          <label htmlFor={SEARCH_ID} className="sr-only">
            Szukaj po temacie lub nadawcy
          </label>
          <SearchInput
            id={SEARCH_ID}
            name="q"
            autoComplete="off"
            spellCheck={false}
            maxLength={INBOX_SEARCH_MAX}
            placeholder="Szukaj…"
            value={search}
            onChange={(event) => onSearchChange(event.target.value)}
          />
        </div>
        <label className="sr-only" htmlFor="zgloszenia-zrodlo">
          Źródło
        </label>
        <SelectField
          id="zgloszenia-zrodlo"
          name="zrodlo"
          autoComplete="off"
          value={state.source ?? ''}
          onChange={(event) => filter({ source: (event.target.value || null) as ReportSource | null })}
          className="min-w-0"
        >
          <option value="" className="bg-field text-ink">
            Źródło: wszystkie
          </option>
          {(Object.keys(SOURCE_LABELS) as ReportSource[]).map((source) => (
            <option key={source} value={source} className="bg-field text-ink">
              {SOURCE_LABELS[source]}
            </option>
          ))}
        </SelectField>
        <label className="sr-only" htmlFor="zgloszenia-okres">
          Okres
        </label>
        <SelectField
          id="zgloszenia-okres"
          name="okres"
          autoComplete="off"
          value={state.period}
          onChange={(event) => filter({ period: event.target.value as InboxPeriod })}
          className="min-w-0"
        >
          {(Object.keys(PERIOD_LABELS) as InboxPeriod[]).map((period) => (
            <option key={period} value={period} className="bg-field text-ink">
              {PERIOD_LABELS[period]}
            </option>
          ))}
        </SelectField>
      </div>
      {chips.length > 0 && (
        <div className="basis-full pb-3">
          <FilterChips chips={chips} onClear={clearFilters} />
        </div>
      )}
    </div>
  );
  const selectionBar = marked.length > 0 && (
    <div role="group" aria-label="Zaznaczone zgłoszenia" className="flex flex-wrap items-center gap-2.5 border-b border-border bg-raised px-4 py-3 sm:px-5">
      <p className="mr-auto text-sm font-semibold tabular-nums">
        Zaznaczono: {marked.length} {reportsWord(marked.length)}
      </p>
      <Button variant="secondary" onClick={() => downloadCsv(csvName(), reportsCsv(marked, timezone))}>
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
  );

  return (
    // Karty i ramka listy z promieniem 12 px jak pozostałe strony wg makiet (D-351..D-354).
    <div className="[--r-card:12px]">
      {/* W dymku „i” tylko to, czego nie widać na ekranie (D-313). */}
      <PageHeader
        large
        title="Zgłoszenia"
        subtitle={REPORTS_SUBTITLE}
        info="Zgłoszenia ćwiczebnych symulacji nie trafiają na tę listę. Raport zawiera wszystkie zgłoszenia pasujące do filtrów - bez treści wiadomości i bez danych zgłaszających."
        actions={
          <>
            {/* Dziennik eksportów (D-359) - neutralny przycisk obok głównej akcji. */}
            <ExportHistory timezone={timezone} />
            {/* Jedyny fioletowy przycisk nagłówka (makieta D-355); „Zgłoś podejrzany mail” jest w menu bocznym. */}
            <Button onClick={() => void exportAll()} disabled={exporting || !data || data.total === 0 || Boolean(error)}>
              <Download size={16} aria-hidden="true" />
              {exporting ? 'Przygotowuję…' : 'Eksportuj raport'}
            </Button>
          </>
        }
      />

      {/* Karty z liczników okresu (te same co w zakładkach). W trakcie wczytywania wyszarzone jak lista - liczby mogą być jeszcze
          z poprzedniego okresu, a podpis już z nowego. */}
      <div aria-busy={loading} className={loading && data ? 'opacity-60 transition-opacity motion-reduce:transition-none' : undefined}>
        <ReportStats counts={counts} periodLabel={PERIOD_LABELS[state.period]} />
      </div>

      {actionError && (
        <p role="alert" className="mb-4 rounded-btn bg-danger-soft px-3 py-2 text-sm font-semibold text-danger-ink">
          {actionError}
        </p>
      )}
      {notice && (
        <p ref={noticeRef} tabIndex={-1} className="mb-4 rounded-btn bg-success-soft px-3 py-2 text-sm font-semibold text-success-ink outline-none">
          {notice}
        </p>
      )}

      {/* Szkielet tylko przy pierwszym wczytaniu i stronie spoza zakresu - to inne drzewo niż RowList, więc pole szukania montuje się
          wtedy od nowa (nikt jeszcze w nim nie pisze). Błąd API pokazuje się w ramce pod paskiem: filtry zostają, fokus też. */}
      {showSkeleton && !error ? (
        <RowListSkeleton label="Wczytywanie zgłoszeń…" toolbar={toolbar} />
      ) : (
        <div aria-busy={loading} className={loading ? 'opacity-60 transition-opacity motion-reduce:transition-none' : undefined}>
          {/* Pusty wynik pod tym samym paskiem (`empty`) - pole szukania nie jest montowane od nowa i nie traci fokusu. */}
          <RowList
            label="Zgłoszenia podejrzanych wiadomości"
            columns={columns}
            rows={error ? [] : items}
            rowKey={(item) => item.id}
            rowClassName={(item) => (isOpen(item) ? OPEN_ROW : CLOSED_ROW)}
            rowTestId="report-row"
            // Domyślna kolejność (do weryfikacji na górze) nie jest sortowaniem po jednej kolumnie - bez strzałki i bez `aria-sort`
            // (makieta ma strzałkę przy „Zgłoszono”, ale czytnik ogłaszałby nieprawdę).
            sort={state.sort === 'triage' ? null : state.sort}
            onSort={(next) => navigate({ ...state, sort: next as InboxSort, page: 1 })}
            selection={{ selected, onChange: setSelected, rowLabel: (item) => (item.subject ? untrustedText(item.subject) : PURGED_SUBJECT) }}
            actionsClassName="w-[52px] sm:w-[60px] xl:w-[178px]"
            actionsHeaderClassName="sr-only xl:not-sr-only xl:block xl:px-3 xl:text-right xl:text-[13px] xl:font-medium xl:text-muted"
            toolbar={
              <>
                {toolbar}
                {selectionBar}
              </>
            }
            empty={
              error ? (
                <div role="alert" className="flex flex-wrap items-center justify-between gap-3 bg-danger-soft px-5 py-4 text-sm font-semibold text-danger-ink">
                  <span>{error}</span>
                  <Button variant="secondary" size="sm" onClick={() => setReloadKey((key) => key + 1)}>
                    Spróbuj ponownie
                  </Button>
                </div>
              ) : data ? (
                <EmptyState hasAny={data.hasAny} filtersActive={filtersActive} onClear={clearFilters} onAllTime={() => filter({ period: 'all' })} period={state.period} />
              ) : null
            }
            footer={
              data ? (
                // Zakres ze strony WCZYTANYCH danych (nie klikniętej) - w trakcie wczytywania stopka zgadza się z widocznymi wierszami.
                // Bez regionu live: liczbę wyników ogłasza `role="status"` niżej (z liczbą w okresie).
                <TableFooter
                  live={false}
                  summary={rangeLabel(data.page, data.pageSize, items.length, data.total, reportsWord(data.total, true))}
                  pagination={pages > 1 ? <Pagination page={page} pages={pages} onPage={(next) => navigate({ ...state, page: next })} label="Strony listy zgłoszeń" /> : undefined}
                />
              ) : undefined
            }
            actions={(item) => {
              const menu: RowMenuItem[] = [{ label: 'Otwórz zgłoszenie', onSelect: () => router.push(`/reports/${item.id}`) }];
              // Bez bieżącego statusu i bez „Nowe” (powrót do nowego to nie krok analizy).
              for (const status of REPORT_STATUSES) {
                if (status === item.status || status === 'NEW') continue;
                menu.push({ label: `Oznacz: ${STATUS_LABELS[status]}`, disabled: busyId !== null, onSelect: () => void changeStatus(item, status) });
              }
              const label = item.subject ? untrustedText(item.subject) : PURGED_SUBJECT;
              const open = isOpen(item);
              return (
                <div className="flex items-center justify-end gap-1.5">
                  {/* Przycisk od 1280 px; węziej to samo daje temat (link) i „Otwórz zgłoszenie” w menu. */}
                  <Link
                    href={`/reports/${item.id}`}
                    aria-label={`${open ? 'Analizuj' : 'Szczegóły'}: ${label}`}
                    className={`${buttonClasses(open ? 'primary' : 'secondary', 'sm')} hidden xl:inline-flex`}
                  >
                    {open ? 'Analizuj' : 'Szczegóły'}
                    {open && <ArrowRight size={14} aria-hidden="true" />}
                  </Link>
                  <RowMenu label={label} items={menu} />
                </div>
              );
            }}
          />
        </div>
      )}
      {/* Liczba wyników dla czytnika ekranu po zmianie filtra (z liczbą w okresie, której nie ma w stopce). */}
      <p role="status" aria-live="polite" className="sr-only">
        {data && !error ? (periodTotal !== null && periodTotal !== data.total ? `${data.total} z ${periodTotal} zgłoszeń` : `${data.total} ${reportsWord(data.total)}`) : ''}
      </p>
    </div>
  );
}

/** „zgłoszenie / zgłoszenia / zgłoszeń”; po „z N” (stopka) zawsze dopełniacz: „z 1 zgłoszenia”, „z 5 zgłoszeń”. */
function reportsWord(count: number, genitive = false): string {
  return genitive ? plural(count, 'zgłoszenia', 'zgłoszeń', 'zgłoszeń') : plural(count, 'zgłoszenie', 'zgłoszenia', 'zgłoszeń');
}

/**
 * Temat (link do szczegółów - Ctrl+klik otwiera nową kartę) i nadawca. Bez linku na cały wiersz (D-355): wiersz ma pole wyboru i
 * przyciski. Telefon: źródło i data (kolumny schowane) w trzeciej linii.
 */
function Subject({ item, timezone }: { item: AdminInboxItem; timezone?: string }) {
  const subject = item.subject ? untrustedText(item.subject) : '';
  const sender = item.senderText ? untrustedText(item.senderText) : item.senderDomain ? `domena: ${untrustedText(item.senderDomain)}` : '-';
  return (
    <div className="min-w-0">
      <Link href={`/reports/${item.id}`} className={`line-clamp-1 min-w-0 font-semibold text-ink [overflow-wrap:anywhere] hover:text-accent ${FOCUS_RING}`}>
        <bdi>{subject || PURGED_SUBJECT}</bdi>
      </Link>
      <p className="mt-0.5 truncate text-[13px] text-muted">
        <bdi>{sender}</bdi>
      </p>
      {/* Data do 768 px, źródło do 1360 px - potem mają własne kolumny. */}
      <p className="mt-0.5 truncate text-[13px] text-muted [@media(min-width:1360px)]:hidden">
        <span className="md:hidden">
          <time dateTime={item.createdAt} className="tabular-nums">
            {formatDateTime(item.createdAt, timezone)}
          </time>
          {' · '}
        </span>
        {item.source ? SOURCE_LABELS[item.source] : SOURCE_LABELS.WEB}
      </p>
    </div>
  );
}

function EmptyState({
  hasAny,
  filtersActive,
  period,
  onClear,
  onAllTime,
}: {
  hasAny: boolean;
  filtersActive: boolean;
  period: InboxPeriod;
  onClear: () => void;
  onAllTime: () => void;
}) {
  if (!hasAny) {
    return (
      <div className="px-5 py-12 text-center">
        <h2 className="text-base font-bold text-ink">Nikt jeszcze nie zgłosił podejrzanej wiadomości</h2>
        <p className="mx-auto mt-1.5 max-w-xl text-sm text-muted">
          Pracownicy zgłaszają maile przyciskiem „Zgłoś podejrzany mail” w menu panelu albo przyciskiem „Zgłoś phishing” w Outlooku. Każde
          zgłoszenie pojawi się tutaj.
        </p>
      </div>
    );
  }
  // Tylko okres domyślny (bez innych filtrów) - zgłoszenia są, ale starsze.
  const onlyPeriod = !filtersActive && period !== 'all';
  return (
    <div className="px-5 py-12 text-center">
      <h2 className="text-base font-bold text-ink">{onlyPeriod ? 'Brak zgłoszeń w tym okresie' : 'Nic nie pasuje do filtrów'}</h2>
      <p className="mx-auto mt-1.5 max-w-xl text-sm text-muted">
        {onlyPeriod ? 'Starsze zgłoszenia zobaczysz po wybraniu dłuższego okresu.' : 'Zmień kryteria albo wyczyść filtry, żeby zobaczyć wszystkie zgłoszenia.'}
      </p>
      <Button variant="secondary" className="mt-4" onClick={onlyPeriod ? onAllTime : onClear}>
        {onlyPeriod ? 'Pokaż cały okres' : 'Wyczyść filtry'}
      </Button>
    </div>
  );
}
