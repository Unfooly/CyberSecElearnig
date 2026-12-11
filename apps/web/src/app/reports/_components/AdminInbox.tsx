'use client';

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import Button, { FOCUS_RING } from '@/components/ui/Button';
import { FilterChips, Pagination, type FilterChip } from '@/components/ui/ListControls';
import PageHeader from '@/components/ui/PageHeader';
import Pill from '@/components/ui/Pill';
import { RowList, RowListSkeleton, RowMenu, type RowColumn, type RowMenuItem } from '@/components/ui/RowList';
import SegmentFilter from '@/components/ui/SegmentFilter';
import { formatDateTime } from '@/lib/datetime';
import {
  INBOX_SEARCH_MAX,
  REPORT_STATUSES,
  SOURCE_LABELS,
  STATUS_LABELS,
  STATUS_TONES,
  type AdminInbox as AdminInboxData,
  type AdminInboxItem,
  type InboxPeriod,
  type InboxSort,
  type ReportSource,
  type ReportStatus,
} from '@/lib/threat-report-types';
import {
  DEFAULT_PERIOD,
  MAX_PAGE,
  hasActiveFilters,
  inboxApiQuery,
  inboxSearch,
  parseInboxState,
  untrustedText,
  type InboxState,
} from './inbox-url';

const PERIOD_LABELS: Record<InboxPeriod, string> = { '30': 'Ostatnie 30 dni', '90': 'Ostatnie 90 dni', '365': 'Ostatni rok', all: 'Cały okres' };
const SEARCH_DEBOUNCE_MS = 300;
const PURGED_SUBJECT = '(treść usunięta po 90 dniach)';

