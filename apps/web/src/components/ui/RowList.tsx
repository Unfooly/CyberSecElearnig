'use client';

import { Fragment, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, ChevronsUpDown, MoreHorizontal } from '@/components/icons';
import { FOCUS_RING } from '@/components/ui/Button';
import { TABLE_FRAME, TABLE_HEAD_CELL } from '@/components/ui/Table';

/** Ostatni wiersz bez linii; bez stopki jego tło pod kursorem zaokrąglone jak ramka. */
const BODY = '[&>tr:hover>td]:bg-raised [&>tr:last-child>td]:border-b-0';
const BODY_ROUNDED_END = '[&>tr:last-child>td:first-child]:rounded-bl-card [&>tr:last-child>td:last-child]:rounded-br-card';

/**
 * Wspólny wzór listy (redesign saas, PROMPT-redesign-saas.md 2.7; obrys D-314): jedna ramka z wierszem nazw kolumn (klik = sortowanie,
 * `aria-sort`) i wierszami 62 px rozdzielonymi cienką linią, opcjonalna stopka (`footer`). Akcje wiersza pod „•••” (`RowMenu`).
 * Na telefonie (poniżej md) kolumny drugorzędne chowa się polem `hideOnPhone`; ich treść idzie do komórki głównej.
 */

export interface RowColumn<T> {
  key: string;
  header: string;
  /** Klucz sortowania (rosnąco; malejąco z „-”). Brak = kolumna bez sortowania. */
  sortKey?: string;
  /** Klasy nagłówka i komórki (szerokość). */
  className?: string;
  /** Kolumna schowana poniżej md (768 px); jej treść trzeba pokazać w komórce głównej. Jawne pole zamiast parsowania klas (colSpan). */
  hideOnPhone?: boolean;
  /** Klasy tylko komórki (kolor tekstu itp.). */
  cellClassName?: string;
  cell: (row: T) => ReactNode;
}

