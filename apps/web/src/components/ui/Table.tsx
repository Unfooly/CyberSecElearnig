import type { HTMLAttributes, ReactNode, TdHTMLAttributes, ThHTMLAttributes } from 'react';

/**
 * Obrys tabeli (D-314, styl „Linear/Vercel”): cała tabela w JEDNYM kontenerze z ramką 1 px i zaokrągleniem, wiersze rozdzielone cienką
 * linią - bez osobnych „lewitujących” kart na wiersz. Wspólne dla `Table` i `RowList`. Sama ramka nie ma `overflow-hidden`: menu „•••”
 * w `RowList` wychodzi poza nią (zaokrąglenie rogów tła nagłówka i ostatniego wiersza dają klasy komórek). `Table` dokłada przycinanie
 * we własnym opakowaniu - przewija się w poziomie i nie ma menu wiersza.
 */
export const TABLE_FRAME = 'rounded-xl border border-border bg-surface';

/** Tło nagłówków kolumn (na komórkach, żeby objęło je zaokrąglenie rogów). */
export const TABLE_HEAD_CELL = 'bg-raised first:rounded-tl-xl last:rounded-tr-xl';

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

/**
 * Stopka tabeli w jej ramce: licznik wyników po lewej (np. „Wyświetlono 1-20 z 134”), stronicowanie po prawej. Gotowy tekst licznika
 * podaje strona (odmiana rzeczownika zależy od listy); `pagination` = `<Pagination>` albo nic, gdy wszystko mieści się na jednej stronie.
 */
export function TableFooter({ summary, pagination }: { summary: ReactNode; pagination?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3 text-[13px] text-muted sm:px-5">
      <p aria-live="polite">{summary}</p>
      {pagination}
    </div>
  );
}
