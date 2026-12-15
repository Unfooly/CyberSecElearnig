import type { HTMLAttributes, ReactNode, TdHTMLAttributes, ThHTMLAttributes } from 'react';

/**
 * Obrys tabeli (D-314, styl „Linear/Vercel”): cała tabela w JEDNYM kontenerze z ramką 1 px i zaokrągleniem, wiersze rozdzielone cienką
 * linią - bez osobnych „lewitujących” kart na wiersz. Wspólne dla `Table` i `RowList`. Sama ramka nie ma `overflow-hidden`: menu „•••”
 * w `RowList` wychodzi poza nią (zaokrąglenie rogów tła nagłówka i ostatniego wiersza dają klasy komórek). `Table` dokłada przycinanie
 * we własnym opakowaniu - przewija się w poziomie i nie ma menu wiersza.
 */
// Promień z tokenu karty (D-343: jeden promień kart i tabel w panelu, 8 px).
export const TABLE_FRAME = 'rounded-card border border-border bg-surface';

/** Tło nagłówków kolumn (na komórkach, żeby objęło je zaokrąglenie rogów). */
export const TABLE_HEAD_CELL = 'bg-raised first:rounded-tl-card last:rounded-tr-card';

// Nagłówek 13 px zwykłym tekstem w kolorze wyciszonym (makiety „fiolet” 05-08, D-262), wiersze 14 px padding, podświetlenie wiersza,
// ostatni wiersz bez dolnej krawędzi. `footer` - stopka w tej samej ramce (`TableFooter`: licznik i stronicowanie).
export function Table({ className = '', footer, ...rest }: HTMLAttributes<HTMLTableElement> & { footer?: ReactNode }) {
  return (
    <div className={`overflow-hidden ${TABLE_FRAME}`}>
      <div className="overflow-x-auto">
        <table className={`w-full border-collapse text-left ${className}`} {...rest} />
      </div>
      {footer}
    </div>
  );
}

export function Th({ className = '', ...rest }: ThHTMLAttributes<HTMLTableCellElement>) {
  return (
    <th
      scope="col"
      className={`border-b border-border bg-raised px-5 py-3 text-[13px] font-medium text-muted ${className}`}
      {...rest}
    />
  );
}

export function Tr({ className = '', ...rest }: HTMLAttributes<HTMLTableRowElement>) {
  return <tr className={`group ${className}`} {...rest} />;
}

export function Td({ className = '', ...rest }: TdHTMLAttributes<HTMLTableCellElement>) {
  return (
    <td
      className={`border-b border-border px-5 py-3.5 align-middle group-hover:bg-raised group-last:border-b-0 ${className}`}
      {...rest}
    />
  );
}

/** Licznik stopki „Wyświetlono a–b z N <jednostka>” (jednostka w dopełniaczu odmieniona przez wołającego). */
export function rangeLabel(page: number, pageSize: number, shown: number, total: number, unit: string): string {
  if (shown === 0) return `Wyświetlono 0 z ${total} ${unit}`;
  const from = (page - 1) * pageSize + 1;
  return `Wyświetlono ${from}–${from + shown - 1} z ${total} ${unit}`;
}

/**
 * Pasek nad tabelą w jej ramce (D-314, makiety „kampanie”/„szablony”): szukanie po lewej, filtry po prawej, linia pod spodem. Jako
 * `toolbar` w `RowList` (nagłówki kolumn tracą wtedy zaokrąglenie górnych rogów) albo nad pustym stanem w tej samej ramce.
 */
export function TableToolbar({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3 sm:px-5">{children}</div>;
}

/**
 * Stopka tabeli w jej ramce: licznik wyników po lewej (np. „Wyświetlono 1-20 z 134”), stronicowanie po prawej. Gotowy tekst licznika
 * podaje strona (odmiana rzeczownika zależy od listy); `pagination` = `<Pagination>` albo nic, gdy wszystko mieści się na jednej stronie.
 */
/** `live={false}`, gdy widok ogłasza liczbę wyników własnym regionem `role="status"` (bez podwójnego komunikatu czytnika). */
export function TableFooter({ summary, pagination, live = true }: { summary: ReactNode; pagination?: ReactNode; live?: boolean }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3 text-[13px] text-muted sm:px-5">
      <p aria-live={live ? 'polite' : undefined}>{summary}</p>
      {pagination}
    </div>
  );
}
