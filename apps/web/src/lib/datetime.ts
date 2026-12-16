// JEDNO miejsce formatowania dat i godzin w web. Wszystko idzie z JAWNĄ strefą czasową, nigdy z domyślnej strefy procesu:
// serwer (SSR) renderuje zwykle w UTC, a przeglądarka w strefie użytkownika, więc format bez `timeZone` dawał inne godziny
// w SSR i po hydracji (np. 08:33 na liście kampanii vs 10:33 w szczegółach). Wywołania `toLocale*String`, `getHours()`,
// `getTimezoneOffset()` itp. poza tym plikiem są błędem (pilnuje tego test w datetime.test.ts).
//
// Strefa = strefa organizacji (Organization.timezone, IANA). Na teraz helper domyślnie używa stałej Europe/Warsaw;
// przekazanie wartości z ustawień organizacji do renderowania to osobny, następny krok (parametr `timeZone` już jest).

export const DEFAULT_TIMEZONE = 'Europe/Warsaw';
const LOCALE = 'pl-PL';

/** Data i godzina, np. "20 wrz 2026, 10:33". Brak wartości => podany tekst zastępczy. */
export function formatDateTime(iso: string | null | undefined, timeZone: string = DEFAULT_TIMEZONE, fallback = 'Brak aktywności'): string {
  if (!iso) {
    return fallback;
  }
  return new Intl.DateTimeFormat(LOCALE, { dateStyle: 'medium', timeStyle: 'short', timeZone }).format(new Date(iso));
}

/** Sama data, np. "20 września 2026". */
export function formatDateLong(iso: string | Date, timeZone: string = DEFAULT_TIMEZONE): string {
  return new Intl.DateTimeFormat(LOCALE, { year: 'numeric', month: 'long', day: 'numeric', timeZone }).format(new Date(iso));
}

/** Data cyframi, np. "28.09.2026" (rewers osiągnięcia, D-111). */
export function formatDateShort(iso: string | Date, timeZone: string = DEFAULT_TIMEZONE): string {
  return new Intl.DateTimeFormat(LOCALE, { year: 'numeric', month: '2-digit', day: '2-digit', timeZone }).format(new Date(iso));
}

/** Data cyframi z godziną, np. "14.12.2026, 09:00" (okno wysyłki na liście kampanii obok karty najbliższej kampanii, D-262). */
export function formatDateTimeCompact(iso: string | Date, timeZone: string = DEFAULT_TIMEZONE): string {
  return new Intl.DateTimeFormat(LOCALE, { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', timeZone }).format(new Date(iso));
}

/**
 * Zakres w jednej linii (okno wysyłki na liście kampanii, D-293): ten sam dzień w strefie - z godzinami („20 wrz 2026, 21:03–21:13”),
 * różne dni - same daty („16–19 lis 2026”, „30 lis–2 gru 2026”). Pełne godziny są w szczegółach kampanii.
 */
export function formatDateRange(startIso: string | Date, endIso: string | Date, timeZone: string = DEFAULT_TIMEZONE): string {
  // Składane z części, nie formatRange: separator zakresu z CLDR różni się między wersjami ICU (Node przy SSR vs przeglądarka).
  const parts = (iso: string | Date) => {
    const map = Object.fromEntries(
      new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone })
        .formatToParts(new Date(iso))
        .map((part) => [part.type, part.value]),
    );
    return { day: map.day, month: map.month, year: map.year, time: `${map.hour}:${map.minute}` };
  };
  const a = parts(startIso);
  const b = parts(endIso);
  if (a.year !== b.year) return `${a.day} ${a.month} ${a.year}–${b.day} ${b.month} ${b.year}`;
  if (a.month !== b.month) return `${a.day} ${a.month}–${b.day} ${b.month} ${b.year}`;
  if (a.day !== b.day) return `${a.day}–${b.day} ${b.month} ${b.year}`;
  return `${a.day} ${a.month} ${a.year}, ${a.time}–${b.time}`;
}

