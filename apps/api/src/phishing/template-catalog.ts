import { rate } from './results/results-aggregation';

// Opis szablonów na liście (D-354): kategoria i trudność szablonów globalnych oraz użycie szablonu w kampaniach organizacji.
// Bez kolumn w bazie: szablony globalne mają stałe klucze, więc ich opis jest stały; własny szablon dziedziczy opis po szablonie,
// z którego powstał (klon), a szablon bez źródła (np. ze zrzutu maila) opisu nie ma.

export type TemplateDifficulty = 'EASY' | 'MEDIUM' | 'HARD';

export interface TemplateMeta {
  category: string | null;
  difficulty: TemplateDifficulty | null;
}

export const NO_TEMPLATE_META: TemplateMeta = { category: null, difficulty: null };

/** Opis szablonów startowych po kluczu (migracja `phishing_templates`). Trudność = jak trudno rozpoznać symulację. */
export const GLOBAL_TEMPLATE_META: Readonly<Record<string, TemplateMeta>> = {
  'dyrektor-przelew': { category: 'Prezes / Kadra zarządzająca', difficulty: 'HARD' },
  faktura: { category: 'Finanse / Rozliczenia', difficulty: 'MEDIUM' },
  'hr-urlopy': { category: 'Kadry / HR', difficulty: 'EASY' },
  'it-aktualizacja': { category: 'Wsparcie IT', difficulty: 'MEDIUM' },
  kurier: { category: 'Logistyka / Kurier', difficulty: 'EASY' },
  'reset-hasla': { category: 'Bezpieczeństwo IT', difficulty: 'HARD' },
};

/** Najdłuższy łańcuch klonów, po którym szukamy szablonu globalnego (klon klonu...); chroni też przed pętlą w danych. */
const MAX_SOURCE_HOPS = 5;

interface TemplateLink {
  id: string;
  key: string | null;
  sourceTemplateId: string | null;
}

/**
 * Opis szablonu: własny klucz (globalny) albo pierwszy szablon globalny w łańcuchu źródeł. `visible` to wyłącznie szablony widoczne dla
 * organizacji (globalne i jej własne) - źródło spoza tej listy (usunięte) kończy szukanie bez opisu.
 */
export function templateMeta(template: TemplateLink, visible: ReadonlyMap<string, TemplateLink>): TemplateMeta {
  let current: TemplateLink | undefined = template;
  for (let hop = 0; current && hop <= MAX_SOURCE_HOPS; hop += 1) {
    const known = current.key ? GLOBAL_TEMPLATE_META[current.key] : undefined;
    if (known) return known;
    current = current.sourceTemplateId ? visible.get(current.sourceTemplateId) : undefined;
  }
  return NO_TEMPLATE_META;
}

export interface TemplateUsage {
  /** Liczba kampanii organizacji utworzonych z tego szablonu (każdy status). */
  usedCount: number;
  /** Kliknięcia / dostarczone (procent, jedno miejsce) z kampanii, których wynik jest widoczny; null, gdy takich nie ma. */
  clickRate: number | null;
}

export const NO_TEMPLATE_USAGE: TemplateUsage = { usedCount: 0, clickRate: null };

/**
 * Użycie szablonów w kampaniach jednej organizacji. Do skuteczności wchodzą WYŁĄCZNIE kampanie z widocznym wynikiem (`delivered`
 * i `clicked` nie są null - próg liczebności już zastosowany w wynikach listy kampanii), więc suma nie zdradza niczego, czego
 * administrator nie widzi na liście kampanii.
 */
export function templateUsage(
  campaigns: readonly { id: string; templateId: string | null }[],
  results: ReadonlyMap<string, { delivered: number | null; clicked: number | null }>,
): Map<string, TemplateUsage> {
  const sums = new Map<string, { usedCount: number; delivered: number; clicked: number }>();
  for (const campaign of campaigns) {
    if (!campaign.templateId) continue;
    const sum = sums.get(campaign.templateId) ?? { usedCount: 0, delivered: 0, clicked: 0 };
    sum.usedCount += 1;
    const result = results.get(campaign.id);
    if (result && result.delivered !== null && result.clicked !== null) {
      sum.delivered += result.delivered;
      sum.clicked += result.clicked;
    }
    sums.set(campaign.templateId, sum);
  }
  return new Map([...sums].map(([templateId, sum]) => [templateId, { usedCount: sum.usedCount, clickRate: rate(sum.clicked, sum.delivered) }]));
}
