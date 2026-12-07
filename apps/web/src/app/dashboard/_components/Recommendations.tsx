import Link from 'next/link';
import { Check, Zap } from 'lucide-react';
import Card from '@/components/ui/Card';
import { buttonClasses } from '@/components/ui/Button';
import { plural } from '@/lib/plural';
import type { DashboardRecommendation } from '@/lib/dashboard-summary-types';

// „Co zrobić najpierw” (D-238): do 4 rekomendacji z API (tylko liczby dla całej organizacji, bez osób i działów), każda z przyciskiem do
// istniejącego ekranu. Teksty i adresy tutaj - API zwraca rodzaj i liczby. Gdy nic do zrobienia - jedna zielona pozycja.

interface Copy {
  title: string;
  detail: string;
  action: { label: string; href: string } | null;
}

// `overdueHref` - dokąd prowadzi „Zobacz zaległe” (dashboard z zakładkami: status pracowników jest w „Działy i ludzie”).
export function recommendationCopy(item: DashboardRecommendation, overdueHref = '#status-pracownikow'): Copy {
  const value = item.value ?? 0;
  switch (item.kind) {
    case 'REPEAT_CLICKERS':
      return {
        // Liczba tylko od 3 osób (API, D-238) - poniżej bez liczby, żeby nie wskazywać konkretnych ludzi.
        title:
          item.value === null
            ? 'Niektóre osoby kliknęły w symulację co najmniej dwa razy'
            : `${value} ${plural(value, 'osoba kliknęła', 'osoby kliknęły', 'osób kliknęło')} w symulację co najmniej dwa razy`,
        detail: 'W ciągu ostatnich 6 miesięcy. Przypisz krótki kurs o rozpoznawaniu phishingu.',
        action: { label: 'Przypisz kurs', href: '/dashboard/assignments' },
      };
    case 'OVERDUE':
      return {
        title: `${value} ${plural(value, 'osoba ma', 'osoby mają', 'osób ma')} zaległe szkolenie obowiązkowe`,
        detail:
          item.detailValue !== null
            ? `Najstarsza zaległość: ${item.detailValue} ${plural(item.detailValue, 'dzień', 'dni', 'dni')} po terminie. Sprawdź, kogo dotyczy.`
            : 'Sprawdź, kogo dotyczy.',
        action: { label: 'Zobacz zaległe', href: overdueHref },
      };
    case 'NO_RECENT_SIMULATION':
      return {
        title:
          item.value === null
            ? 'Organizacja nie miała jeszcze symulacji phishingu'
            : `Od ostatniej symulacji ${plural(value, 'minął', 'minęły', 'minęło')} ${value} ${plural(value, 'dzień', 'dni', 'dni')}`,
        detail: 'Regularne kampanie co 4-6 tygodni utrzymują czujność zespołu.',
        action: { label: 'Zaplanuj kampanię', href: '/dashboard/phishing/campaigns/new' },
      };
    case 'LOW_REPORTING':
      return {
        title: `Tylko ${value}% symulacji zostało zgłoszonych`,
        detail: 'Przypomnij zespołowi, jak zgłaszać podejrzane wiadomości - przycisk „Zgłoś podejrzany mail” jest u góry każdej strony.',
        action: { label: 'Wyniki kampanii', href: '/dashboard/phishing/campaigns' },
      };
    case 'NO_MANDATORY_TRAINING':
      return {
        title: 'Nikt nie ma jeszcze przypisanych szkoleń obowiązkowych',
        detail: 'Przypisz zespołowi kurs albo ścieżkę szkoleń z terminem ukończenia - wtedy zobaczysz tu postęp i zaległości.',
        action: { label: 'Przypisz szkolenia', href: '/dashboard/assignments' },
      };
    case 'LOW_COMPLETION':
      return {
        title: `Szkolenia obowiązkowe ukończone w ${value}%`,
        detail: 'Sprawdź, kto jeszcze nie zaczął, i ustaw terminy w Przypisaniach.',
        action: { label: 'Przypisania', href: '/dashboard/assignments' },
      };
    case 'ALL_GOOD':
      return { title: 'Nic pilnego na dziś', detail: 'Nowe rekomendacje pojawią się tutaj, gdy coś będzie wymagało uwagi.', action: null };
  }
}

