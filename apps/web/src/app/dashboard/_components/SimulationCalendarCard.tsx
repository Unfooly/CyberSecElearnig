import Link from 'next/link';
import { AlertTriangle, CalendarDays, Check, Info } from '@/components/icons';
import InfoTip from '@/components/ui/InfoTip';
import DashCard, { SOFT_BUTTON } from './DashCard';
import { formatDayMonth, formatDayTimeShort, formatMonthName, weekdayFromMonday } from '@/lib/datetime';
import { plural } from '@/lib/plural';
import { visibilityDelayNote } from '@/lib/dashboard-format';
import type { CalendarDay, NextCampaign, SimulationCalendar } from '@/lib/dashboard-insights-types';

// „Symulacje · <miesiąc>” (D-239, etap B1): bieżący miesiąc w strefie organizacji (dni wylicza API), siatka pon.-niedz. Stan dnia ma
// WŁASNY KSZTAŁT, nie tylko kolor (WCAG 1.4.1): były kliknięcia = trójkąt z wykrzyknikiem, bez kliknięć = ptaszek, wysłana do mniej niż
// `minCount` osób (bez informacji o kliknięciach - jedna osoba byłaby rozpoznawalna) = pasek przerywany, zaplanowana = pusty pasek z obrysem.
// Ten sam znacznik jest w legendzie, a każdy dzień ma opis dla czytnika ekranu. Kliknięcia z opóźnieniem widoczności (API).

type MarkKind = NonNullable<CalendarDay['sent']> | 'SCHEDULED';

/** Kształt znacznika - niezależny od koloru (sprawdzany w teście). */
export const MARK_SHAPE: Record<MarkKind, 'alert-icon' | 'check-icon' | 'dashed-bar' | 'outline-bar'> = {
  CLICKS: 'alert-icon',
  NO_CLICKS: 'check-icon',
  NEUTRAL: 'dashed-bar',
  SCHEDULED: 'outline-bar',
};

function markText(kind: MarkKind, minCount: number): string {
  switch (kind) {
    case 'CLICKS':
      return 'były kliknięcia';
    case 'NO_CLICKS':
      return 'wysłana, bez kliknięć';
    case 'NEUTRAL':
      return `wysłana do mniej niż ${minCount} ${plural(minCount, 'osoby', 'osób', 'osób')}`;
    case 'SCHEDULED':
      return 'zaplanowana';
  }
}

/** `inverse` - znacznik na fioletowej komórce „dziś”: biały, bo zieleń i pomarańcz słabo odcinają się od pełnego fioletu. */
export function Mark({ kind, inverse = false }: { kind: MarkKind; inverse?: boolean }) {
  const shape = MARK_SHAPE[kind];
  const common = { 'aria-hidden': true as const, 'data-mark': kind, 'data-shape': shape };
  if (shape === 'alert-icon') return <AlertTriangle {...common} size={12} strokeWidth={2.6} className={`shrink-0 ${inverse ? 'text-white' : 'text-warning'}`} />;
  if (shape === 'check-icon') return <Check {...common} size={12} strokeWidth={3} className={`shrink-0 ${inverse ? 'text-white' : 'text-success'}`} />;
  if (shape === 'dashed-bar') return <span {...common} className={`block h-0 w-3.5 shrink-0 border-t-2 border-dashed ${inverse ? 'border-white' : 'border-muted'}`} />;
  return <span {...common} className={`block h-1.5 w-3.5 shrink-0 rounded-full border ${inverse ? 'border-white' : 'border-lilac'}`} />;
}

const WEEKDAYS = [
  { short: 'Pn', long: 'poniedziałek' },
  { short: 'Wt', long: 'wtorek' },
  { short: 'Śr', long: 'środa' },
  { short: 'Cz', long: 'czwartek' },
  { short: 'Pt', long: 'piątek' },
  { short: 'So', long: 'sobota' },
  { short: 'Nd', long: 'niedziela' },
];

/** Opis dnia dla czytnika ekranu, np. „1 grudnia: wysłana, bez kliknięć”. */
export function dayDescription(day: CalendarDay, today: string, minCount: number): string {
  const parts: string[] = [];
  if (day.sent) parts.push(markText(day.sent, minCount));
  if (day.scheduled) parts.push(markText('SCHEDULED', minCount));
  const label = `${formatDayMonth(day.date)}${day.date === today ? ' (dziś)' : ''}`;
  return parts.length > 0 ? `${label}: ${parts.join(', ')}` : `${label}: bez symulacji`;
}

function weeks(days: CalendarDay[]): (CalendarDay | null)[][] {
  if (days.length === 0) return [];
  const cells: (CalendarDay | null)[] = [...Array<null>(weekdayFromMonday(days[0].date)).fill(null), ...days];
  while (cells.length % 7 !== 0) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, index) => cells.slice(index * 7, index * 7 + 7));
}

function departmentsText(campaign: NextCampaign): string {
  const names = campaign.departments.join(', ');
  if (!names) return campaign.withoutDepartment ? 'osoby bez działu' : '';
  const more = campaign.moreDepartments;
  return more > 0 ? `${names} i ${more} ${plural(more, 'inny', 'inne', 'innych')}` : names;
}

