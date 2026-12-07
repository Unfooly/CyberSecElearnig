import Link from 'next/link';
import { AlertTriangle, CalendarDays, Check, Mail } from 'lucide-react';
import Card from '@/components/ui/Card';
import { ButtonLink, FOCUS_RING } from '@/components/ui/Button';
import InfoTip from './InfoTip';
import { formatDayMonth, formatDayTimeShort, formatMonthName, weekdayFromMonday } from '@/lib/datetime';
import { plural } from '@/lib/plural';
import { visibilityDelayNote } from '@/lib/dashboard-format';
import type { CalendarDay, NextCampaign, SimulationCalendar } from '@/lib/dashboard-insights-types';

// „Kalendarz symulacji: <miesiąc>” (D-239, etap B1; miesiąc bez kampanii - jedna linia z przyciskiem, D-281): bieżący miesiąc w strefie organizacji (dni wylicza API), siatka pon.-niedz. Stan dnia ma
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

export function Mark({ kind }: { kind: MarkKind }) {
  const shape = MARK_SHAPE[kind];
  const common = { 'aria-hidden': true as const, 'data-mark': kind, 'data-shape': shape };
  if (shape === 'alert-icon') return <AlertTriangle {...common} size={12} strokeWidth={2.6} className="shrink-0 text-warning" />;
  if (shape === 'check-icon') return <Check {...common} size={12} strokeWidth={3} className="shrink-0 text-success" />;
  if (shape === 'dashed-bar') return <span {...common} className="block h-0 w-3.5 shrink-0 border-t-2 border-dashed border-muted" />;
  return <span {...common} className="block h-1.5 w-3.5 shrink-0 rounded-full border border-lilac" />;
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

export default function SimulationCalendarCard({
  calendar,
  timezone,
  delayMinutes,
  showAllLink = true,
}: {
  calendar: SimulationCalendar | null;
  timezone: string;
  delayMinutes: number;
  /** Odnośnik „Wszystkie kampanie” - wyłączony, gdy obok jest karta „Ostatnie kampanie” z tym samym odnośnikiem. */
  showAllLink?: boolean;
}) {
  const title = calendar ? `Kalendarz symulacji: ${formatMonthName(calendar.month)}` : 'Kalendarz symulacji';
  const active = calendar?.days.some((day) => day.sent !== null || day.scheduled) ?? false;
  const delay = visibilityDelayNote(delayMinutes);
  return (
    <Card role="region" aria-labelledby="calendar-heading" className="flex min-w-0 flex-col gap-4 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <div className="flex items-center gap-1.5">
          <h2 id="calendar-heading" className="flex items-center gap-2 text-lg font-bold tracking-[-0.01em]">
            <CalendarDays size={20} className="text-accent" aria-hidden="true" /> {title}
          </h2>
          {calendar && active && (
            <InfoTip label="Jak liczymy kalendarz" icon>
              {delay ? `${delay}. ` : ''}Przy kampanii do mniej niż {calendar.minCount} {plural(calendar.minCount, 'osoby', 'osób', 'osób')} nie pokazujemy, czy były
              kliknięcia - jedna osoba byłaby rozpoznawalna.
            </InfoTip>
          )}
        </div>
        {/* „Wszystkie kampanie” są w karcie „Ostatnie kampanie” obok (D-281) - bez powtórki. */}
        {showAllLink && (
          <Link href="/dashboard/phishing/campaigns" className={`shrink-0 rounded text-sm font-semibold text-accent-ink hover:underline ${FOCUS_RING}`}>
            Wszystkie kampanie →
          </Link>
        )}
      </div>
      {calendar === null ? (
        <p className="text-sm text-muted">Nie udało się wczytać kalendarza symulacji. Odśwież stronę za chwilę.</p>
      ) : !active ? (
        // Miesiąc bez żadnej kampanii (D-281): jedna linia z przyciskiem zamiast pustej siatki. Najbliższa kampania z kolejnego miesiąca - pod spodem.
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-btn border border-dashed border-border bg-raised p-4" data-calendar-empty>
            <p className="text-sm text-muted">W tym miesiącu nie ma wysłanych ani zaplanowanych symulacji.</p>
            <ButtonLink href="/dashboard/phishing/campaigns/new" size="sm">
              Zaplanuj kampanię
            </ButtonLink>
          </div>
          {calendar.nextCampaign && <NextCampaignBox campaign={calendar.nextCampaign} timezone={timezone} />}
        </>
      ) : (
        <>
          <table className="w-full table-fixed border-separate border-spacing-1">
            <caption className="sr-only">Kalendarz symulacji phishingu - {formatMonthName(calendar.month)}</caption>
            <thead>
              <tr>
                {WEEKDAYS.map((weekday) => (
                  <th key={weekday.short} scope="col" className="pb-1 text-center text-xs font-semibold text-muted">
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
                  {week.map((day, dayIndex) =>
                    day === null ? (
                      <td key={`empty-${dayIndex}`} aria-hidden="true" />
                    ) : (
                      <td
                        key={day.date}
                        className={`h-11 rounded-lg border px-1.5 py-1 align-top sm:h-12 ${day.date === calendar.today ? 'border-accent' : 'border-transparent'} ${dayIndex >= 5 ? 'bg-raised/50' : 'bg-raised'}`}
                      >
                        <span aria-hidden="true" className={`block text-xs font-semibold ${dayIndex >= 5 ? 'text-muted' : ''}`}>
                          {Number(day.date.slice(8))}
                        </span>
                        <span aria-hidden="true" className="mt-1 flex min-h-3 flex-wrap items-center gap-1">
                          {day.sent && <Mark kind={day.sent} />}
                          {day.scheduled && <Mark kind="SCHEDULED" />}
                        </span>
                        <span className="sr-only">{dayDescription(day, calendar.today, calendar.minCount)}</span>
                      </td>
                    ),
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          <ul aria-label="Legenda kalendarza" className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted">
            {(['NO_CLICKS', 'CLICKS', 'NEUTRAL', 'SCHEDULED'] as const).map((kind) => (
              <li key={kind} className="flex items-center gap-1.5">
                <Mark kind={kind} />
                {markText(kind, calendar.minCount)}
              </li>
            ))}
          </ul>
          <NextCampaignBox campaign={calendar.nextCampaign} timezone={timezone} />
        </>
      )}
    </Card>
  );
}

function NextCampaignBox({ campaign, timezone }: { campaign: NextCampaign | null; timezone: string }) {
  if (!campaign) {
    return (
      <p className="rounded-btn border border-dashed border-border bg-raised p-4 text-sm text-muted">
        Brak zaplanowanej kampanii.{' '}
        <Link href="/dashboard/phishing/campaigns/new" className={`rounded font-semibold text-accent-ink hover:underline ${FOCUS_RING}`}>
          Zaplanuj kampanię
        </Link>
      </p>
    );
  }
  const departments = departmentsText(campaign);
  return (
    <div className="flex items-start gap-3 rounded-btn border border-border bg-raised p-4">
      <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent-ink">
        <Mail size={16} />
      </span>
      <span className="min-w-0">
        <span className="block text-xs font-semibold text-muted">Najbliższa kampania</span>
        <span className="block break-words text-sm font-bold">{campaign.name}</span>
        <span className="block text-xs text-muted">
          {[formatDayTimeShort(campaign.sendAt, timezone), departments, `${campaign.people} ${plural(campaign.people, 'osoba', 'osoby', 'osób')}`]
            .filter(Boolean)
            .join(', ')}
        </span>
      </span>
    </div>
  );
}
