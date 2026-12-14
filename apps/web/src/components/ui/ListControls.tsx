'use client';

import type { ReactNode } from 'react';
import { ChevronLeft, ChevronRight, X } from '@/components/icons';
import { FOCUS_RING } from '@/components/ui/Button';

/**
 * Wspólne klocki list z filtrami: chipy aktywnych filtrów i stronicowanie. Kafelki-filtry, stopka „X z Y / na stronę”, przycisk
 * sortowania i szkielet tabeli odeszły z przebudową list (D-300 - D-302): filtr to `SegmentFilter`, lista i jej szkielet to `RowList`.
 */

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

/**
 * Stronicowanie „< Poprzednia | 1 2 … 9 | Następna >” (D-314): wszystko neutralne (grafit z ramką 1 px), bieżąca strona wyróżniona
 * jaśniejszym tłem i mocniejszą ramką - bez fioletu. Na telefonie same strzałki (napisy od sm).
 */
export function Pagination({ page, pages, onPage, label }: { page: number; pages: number; onPage: (page: number) => void; label: string }) {
  const numbers = Array.from(new Set([1, page - 1, page, page + 1, pages].filter((value) => value >= 1 && value <= pages))).sort((a, b) => a - b);
  const button = `inline-flex h-11 min-w-11 items-center justify-center gap-1 rounded-btn border px-2.5 text-[13px] font-semibold tabular-nums sm:h-9 sm:min-w-9 [@media(pointer:coarse)]:h-11 ${FOCUS_RING}`;
  const idle = 'border-border bg-surface text-ink hover:bg-hover disabled:cursor-default disabled:opacity-40 disabled:hover:bg-surface';
  return (
    <nav aria-label={label}>
      <ul className="flex items-center gap-1.5">
        <li>
          <button type="button" aria-label="Poprzednia strona" disabled={page <= 1} onClick={() => onPage(page - 1)} className={`${button} ${idle}`}>
            <ChevronLeft size={16} aria-hidden="true" />
            <span aria-hidden="true" className="hidden pr-1 sm:inline">
              Poprzednia
            </span>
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
              className={`${button} ${value === page ? 'border-border-strong bg-hover text-ink' : 'border-border bg-surface text-muted hover:bg-hover hover:text-ink'}`}
            >
              {value}
            </button>
          </li>
        ))}
        <li>
          <button type="button" aria-label="Następna strona" disabled={page >= pages} onClick={() => onPage(page + 1)} className={`${button} ${idle}`}>
            <span aria-hidden="true" className="hidden pl-1 sm:inline">
              Następna
            </span>
            <ChevronRight size={16} aria-hidden="true" />
          </button>
        </li>
      </ul>
    </nav>
  );
}