/** Najbliższa kampania jednym zdaniem (dół karty). */
export function nextCampaignText(campaign: NextCampaign, timezone: string): string {
  const departments = departmentsText(campaign);
  return `Najbliższa kampania: ${campaign.name}, ${formatDayTimeShort(campaign.sendAt, timezone)}${departments ? `, ${departments}` : ''}, ${campaign.people} ${plural(campaign.people, 'osoba', 'osoby', 'osób')}.`;
}

// Wygląd wg makiety „new desig” Aktywność 1:1 (D-314): tytuł „Symulacje (<Miesiąc>)”, przycisk „Zaplanuj kampanię”, siatka 7 kolumn
// (dziś - pełny fiolet, pozostałe dni bez tła - D-349), znaczniki wysyłek pod numerem dnia, najbliższa kampania pod siatką. Legenda
// i opóźnienie widoczności - w dymku „i”.
export default function SimulationCalendarCard({ calendar, timezone, delayMinutes }: { calendar: SimulationCalendar | null; timezone: string; delayMinutes: number }) {
  // Makieta „new desig” 1:1 (D-314): „Symulacje (Grudzień)” - nazwa bieżącego miesiąca wielką literą.
  const monthName = calendar ? formatMonthName(calendar.month) : '';
  const title = calendar ? `Symulacje (${monthName.charAt(0).toLocaleUpperCase('pl')}${monthName.slice(1)})` : 'Symulacje';
  const delay = visibilityDelayNote(delayMinutes);
  return (
    <DashCard
      title={title}
      titleId="calendar-heading"
      action={
        <>
          {calendar && (
            <InfoTip label="Kalendarz: jak czytać" align="right">
              {/* Same elementy liniowe: dymek to <span role="tooltip"> (lista i akapity w nim to niepoprawny HTML). */}
              <span role="list" aria-label="Legenda kalendarza" className="flex flex-col gap-1.5">
                {(['NO_CLICKS', 'CLICKS', 'NEUTRAL', 'SCHEDULED'] as const).map((kind) => (
                  <span role="listitem" key={kind} className="flex items-center gap-2">
                    <Mark kind={kind} />
                    {markText(kind, calendar.minCount)}
                  </span>
                ))}
              </span>
              {delay && <span className="mt-2 block text-muted">{delay}.</span>}
            </InfoTip>
          )}
          <Link href="/dashboard/phishing/campaigns/new" className={`${SOFT_BUTTON} gap-2`}>
            <CalendarDays aria-hidden="true" size={15} strokeWidth={2} />
            Zaplanuj kampanię
          </Link>
        </>
      }
    >
      {calendar === null ? (
        <p className="text-sm text-muted">Nie udało się wczytać kalendarza symulacji. Odśwież stronę za chwilę.</p>
      ) : (
        <>
        <table className="-m-[3px] w-[calc(100%+6px)] table-fixed border-separate border-spacing-[3px] text-center text-[13.5px]">
          <caption className="sr-only">Kalendarz symulacji phishingu - {formatMonthName(calendar.month)}</caption>
          <thead>
            <tr>
              {WEEKDAYS.map((weekday) => (
                <th key={weekday.short} scope="col" className="pb-1 text-xs font-normal text-muted">
                  <abbr title={weekday.long} className="no-underline">
                    {weekday.short}
                  </abbr>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {weeks(calendar.days).map((week, index) => (
              <tr key={index}>
                {week.map((day, dayIndex) => {
                  if (day === null) return <td key={`empty-${dayIndex}`} aria-hidden="true" />;
                  const isToday = day.date === calendar.today;
                  return (
                    <td key={day.date} className={`h-11 rounded-lg p-0 align-middle ${isToday ? 'bg-accent-solid font-bold text-white' : ''}`}>
                      <span aria-hidden="true" className="relative block leading-none">
                        {Number(day.date.slice(8))}
                        {(day.sent || day.scheduled) && (
                          <span className="absolute left-1/2 top-full mt-0.5 flex -translate-x-1/2 items-center gap-0.5">
                            {day.sent && <Mark kind={day.sent} inverse={isToday} />}
                            {day.scheduled && <Mark kind="SCHEDULED" inverse={isToday} />}
                          </span>
                        )}
                      </span>
                      <span className="sr-only">{dayDescription(day, calendar.today, calendar.minCount)}</span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        {/* D-349 (makieta): najbliższa kampania albo jej brak na dole karty, widoczne bez otwierania dymka. */}
        <p className="mt-auto flex items-start gap-2 pt-5 text-[13px] leading-snug text-muted">
          <Info aria-hidden="true" size={15} strokeWidth={2} className="mt-px shrink-0" />
          {calendar.nextCampaign ? nextCampaignText(calendar.nextCampaign, timezone) : 'Brak zaplanowanych symulacji'}
        </p>
        </>
      )}
    </DashCard>
  );
}
