import type { PhishingTemplate, TemplateDifficulty } from '@/lib/phishing-types';

// Stan galerii szablonów w adresie (D-295, filtry D-354): `?typ=globalne|wlasne&kategoria=<nazwa>|brak&trudnosc=latwy|sredni|trudny
// &q=<fraza>&strona=<n>`. Domyślne (wszystkie, bez frazy) pomijane.
// Szablonów jest najwyżej ~106 (6 globalnych + limit 100 własnych), więc filtr i szukanie działają po stronie klienta.

export type TemplateType = 'GLOBAL' | 'ORGANIZATION';
export const TYPE_PARAM: Record<TemplateType, string> = { GLOBAL: 'globalne', ORGANIZATION: 'wlasne' };
export const DIFFICULTY_PARAM: Record<TemplateDifficulty, string> = { EASY: 'latwy', MEDIUM: 'sredni', HARD: 'trudny' };
export const DIFFICULTY_LABELS: Record<TemplateDifficulty, string> = { EASY: 'Łatwy', MEDIUM: 'Średni', HARD: 'Trudny' };
export const TEMPLATE_DIFFICULTIES: readonly TemplateDifficulty[] = ['EASY', 'MEDIUM', 'HARD'];
/** Wartość filtra kategorii dla szablonów bez kategorii (własne bez szablonu źródłowego). */
export const NO_CATEGORY = 'brak';
export const NO_CATEGORY_LABEL = 'Bez kategorii';
/** Najdłuższa fraza szukania brana z adresu (dłuższa nie ma sensu dla nazwy i tematu). */
export const MAX_QUERY_LENGTH = 100;

/** Nagłówek galerii (D-334, D-354) - wspólny dla listy i szkieletu ładowania (stałe tutaj, nie w komponencie 'use client'). */
export const TEMPLATES_SUBTITLE = 'Biblioteka scenariuszy phishingowych i generator własnych szablonów AI';

/**
 * Nagłówek generatora ze zrzutu (D-335). „Szablony” bez linku - przejście w aplikacji nie pyta o utratę szkicu; pyta tylko przycisk
 * „Powrót do szablonów” (menu boczne nadal przechodzi bez pytania - jak przed D-335).
 */
export const GENERATOR_BREADCRUMBS = [{ label: 'Symulacje' }, { label: 'Szablony' }, { label: 'Generator AI' }] as const;
export const GENERATOR_SUBTITLE = 'Zamień zrzut prawdziwego phishingu w bezpieczny szablon szkoleniowy';

/** Nagłówek pustego szablonu (D-354) - jak generator: bez linków pośrednich, o utratę szkicu pyta „Powrót do szablonów”. */
export const NEW_TEMPLATE_BREADCRUMBS = [{ label: 'Symulacje' }, { label: 'Szablony' }, { label: 'Nowy szablon' }] as const;
export const NEW_TEMPLATE_SUBTITLE = 'Napisz własny scenariusz od zera - temat, nadawcę, treść maila i lekcję po kliknięciu';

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
  /** Nazwa kategorii albo `NO_CATEGORY`; wartość spoza listy szablonów nie filtruje (patrz `knownCategory`). */
  category: string | null;
  difficulty: TemplateDifficulty | null;
  query: string;
  /** Strona listy (`?strona=`, od 1; poza zakresem - ostatnia). */
  page: number;
}

export const EMPTY_TEMPLATES_STATE: TemplatesState = { type: null, category: null, difficulty: null, query: '', page: 1 };

const fromParam = <K extends string>(map: Record<K, string>, value: string | null): K | null =>
  (Object.entries(map) as [K, string][]).find(([, param]) => param === value)?.[0] ?? null;

export function parseTemplatesState(params: URLSearchParams | null): TemplatesState {
  const page = Number(params?.get('strona'));
  return {
    type: fromParam(TYPE_PARAM, params?.get('typ') ?? null),
    category: (params?.get('kategoria') ?? '').slice(0, MAX_QUERY_LENGTH) || null,
    difficulty: fromParam(DIFFICULTY_PARAM, params?.get('trudnosc') ?? null),
    query: (params?.get('q') ?? '').slice(0, MAX_QUERY_LENGTH),
    page: Number.isInteger(page) && page >= 1 ? page : 1,
  };
}

/** Adres dla stanu (bez wartości domyślnych, stała kolejność parametrów). */
export function templatesSearch(state: TemplatesState): string {
  const params = new URLSearchParams();
  if (state.type) params.set('typ', TYPE_PARAM[state.type]);
  if (state.category) params.set('kategoria', state.category);
  if (state.difficulty) params.set('trudnosc', DIFFICULTY_PARAM[state.difficulty]);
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

/** Kategorie obecne na liście (alfabetycznie) i czy są szablony bez kategorii - opcje filtra. */
export function templateCategories(templates: readonly PhishingTemplate[]): { names: string[]; hasUncategorized: boolean } {
  const names = [...new Set(templates.map((template) => template.category).filter((category): category is string => Boolean(category)))];
  return { names: names.sort((a, b) => a.localeCompare(b, 'pl')), hasUncategorized: templates.some((template) => !template.category) };
}

/** Kategoria z adresu, jeśli lista ją zna; inaczej null (stary albo ręcznie wpisany adres nie chowa wszystkich szablonów). */
export function knownCategory(templates: readonly PhishingTemplate[], category: string | null): string | null {
  if (!category) return null;
  const { names, hasUncategorized } = templateCategories(templates);
  if (category === NO_CATEGORY) return hasUncategorized ? NO_CATEGORY : null;
  return names.includes(category) ? category : null;
}

/** Szablony pasujące do stanu: typ, kategoria, trudność i fraza w nazwie albo temacie. */
export function filterTemplates(templates: readonly PhishingTemplate[], state: TemplatesState): PhishingTemplate[] {
  const query = normalizeForSearch(state.query.trim());
  const category = knownCategory(templates, state.category);
  return templates.filter(
    (template) =>
      (state.type === null || template.scope === state.type) &&
      (category === null || (category === NO_CATEGORY ? !template.category : template.category === category)) &&
      (state.difficulty === null || template.difficulty === state.difficulty) &&
      (!query || normalizeForSearch(template.name).includes(query) || normalizeForSearch(template.subject).includes(query)),
  );
}
