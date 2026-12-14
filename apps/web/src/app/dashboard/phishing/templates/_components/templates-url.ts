import type { PhishingTemplate } from '@/lib/phishing-types';

// Stan galerii szablonów w adresie (D-295): `?typ=globalne|wlasne&q=<fraza>&strona=<n>`. Domyślne (wszystkie, bez frazy) pomijane.
// Szablonów jest najwyżej ~106 (6 globalnych + limit 100 własnych), więc filtr i szukanie działają po stronie klienta.

export type TemplateType = 'GLOBAL' | 'ORGANIZATION';
export const TYPE_PARAM: Record<TemplateType, string> = { GLOBAL: 'globalne', ORGANIZATION: 'wlasne' };
/** Najdłuższa fraza szukania brana z adresu (dłuższa nie ma sensu dla nazwy i tematu). */
export const MAX_QUERY_LENGTH = 100;

/** Nagłówek galerii (D-334) - wspólny dla listy i szkieletu ładowania (stałe tutaj, nie w komponencie 'use client'). */
export const TEMPLATES_BREADCRUMBS = [{ label: 'Symulacje' }, { label: 'Szablony' }] as const;
export const TEMPLATES_SUBTITLE = 'Biblioteka scenariuszy phishingowych i generator własnych szablonów AI';

/**
 * Nagłówek generatora ze zrzutu (D-335). „Szablony” bez linku - przejście w aplikacji nie pyta o utratę szkicu; pyta tylko przycisk
 * „Powrót do szablonów” (menu boczne nadal przechodzi bez pytania - jak przed D-335).
 */
export const GENERATOR_BREADCRUMBS = [{ label: 'Symulacje' }, { label: 'Szablony' }, { label: 'Generator AI' }] as const;
export const GENERATOR_SUBTITLE = 'Zamień zrzut prawdziwego phishingu w bezpieczny szablon szkoleniowy';

/**
 * Nagłówek strony szablonu (D-337): podgląd globalnego, edycja własnego. Wspólny dla edytora i stanu błędu strony serwerowej. Bez linków
 * pośrednich - link w ścieżce ominąłby ostrzeżenie o niezapisanych zmianach (pytają „Wróć do listy” i „Użyj w kampanii”).
 */
export const TEMPLATE_VIEW_BREADCRUMBS = [{ label: 'Symulacje' }, { label: 'Szablony' }, { label: 'Podgląd' }] as const;
export const TEMPLATE_EDIT_BREADCRUMBS = [{ label: 'Symulacje' }, { label: 'Szablony' }, { label: 'Edycja' }] as const;

/** Szablonów na stronę listy (D-314: stronicowanie w stopce ramki). */
export const TEMPLATES_PAGE_SIZE = 25;

export interface TemplatesState {
  type: TemplateType | null;
  query: string;
  /** Strona listy (`?strona=`, od 1; poza zakresem - ostatnia). */
  page: number;
}

export function parseTemplatesState(params: URLSearchParams | null): TemplatesState {
  const typ = params?.get('typ') ?? null;
  const type = (Object.entries(TYPE_PARAM) as [TemplateType, string][]).find(([, value]) => value === typ)?.[0] ?? null;
  const page = Number(params?.get('strona'));
  return { type, query: (params?.get('q') ?? '').slice(0, MAX_QUERY_LENGTH), page: Number.isInteger(page) && page >= 1 ? page : 1 };
}

/** Adres dla stanu (bez wartości domyślnych, stała kolejność parametrów). */
export function templatesSearch(state: TemplatesState): string {
  const params = new URLSearchParams();
  if (state.type) params.set('typ', TYPE_PARAM[state.type]);
  const query = state.query.trim();
  if (query) params.set('q', query);
  if (state.page > 1) params.set('strona', String(state.page));
  const text = params.toString();
  return text ? `?${text}` : '';
}

/** Porównanie bez wielkości liter i polskich znaków („zolta” znajdzie „Żółta”). */
export function normalizeForSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/ł/g, 'l')
    .replace(/Ł/g, 'L')
    .toLocaleLowerCase('pl');
}

/** Szablony pasujące do stanu: typ i fraza w nazwie albo temacie. */
export function filterTemplates(templates: readonly PhishingTemplate[], state: TemplatesState): PhishingTemplate[] {
  const query = normalizeForSearch(state.query.trim());
  return templates.filter(
    (template) =>
      (state.type === null || template.scope === state.type) &&
      (!query || normalizeForSearch(template.name).includes(query) || normalizeForSearch(template.subject).includes(query)),
  );
}