const CONTROL = `h-11 rounded-btn border border-border-strong bg-field px-3.5 text-[15px] text-ink ${FOCUS_RING}`;
/**
 * Skrzynka zgłoszeń ORG_ADMIN (D-292; wygląd wg makiety „zgloszenia”, D-301): przełącznik statusu z licznikami w nagłówku (liczby
 * w wybranym okresie), szukanie po temacie i nadawcy, źródło, okres, sortowanie i stronicowanie po stronie serwera, stan w adresie;
 * lista wspólnym wzorem (`RowList`), akcje wiersza pod „•••” (otwarcie, zmiana statusu tym samym API co w szczegółach).
 * BEZ zgłaszającego (decyzja właściciela 2026-12-10: tożsamość tylko w audytowanych szczegółach). Treść z cudzych maili wyłącznie jako
 * tekst (React escapuje), bez znaków sterujących i wymuszeń kierunku, w <bdi>; żadnych linków z adresów ani ładowanych zasobów.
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

  function cancelPendingSearch() {
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = null;
  }
  /**
   * Stan listy żyje wyłącznie w adresie. Natywne pushState/replaceState (Next 14.2 synchronizuje z nimi useSearchParams, jak w D-291):
   * bez rundy do serwera, więc kafelki, listy i chipy zmieniają się od razu, a filtr nie ściga się z nawigacją routera.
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
  // Strona spoza zakresu (np. ze starego linku) - przejście na ostatnią istniejącą (do tego czasu szkielet, nie „nic nie pasuje”).
  const pageOutOfRange = Boolean(data && data.items.length === 0 && data.total > 0 && state.page > pages);
  useEffect(() => {
    if (pageOutOfRange) navigate({ ...state, page: pages }, 'replace');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageOutOfRange, pages]);

  const periodTotal = data ? REPORT_STATUSES.reduce((sum, status) => sum + (data.counts?.[status] ?? 0), 0) : null;
  const filtersActive = hasActiveFilters(state);
  const clearFilters = () => {
    cancelPendingSearch();
    setSearch('');
    navigate({ ...state, status: null, q: '', source: null, period: DEFAULT_PERIOD, page: 1 });
  };

  const chips: FilterChip[] = [];
  // Status nie ma chipa - wybrany status widać w przełączniku w nagłówku (makieta „zgloszenia”).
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

  const columns: RowColumn<AdminInboxItem>[] = [
    { key: 'message', header: 'Wiadomość', cell: (item) => <Subject item={item} timezone={timezone} /> },
    {
      key: 'source',
      header: 'Źródło',
      hideOnPhone: true,
      className: 'md:w-[190px]',
      cellClassName: 'text-muted',
      cell: (item) => (item.source ? SOURCE_LABELS[item.source] : SOURCE_LABELS.WEB),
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

  return (
    <div>
      {/* Nagłówek wg makiety „zgloszenia”: tytuł, przełącznik statusu z licznikami (w wybranym okresie, niezależne od szukania i źródła),
          szukanie. Treść o symulacjach - w dymku „i”. */}
      <PageHeader
        title="Zgłoszenia"
        info="Zgłoszenia pracowników do analizy. Liczby przy statusach dotyczą wybranego okresu. Zgłoszenia ćwiczebnych symulacji nie trafiają do tej listy."
        actions={
          <>
            <SegmentFilter
              label="Filtr statusu"
              value={state.status}
              onChange={(status) => filter({ status })}
              segments={[{ key: null, label: 'Wszystkie', count: periodTotal }, ...REPORT_STATUSES.map((status) => ({ key: status, label: STATUS_LABELS[status], count: data?.counts?.[status] }))]}
            />
            {/* !basis-full / sm:!basis-auto: nadpisują [&>*]:flex-1 akcji PageHeader (pełna linia na telefonie). */}
            <div className="relative !basis-full sm:w-[250px] sm:!basis-auto">
              <label htmlFor="zgloszenia-szukaj" className="sr-only">
                Szukaj po temacie lub nadawcy
              </label>
              <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3.5 top-[14px] text-muted" />
              <input
                id="zgloszenia-szukaj"
                name="q"
                type="search"
                autoComplete="off"
                spellCheck={false}
                maxLength={INBOX_SEARCH_MAX}
                placeholder="Szukaj…"
                value={search}
                onChange={(event) => onSearchChange(event.target.value)}
                className={`${CONTROL} w-full pl-10 placeholder:text-muted-2`}
              />
            </div>
          </>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2.5">
        <div className="grid w-full grid-cols-2 gap-2.5 sm:flex sm:w-auto">
          <label className="sr-only" htmlFor="zgloszenia-zrodlo">
            Źródło
          </label>
          <select
            id="zgloszenia-zrodlo"
            name="zrodlo"
            autoComplete="off"
            value={state.source ?? ''}
            onChange={(event) => filter({ source: (event.target.value || null) as ReportSource | null })}
            className={`${CONTROL} min-w-0 md:w-auto`}
          >
            <option value="" className="bg-field text-ink">
              Źródło: wszystkie
            </option>
            {(Object.keys(SOURCE_LABELS) as ReportSource[]).map((source) => (
              <option key={source} value={source} className="bg-field text-ink">
                {SOURCE_LABELS[source]}
              </option>
            ))}
          </select>
          <label className="sr-only" htmlFor="zgloszenia-okres">
            Okres
          </label>
          <select
            id="zgloszenia-okres"
            name="okres"
            autoComplete="off"
            value={state.period}
            onChange={(event) => filter({ period: event.target.value as InboxPeriod })}
            className={`${CONTROL} min-w-0 md:w-auto`}
          >
            {(Object.keys(PERIOD_LABELS) as InboxPeriod[]).map((period) => (
              <option key={period} value={period} className="bg-field text-ink">
                {PERIOD_LABELS[period]}
              </option>
            ))}
          </select>
        </div>
        <FilterChips chips={chips} onClear={clearFilters} />
      </div>

      {actionError && (
        <p role="alert" className="mb-4 rounded-btn bg-danger-soft px-3 py-2 text-sm font-semibold text-danger-ink">
          {actionError}
        </p>
      )}
      {notice && (
        <p ref={noticeRef} tabIndex={-1} role="status" className="mb-4 rounded-btn bg-success-soft px-3 py-2 text-sm font-semibold text-success-ink outline-none">
          {notice}
        </p>
      )}

      {error ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-btn bg-danger-soft px-4 py-3 text-sm font-semibold text-danger-ink">
          <span>{error}</span>
          <Button variant="secondary" size="sm" onClick={() => setReloadKey((key) => key + 1)}>
            Spróbuj ponownie
          </Button>
        </div>
      ) : showSkeleton ? (
        <RowListSkeleton label="Wczytywanie zgłoszeń…" />
      ) : data && items.length === 0 ? (
        <div aria-busy={loading} className={`rounded-card bg-surface ${loading ? 'opacity-60 transition-opacity motion-reduce:transition-none' : ''}`}>
          <EmptyState hasAny={data.hasAny} filtersActive={filtersActive} onClear={clearFilters} onAllTime={() => filter({ period: 'all' })} period={state.period} />
        </div>
      ) : (
        <div aria-busy={loading} className={loading ? 'opacity-60 transition-opacity motion-reduce:transition-none' : undefined}>
          <RowList
            label="Zgłoszenia podejrzanych wiadomości"
            columns={columns}
            rows={items}
            rowKey={(item) => item.id}
            rowClassName="relative hover:[&>td]:bg-raised"
            rowTestId="report-row"
            sort={state.sort}
            onSort={(next) => navigate({ ...state, sort: next as InboxSort, page: 1 })}
            actions={(item) => {
              const menu: RowMenuItem[] = [{ label: 'Otwórz zgłoszenie', onSelect: () => router.push(`/reports/${item.id}`) }];
              // Bez bieżącego statusu i bez „Nowe” (powrót do nowego to nie krok analizy).
              for (const status of REPORT_STATUSES) {
                if (status === item.status || status === 'NEW') continue;
                menu.push({ label: `Oznacz: ${STATUS_LABELS[status]}`, disabled: busyId !== null, onSelect: () => void changeStatus(item, status) });
              }
              return <RowMenu label={item.subject ? untrustedText(item.subject) : PURGED_SUBJECT} items={menu} />;
            }}
          />
        </div>
      )}
      {/* Liczba wyników tylko dla czytnika ekranu (na ekranie liczby są w przełączniku statusu - bez powtórzeń). */}
      <p role="status" aria-live="polite" className="sr-only">
        {data && !error ? (periodTotal !== null && periodTotal !== data.total ? `${data.total} z ${periodTotal} zgłoszeń` : `${data.total} ${plural(data.total)}`) : ''}
      </p>
      {data && !error && pages > 1 && (
        <div className="mt-5 flex justify-end">
          <Pagination page={Math.min(state.page, pages)} pages={pages} onPage={(page) => navigate({ ...state, page })} label="Strony listy zgłoszeń" />
        </div>
      )}
    </div>
  );
}

