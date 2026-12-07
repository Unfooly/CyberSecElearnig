import Link from 'next/link';
import Card from '@/components/ui/Card';
import Pill from '@/components/ui/Pill';
import { buttonClasses, FOCUS_RING } from '@/components/ui/Button';
import { formatDateLong } from '@/lib/datetime';
import { plural } from '@/lib/plural';
import { toReviewCount, type TeamReports } from '@/lib/dashboard-insights-types';
import type { ManagementCoverage } from '@/lib/dashboard-standing-types';
import { reportSubject } from '../TeamReportsCard';
import { MANAGEMENT_SETUP } from '../risk-groups-copy';

// „Czeka na Ciebie” (przebudowa 2026-12-07): rzeczy, które czekają na decyzję admina, a nie wynikają z liczb - zgłoszenia do oceny (do 2,
// najdłużej czekające, niezależnie od wybranego okresu - D-280) i luki w konfiguracji (dziś: ścieżka NIS2 dla zarządu, oznaczone kierownictwo). Bez powtórzeń „Co zrobić najpierw” (tam są
// rekomendacje z liczb: zaległe, kampanie, zgłaszalność). Pusto - „Nic nie czeka”.

const MAX_REPORTS = 2;

interface Item {
  key: string;
  tag: string;
  tone: 'warn' | 'off';
  title: string;
  quoted: boolean;
  detail: string;
  action: { label: string; href: string; name: string };
}

export function waitingItems(reports: TeamReports | null, management: ManagementCoverage | null, timezone: string): Item[] {
  const items: Item[] = [];
  // Najdłużej czekające, niezależnie od okresu (D-280); starsze API - nieocenione z najnowszych w okresie.
  const toReview = reports?.toReviewNow?.oldest ?? (reports?.recent ?? []).filter((entry) => entry.status === 'TO_REVIEW');
  for (const report of toReview.slice(0, MAX_REPORTS)) {
    const subject = reportSubject(report);
    items.push({
      key: `report-${report.id}`,
      tag: 'Do oceny',
      tone: 'warn',
      title: subject.text,
      quoted: subject.quoted,
      detail: `zgłoszone ${formatDateLong(report.createdAt, timezone)}`,
      action: {
        label: 'Oceń',
        href: `/reports/${report.id}`,
        name: subject.quoted ? `Oceń zgłoszenie „${subject.text}”` : `Oceń zgłoszenie (${subject.text.toLowerCase()})`,
      },
    });
  }
  // Adresy i nazwy akcji z MANAGEMENT_SETUP (te same, co w grupach ryzyka).
  if (management?.boardPath === null) {
    items.push({
      key: 'board-path',
      tag: 'Zarząd',
      tone: 'off',
      title: 'Ścieżka NIS2 dla zarządu nie jest wskazana',
      quoted: false,
      detail: 'potrzebna do dowodów dla audytora',
      action: { label: 'Wskaż', href: MANAGEMENT_SETUP.NO_BOARD_PATH.href, name: MANAGEMENT_SETUP.NO_BOARD_PATH.text },
    });
  } else if (management && management.people === 0) {
    items.push({
      key: 'management',
      tag: 'Zarząd',
      tone: 'off',
      title: 'Kierownictwo nie jest oznaczone',
      quoted: false,
      detail: 'potrzebne do dowodów dla audytora',
      action: { label: 'Oznacz', href: MANAGEMENT_SETUP.NO_MANAGEMENT.href, name: MANAGEMENT_SETUP.NO_MANAGEMENT.text },
    });
  }
  return items;
}

export default function WaitingCard({
  reports,
  management,
  timezone,
  reportsHref,
  preview = false,
}: {
  reports: TeamReports | null;
  /** null - dane zgodności nie przyszły (wtedy bez luk konfiguracji). */
  management: ManagementCoverage | null;
  timezone: string;
  /** Zakładka Zgłoszenia - gdy do oceny czeka więcej, niż mieści karta; bez adresu (podgląd) - bez odnośnika. */
  reportsHref?: string;
  /** Podgląd na stronie głównej (D-258): przyciski bez linków - gość nie pobiera stron panelu z wyprzedzeniem. */
  preview?: boolean;
}) {
  const items = waitingItems(reports, management, timezone);
  const shownReports = items.filter((item) => item.key.startsWith('report-')).length;
  // Ponad pokazane - tylko liczba z linkiem do zakładki Zgłoszenia (przy starszym API lista może nie obejmować żadnego z czekających).
  const moreReports = Math.max(0, (reports ? toReviewCount(reports) : 0) - shownReports);
  const reportsWord = plural(moreReports, 'zgłoszenie', 'zgłoszenia', 'zgłoszeń');
  return (
    <Card role="region" aria-labelledby="waiting-heading" className="flex min-w-0 flex-col gap-3 p-5">
      <h2 id="waiting-heading" className="text-base font-extrabold">
        Czeka na Ciebie
      </h2>
      {reports === null && management === null ? (
        <p role="alert" className="text-sm text-muted">
          Nie udało się sprawdzić, co czeka. Odśwież stronę za chwilę.
        </p>
      ) : items.length === 0 && moreReports === 0 && reports !== null ? (
        <p className="text-sm text-muted">Nic nie czeka. Zgłoszenia do oceny i braki w ustawieniach pojawią się tutaj.</p>
      ) : items.length === 0 ? null : (
        <ul className="flex flex-col divide-y divide-border">
          {items.map((item) => (
            <li key={item.key} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
              <span className="w-[4.75rem] shrink-0">
                <Pill tone={item.tone}>{item.tag}</Pill>
              </span>
              <span className="min-w-0 flex-1">
                {/* Temat zgłoszenia bywa długi: na komputerze 1 linia (Przegląd mieści się na jednym ekranie), na telefonie 2; pełny w
                    podpowiedzi i w skrzynce. */}
                <span className="line-clamp-2 break-words text-sm font-bold xl:line-clamp-1" title={item.title}>
                  {item.quoted ? `„${item.title}”` : item.title}
                </span>
                <span className="block text-xs text-muted">{item.detail}</span>
              </span>
              {preview ? (
                <span className={`shrink-0 ${buttonClasses('secondary', 'sm')}`}>{item.action.label}</span>
              ) : (
                <Link href={item.action.href} aria-label={item.action.name} className={`shrink-0 ${buttonClasses('secondary', 'sm')}`}>
                  {item.action.label}
                </Link>
              )}
            </li>
          ))}
        </ul>
      )}
      {/* Zgłoszenia nie przyszły (luki konfiguracji tak) - komunikat zamiast fałszywego „Nic nie czeka”. */}
      {reports === null && management !== null && (
        <p role="alert" className="text-sm text-muted">
          Nie udało się sprawdzić zgłoszeń do oceny. Odśwież stronę za chwilę.
        </p>
      )}
      {moreReports > 0 && reportsHref && !preview && (
        <Link href={reportsHref} className={`w-fit rounded text-[13px] font-bold text-accent-ink hover:underline ${FOCUS_RING}`}>
          {shownReports > 0
            ? `Jeszcze ${moreReports} ${reportsWord} do oceny`
            : `${moreReports} ${reportsWord} ${plural(moreReports, 'czeka', 'czekają', 'czeka')} na ocenę`}
        </Link>
      )}
    </Card>
  );
}