// Kółko z numerem priorytetu (wygląd „fiolet”, D-259): obrys i cyfra w kolorze pilności; „Nic pilnego” - wypełnione kółko z ptaszkiem.
const PRIORITY_STYLE: Record<1 | 2 | 3, string> = {
  1: 'border-2 border-danger text-danger-ink',
  2: 'border-2 border-warning text-warning-ink',
  3: 'border-2 border-lilac text-lilac',
};

export default function Recommendations({
  items,
  preview = false,
  compact = false,
  overdueHref,
}: {
  items: DashboardRecommendation[] | null;
  /** Podgląd na stronie głównej (D-258): przyciski bez linków - gość nie pobiera z wyprzedzeniem chronionych stron panelu. */
  preview?: boolean;
  /** Przegląd dashboardu (przebudowa 2026-12-07): tytuł bez ikony, licznik „N sprawy”, ciaśniej. */
  compact?: boolean;
  overdueHref?: string;
}) {
  const actionable = items?.filter((item) => item.kind !== 'ALL_GOOD') ?? [];
  return (
    <Card role="region" aria-labelledby="todo-heading" className={`flex flex-col ${compact ? 'gap-3 p-5' : 'gap-4 p-5 sm:p-6'}`}>
      <div className={`flex items-baseline gap-3 ${compact ? '' : 'justify-between'}`}>
        <h2 id="todo-heading" className={compact ? 'text-base font-extrabold' : 'flex items-center gap-2 text-lg font-bold tracking-[-0.01em]'}>
          {!compact && <Zap size={20} className="text-accent" aria-hidden="true" />} Co zrobić najpierw
        </h2>
        {actionable.length > 0 && (
          <span className={compact ? 'text-[13px] text-muted' : 'text-xs text-muted'}>
            {actionable.length}{' '}
            {compact ? plural(actionable.length, 'sprawa', 'sprawy', 'spraw') : plural(actionable.length, 'rekomendacja', 'rekomendacje', 'rekomendacji')}
          </span>
        )}
      </div>
      {items === null ? (
        <p className="text-sm text-muted">Nie udało się wczytać rekomendacji. Odśwież stronę za chwilę.</p>
      ) : (
        <ol className="flex flex-col divide-y divide-border">
          {items.map((item, index) => {
            const copy = recommendationCopy(item, overdueHref);
            const done = item.kind === 'ALL_GOOD';
            return (
              <li
                key={`${item.kind}-${index}`}
                className={`flex flex-col gap-3 sm:flex-row sm:items-center ${compact ? 'py-2.5 first:pt-0 last:pb-0 xl:py-2' : 'py-3.5 first:pt-1 last:pb-0'}`}
              >
                <span
                  aria-hidden="true"
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold ${done ? 'bg-accent-fill text-white' : PRIORITY_STYLE[item.priority]}`}
                >
                  {done ? <Check size={16} strokeWidth={2.6} /> : item.priority}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold">
                    {!done && <span className="sr-only">Priorytet {item.priority}: </span>}
                    {copy.title}
                  </span>
                  {/* Przegląd (compact) na komputerze: opis w jednej linii, żeby 4 pozycje (maksimum API) mieściły się na ekranie; pełny w
                      podpowiedzi. Na telefonie (strona i tak się przewija) - cały. */}
                  <span className={`mt-0.5 block text-xs text-muted ${compact ? 'xl:truncate' : ''}`} title={compact ? copy.detail : undefined}>
                    {copy.detail}
                  </span>
                </span>
                {copy.action &&
                  (preview ? (
                    <span className={`shrink-0 self-start sm:self-center ${buttonClasses(index === 0 ? 'primary' : 'secondary', 'sm')}`}>
                      {copy.action.label}
                    </span>
                  ) : copy.action.href.startsWith('#') ? (
                    <a href={copy.action.href} className={`shrink-0 self-start sm:self-center ${buttonClasses(index === 0 ? 'primary' : 'secondary', 'sm')}`}>
                      {copy.action.label}
                    </a>
                  ) : (
                    <Link href={copy.action.href} className={`shrink-0 self-start sm:self-center ${buttonClasses(index === 0 ? 'primary' : 'secondary', 'sm')}`}>
                      {copy.action.label}
                    </Link>
                  ))}
              </li>
            );
          })}
        </ol>
      )}
    </Card>
  );
}
