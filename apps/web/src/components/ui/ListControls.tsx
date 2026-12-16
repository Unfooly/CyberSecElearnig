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
 * Stronicowanie „‹ 1 2 3 … 6 ›” (D-351, makiety podstron z 2026-12-16; wcześniej ramki i napisy z D-314): neutralne, bez ramek, bieżąca
 * strona na szarym tle i pełnym kolorem tekstu - bez fioletu.
 */
export function Pagination({ page, pages, onPage, label }: { page: number; pages: number; onPage: (page: number) => void; label: string }) {
  const numbers = Array.from(new Set([1, page - 1, page, page + 1, pages].filter((value) => value >= 1 && value <= pages))).sort((a, b) => a - b);
  const button = `inline-flex h-11 min-w-11 items-center justify-center rounded-btn px-2 text-sm font-medium tabular-nums sm:h-9 sm:min-w-9 [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:min-w-11 ${FOCUS_RING}`;
  const idle = 'text-muted hover:bg-hover hover:text-ink disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent';
  return (
    <nav aria-label={label}>
      <ul className="flex items-center gap-1.5">
        <li>
          <button type="button" aria-label="Poprzednia strona" disabled={page <= 1} onClick={() => onPage(page - 1)} className={`${button} ${idle}`}>
            <ChevronLeft size={14} aria-hidden="true" />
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
              className={`${button} ${value === page ? 'bg-hover text-ink' : idle}`}
            >
              {value}
            </button>
          </li>
        ))}
        <li>
          <button type="button" aria-label="Następna strona" disabled={page >= pages} onClick={() => onPage(page + 1)} className={`${button} ${idle}`}>
            <ChevronRight size={14} aria-hidden="true" />
          </button>
        </li>
      </ul>
    </nav>
  );
}
