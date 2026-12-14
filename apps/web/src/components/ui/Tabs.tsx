import Link from 'next/link';
import type { ReactNode } from 'react';
import { FOCUS_RING } from './Button';

export interface TabItem<K extends string> {
  key: K;
  label: string;
  /** Liczba przy etykiecie, np. „Kursy (70)”; brak = bez licznika; „–” = liczba jeszcze nieznana (bez skoku szerokości, D-338). */
  count?: number | '–' | null;
  /** Ikona przed etykietą (np. `<LineChart size={16} />` z `@/components/icons`), dekoracyjna - komponent dodaje `aria-hidden`. */
  icon?: ReactNode;
  /** Zakładka jako link (osobny adres widoku); bez `href` - przycisk zmieniający stan strony (`onChange`). */
  href?: string;
}

/**
 * Zakładki widoku z podkreśleniem (D-314, makiety „new desig”: Szkolenia Ścieżki/Kursy, Ustawienia): linia pod całą grupą, aktywna
 * zakładka = tekst w kolorze `ink` i fioletowa kreska 2 px - jedno z nielicznych miejsc z fioletem (obok głównego CTA, fokusu pól i pasków
 * postępu). Zakładka-link ma `aria-current="page"`, zakładka-przycisk `aria-pressed` (jak `SegmentFilter`). Na telefonie przewijanie
 * w poziomie zamiast łamania. Wariant z przyciskami (`onChange`) tylko z komponentu klienckiego - ten moduł nie ma 'use client',
 * żeby wariant z linkami działał w komponentach serwerowych.
 */
export default function Tabs<K extends string>({
  label,
  items,
  value,
  onChange,
  inline = false,
  accentActive = false,
}: {
  /** Aktywna zakładka z tekstem w fiolecie (`accent-ink`) zamiast `ink` - Dashboard (D-342). */
  accentActive?: boolean;
  label: string;
  items: readonly TabItem<K>[];
  value: K;
  onChange?: (next: K) => void;
  /** W pasku nad listą (D-332): bez własnej linii i odstępu - linię daje pasek, kreska aktywnej zakładki leży na niej. */
  inline?: boolean;
}) {
  return (
    <nav aria-label={label} className={inline ? 'overflow-x-auto' : 'mb-6 overflow-x-auto border-b border-border'}>
      <ul className="flex gap-6">
        {items.map((item) => {
          const active = item.key === value;
          // Kreska aktywnej zakładki jako `after:` WEWNĄTRZ linku (bez ujemnego marginesu): `overflow-x-auto` nawigacji ucinałby 1 px
          // wystający poza jej obszar i potrafił dodać pionowy pasek przewijania.
          const classes = `relative inline-flex h-11 shrink-0 items-center gap-1.5 whitespace-nowrap text-sm font-semibold transition-colors focus-visible:outline-offset-[-2px] ${FOCUS_RING} ${
            active
              ? `${accentActive ? 'text-accent-ink' : 'text-ink'} after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:rounded-full after:bg-accent`
              : 'text-muted hover:text-ink'
          }`;
          const content = (
            <>
              {item.icon && (
                <span aria-hidden="true" className="flex shrink-0">
                  {item.icon}
                </span>
              )}
              {item.label}
              {item.count !== undefined && item.count !== null && <span className="tabular-nums text-muted">({item.count})</span>}
            </>
          );
          return (
            <li key={item.key}>
              {item.href ? (
                <Link href={item.href} aria-current={active ? 'page' : undefined} className={classes}>
                  {content}
                </Link>
              ) : (
                <button type="button" aria-pressed={active} onClick={() => onChange?.(item.key)} className={classes}>
                  {content}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
