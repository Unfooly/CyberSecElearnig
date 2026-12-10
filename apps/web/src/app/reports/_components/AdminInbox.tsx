'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Mail, Search, ShieldCheck, TriangleAlert, X } from 'lucide-react';
import Button, { FOCUS_RING } from '@/components/ui/Button';
import Pill from '@/components/ui/Pill';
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
  type ReportSource,
  type ReportStatus,
} from '@/lib/threat-report-types';
import {
  DEFAULT_PERIOD,
  MAX_PAGE,
  PAGE_SIZES,
  hasActiveFilters,
  inboxApiQuery,
  inboxSearch,
  parseInboxState,
  untrustedText,
  type InboxState,
  type PageSize,
} from './inbox-url';

const PERIOD_LABELS: Record<InboxPeriod, string> = { '30': 'Ostatnie 30 dni', '90': 'Ostatnie 90 dni', '365': 'Ostatni rok', all: 'Cały okres' };
const SEARCH_DEBOUNCE_MS = 300;
const PURGED_SUBJECT = '(treść usunięta po 90 dniach)';

// Kafelki statusów (makieta zgłoszeń v2): ikona na miękkim tle w kolorze stanu (tekst i ikony w kolorach *-ink, D-290).
const TILES: Record<ReportStatus, { icon: typeof Mail; box: string }> = {
  NEW: { icon: Mail, box: 'bg-accent-soft text-accent' },
  IN_REVIEW: { icon: Search, box: 'bg-warning-soft text-warning' },
  THREAT: { icon: TriangleAlert, box: 'bg-danger-soft text-danger' },
  SAFE: { icon: ShieldCheck, box: 'bg-success-soft text-success' },
};

const CONTROL = `h-11 rounded-btn border border-border-strong bg-field px-3.5 text-[15px] text-ink ${FOCUS_RING}`;