/** Dzień kalendarzowy w strefie jako „RRRR-MM-DD” (grupowanie osi czasu po dniach; porównanie dni bez godzin). */
export function zonedDayKey(iso: string | Date, timeZone: string = DEFAULT_TIMEZONE): string {
  return new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone }).format(new Date(iso));
}

/**
 * Nagłówek dnia osi czasu osiągnięć (D-307): „Dziś”, „Wczoraj”, w tym roku „3 grudnia”, wcześniej „3 grudnia 2025”. `now` jawnie -
 * serwer i przeglądarka liczą „dziś” z tej samej chwili (strona podaje ją z renderu), a testy z zamrożonego zegara.
 */
export function formatDayHeading(iso: string | Date, now: Date, timeZone: string = DEFAULT_TIMEZONE): string {
  const day = zonedDayKey(iso, timeZone);
  if (day === zonedDayKey(now, timeZone)) return 'Dziś';
  // Wczoraj z arytmetyki na dacie kalendarzowej, nie `now - 24 h`: w dniu zmiany czasu doba ma 23 albo 25 godzin.
  const [y, m, d] = zonedDayKey(now, timeZone).split('-').map(Number);
  if (day === new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10)) return 'Wczoraj';
  const sameYear = day.slice(0, 4) === zonedDayKey(now, timeZone).slice(0, 4);
  return new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'long', ...(sameYear ? {} : { year: 'numeric' }), timeZone }).format(new Date(iso));
}

/**
 * Ostatnia aktywność na liście Zespół (D-351): „Dziś, 14:20”, „Wczoraj”, do 6 dni wstecz „3 dni temu”, dalej „12 gru 2026”. Dni liczone
 * kalendarzowo w strefie, nie co 24 godziny.
 */
export function formatActivity(iso: string | Date, now: Date, timeZone: string = DEFAULT_TIMEZONE): string {
  const utcDay = (value: string | Date) => Date.parse(`${zonedDayKey(value, timeZone)}T00:00:00Z`);
  const days = Math.round((utcDay(now) - utcDay(iso)) / 86_400_000);
  if (days === 0) return `Dziś, ${new Intl.DateTimeFormat(LOCALE, { hour: '2-digit', minute: '2-digit', timeZone }).format(new Date(iso))}`;
  if (days === 1) return 'Wczoraj';
  if (days > 1 && days < 7) return `${days} dni temu`;
  return new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'short', year: 'numeric', timeZone }).format(new Date(iso));
}

/** Rok kalendarzowy w strefie (stopka: przełom roku nie rozjeżdża SSR i klienta). */
export function formatYear(iso: string | Date = new Date(), timeZone: string = DEFAULT_TIMEZONE): string {
  return new Intl.DateTimeFormat(LOCALE, { year: 'numeric', timeZone }).format(new Date(iso));
}

/**
 * 'YYYY-MM' -> np. "wrz 2026". Miesiąc jest już wyliczony po stronie backendu (UTC), więc etykieta celowo jest w UTC -
 * przeliczanie miesiąca na strefę przesunęłoby go o jeden dla granic miesiąca.
 */
export function formatMonthLabel(month: string): string {
  const [year, monthNumber] = month.split('-').map(Number);
  return new Intl.DateTimeFormat(LOCALE, { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(year, monthNumber - 1, 1)));
}

/** 'YYYY-MM' -> skrót miesiąca bez roku („lis”), w UTC jak formatMonthLabel - oś wykresów 12-miesięcznych dashboardu (D-238). */
export function formatMonthShort(month: string): string {
  const [year, monthNumber] = month.split('-').map(Number);
  return new Intl.DateTimeFormat(LOCALE, { month: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(year, monthNumber - 1, 1))).replace('.', '');
}

// ---- dni kalendarza ('YYYY-MM-DD' wyliczone w strefie organizacji przez backend) ---------------------------------------------
// Dzień jest już dniem w strefie organizacji, więc formatujemy go w UTC (jak formatMonthLabel) - przeliczenie na strefę przesunęłoby go.

const dayToUtc = (day: string) => {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, date ?? 1));
};

