import type { PhishingTemplate } from '@/lib/phishing-types';

// Stan galerii szablonów w adresie (D-295): `?typ=globalne|wlasne&q=<fraza>`. Domyślne (wszystkie, bez frazy) pomijane.
// Szablonów jest najwyżej ~106 (6 globalnych + limit 100 własnych), więc filtr i szukanie działają po stronie klienta.

export type TemplateType = 'GLOBAL' | 'ORGANIZATION';
export const TYPE_PARAM: Record<TemplateType, string> = { GLOBAL: 'globalne', ORGANIZATION: 'wlasne' };
/** Najdłuższa fraza szukania brana z adresu (dłuższa nie ma sensu dla nazwy i tematu). */
export const MAX_QUERY_LENGTH = 100;

export interface TemplatesState {
  type: TemplateType | null;
  query: string;
}

export function parseTemplatesState(params: URLSearchParams | null): TemplatesState {
  const typ = params?.get('typ') ?? null;
  const type = (Object.entries(TYPE_PARAM) as [TemplateType, string][]).find(([, value]) => value === typ)?.[0] ?? null;
  return { type, query: (params?.get('q') ?? '').slice(0, MAX_QUERY_LENGTH) };
}

/** Adres dla stanu (bez wartości domyślnych, stała kolejność parametrów). */
export function templatesSearch(state: TemplatesState): string {
  const params = new URLSearchParams();
  if (state.type) params.set('typ', TYPE_PARAM[state.type]);
  const query = state.query.trim();
  if (query) params.set('q', query);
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
