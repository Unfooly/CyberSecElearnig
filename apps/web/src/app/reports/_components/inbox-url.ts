import { INBOX_SEARCH_MAX, type InboxPeriod, type InboxSort, type ReportSource, type ReportStatus } from '@/lib/threat-report-types';

// Stan listy zgłoszeń w adresie (D-292): `?status=&q=&zrodlo=&okres=&sort=&strona=&ile=`. Wartości po polsku dla czytelnego adresu;
// wartości domyślne (okres 90 dni, do weryfikacji na górze, strona 1, 25 na stronę) są pomijane. Nieznane wartości → domyślne.

export const STATUS_PARAM: Record<ReportStatus, string> = { NEW: 'nowe', IN_REVIEW: 'w-analizie', THREAT: 'zagrozenie', SAFE: 'bezpieczne' };
export const SOURCE_PARAM: Record<ReportSource, string> = { WEB: 'panel', OUTLOOK_ADDIN: 'outlook' };
export const PERIOD_PARAM: Record<InboxPeriod, string> = { '30': '30', '90': '90', '365': '365', all: 'wszystko' };
export const SORT_PARAM: Record<InboxSort, string> = { '-createdAt': '-zgloszono', createdAt: 'zgloszono', status: 'status', '-status': '-status', triage: 'do-weryfikacji' };
/** Nagłówek listy i szczegółów (D-338, makieta „new desig”). Moduł bez 'use client' - stałe czytają też komponenty serwerowe. */
export const REPORTS_SUBTITLE = 'Analiza podejrzanych wiadomości zgłoszonych przez pracowników';
export const REPORT_DETAIL_BREADCRUMBS = [{ label: 'Bezpieczeństwo' }, { label: 'Zgłoszenia', href: '/reports' }, { label: 'Szczegóły' }] as const;
export const PAGE_SIZES = [25, 50, 100] as const;
export type PageSize = (typeof PAGE_SIZES)[number];

export const DEFAULT_PERIOD: InboxPeriod = '90';
/** Domyślnie zgłoszenia do weryfikacji na górze (D-355, makieta); czyste sortowanie po dacie ma własną wartość w adresie. */
export const DEFAULT_SORT: InboxSort = 'triage';

/** Eksport: te same filtry co lista, bez stronicowania. */
export function inboxExportQuery(state: InboxState): string {
  const params = new URLSearchParams(inboxApiQuery(state));
  params.delete('page');
  params.delete('pageSize');
  return params.toString();
}
export const DEFAULT_PAGE_SIZE: PageSize = 25;
/** Limit API (`InboxQueryDto.page` max 500) - dalszych stron lista nie proponuje. */
export const MAX_PAGE = 500;

export interface InboxState {
  status: ReportStatus | null;
  q: string;
  source: ReportSource | null;
  period: InboxPeriod;
  sort: InboxSort;
  page: number;
  pageSize: PageSize;
}

function reverse<K extends string>(map: Record<K, string>, value: string | null): K | null {
  if (!value) return null;
  const found = (Object.entries(map) as [K, string][]).find(([, param]) => param === value);
  return found ? found[0] : null;
}

/** Odczyt stanu z adresu. Szukanie przycięte do limitu API; strona i rozmiar tylko z dozwolonych wartości. */
export function parseInboxState(params: URLSearchParams | null): InboxState {
  const get = (name: string) => params?.get(name) ?? null;
  const page = Number(get('strona'));
  const size = Number(get('ile'));
  return {
    status: reverse(STATUS_PARAM, get('status')),
    q: (get('q') ?? '').trim().slice(0, INBOX_SEARCH_MAX).trim(),
    source: reverse(SOURCE_PARAM, get('zrodlo')),
    period: reverse(PERIOD_PARAM, get('okres')) ?? DEFAULT_PERIOD,
    sort: reverse(SORT_PARAM, get('sort')) ?? DEFAULT_SORT,
    page: Number.isInteger(page) && page >= 1 && page <= MAX_PAGE ? page : 1,
    pageSize: (PAGE_SIZES as readonly number[]).includes(size) ? (size as PageSize) : DEFAULT_PAGE_SIZE,
  };
}

/** Adres strony dla stanu (bez wartości domyślnych). Kolejność parametrów stała - ten sam stan = ten sam adres. */
export function inboxSearch(state: InboxState): string {
  const params = new URLSearchParams();
  if (state.status) params.set('status', STATUS_PARAM[state.status]);
  if (state.q.trim()) params.set('q', state.q.trim());
  if (state.source) params.set('zrodlo', SOURCE_PARAM[state.source]);
  if (state.period !== DEFAULT_PERIOD) params.set('okres', PERIOD_PARAM[state.period]);
  if (state.sort !== DEFAULT_SORT) params.set('sort', SORT_PARAM[state.sort]);
  if (state.page > 1) params.set('strona', String(state.page));
  if (state.pageSize !== DEFAULT_PAGE_SIZE) params.set('ile', String(state.pageSize));
  const text = params.toString();
  return text ? `?${text}` : '';
}

/** Zapytanie do API (/api/threat-reports/inbox) dla stanu. */
export function inboxApiQuery(state: InboxState): string {
  const params = new URLSearchParams({ page: String(state.page), pageSize: String(state.pageSize), period: state.period, sort: state.sort });
  if (state.status) params.set('status', state.status);
  if (state.q.trim()) params.set('q', state.q.trim());
  if (state.source) params.set('source', state.source);
  return params.toString();
}

/** Czy są aktywne filtry poza domyślnymi (okres inny niż 90 dni też się liczy). */
export function hasActiveFilters(state: InboxState): boolean {
  return Boolean(state.status || state.q.trim() || state.source || state.period !== DEFAULT_PERIOD);
}

export { untrustedText } from '@/lib/untrusted-text';