function plural(count: number): string {
  if (count === 1) return 'zgłoszenie';
  const lastTwo = count % 100;
  const last = count % 10;
  return last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14) ? 'zgłoszenia' : 'zgłoszeń';
}

/**
 * Temat (link na cały wiersz - Ctrl+klik otwiera nową kartę) i nadawca. Kropka przy nowych - stan i tak podaje plakietka statusu.
 * Telefon: źródło i data (kolumny schowane) w trzeciej linii.
 */
function Subject({ item, timezone }: { item: AdminInboxItem; timezone?: string }) {
  const subject = item.subject ? untrustedText(item.subject) : '';
  const sender = item.senderText ? untrustedText(item.senderText) : item.senderDomain ? `domena: ${untrustedText(item.senderDomain)}` : '-';
  return (
    <div className="min-w-0">
      <div className="flex items-start gap-2">
        {item.status === 'NEW' && <span aria-hidden="true" className="mt-[7px] h-2 w-2 shrink-0 rounded-full bg-accent" />}
        <Link
          href={`/reports/${item.id}`}
          className={`line-clamp-1 min-w-0 font-semibold text-ink [overflow-wrap:anywhere] after:absolute after:inset-0 after:content-[''] hover:text-accent ${FOCUS_RING}`}
        >
          <bdi>{subject || PURGED_SUBJECT}</bdi>
        </Link>
      </div>
      <p className={`mt-0.5 truncate text-[13px] text-muted ${item.status === 'NEW' ? 'pl-4' : ''}`}>
        <bdi>{sender}</bdi>
      </p>
      <p className={`mt-0.5 truncate text-[13px] text-muted md:hidden ${item.status === 'NEW' ? 'pl-4' : ''}`}>
        <time dateTime={item.createdAt} className="tabular-nums">
          {formatDateTime(item.createdAt, timezone)}
        </time>
        {' · '}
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