/**
 * Skrzynka zgłoszeń ORG_ADMIN v2 (makiety zgłoszenia-wszystkie / zgłoszenia-filtr-nowe, D-292): kafelki statusów jako filtry (liczby
 * w wybranym okresie), szukanie po temacie i nadawcy, źródło, okres, sortowanie i stronicowanie po stronie serwera, stan w adresie.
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

  const chips: { key: string; label: ReactNode; remove: () => void; name: string }[] = [];
  if (state.status) chips.push({ key: 'status', name: `Status: ${STATUS_LABELS[state.status]}`, label: <>Status: <strong>{STATUS_LABELS[state.status]}</strong></>, remove: () => filter({ status: null }) });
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

  const sortBy = (column: 'createdAt' | 'status') => {
    const next = column === 'createdAt' ? (state.sort === '-createdAt' ? 'createdAt' : '-createdAt') : state.sort === 'status' ? '-status' : 'status';
    navigate({ ...state, sort: next, page: 1 });
  };
  const ariaSort = (column: 'createdAt' | 'status') =>
    state.sort === column ? 'ascending' : state.sort === `-${column}` ? 'descending' : undefined;

  const items = data?.items ?? [];
  const showSkeleton = (loading && !data && !error) || pageOutOfRange;

  return (
    <div className="space-y-5">
      {/* Kafelki statusów: przyciski filtra (aria-pressed); liczby w wybranym okresie, niezależne od szukania i źródła. */}
      <div role="group" aria-label="Filtr statusu" className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        {REPORT_STATUSES.map((status) => {
          const active = state.status === status;
          const { icon: Icon, box } = TILES[status];
          const count = data?.counts?.[status];
          return (
            <button
              key={status}
              type="button"
              aria-pressed={active}
              onClick={() => filter({ status: active ? null : status })}
              className={`flex min-h-[84px] items-stretch overflow-hidden rounded-[18px] border bg-surface text-left transition-colors motion-reduce:transition-none ${FOCUS_RING} ${
                active ? 'border-accent-solid ring-1 ring-accent-solid' : 'border-border hover:border-border-strong hover:bg-raised'
              }`}
            >
              <span aria-hidden="true" className={`flex w-14 shrink-0 items-center justify-center sm:w-[70px] ${box}`}>
                <Icon size={22} strokeWidth={2} />
              </span>
              <span className="flex min-w-0 flex-col justify-center px-4 py-3">
                <span className="text-[26px] font-extrabold leading-none tabular-nums">{count ?? '–'}</span>
                <span className="mt-1 truncate text-sm text-muted">{STATUS_LABELS[status]}</span>
              </span>
            </button>
          );
        })}
      </div>

      <section aria-label="Lista zgłoszeń" className="overflow-hidden rounded-[22px] border border-border bg-surface">
        <div className="space-y-3 border-b border-border p-4 sm:p-5">
          <div className="flex flex-col gap-3 md:flex-row">
            <div className="relative min-w-0 flex-1">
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
                placeholder="Szukaj po temacie lub nadawcy…"
                value={search}
                onChange={(event) => onSearchChange(event.target.value)}
                className={`${CONTROL} w-full pl-10 placeholder:text-muted-2`}
              />
            </div>
            <div className="grid grid-cols-2 gap-3 md:flex">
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
          </div>
          {chips.length > 0 && (
            <ul aria-label="Aktywne filtry" className="flex flex-wrap items-center gap-2">
              {chips.map((chip) => (
                <li key={chip.key}>
                  <button
                    type="button"
                    onClick={chip.remove}
                    aria-label={`Usuń filtr ${chip.name}`}
                    className={`inline-flex min-h-9 max-w-full items-center gap-1.5 rounded-[8px] bg-raised px-3 text-[13px] hover:bg-hover ${FOCUS_RING}`}
                  >
                    {chip.label}
                    <X size={14} aria-hidden="true" />
                  </button>
                </li>
              ))}
              <li>
                <button type="button" onClick={clearFilters} className={`min-h-9 rounded px-1 text-[13px] font-semibold text-accent underline underline-offset-[3px] hover:no-underline ${FOCUS_RING}`}>
                  Wyczyść filtry
                </button>
              </li>
            </ul>
          )}
        </div>

        {error ? (
          <div role="alert" className="m-5 flex flex-wrap items-center justify-between gap-3 rounded-btn bg-danger-soft px-4 py-3 text-sm font-semibold text-danger">
            <span>{error}</span>
            <Button variant="secondary" size="sm" onClick={() => setReloadKey((key) => key + 1)}>
              Spróbuj ponownie
            </Button>
          </div>
        ) : showSkeleton ? (
          <Skeleton />
        ) : data && items.length === 0 ? (
          <div aria-busy={loading} className={loading ? 'opacity-60 transition-opacity motion-reduce:transition-none' : undefined}>
            <EmptyState hasAny={data.hasAny} filtersActive={filtersActive} onClear={clearFilters} onAllTime={() => filter({ period: 'all' })} period={state.period} />
          </div>
        ) : (
          <div aria-busy={loading} className={loading ? 'opacity-60 transition-opacity motion-reduce:transition-none' : undefined}>
            <table className="w-full table-fixed border-collapse text-sm max-md:hidden">
              <caption className="sr-only">Zgłoszenia podejrzanych wiadomości</caption>
              <colgroup>
                <col />
                <col className="w-[190px]" />
                <col className="w-[150px]" />
                <col className="w-[180px]" />
              </colgroup>
              <thead>
                <tr className="border-b border-border text-left text-[13px] font-semibold">
                  <th scope="col" className="px-5 py-3">
                    Wiadomość
                  </th>
                  <th scope="col" className="px-3 py-3">
                    Źródło
                  </th>
                  <th scope="col" aria-sort={ariaSort('status')} className="px-3 py-1.5">
                    <SortButton label="Status" direction={ariaSort('status')} onClick={() => sortBy('status')} />
                  </th>
                  <th scope="col" aria-sort={ariaSort('createdAt')} className="px-3 py-1.5">
                    <SortButton label="Zgłoszono" direction={ariaSort('createdAt')} onClick={() => sortBy('createdAt')} />
                  </th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id} className="relative border-b border-border last:border-b-0 hover:bg-raised" data-testid="report-row">
                    <td className="px-5 py-3.5 align-top">
                      <Subject item={item} />
                    </td>
                    <td className="px-3 py-3.5 align-top text-muted">{item.source ? SOURCE_LABELS[item.source] : SOURCE_LABELS.WEB}</td>
                    <td className="px-3 py-3.5 align-top">
                      <Pill tone={STATUS_TONES[item.status]}>{STATUS_LABELS[item.status]}</Pill>
                    </td>
                    <td className="px-3 py-3.5 align-top text-muted tabular-nums">
                      <time dateTime={item.createdAt}>{formatDateTime(item.createdAt, timezone)}</time>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Telefon: lista zamiast tabeli; sortowanie z przycisków nagłówka jest na tablecie i komputerze. */}
            <ul className="divide-y divide-border md:hidden" aria-label="Zgłoszenia podejrzanych wiadomości">
              {items.map((item) => (
                <li key={item.id} className="relative px-4 py-3.5 hover:bg-raised">
                  <Subject item={item} />
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted">
                    <Pill tone={STATUS_TONES[item.status]}>{STATUS_LABELS[item.status]}</Pill>
                    <span>{item.source ? SOURCE_LABELS[item.source] : SOURCE_LABELS.WEB}</span>
                    <time dateTime={item.createdAt} className="tabular-nums">
                      {formatDateTime(item.createdAt, timezone)}
                    </time>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3.5 text-[13px] text-muted sm:px-5">
          <div className="flex flex-wrap items-center gap-4">
            <p role="status" aria-live="polite" className="tabular-nums">
              {data && !error ? (periodTotal !== null && periodTotal !== data.total ? `${data.total} z ${periodTotal} zgłoszeń` : `${data.total} ${plural(data.total)}`) : ''}
            </p>
            <label className="flex items-center gap-2">
              <span>Na stronę</span>
              <select
                name="ile"
                autoComplete="off"
                value={state.pageSize}
                onChange={(event) => navigate({ ...state, pageSize: Number(event.target.value) as PageSize, page: 1 })}
                className={`h-11 rounded-btn border border-border-strong bg-field px-2.5 text-ink ${FOCUS_RING}`}
              >
                {PAGE_SIZES.map((size) => (
                  <option key={size} value={size} className="bg-field text-ink">
                    {size}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {data && pages > 1 && <Pagination page={Math.min(state.page, pages)} pages={pages} onPage={(page) => navigate({ ...state, page })} />}
        </footer>
      </section>
    </div>
  );
}

function plural(count: number): string {
  if (count === 1) return 'zgłoszenie';
  const lastTwo = count % 100;
  const last = count % 10;
  return last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14) ? 'zgłoszenia' : 'zgłoszeń';
}

/** Temat (link na cały wiersz - Ctrl+klik otwiera nową kartę) i nadawca. Kropka przy nowych - stan i tak podaje plakietka statusu. */
function Subject({ item }: { item: AdminInboxItem }) {
  const subject = item.subject ? untrustedText(item.subject) : '';
  const sender = item.senderText ? untrustedText(item.senderText) : item.senderDomain ? `domena: ${untrustedText(item.senderDomain)}` : '-';
  return (
    <div className="min-w-0">
      <div className="flex items-start gap-2">
        {item.status === 'NEW' && <span aria-hidden="true" className="mt-[7px] h-2 w-2 shrink-0 rounded-full bg-accent" />}
        <Link
          href={`/reports/${item.id}`}
          className={`line-clamp-2 min-w-0 font-bold text-ink [overflow-wrap:anywhere] after:absolute after:inset-0 after:content-[''] hover:text-accent ${FOCUS_RING}`}
        >
          <bdi>{subject || PURGED_SUBJECT}</bdi>
        </Link>
      </div>
      <p className={`mt-0.5 truncate text-[13px] text-muted ${item.status === 'NEW' ? 'pl-4' : ''}`}>
        <bdi>{sender}</bdi>
      </p>
    </div>
  );
}

function SortButton({ label, direction, onClick }: { label: string; direction: 'ascending' | 'descending' | undefined; onClick: () => void }) {
  const Icon = direction === 'ascending' ? ArrowUp : ArrowDown;
  return (
    <button type="button" onClick={onClick} className={`inline-flex min-h-11 items-center gap-1.5 rounded px-2 -ml-2 font-semibold hover:text-ink ${FOCUS_RING}`}>
      {label}
      <Icon size={14} aria-hidden="true" className={direction ? 'text-ink' : 'text-muted-2'} />
    </button>
  );
}

function Pagination({ page, pages, onPage }: { page: number; pages: number; onPage: (page: number) => void }) {
  const numbers = Array.from(new Set([1, page - 1, page, page + 1, pages].filter((value) => value >= 1 && value <= pages))).sort((a, b) => a - b);
  const button = `inline-flex h-11 min-w-11 items-center justify-center rounded-btn border px-2 text-sm font-semibold tabular-nums ${FOCUS_RING}`;
  return (
    <nav aria-label="Strony listy zgłoszeń">
      <ul className="flex items-center gap-1.5">
        <li>
          <button type="button" aria-label="Poprzednia strona" disabled={page <= 1} onClick={() => onPage(page - 1)} className={`${button} border-border-strong text-ink hover:bg-raised disabled:opacity-40`}>
            <ChevronLeft size={16} aria-hidden="true" />
          </button>
        </li>
        {numbers.map((value, index) => (
          <li key={value} className="flex items-center gap-1.5">
            {index > 0 && value - numbers[index - 1] > 1 && <span aria-hidden="true">…</span>}
            <button
              type="button"
              aria-label={`Strona ${value}`}
              aria-current={value === page ? 'page' : undefined}
              onClick={() => onPage(value)}
              className={`${button} ${value === page ? 'border-accent-solid bg-accent-solid text-white' : 'border-border-strong text-ink hover:bg-raised'}`}
            >
              {value}
            </button>
          </li>
        ))}
        <li>
          <button type="button" aria-label="Następna strona" disabled={page >= pages} onClick={() => onPage(page + 1)} className={`${button} border-border-strong text-ink hover:bg-raised disabled:opacity-40`}>
            <ChevronRight size={16} aria-hidden="true" />
          </button>
        </li>
      </ul>
    </nav>
  );
}

function Skeleton() {
  return (
    <div>
      <p role="status" className="sr-only">
        Wczytywanie zgłoszeń…
      </p>
      <ul aria-hidden="true" className="divide-y divide-border">
        {Array.from({ length: 5 }, (_, index) => (
          <li key={index} className="flex items-center gap-6 px-5 py-4">
            <span className="flex-1 space-y-2">
              <span className="block h-4 w-2/3 animate-pulse rounded bg-raised motion-reduce:animate-none" />
              <span className="block h-3 w-1/3 animate-pulse rounded bg-raised motion-reduce:animate-none" />
            </span>
            <span className="hidden h-4 w-28 animate-pulse rounded bg-raised motion-reduce:animate-none md:block" />
            <span className="hidden h-6 w-20 animate-pulse rounded-full bg-raised motion-reduce:animate-none md:block" />
            <span className="hidden h-4 w-28 animate-pulse rounded bg-raised motion-reduce:animate-none md:block" />
          </li>
        ))}
      </ul>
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
        <p className="text-base font-bold text-ink">Nikt jeszcze nie zgłosił podejrzanej wiadomości</p>
        <p className="mx-auto mt-1.5 max-w-xl text-sm text-muted">
          Pracownicy zgłaszają maile przyciskiem „Zgłoś podejrzany mail” w górnym menu panelu albo przyciskiem „Zgłoś phishing” w Outlooku. Każde
          zgłoszenie pojawi się tutaj.
        </p>
      </div>
    );
  }
  // Tylko okres domyślny (bez innych filtrów) - zgłoszenia są, ale starsze.
  const onlyPeriod = !filtersActive && period !== 'all';
  return (
    <div className="px-5 py-12 text-center">
      <p className="text-base font-bold text-ink">{onlyPeriod ? 'Brak zgłoszeń w tym okresie' : 'Nic nie pasuje do filtrów'}</p>
      <p className="mx-auto mt-1.5 max-w-xl text-sm text-muted">
        {onlyPeriod ? 'Starsze zgłoszenia zobaczysz po wybraniu dłuższego okresu.' : 'Zmień kryteria albo wyczyść filtry, żeby zobaczyć wszystkie zgłoszenia.'}
      </p>
      <Button variant="secondary" className="mt-4" onClick={onlyPeriod ? onAllTime : onClear}>
        {onlyPeriod ? 'Pokaż cały okres' : 'Wyczyść filtry'}
      </Button>
    </div>
  );
}
