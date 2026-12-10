'use client';

import type { ReactNode } from 'react';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, X, type LucideIcon } from 'lucide-react';
import { FOCUS_RING } from '@/components/ui/Button';

/**
 * Wspólne klocki list z filtrami (skrzynka zgłoszeń D-292, lista kampanii D-293): kafelek-licznik jako filtr, chipy aktywnych filtrów,
 * przycisk sortowania w nagłówku, stopka „X z Y” z liczbą na stronę i stronicowaniem, szkielet wczytywania.
 */

/** Kafelek-licznik będący przyciskiem filtra (aria-pressed); ikona na miękkim tle w kolorze stanu (tekst i ikony w kolorach *-ink, D-290). */
export function FilterTile({
  icon: Icon,
  iconClass,
  count,
  label,
  pressed,
  onClick,
  compactOnPhone = false,
}: {
  icon: LucideIcon;
  iconClass: string;
  count: number | null | undefined;
  label: string;
  pressed: boolean;
  onClick: () => void;
  /** Telefon: bez ikony, mniejsze odstępy (trzy kafelki w jednym rzędzie). */
  compactOnPhone?: boolean;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={`flex min-h-[84px] items-stretch overflow-hidden rounded-[18px] border bg-surface text-left transition-colors motion-reduce:transition-none ${FOCUS_RING} ${
        pressed ? 'border-accent-solid ring-1 ring-accent-solid' : 'border-border hover:border-border-strong hover:bg-raised'
      }`}
    >
      <span aria-hidden="true" className={`${compactOnPhone ? 'hidden sm:flex' : 'flex'} w-14 shrink-0 items-center justify-center sm:w-[70px] ${iconClass}`}>
        <Icon size={22} strokeWidth={2} />
      </span>
      <span className={`flex min-w-0 flex-col justify-center py-3 ${compactOnPhone ? 'px-3 sm:px-4' : 'px-4'}`}>
        <span className="text-[26px] font-extrabold leading-none tabular-nums">{count ?? '–'}</span>
        <span className={`mt-1 truncate text-muted ${compactOnPhone ? 'text-[13px] sm:text-sm' : 'text-sm'}`}>{label}</span>
      </span>
    </button>
  );
}

export interface FilterChip {
  key: string;
  /** Nazwa filtra dla czytnika ekranu („Usuń filtr …”). */
  name: string;
  label: ReactNode;
  remove: () => void;
}

/** Chipy aktywnych filtrów (klik usuwa filtr) i „Wyczyść filtry”. Nic nie renderuje bez chipów. */
export function FilterChips({ chips, onClear }: { chips: readonly FilterChip[]; onClear: () => void }) {
  if (chips.length === 0) return null;
  return (
    <ul aria-label="Aktywne filtry" className="flex flex-wrap items-center gap-2">
      {chips.map((chip) => (
        <li key={chip.key}>
          <button
            type="button"
            onClick={chip.remove}
            aria-label={`Usuń filtr ${chip.name}`}
            className={`inline-flex min-h-9 max-w-full items-center gap-1.5 rounded-[8px] bg-raised px-3 text-[13px] hover:bg-hover ${FOCUS_RING}`}
          >
            {chip.label}
            <X size={14} aria-hidden="true" />
          </button>
        </li>
      ))}
      <li>
        <button type="button" onClick={onClear} className={`min-h-9 rounded px-1 text-[13px] font-semibold text-accent underline underline-offset-[3px] hover:no-underline ${FOCUS_RING}`}>
          Wyczyść filtry
        </button>
      </li>
    </ul>
  );
}

/** Przycisk sortowania w nagłówku kolumny; stan sortowania podaje `aria-sort` na `<th>`. */
export function SortButton({ label, direction, onClick }: { label: string; direction: 'ascending' | 'descending' | undefined; onClick: () => void }) {
  const Icon = direction === 'ascending' ? ArrowUp : ArrowDown;
  return (
    <button type="button" onClick={onClick} className={`inline-flex min-h-11 items-center gap-1.5 rounded px-2 -ml-2 font-semibold hover:text-ink ${FOCUS_RING}`}>
      {label}
      <Icon size={14} aria-hidden="true" className={direction ? 'text-ink' : 'text-muted-2'} />
    </button>
  );
}

