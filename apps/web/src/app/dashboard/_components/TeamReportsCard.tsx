import Link from 'next/link';
import { AlertTriangle, Flag, Minus, ShieldAlert } from 'lucide-react';
import Card from '@/components/ui/Card';
import Pill, { type PillTone } from '@/components/ui/Pill';
import { FOCUS_RING } from '@/components/ui/Button';
import InfoTip from './InfoTip';
import { formatDayTimeShort } from '@/lib/datetime';
import { periodLabel, visibilityDelayNote } from '@/lib/dashboard-format';
import type { SummaryPeriodDays } from '@/lib/dashboard-summary-types';
import type { RecentReport, ReportCardStatus, TeamReports } from '@/lib/dashboard-insights-types';

// „Zgłoszenia od zespołu” (D-239, etap B1): liczby z wybranego okresu i 4 najnowsze PRAWDZIWE zgłoszenia - temat, czas, status. Bez działu,
// imion i e-maili; zgłoszenia symulacji tylko w liczbie „Wszystkie” (temat i czas wskazałyby odbiorcę małej kampanii). Dane z opóźnieniem
// widoczności jak wyniki kampanii (API: visibilityDelayMinutes). Za zgłoszenia nie ma punktów. Pełna skrzynka zgłoszeń: /reports.

const STATUS: Record<ReportCardStatus, { label: string; tone: PillTone; icon: typeof Minus; iconClass: string }> = {
  TO_REVIEW: { label: 'Do oceny', tone: 'warn', icon: AlertTriangle, iconClass: 'bg-warning-soft text-warning-ink' },
  THREAT: { label: 'Prawdziwe zagrożenie', tone: 'danger', icon: ShieldAlert, iconClass: 'bg-danger-soft text-danger-ink' },
  SAFE: { label: 'Niegroźne', tone: 'off', icon: Minus, iconClass: 'bg-raised text-muted' },
};

export function reportSubject(report: RecentReport): { text: string; quoted: boolean } {
  if (report.contentPurged) return { text: 'Treść usunięta po 90 dniach', quoted: false };
  return report.subject ? { text: report.subject, quoted: true } : { text: 'Bez tematu', quoted: false };
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: string }) {
  return (
    <div className="flex min-w-0 flex-col justify-between gap-1 rounded-btn border border-border bg-raised px-3 py-3 sm:px-3.5">
      <span className="break-words text-xs font-semibold text-muted">{label}</span>
      <span className={`text-2xl font-extrabold leading-none [font-variant-numeric:tabular-nums] ${value > 0 && tone ? tone : ''}`}>{value}</span>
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
    <Card role="region" aria-labelledby="reports-heading" className="flex min-w-0 flex-col gap-4 p-5 sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <Flag size={20} className="mt-0.5 text-accent" aria-hidden="true" />
          <div>
            <div className="flex items-center gap-1.5">
              <h2 id="reports-heading" className="text-lg font-bold tracking-[-0.01em]">
                Zgłoszenia od zespołu
              </h2>
              <InfoTip label="Jak liczymy zgłoszenia" icon>
                Liczby dotyczą wybranego okresu. Lista pokazuje zgłoszenia prawdziwych wiadomości, bez danych zgłaszającego; rozpoznane symulacje
                liczą się w „Wszystkie”.{delay ? ` ${delay}.` : ''} Za zgłoszenia nie ma punktów.
              </InfoTip>
            </div>
            <p className="text-xs text-muted">{periodLabel(days)}</p>
          </div>
        </div>
        <Link href="/reports" className={`shrink-0 rounded text-sm font-semibold text-accent-ink hover:underline ${FOCUS_RING}`}>
          Skrzynka zgłoszeń →
        </Link>
      </div>
      {reports === null ? (
        <p className="text-sm text-muted">Nie udało się wczytać zgłoszeń. Odśwież stronę za chwilę.</p>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2">
            <Stat label="Wszystkie" value={reports.total} />
            <Stat label="Prawdziwe zagrożenia" value={reports.realThreats} tone="text-danger-ink" />
            <Stat label="Czeka na ocenę" value={reports.awaitingReview} tone="text-warning-ink" />
          </div>
          {reports.recent.length === 0 ? (
            <p className="rounded-btn border border-dashed border-border bg-raised p-5 text-sm text-muted">
              Brak zgłoszeń prawdziwych wiadomości w tym okresie. Pracownicy zgłaszają podejrzane wiadomości przyciskiem „Zgłoś podejrzany mail” u góry
              każdej strony - tu pojawią się najnowsze.
            </p>
          ) : (
            <ul className="flex flex-col divide-y divide-border" aria-label="Najnowsze zgłoszenia">
              {reports.recent.map((report) => {
                const status = STATUS[report.status];
                const Icon = status.icon;
                const subject = reportSubject(report);
                return (
                  <li key={report.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
                    <span aria-hidden="true" className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${status.iconClass}`}>
                      <Icon size={16} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={`block break-words text-sm ${subject.quoted ? 'font-semibold' : 'italic text-muted'}`}>
                        {subject.quoted ? `„${subject.text}”` : subject.text}
                      </span>
                      <span className="block text-xs text-muted">{formatDayTimeShort(report.createdAt, timezone)}</span>
                    </span>
                    <span className="basis-full pl-11 sm:basis-auto sm:pl-0">
                      <Pill tone={status.tone}>{status.label}</Pill>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </Card>
  );
}
