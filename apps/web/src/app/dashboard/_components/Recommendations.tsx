import Link from 'next/link';
import { ArrowRight, Check } from '@/components/icons';
import { formatPercent } from '@/lib/dashboard-format';
import { plural } from '@/lib/plural';
import DashCard, { CARD_LINK } from './DashCard';
import type { DashboardRecommendation } from '@/lib/dashboard-summary-types';

// „Co zrobić najpierw” (D-238): do 4 rekomendacji z API (tylko liczby dla całej organizacji, bez osób i działów), każda z przyciskiem do
// istniejącego ekranu. Teksty i adresy tutaj - API zwraca rodzaj i liczby. Gdy nic do zrobienia - jedna pozycja z ptaszkiem. Układ D-314
// (makieta „new desig” 1:1, prośba właściciela 2026-12-13): tytuł z szarym podtytułem, wiersze rozdzielone linią.

interface Copy {
  title: string;
  action: { label: string; href: string } | null;
}

export function recommendationCopy(item: DashboardRecommendation): Copy {
  const value = item.value ?? 0;
  switch (item.kind) {
    case 'REPEAT_CLICKERS':
      return {
        // Liczba tylko od 3 osób (API, D-238) - poniżej bez liczby, żeby nie wskazywać konkretnych ludzi.
        title:
          item.value === null
            ? 'Niektóre osoby kliknęły w symulację co najmniej dwa razy'
            : `${value} ${plural(value, 'osoba kliknęła', 'osoby kliknęły', 'osób kliknęło')} w symulację co najmniej dwa razy`,
        action: { label: 'Przypisz kurs', href: '/dashboard/assignments' },
      };
    case 'OVERDUE':
      return {
        title: `${value} ${plural(value, 'osoba ma', 'osoby mają', 'osób ma')} zaległe szkolenie obowiązkowe`,
        action: { label: 'Zobacz zaległe', href: '#status-pracownikow' },
      };
    case 'NO_RECENT_SIMULATION':
      return {
        title:
          item.value === null
            ? 'Organizacja nie miała jeszcze symulacji phishingu'
            : `Od ostatniej symulacji ${plural(value, 'minął', 'minęły', 'minęło')} ${value} ${plural(value, 'dzień', 'dni', 'dni')}`,
        action: { label: 'Zaplanuj kampanię', href: '/dashboard/phishing/campaigns/new' },
      };
    case 'LOW_REPORTING':
      return {
        title: `Tylko ${formatPercent(value)} symulacji zostało zgłoszonych`,
        action: { label: 'Wyniki kampanii', href: '/dashboard/phishing/campaigns' },
      };
    case 'NO_MANDATORY_TRAINING':
      return {
        title: 'Nikt nie ma jeszcze przypisanych szkoleń obowiązkowych',
        action: { label: 'Przypisz szkolenia', href: '/dashboard/assignments' },
      };
    case 'LOW_COMPLETION':
      return {
        title: `Szkolenia obowiązkowe ukończone w ${formatPercent(value)}`,
        action: { label: 'Przypisania', href: '/dashboard/assignments' },
      };
    case 'ALL_GOOD':
      return { title: 'Nic pilnego na dziś', action: null };
  }
}

const ACTION_LINK = `${CARD_LINK} shrink-0 whitespace-nowrap`;

export type Severity = 'CRITICAL' | 'HIGH' | 'THREAT' | 'SUGGESTION';

/**
 * Tag ważności pozycji (D-314, makieta „new desig” Przegląd): stały dla rodzaju rekomendacji, niezależny od kolejności. Powtarzające się
 * kliknięcia - krytyczny; brak szkoleń obowiązkowych lub zaległości - wysoki; słaba zgłaszalność lub długo bez symulacji - zagrożenie;
 * niskie ukończenie - sugestia.
 */
export const SEVERITY_BY_KIND: Record<Exclude<DashboardRecommendation['kind'], 'ALL_GOOD'>, Severity> = {
  REPEAT_CLICKERS: 'CRITICAL',
  OVERDUE: 'HIGH',
  NO_MANDATORY_TRAINING: 'HIGH',
  LOW_REPORTING: 'THREAT',
  NO_RECENT_SIMULATION: 'THREAT',
  LOW_COMPLETION: 'SUGGESTION',
};

const SEVERITY: Record<Severity, { label: string; className: string }> = {
  CRITICAL: { label: 'Krytyczny', className: 'bg-danger-soft text-danger-ink' },
  HIGH: { label: 'Wysoki', className: 'bg-warning-soft text-warning-ink' },
  THREAT: { label: 'Zagrożenie', className: 'bg-danger-soft text-danger-ink' },
  SUGGESTION: { label: 'Sugestia', className: 'border border-border bg-raised text-muted' },
};

// Wiersz (D-314): tag ważności wersalikami, tytuł i neutralny link „→ akcja” po prawej; bez zdania pod tytułem („bez dopisków”). Kolejność
// z API (priorytet), czytnik dostaje ją z <ol>, a ważność - z treści tagu (nie tylko z koloru, WCAG 1.3.1). „Nic pilnego” - ptaszek.
export default function Recommendations({
  items,
  preview = false,
  overdueHref,
}: {
  items: DashboardRecommendation[] | null;
  /** Podgląd na stronie głównej (D-258): przyciski bez linków - gość nie pobiera z wyprzedzeniem chronionych stron panelu. */
  preview?: boolean;
  /** Adres „Zobacz zaległe” (D-314: tabela statusu pracowników jest w zakładce „Zgodność i audyt”); domyślnie kotwica na tej samej stronie. */
  overdueHref?: string;
}) {
  return (
    <DashCard title="Co zrobić najpierw" titleId="todo-heading" subtitle="Zalecane działania na podstawie analizy">
      {items === null ? (
        <p className="text-sm text-muted">Nie udało się wczytać rekomendacji. Odśwież stronę za chwilę.</p>
      ) : (
        <ol className="flex flex-col">
          {items.map((item, index) => {
            const copy = recommendationCopy(item);
            const action = copy.action && item.kind === 'OVERDUE' && overdueHref ? { ...copy.action, href: overdueHref } : copy.action;
            const severity = item.kind === 'ALL_GOOD' ? null : SEVERITY[SEVERITY_BY_KIND[item.kind]];
            const content = action && (
              <>
                <ArrowRight aria-hidden="true" size={15} strokeWidth={2} />
                {action.label}
              </>
            );
            return (
              <li
                key={`${item.kind}-${index}`}
                className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-border py-3.5 text-sm first:border-0 first:pt-0"
              >
                {severity ? (
                  <span data-severity className={`shrink-0 rounded px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.04em] ${severity.className}`}>
                    {severity.label}
                  </span>
                ) : (
                  <Check aria-hidden="true" size={16} strokeWidth={2.6} className="shrink-0 text-success-ink" />
                )}
                <span className="min-w-0 flex-1 leading-[1.35]">{copy.title}</span>
                {action &&
                  (preview ? (
                    <span className={ACTION_LINK}>{content}</span>
                  ) : action.href.includes('#') ? (
                    // Kotwica (także do innej zakładki dashboardu, D-314) - zwykły link: next/link przewija, ale nie przenosi punktu
                    // startu nawigacji klawiaturą na cel.
                    <a href={action.href} className={ACTION_LINK}>
                      {content}
                    </a>
                  ) : (
                    <Link href={action.href} className={ACTION_LINK}>
                      {content}
                    </Link>
                  ))}
              </li>
            );
          })}
        </ol>
      )}
    </DashCard>
  );
}