/** Szerokość od `md` (768 px) - wtedy widać kolumny `hidden md:table-cell`. Przed pomiarem (SSR) zakładamy szeroki ekran. */
function useWideScreen(): boolean {
  const [wide, setWide] = useState(true);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia('(min-width: 768px)');
    const update = () => setWide(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return wide;
}

/** Następny stan sortowania po kliknięciu nagłówka: nowa kolumna rosnąco, ta sama - odwrócenie kierunku. */
export function nextSort(current: string | null, sortKey: string): string {
  return current === sortKey ? `-${sortKey}` : sortKey;
}

function sortDirection(current: string | null, sortKey: string): 'ascending' | 'descending' | undefined {
  if (current === sortKey) return 'ascending';
  if (current === `-${sortKey}`) return 'descending';
  return undefined;
}

// Wiersz 62 px w jednej ramce tabeli (D-314): cienka linia pod każdym wierszem, bez osobnych kart. Pod ostatnim wierszem linii nie ma
// (selektor na `tbody`), bo dolną krawędź daje ramka albo stopka.
const CELL = 'h-[62px] border-b border-border px-2 align-middle first:pl-4 last:pr-2 sm:first:pl-[22px] sm:px-3';

export function RowList<T>({
  label,
  columns,
  rows,
  rowKey,
  sort = null,
  onSort,
  actions,
  below,
  rowClassName,
  rowTestId,
  actionsClassName = 'w-[52px] sm:w-[60px]',
  footer,
  toolbar,
  empty,
  framed = true,
}: {
  /** Podpis tabeli dla czytnika ekranu. */
  label: string;
  columns: readonly RowColumn<T>[];
  rows: readonly T[];
  rowKey: (row: T) => string;
  sort?: string | null;
  onSort?: (sort: string) => void;
  /** Ostatnia kolumna: „•••” i ewentualnie najczęstsza akcja jako przycisk. */
  actions?: (row: T) => ReactNode;
  /** Dodatkowa karta pod wierszem na całą szerokość (np. potwierdzenie usunięcia); `null` = brak. */
  below?: (row: T) => ReactNode;
  /** Klasy wiersza (np. `relative` dla linku na cały wiersz). */
  rowClassName?: string;
  /** `data-testid` wiersza (testy). */
  rowTestId?: string;
  /** Szerokość kolumny akcji (domyślnie na samo „•••”; szerzej, gdy akcje to widoczne przyciski). */
  actionsClassName?: string;
  /** Stopka w ramce listy (`TableFooter`: licznik wyników i stronicowanie). */
  footer?: ReactNode;
  /** Pasek nad nazwami kolumn w tej samej ramce (`TableToolbar`: szukanie, filtry - D-314). */
  toolbar?: ReactNode;
  /** Treść zamiast tabeli i stopki, gdy `rows` jest puste (np. „brak wyników” pod paskiem szukania). */
  empty?: ReactNode;
  /**
   * `false` - lista bez własnej ramki, wewnątrz ramki strony pod jej paskiem (np. zakładki wspólne dla dwóch widoków, D-332): pasek
   * nie jest częścią listy, więc przełączenie zakładki nie montuje go od nowa. Nagłówki kolumn bez zaokrąglonych rogów.
   */
  framed?: boolean;
}) {
  const wide = useWideScreen();
  // colSpan liczy także kolumny schowane przez `display:none` - na telefonie za duży colSpan tworzy w `table-fixed` puste kolumny
  // i zjada szerokość widocznych (nazwisko znikało przy otwartym potwierdzeniu). Na telefonie liczymy więc tylko widoczne.
  const span = (wide ? columns.length : columns.filter((column) => !column.hideOnPhone).length) + (actions ? 1 : 0);
  const hideClass = (column: RowColumn<T>) => (column.hideOnPhone ? 'hidden md:table-cell' : '');
  // Z paskiem narzędzi nagłówek kolumn nie jest już górną krawędzią ramki - bez zaokrąglenia rogów.
  const headCell = toolbar || !framed ? 'bg-raised' : TABLE_HEAD_CELL;
  return (
    <div className={framed ? TABLE_FRAME : undefined}>
    {toolbar}
    {/* Pusty wynik pod tym samym paskiem (ta sama pozycja w drzewie) - pole szukania nie jest montowane od nowa i nie traci fokusu. */}
    {rows.length === 0 && empty !== undefined ? empty : (
    <table className="w-full table-fixed border-collapse text-left text-[14.5px]">
      <caption className="sr-only">{label}</caption>
      <thead>
        <tr>
          {columns.map((column) => {
            const direction = column.sortKey ? sortDirection(sort, column.sortKey) : undefined;
            return (
              <th
                key={column.key}
                scope="col"
                aria-sort={column.sortKey ? (direction ?? 'none') : undefined}
                className={`h-11 border-b border-border ${headCell} px-2 py-0 text-[13px] font-medium text-muted first:pl-4 sm:px-3 sm:first:pl-[22px] ${hideClass(column)} ${column.className ?? ''}`}
              >
                {column.sortKey && onSort ? (
                  <button
                    type="button"
                    onClick={() => onSort(nextSort(sort, column.sortKey!))}
                    className={`-ml-1.5 inline-flex min-h-11 items-center gap-1.5 rounded px-1.5 hover:text-ink ${direction ? 'text-ink' : ''} ${FOCUS_RING}`}
                  >
                    {column.header}
                    {direction === 'ascending' ? (
                      <ArrowUp size={13} aria-hidden="true" />
                    ) : direction === 'descending' ? (
                      <ArrowDown size={13} aria-hidden="true" />
                    ) : (
                      <ChevronsUpDown size={13} aria-hidden="true" className="text-muted-2" />
                    )}
                  </button>
                ) : (
                  column.header
                )}
              </th>
            );
          })}
          {actions && (
            <th scope="col" className={`border-b border-border ${headCell} ${actionsClassName}`}>
              <span className="sr-only">Akcje</span>
            </th>
          )}
        </tr>
      </thead>
      <tbody className={`${BODY} ${footer ? '' : BODY_ROUNDED_END}`}>
        {rows.map((row) => {
          const extra = below?.(row);
          return (
            <Fragment key={rowKey(row)}>
              <tr className={rowClassName} data-testid={rowTestId}>
                {columns.map((column) => (
                  <td key={column.key} className={`${CELL} ${hideClass(column)} ${column.className ?? ''} ${column.cellClassName ?? ''}`}>
                    {column.cell(row)}
                  </td>
                ))}
                {actions && <td className={`${CELL} text-right`}>{actions(row)}</td>}
              </tr>
              {extra && (
                <tr>
                  <td colSpan={span} className="border-b border-border bg-raised px-4 py-3 sm:px-[22px]">
                    {extra}
                  </td>
                </tr>
              )}
            </Fragment>
          );
        })}
      </tbody>
    </table>
    )}
    {rows.length === 0 && empty !== undefined ? null : footer}
    </div>
  );
}

/** Szkielet listy-kart w trakcie wczytywania (ogłoszenie dla czytnika, karty ukryte). */
export function RowListSkeleton({ label, rows = 6, toolbar }: { label: string; rows?: number; toolbar?: ReactNode }) {
  // Z paskiem (`toolbar`, D-314) ramka obejmuje pasek i szkielet - filtry widać od razu, bez skoku układu po wczytaniu.
  return (
    <div className={toolbar ? TABLE_FRAME : undefined}>
      <p role="status" className="sr-only">
        {label}
      </p>
      {toolbar}
      <ul aria-hidden="true" className={`divide-y divide-border ${toolbar ? '' : TABLE_FRAME}`}>
        <li className={`h-11 bg-raised ${toolbar ? '' : 'rounded-t-card'}`} />
        {Array.from({ length: rows }, (_, index) => (
          <li key={index} className="flex h-[62px] items-center gap-6 px-[22px]">
            <span className="h-[34px] w-[34px] shrink-0 animate-pulse rounded-full bg-raised motion-reduce:animate-none" />
            <span className="h-4 w-40 animate-pulse rounded bg-raised motion-reduce:animate-none" />
            <span className="hidden h-4 w-48 animate-pulse rounded bg-raised motion-reduce:animate-none md:block" />
            <span className="ml-auto h-7 w-24 animate-pulse rounded-full bg-raised motion-reduce:animate-none" />
          </li>
        ))}
      </ul>
    </div>
  );
}

export interface RowMenuItem {
  label: string;
  onSelect: () => void;
  danger?: boolean;
  disabled?: boolean;
}

/**
 * Menu akcji wiersza „•••” (wzorzec menu WAI-ARIA): Enter/Spacja/strzałka w dół otwiera z fokusem na pierwszej pozycji, strzałki
 * w górę/w dół i Home/End przechodzą po pozycjach, Escape zamyka i wraca na przycisk, Tab i klik obok zamykają.
 */
export function RowMenu({ label, items }: { label: string; items: readonly RowMenuItem[] }) {
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  // Pozycja nieaktywna zostaje fokusowalna (`aria-disabled`, wzorzec APG) - nie znika spod fokusu, gdy w trakcie otwarcia stanie się
  // nieaktywna (np. inna akcja w toku); strzałki przechodzą po wszystkich pozycjach.
  const [startAtEnd, setStartAtEnd] = useState(false);
  const last = items.length - 1;

  const focusItem = (index: number) => itemRefs.current[index]?.focus();

  useEffect(() => {
    if (!open) return;
    focusItem(startAtEnd ? last : 0);
    const onPointer = (event: MouseEvent) => {
      if (!wrapperRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onPointer);
    return () => document.removeEventListener('mousedown', onPointer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fokus tylko przy otwarciu
  }, [open]);

  const close = (returnFocus: boolean) => {
    setOpen(false);
    if (returnFocus) triggerRef.current?.focus();
  };

  function onMenuKey(event: KeyboardEvent<HTMLUListElement>) {
    const current = itemRefs.current.findIndex((element) => element === document.activeElement);
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      // Fokus poza pozycjami (klik w tło menu): w dół - pierwsza, w górę - ostatnia.
      if (current < 0) focusItem(step > 0 ? 0 : last);
      else focusItem((current + step + items.length) % items.length);
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      focusItem(event.key === 'Home' ? 0 : last);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      close(true);
    } else if (event.key === 'Tab') {
      setOpen(false);
    }
  }

  return (
    <div ref={wrapperRef} className="relative inline-block text-left">
      <button
        ref={triggerRef}
        type="button"
        aria-label={`Akcje: ${label}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => {
          setStartAtEnd(false);
          setOpen((value) => !value);
        }}
        onKeyDown={(event) => {
          if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && !open) {
            event.preventDefault();
            setStartAtEnd(event.key === 'ArrowUp');
            setOpen(true);
          }
        }}
        className={`inline-flex h-11 w-11 items-center justify-center rounded-btn text-muted hover:bg-raised hover:text-ink ${FOCUS_RING}`}
      >
        <MoreHorizontal size={20} aria-hidden="true" />
      </button>
      {open && (
        <ul
          id={menuId}
          role="menu"
          aria-label={`Akcje: ${label}`}
          onKeyDown={onMenuKey}
          className="absolute right-0 top-full z-30 mt-1 min-w-[220px] rounded-[10px] border border-border bg-surface py-1.5 shadow-lg"
        >
          {items.map((item, index) => (
            <li key={index} role="none">
              <button
                ref={(element) => {
                  itemRefs.current[index] = element;
                }}
                type="button"
                role="menuitem"
                tabIndex={-1}
                aria-disabled={item.disabled || undefined}
                onClick={() => {
                  if (item.disabled) return;
                  close(true);
                  item.onSelect();
                }}
                className={`flex min-h-11 w-full items-center px-4 text-left text-sm font-semibold hover:bg-raised focus:bg-raised focus:outline-none aria-disabled:cursor-not-allowed aria-disabled:opacity-50 ${
                  item.danger ? 'text-danger-ink' : 'text-ink'
                }`}
              >
                {item.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
