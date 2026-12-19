import type { CampaignStatus } from '@/lib/phishing-types';

// Stan listy kampanii w adresie (D-293): `?status=&q=&testowe=&strona=&ile=`. Wartości po polsku; domyślne (wszystkie, strona 1, 25) pomijane.
// Lista ma najwyżej kilkaset pozycji (API: 500 najnowszych), więc filtr i stronicowanie liczą się po stronie klienta.

/**
 * Zakładki statusu (anulowane widać tylko na liście „wszystkie”). `NOT_SENT` (D-333) to zakończona kampania bez ani jednej wysłanej
 * wiadomości - na liście ma pigułkę „Nie wysłano” (D-302) i NIE liczy się do „Zakończonych”.
 */
export const FILTER_STATUSES = ['RUNNING', 'SCHEDULED', 'COMPLETED', 'NOT_SENT'] as const satisfies readonly (CampaignStatus | 'NOT_SENT')[];
export type FilterStatus = (typeof FILTER_STATUSES)[number];

export const STATUS_PARAM: Record<FilterStatus, string> = { RUNNING: 'trwajace', SCHEDULED: 'zaplanowane', COMPLETED: 'zakonczone', NOT_SENT: 'nie-wyslano' };
export const PAGE_SIZES = [25, 50, 100] as const;
export type PageSize = (typeof PAGE_SIZES)[number];
export const DEFAULT_PAGE_SIZE: PageSize = 25;

/** Sortowanie listy (po stronie klienta, D-302); `-` = malejąco. Domyślnie kolejność z API (najnowsze). */
export const CAMPAIGN_SORTS = ['name', '-name', 'recipients', '-recipients', 'window', '-window', 'clicked', '-clicked', 'submitted', '-submitted', 'reported', '-reported', 'status', '-status'] as const;
export type CampaignSort = (typeof CAMPAIGN_SORTS)[number];

/** Nagłówek strony (D-333) - wspólny dla listy i stanu błędu strony serwerowej (stałe tutaj, nie w komponencie 'use client'). */
export const CAMPAIGNS_SUBTITLE = 'Planowanie symulacji phishingu, analiza kliknięć i zgłaszalności zagrożeń';
/** Nagłówek kreatora (D-336). Bez linków pośrednich - w kreatorze każdy link w aplikacji przechodzi przez ostrzeżenie o niezapisanych danych. */
export const NEW_CAMPAIGN_BREADCRUMBS = [{ label: 'Symulacje' }, { label: 'Kampanie' }, { label: 'Nowa kampania' }] as const;
/** Podtytuł kroku 1 - wspólny dla kreatora i szkieletu ładowania (bez przeskoku tekstu po wczytaniu). */
export const NEW_CAMPAIGN_FIRST_STEP = 'Krok 1 z 4 · Wybierz szablon wiadomości i nazwij kampanię';

/** Najdłuższa fraza szukania brana z adresu. */
export const MAX_CAMPAIGN_QUERY_LENGTH = 100;

/** Zakładka „Szkice” (D-357): `?status=szkice` - osobna lista (szkice to nie kampanie i nie mają statusu kampanii). */
export const DRAFTS_PARAM = 'szkice';
/** Kreator otwarty na szkicu. */
export const draftHref = (id: string) => `/dashboard/phishing/campaigns/new?szkic=${encodeURIComponent(id)}`;

export interface CampaignsState {
  /** Zakładka „Szkice”; wtedy `status` jest null. */
  drafts: boolean;
  status: FilterStatus | null;
  sort: CampaignSort | null;
  page: number;
  pageSize: PageSize;
  /** Fraza w nazwie kampanii albo szablonu (`?q=`, D-314). */
  query: string;
  /** „Ukryj testowe” (`?testowe=ukryj`, D-353). */
  hideTests: boolean;
}

export function parseCampaignsState(params: URLSearchParams | null): CampaignsState {
  const get = (name: string) => params?.get(name) ?? null;
  const status = (Object.entries(STATUS_PARAM) as [FilterStatus, string][]).find(([, value]) => value === get('status'))?.[0] ?? null;
  const page = Number(get('strona'));
  const size = Number(get('ile'));
  const sort = get('sort');
  return {
    drafts: get('status') === DRAFTS_PARAM,
    status,
    sort: (CAMPAIGN_SORTS as readonly string[]).includes(sort ?? '') ? (sort as CampaignSort) : null,
    page: Number.isInteger(page) && page >= 1 ? page : 1,
    pageSize: (PAGE_SIZES as readonly number[]).includes(size) ? (size as PageSize) : DEFAULT_PAGE_SIZE,
    query: (get('q') ?? '').slice(0, MAX_CAMPAIGN_QUERY_LENGTH),
    hideTests: get('testowe') === 'ukryj',
  };
}

/** Adres dla stanu (bez wartości domyślnych, stała kolejność parametrów). */
export function campaignsSearch(state: CampaignsState): string {
  const params = new URLSearchParams();
  if (state.drafts) params.set('status', DRAFTS_PARAM);
  else if (state.status) params.set('status', STATUS_PARAM[state.status]);
  const query = state.query.trim();
  if (query) params.set('q', query);
  // „Ukryj testowe” i sortowanie dotyczą kampanii - na liście szkiców nie ma ich w adresie.
  if (state.hideTests && !state.drafts) params.set('testowe', 'ukryj');
  if (state.sort && !state.drafts) params.set('sort', state.sort);
  if (state.page > 1) params.set('strona', String(state.page));
  if (state.pageSize !== DEFAULT_PAGE_SIZE) params.set('ile', String(state.pageSize));
  const text = params.toString();
  return text ? `?${text}` : '';
}
