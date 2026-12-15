import { Copy, Globe, Sparkles } from '@/components/icons';
import Pill from '@/components/ui/Pill';
import StatCard, { StatGrid } from '@/components/ui/StatCard';

export interface TemplateCounts {
  all: number;
  GLOBAL: number;
  ORGANIZATION: number;
}

/**
 * Trzy liczby w pasku nad listą Szablony (D-334; pasek zamiast kart D-343): wszystkie, globalne (od unfooly.), własne organizacji. Liczby z listy, którą
 * strona już ma - bez nowych zapytań. `counts` null = lista nie przyszła z API (kreska „brak danych”, nie zero).
 */
export default function TemplateStats({ counts }: { counts: TemplateCounts | null }) {
  return (
    <StatGrid label="Podsumowanie szablonów" columns={3}>
      <StatCard label="Wszystkie szablony" icon={Copy} value={counts?.all ?? null} detail="Gotowe do użycia w kampaniach" />
      <StatCard label="Szablony globalne" icon={Globe} value={counts?.GLOBAL ?? null} detail="Przygotowane przez unfooly." />
      <StatCard
        label="Własne szablony"
        icon={Sparkles}
        value={counts?.ORGANIZATION ?? null}
        // Własny szablon powstaje z klonu albo ze zrzutu maila (AI) i zawsze da się go edytować - stąd jedna pigułka dla obu.
        badge={counts && counts.ORGANIZATION > 0 && <Pill tone="acc">AI / Edytowalne</Pill>}
        detail="Utworzone przez organizację"
      />
    </StatGrid>
  );
}