export function Pagination({ page, pages, onPage, label }: { page: number; pages: number; onPage: (page: number) => void; label: string }) {
  const numbers = Array.from(new Set([1, page - 1, page, page + 1, pages].filter((value) => value >= 1 && value <= pages))).sort((a, b) => a - b);
  const button = `inline-flex h-11 min-w-11 items-center justify-center rounded-btn border px-2 text-sm font-semibold tabular-nums ${FOCUS_RING}`;
  return (
    <nav aria-label={label}>
      <ul className="flex items-center gap-1.5">
        <li>
          <button type="button" aria-label="Poprzednia strona" disabled={page <= 1} onClick={() => onPage(page - 1)} className={`${button} border-border-strong text-ink hover:bg-raised disabled:opacity-40`}>
            <ChevronLeft size={16} aria-hidden="true" />
          </button>
        </li>
        {numbers.map((value, index) => (
          <li key={value} className="flex items-center gap-1.5">
            {index > 0 && value - numbers[index - 1] > 1 && <span aria-hidden="true">…</span>}
            <button
              type="button"
              aria-label={`Strona ${value}`}
              aria-current={value === page ? 'page' : undefined}
              onClick={() => onPage(value)}
              className={`${button} ${value === page ? 'border-accent-solid bg-accent-solid text-white' : 'border-border-strong text-ink hover:bg-raised'}`}
            >
              {value}
            </button>
          </li>
        ))}
        <li>
          <button type="button" aria-label="Następna strona" disabled={page >= pages} onClick={() => onPage(page + 1)} className={`${button} border-border-strong text-ink hover:bg-raised disabled:opacity-40`}>
            <ChevronRight size={16} aria-hidden="true" />
          </button>
        </li>
      </ul>
    </nav>
  );
}

/** Stopka tabeli: liczba pozycji (ogłaszana), wybór liczby na stronę i stronicowanie (od dwóch stron). */
export function ListFooter<Size extends number>({
  summary,
  pageSize,
  pageSizes,
  onPageSize,
  page,
  pages,
  onPage,
  paginationLabel,
}: {
  summary: string;
  pageSize: Size;
  pageSizes: readonly Size[];
  onPageSize: (size: Size) => void;
  page: number;
  pages: number;
  onPage: (page: number) => void;
  paginationLabel: string;
}) {
  return (
    <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3.5 text-[13px] text-muted sm:px-5">
      <div className="flex flex-wrap items-center gap-4">
        <p role="status" aria-live="polite" className="tabular-nums">
          {summary}
        </p>
        <label className="flex items-center gap-2">
          <span>Na stronę</span>
          <select
            name="ile"
            autoComplete="off"
            value={pageSize}
            onChange={(event) => onPageSize(Number(event.target.value) as Size)}
            className={`h-11 rounded-btn border border-border-strong bg-field px-2.5 text-ink ${FOCUS_RING}`}
          >
            {pageSizes.map((size) => (
              <option key={size} value={size} className="bg-field text-ink">
                {size}
              </option>
            ))}
          </select>
        </label>
      </div>
      {pages > 1 && <Pagination page={Math.min(page, pages)} pages={pages} onPage={onPage} label={paginationLabel} />}
    </footer>
  );
}

/** Szkielet listy w trakcie wczytywania (ogłoszenie dla czytnika ekranu, paski ukryte). */
export function ListSkeleton({ label, rows = 5 }: { label: string; rows?: number }) {
  return (
    <div>
      <p role="status" className="sr-only">
        {label}
      </p>
      <ul aria-hidden="true" className="divide-y divide-border">
        {Array.from({ length: rows }, (_, index) => (
          <li key={index} className="flex items-center gap-6 px-5 py-4">
            <span className="flex-1 space-y-2">
              <span className="block h-4 w-2/3 animate-pulse rounded bg-raised motion-reduce:animate-none" />
              <span className="block h-3 w-1/3 animate-pulse rounded bg-raised motion-reduce:animate-none" />
            </span>
            <span className="hidden h-4 w-28 animate-pulse rounded bg-raised motion-reduce:animate-none md:block" />
            <span className="hidden h-6 w-20 animate-pulse rounded-full bg-raised motion-reduce:animate-none md:block" />
            <span className="hidden h-4 w-28 animate-pulse rounded bg-raised motion-reduce:animate-none md:block" />
          </li>
        ))}
      </ul>
    </div>
  );
}
