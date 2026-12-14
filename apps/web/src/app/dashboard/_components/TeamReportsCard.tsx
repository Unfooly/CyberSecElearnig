import Link from 'next/link';
import { ArrowRight } from '@/components/icons';
import InfoTip from '@/components/ui/InfoTip';
import { formatDayTimeShort } from '@/lib/datetime';
import DashCard, { ACCENT_LINK } from './DashCard';
import { periodLabel, visibilityDelayNote } from '@/lib/dashboard-format';
import type { SummaryPeriodDays } from '@/lib/dashboard-summary-types';
import type { RecentReport, ReportCardStatus, TeamReports } from '@/lib/dashboard-insights-types';

// „Zgłoszenia od zespołu” (D-239, etap B1): liczby z wybranego okresu i 4 najnowsze PRAWDZIWE zgłoszenia - temat, czas, status. Bez działu,
// imion i e-maili; zgłoszenia symulacji tylko w liczbie „Wszystkie” (temat i czas wskazałyby odbiorcę małej kampanii). Dane z opóźnieniem
// widoczności jak wyniki kampanii (API: visibilityDelayMinutes). Za zgłoszenia nie ma punktów. Pełna skrzynka zgłoszeń: /reports.

// Status jako pigułka wg makiety „new desig” Aktywność 1:1 (D-314): do oceny - fiolet (jak „Nowe” w skrzynce zgłoszeń), zagrożenie -
// czerwień, bezpieczne - zieleń (ta sama nazwa co w skrzynce); zawsze ze słowem.
const STATUS: Record<ReportCardStatus, { label: string; className: string }> = {
  TO_REVIEW: { label: 'Do oceny', className: 'bg-accent-soft text-accent-ink' },
  THREAT: { label: 'Prawdziwe zagrożenie', className: 'bg-danger-soft text-danger-ink' },
  SAFE: { label: 'Bezpieczne', className: 'bg-success-soft text-success-ink' },
};

export function reportSubject(report: RecentReport): { text: string; quoted: boolean } {
  if (report.contentPurged) return { text: 'Treść usunięta po 90 dniach', quoted: false };
  return report.subject ? { text: report.subject, quoted: true } : { text: 'Bez tematu', quoted: false };
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="min-w-0">
      <b className="block text-2xl font-extrabold leading-[1.1] [font-variant-numeric:tabular-nums]">{value}</b>
      <span className="block text-[13px] text-muted">{label}</span>
    </div>
  );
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
  const delay = visibilityDelayNote(delayMinutes);
  return (
    <DashCard
      title="Zgłoszenia od zespołu"
      badge={
        reports !== null &&
        reports.awaitingReview > 0 && (
          <span className="rounded-md border border-border bg-raised px-2 py-0.5 text-[12px] font-medium text-muted">
            {reports.awaitingReview} do oceny
          </span>
        )
      }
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
          <div className="mb-4 flex flex-wrap gap-x-[34px] gap-y-3">
            <Stat label="Wszystkie" value={reports.total} />
            <Stat label="Prawdziwe zagrożenia" value={reports.realThreats} />
            <Stat label="Czeka na ocenę" value={reports.awaitingReview} />
          </div>
          {reports.recent.length === 0 ? (
            <p className="rounded-btn bg-raised p-5 text-sm text-muted">
              Brak zgłoszeń prawdziwych wiadomości w tym okresie. Pracownicy zgłaszają podejrzane wiadomości przyciskiem „Zgłoś podejrzany mail” w menu -
              tu pojawią się najnowsze.
            </p>
          ) : (
            <ul className="flex flex-col" aria-label="Najnowsze zgłoszenia">
              {reports.recent.map((report) => {
                const status = STATUS[report.status];
                const subject = reportSubject(report);
                return (
                  <li key={report.id} className="flex min-h-[50px] items-center gap-3.5 rounded-lg px-3.5 py-2 text-sm odd:bg-raised">
                    <span className={`min-w-0 flex-1 truncate ${subject.quoted ? 'font-semibold' : 'italic text-muted'}`} title={subject.text}>
                      {subject.text}
                    </span>
                    <span className="sr-only shrink-0 whitespace-nowrap text-[13px] text-muted sm:not-sr-only">{formatDayTimeShort(report.createdAt, timezone)}</span>
                    <span className={`shrink-0 whitespace-nowrap rounded-md px-2.5 py-1 text-[12.5px] font-bold ${status.className}`}>{status.label}</span>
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
