'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowRight } from '@/components/icons';
import { FOCUS_RING } from '@/components/ui/Button';
import InfoTip from '@/components/ui/InfoTip';
import { formatDayTimeShort } from '@/lib/datetime';
import DashCard, { ACCENT_LINK } from './DashCard';
import { periodLabel, visibilityDelayNote } from '@/lib/dashboard-format';
import type { SummaryPeriodDays } from '@/lib/dashboard-summary-types';
import type { RecentReport, ReportCardStatus, TeamReports } from '@/lib/dashboard-insights-types';

// „Zgłoszenia od zespołu” (D-239, etap B1): liczby z wybranego okresu i 4 najnowsze PRAWDZIWE zgłoszenia - temat, czas, status. Bez działu,
// imion i e-maili; zgłoszenia symulacji tylko w liczbie „Wszystkie” (temat i czas wskazałyby odbiorcę małej kampanii). Dane z opóźnieniem
// widoczności jak wyniki kampanii (API: visibilityDelayMinutes). Za zgłoszenia nie ma punktów. Pełna skrzynka zgłoszeń: /reports.
// Liczby są jednocześnie filtrami listy (D-350, makieta): każdy filtr ma własne 4 najnowsze zgłoszenia z API, więc zagrożenie sprzed
// tygodnia widać także wtedy, gdy nowsze cztery są bezpieczne.

// Status jako plakietka wg makiety „new desig” Aktywność 1:1 (D-314, D-349): do oceny - pomarańcz (czeka na działanie), zagrożenie -
// czerwień, bezpieczne - zieleń (ta sama nazwa co w skrzynce); zawsze ze słowem.
const STATUS: Record<ReportCardStatus, { label: string; className: string }> = {
  TO_REVIEW: { label: 'Do oceny', className: 'bg-warning-soft text-warning-ink' },
  THREAT: { label: 'Prawdziwe zagrożenie', className: 'bg-danger-soft text-danger-ink' },
  SAFE: { label: 'Bezpieczne', className: 'bg-success-soft text-success-ink' },
};

export function reportSubject(report: RecentReport): { text: string; quoted: boolean } {
  if (report.contentPurged) return { text: 'Treść usunięta po 90 dniach', quoted: false };
  return report.subject ? { text: report.subject, quoted: true } : { text: 'Bez tematu', quoted: false };
}

type ReportFilter = 'ALL' | 'TO_REVIEW' | 'THREAT';

const FILTERS: { key: ReportFilter; label: string; dot?: string; count: string; empty: string }[] = [
  {
    key: 'ALL',
    label: 'Wszystkie',
    count: 'bg-hover text-ink',
    empty:
      'Brak zgłoszeń prawdziwych wiadomości w tym okresie. Pracownicy zgłaszają podejrzane wiadomości przyciskiem „Zgłoś podejrzany mail” w menu - tu pojawią się najnowsze.',
  },
  { key: 'TO_REVIEW', label: 'Do oceny', dot: 'bg-warning', count: 'bg-warning-soft text-warning-ink', empty: 'Żadne zgłoszenie z tego okresu nie czeka na ocenę.' },
  {
    key: 'THREAT',
    label: 'Prawdziwe zagrożenia',
    dot: 'bg-danger',
    count: 'bg-danger-soft text-danger-ink',
    empty: 'Żadnego zgłoszenia z tego okresu nie oceniono jako prawdziwe zagrożenie.',
  },
];

const countFor = (reports: TeamReports, filter: ReportFilter) =>
  filter === 'ALL' ? reports.total : filter === 'TO_REVIEW' ? reports.awaitingReview : reports.realThreats;

/** Lista filtra; bez osobnych list (starsze API) - filtr na czterech najnowszych. */
function rowsFor(reports: TeamReports, filter: ReportFilter): RecentReport[] {
  if (filter === 'ALL') return reports.recent;
  return (filter === 'TO_REVIEW' ? reports.recentToReview : reports.recentThreats) ?? reports.recent.filter((report) => report.status === filter);
}

export default function TeamReportsCard({
  reports,
  days,
  timezone,
  delayMinutes,
}: {
  reports: TeamReports | null;
  days: SummaryPeriodDays;
  timezone: string;
  delayMinutes: number;
}) {
  const [filter, setFilter] = useState<ReportFilter>('ALL');
  const rows = reports === null ? [] : rowsFor(reports, filter);
  const delay = visibilityDelayNote(delayMinutes);
  return (
    <DashCard
      title="Zgłoszenia od zespołu"
      titleId="reports-heading"
      action={
        <>
          <InfoTip label="Zgłoszenia od zespołu: jak czytać" align="right">
            {periodLabel(days)}. Lista pokazuje zgłoszenia prawdziwych wiadomości; rozpoznane symulacje liczą się w „Wszystkie”.{delay ? ` ${delay}.` : ''}
          </InfoTip>
          {/* Fioletowy link jak na makiecie - prowadzi do osobnej strony, nie jest głównym CTA ekranu. */}
          <Link href="/reports" className={ACCENT_LINK}>
            Skrzynka zgłoszeń
            <ArrowRight aria-hidden="true" size={15} strokeWidth={2} />
          </Link>
        </>
      }
    >
      {reports === null ? (
        <p className="text-sm text-muted">Nie udało się wczytać zgłoszeń. Odśwież stronę za chwilę.</p>
      ) : (
        <>
          <div role="group" aria-label="Filtr zgłoszeń" className="mb-4 flex flex-wrap gap-2">
            {FILTERS.map((item) => {
              const active = item.key === filter;
              return (
                <button
                  key={item.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setFilter(item.key)}
                  className={`inline-flex min-h-9 items-center gap-2 rounded-full border px-3.5 text-[13px] font-medium transition-colors [@media(pointer:coarse)]:min-h-11 ${FOCUS_RING} ${
                    active ? 'border-accent bg-accent-soft text-ink' : 'border-border text-ink hover:bg-hover'
                  }`}
                >
                  {item.dot && <span aria-hidden="true" className={`size-2 rounded-full ${item.dot}`} />}
                  {item.label}
                  <span className={`inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-xs font-semibold tabular-nums ${item.count}`}>
                    {countFor(reports, item.key)}
                  </span>
                </button>
              );
            })}
          </div>
          {rows.length === 0 ? (
            <p className="rounded-btn bg-raised p-5 text-sm text-muted">{FILTERS.find((item) => item.key === filter)?.empty}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-border" aria-label="Najnowsze zgłoszenia">
              {rows.map((report) => {
                const status = STATUS[report.status];
                const subject = reportSubject(report);
                return (
                  <li key={report.id} className="flex min-h-[46px] items-center gap-3.5 px-3 py-2 text-sm">
                    <span className={`min-w-0 flex-1 truncate ${subject.quoted ? 'font-semibold' : 'italic text-muted'}`} title={subject.text}>
                      {subject.text}
                    </span>
                    <span className="sr-only shrink-0 whitespace-nowrap text-[13px] text-muted sm:not-sr-only">{formatDayTimeShort(report.createdAt, timezone)}</span>
                    <span className={`shrink-0 whitespace-nowrap rounded-md px-2 py-1 text-[12.5px] font-semibold ${status.className}`}>{status.label}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </DashCard>
  );
}
