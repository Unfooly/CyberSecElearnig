import Link from 'next/link';
import { Check } from 'lucide-react';
import { formatPercent } from '@/lib/dashboard-format';
import { plural } from '@/lib/plural';
import DashCard, { CARD_LINK } from './DashCard';
import type { DashboardRecommendation } from '@/lib/dashboard-summary-types';

// „Co zrobić najpierw” (D-238): do 4 rekomendacji z API (tylko liczby dla całej organizacji, bez osób i działów), każda z przyciskiem do
// istniejącego ekranu. Teksty i adresy tutaj - API zwraca rodzaj i liczby. Gdy nic do zrobienia - jedna pozycja z ptaszkiem. Układ D-299:
// tytuł + akcja, bez zdania pod tytułem (uwaga właściciela).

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

// Wg makiety `dashboard-pelny` (D-299): wiersz = kółko z kolejnym numerem (priorytet 1 - pełny fiolet, pozostałe lila), tytuł i link akcji;
// bez zdania pod tytułem („bez dopisków”). Numeracja kolejna 1..n, nie numer priorytetu (dwa „1” myliły - przegląd właściciela); czytnik
// dostaje tę samą kolejność z <ol>, bez „Priorytet 1” powtarzanego przy kilku pozycjach (D-305). Priorytet 1 - pełne kółko, a dla czytnika
// „Pilne:” przed tytułem (ta sama informacja co kolor, WCAG 1.3.1).
export default function Recommendations({
  items,
  preview = false,
}: {
  items: DashboardRecommendation[] | null;
  /** Podgląd na stronie głównej (D-258): przyciski bez linków - gość nie pobiera z wyprzedzeniem chronionych stron panelu. */
  preview?: boolean;
}) {
  return (
    <DashCard title="Co zrobić najpierw" titleId="todo-heading">
      {items === null ? (
        <p className="text-sm text-muted">Nie udało się wczytać rekomendacji. Odśwież stronę za chwilę.</p>
      ) : (
        <ol className="flex flex-col">
          {items.map((item, index) => {
            const copy = recommendationCopy(item);
            const done = item.kind === 'ALL_GOOD';
            return (
              <li
                key={`${item.kind}-${index}`}
                className="flex items-center gap-3.5 border-t border-border py-[13px] text-[14.5px] first:border-0 first:pt-0"
              >
                <span
                  aria-hidden="true"
                  className={`grid h-[30px] w-[30px] shrink-0 place-items-center rounded-full text-[13px] font-extrabold ${
                    done || item.priority === 1 ? 'bg-accent-solid text-white' : 'bg-accent-soft text-accent-ink'
                  }`}
                >
                  {done ? <Check size={15} strokeWidth={2.8} /> : index + 1}
                </span>
                <span className="min-w-0 flex-1 font-semibold leading-[1.3]">
                  {!done && item.priority === 1 && <span className="sr-only">Pilne: </span>}
                  {copy.title}
                </span>
                {copy.action &&
                  (preview ? (
                    <span className={ACTION_LINK}>{copy.action.label}</span>
                  ) : copy.action.href.startsWith('#') ? (
                    <a href={copy.action.href} className={ACTION_LINK}>
                      {copy.action.label}
                    </a>
                  ) : (
                    <Link href={copy.action.href} className={ACTION_LINK}>
                      {copy.action.label}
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
