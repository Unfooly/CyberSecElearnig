// Dni kalendarzowe w strefie organizacji (np. Europe/Warsaw) bez zewnętrznych bibliotek: Intl.DateTimeFormat daje składniki daty w strefie,
// a przesunięcie strefy liczymy z różnicy „czasu ściennego” i UTC (dwa przybliżenia obsługują zmianę czasu).

function partsIn(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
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

function offsetMs(date: Date, timeZone: string): number {
  const p = partsIn(date, timeZone);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(date.getTime() / 1000) * 1000;
}

/** Godzina (0-23) chwili `date` w strefie. */
export function zonedHour(date: Date, timeZone: string): number {
  return partsIn(date, timeZone).hour;
}

/** Dzień tygodnia chwili `date` w strefie: 0 = niedziela ... 6 = sobota (jak Date#getUTCDay). */
export function zonedWeekday(date: Date, timeZone: string): number {
  const p = partsIn(date, timeZone);
  return new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay();
}

/** Początek (północ) dnia `date` + `offsetDays` w strefie, jako moment UTC. */
export function zonedDayStart(date: Date, timeZone: string, offsetDays = 0): Date {
  const p = partsIn(date, timeZone);
  const wallAsUtc = Date.UTC(p.year, p.month - 1, p.day + offsetDays, 0, 0, 0);
  let guess = wallAsUtc - offsetMs(new Date(wallAsUtc), timeZone);
  guess = wallAsUtc - offsetMs(new Date(guess), timeZone);
  return new Date(guess);
}

/** Dzień kalendarzowy chwili `date` w strefie jako „YYYY-MM-DD”. */
export function zonedDateKey(date: Date, timeZone: string): string {
  const p = partsIn(date, timeZone);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

/** Początek (północ dnia 1.) miesiąca chwili `date` + `offsetMonths` w strefie, jako moment UTC. */
export function zonedMonthStart(date: Date, timeZone: string, offsetMonths = 0): Date {
  const p = partsIn(date, timeZone);
  const wallAsUtc = Date.UTC(p.year, p.month - 1 + offsetMonths, 1, 0, 0, 0);
  let guess = wallAsUtc - offsetMs(new Date(wallAsUtc), timeZone);
  guess = wallAsUtc - offsetMs(new Date(guess), timeZone);
  return new Date(guess);
}

/** Strefa z bazy, jeśli poprawna dla Intl; inaczej Europe/Warsaw. */
export function safeTimeZone(timeZone: string | null | undefined): string {
  if (!timeZone) return 'Europe/Warsaw';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return timeZone;
  } catch {
    return 'Europe/Warsaw';
  }
}