/** 'YYYY-MM' -> nazwa miesiąca w mianowniku („grudzień”) - nagłówek kalendarza symulacji (D-239). */
export function formatMonthName(month: string): string {
  return new Intl.DateTimeFormat(LOCALE, { month: 'long', timeZone: 'UTC' }).format(dayToUtc(month));
}

/** 'YYYY-MM' -> „grudzień 2026” (strzałki miesięcy w kalendarzu symulacji, D-350). */
export function formatMonthYear(month: string): string {
  return new Intl.DateTimeFormat(LOCALE, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(dayToUtc(month));
}

/** 'YYYY-MM' przesunięte o `months` miesięcy (ujemne = wstecz). */
export function shiftMonth(month: string, months: number): string {
  const [year, monthNumber] = month.split('-').map(Number);
  const index = year * 12 + (monthNumber - 1) + months;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
}

/** 'YYYY-MM-DD' -> „1 grudnia” (opis dnia kalendarza dla czytnika ekranu). */
export function formatDayMonth(day: string): string {
  return new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(dayToUtc(day));
}

/** 'YYYY-MM-DD' -> dzień tygodnia z poniedziałkiem jako 0 (siatka kalendarza pon.-niedz.). */
export function weekdayFromMonday(day: string): number {
  return (dayToUtc(day).getUTCDay() + 6) % 7;
}

/** Krótka data i godzina bez roku, np. „wt., 1 gru, 09:00” (najbliższa kampania, zgłoszenia na dashboardzie). */
export function formatDayTimeShort(iso: string | Date, timeZone: string = DEFAULT_TIMEZONE): string {
  return new Intl.DateTimeFormat(LOCALE, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone }).format(new Date(iso));
}

// ---- pola <input type="datetime-local"> ---------------------------------------------------------------------------
// Wartość takiego pola to CZAS ŚCIENNY bez strefy ("2026-09-20T10:33"). Interpretujemy go w strefie organizacji (nie
// przeglądarki), żeby okno kampanii znaczyło to samo dla każdego administratora, gdziekolwiek się loguje.

function zonedParts(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(date);
  const value = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  return { year: value('year'), month: value('month'), day: value('day'), hour: value('hour'), minute: value('minute'), second: value('second') };
}

/** Przesunięcie strefy względem UTC w ms dla danego momentu (dodatnie na wschód od Greenwich). */
function zoneOffsetMs(date: Date, timeZone: string): number {
  const p = zonedParts(date, timeZone);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(date.getTime() / 1000) * 1000;
}

/** Moment w strefie => wartość dla <input type="datetime-local"> ("YYYY-MM-DDTHH:mm"). */
export function isoToZonedInput(iso: string | Date, timeZone: string = DEFAULT_TIMEZONE): string {
  const p = zonedParts(new Date(iso), timeZone);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${p.year}-${two(p.month)}-${two(p.day)}T${two(p.hour)}:${two(p.minute)}`;
}

/**
 * Czas ścienny ("YYYY-MM-DDTHH:mm") w strefie => moment UTC (ISO) albo null przy niepoprawnym tekście. Dwa przybliżenia
 * przesunięcia obsługują zmianę czasu; w "dziurze" wiosennej godzina jest przesuwana do przodu (jak w kalendarzach).
 */
export function zonedInputToIso(local: string, timeZone: string = DEFAULT_TIMEZONE): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local);
  if (!match) {
    return null;
  }
  const [year, month, day, hour, minute] = match.slice(1).map(Number);
  const wallAsUtc = Date.UTC(year, month - 1, day, hour, minute);
  // Date.UTC "przelewa" nieprawidłowe wartości (miesiąc 13, godzina 25): wymagamy, żeby składniki przeszły rundkę.
  const check = new Date(wallAsUtc);
  if (!Number.isFinite(wallAsUtc) || hour > 23 || minute > 59 || check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) {
    return null;
  }
  let guess = wallAsUtc - zoneOffsetMs(new Date(wallAsUtc), timeZone);
  guess = wallAsUtc - zoneOffsetMs(new Date(guess), timeZone);
  return new Date(guess).toISOString();
}
