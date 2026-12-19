import { AlertTriangle, Copy, Globe, Sparkles } from '@/components/icons';
import Pill from '@/components/ui/Pill';
import StatCard, { StatGrid } from '@/components/ui/StatCard';
import type { PhishingTemplate } from '@/lib/phishing-types';
import { untrustedText } from '@/lib/untrusted-text';

/** Szablon z najwyższym współczynnikiem kliknięć (przy remisie pierwszy z listy); null, gdy żaden nie ma widocznego wyniku. */
export function topClickRate(templates: readonly PhishingTemplate[]): { name: string; rate: number } | null {
  let top: { name: string; rate: number } | null = null;
  for (const template of templates) {
    if (typeof template.clickRate === 'number' && (top === null || template.clickRate > top.rate)) top = { name: template.name, rate: template.clickRate };
  }
  return top;
}

/** „32,6%” - procent z jednym miejscem po przecinku, zapis polski. */
export const formatRate = (rate: number) => `${String(rate).replace('.', ',')}%`;

/**
 * Cztery karty nad listą Szablony (D-334, czwarta D-354): wszystkie, globalne (od unfooly.), własne organizacji i najwyższa skuteczność
 * (kliknięcia / dostarczone z kampanii organizacji, liczone przez API tylko z widocznych wyników). Liczby z listy, którą strona już ma
 * - bez nowych zapytań. `templates` null = lista nie przyszła z API (kreska „brak danych”, nie zero).
 */
export default function TemplateStats({ templates }: { templates: readonly PhishingTemplate[] | null }) {
  const own = templates?.filter((template) => template.scope === 'ORGANIZATION').length ?? null;
  const top = templates ? topClickRate(templates) : null;
  return (
    <StatGrid label="Podsumowanie szablonów">
      <StatCard label="Wszystkie szablony" icon={Copy} value={templates?.length ?? null} detail="Gotowe do użycia w kampaniach" />
      <StatCard label="Szablony globalne" icon={Globe} value={templates && own !== null ? templates.length - own : null} detail="Przygotowane przez unfooly." />
      <StatCard
        label="Własne szablony"
        icon={Sparkles}
        value={own}
        // Własny szablon powstaje z klonu, od zera albo ze zrzutu maila (AI) i zawsze da się go edytować - stąd jedna pigułka.
        badge={own !== null && own > 0 && <Pill tone="acc">AI / Edytowalne</Pill>}
        detail="Utworzone przez organizację"
      />
      <StatCard
        label="Najwyższa skuteczność"
        icon={AlertTriangle}
        value={top ? formatRate(top.rate) : null}
        detail={
          top ? (
            // Nazwa szablonu pierwsza - w wąskiej karcie opis jest obcinany do dwóch linii, a sama liczba bez nazwy nic nie mówi.
            <>
              <bdi>{untrustedText(top.name)}</bdi> – współczynnik kliknięć
            </>
          ) : templates ? (
            'Brak kampanii z widocznym wynikiem'
          ) : undefined
        }
      />
    </StatGrid>
  );
}
