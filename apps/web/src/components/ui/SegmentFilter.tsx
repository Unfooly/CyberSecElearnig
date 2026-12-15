import { FOCUS_RING } from './Button';

export interface Segment<K extends string> {
  /** `null` = „Wszystkie” (bez filtra). */
  key: K | null;
  label: string;
  /** Liczba przy etykiecie; `undefined`/`null` = jeszcze nie wiadomo („–”, bez skoku układu). */
  count?: number | null;
}

/**
 * Przełącznik filtra z licznikami w nagłówku listy (makiety dashboard-saas: Zgłoszenia, Kampanie; D-301, D-302). Przyciski z
 * `aria-pressed` w grupie z etykietą; klik w aktywny segment (poza „Wszystkie”) zdejmuje filtr, klik w aktywne „Wszystkie” nic nie robi
 * (bez pustego wpisu w historii). Na telefonie pełna szerokość i przewijanie w poziomie; obrys fokusu do środka (`outline-offset`
 * ujemny), bo `overflow-x-auto` obcina wszystko, co wychodzi poza grupę.
 * `!basis-full`/`sm:!basis-auto` nadpisują `[&>*]:flex-1` akcji `PageHeader` - pełna linia na telefonie, naturalna szerokość od sm.
 */
export default function SegmentFilter<K extends string>({
  label,
  segments,
  value,
  onChange,
  countInParens = false,
}: {
  /** Licznik jako „Wszystkie (8)” - makieta „Moduły” (D-348); domyślnie sama pogrubiona liczba. */
  countInParens?: boolean;
  label: string;
  segments: Segment<K>[];
  value: K | null;
  onChange: (next: K | null) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex !basis-full gap-0.5 overflow-x-auto rounded-[10px] border border-border bg-surface p-0.5 sm:!basis-auto">
      {segments.map((segment) => {
        const active = value === segment.key;
        return (
          <button
            key={segment.key ?? 'all'}
            type="button"
            aria-pressed={active}
            onClick={() => {
              if (active && segment.key === null) return;
              onChange(active ? null : segment.key);
            }}
            className={`inline-flex h-11 shrink-0 items-center ${countInParens ? 'gap-1 px-2 sm:px-3.5' : 'gap-2 px-3.5'} rounded-[8px] text-sm font-semibold ${FOCUS_RING} focus-visible:outline-offset-[-2px] ${
              // D-314: aktywny filtr neutralny (jaśniejsze tło), fiolet zostaje dla zakładek widoku (`Tabs`) i głównego CTA.
              active ? 'bg-hover text-ink' : 'text-muted hover:bg-raised hover:text-ink'
            }`}
          >
            {segment.label}{' '}
            {countInParens ? (
              <span className="tabular-nums">{`(${segment.count ?? '–'})`}</span>
            ) : (
              <span className="font-extrabold tabular-nums">{segment.count ?? '–'}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
