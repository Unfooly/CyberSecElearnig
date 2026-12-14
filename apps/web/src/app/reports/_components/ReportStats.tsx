import { CircleCheck, Flag, Search, ShieldAlert } from '@/components/icons';
import Pill from '@/components/ui/Pill';
import StatCard, { StatGrid } from '@/components/ui/StatCard';
import type { ReportStatus } from '@/lib/threat-report-types';

/** Procent części z całości (zaokrąglony); null przy zerze zgłoszeń - bez „0%” z dzielenia przez zero. */
export function reportShare(part: number, total: number): number | null {
  return total > 0 ? Math.round((part / total) * 100) : null;
}

/**
 * Cztery karty nad listą zgłoszeń (D-338, makieta „new desig”): wszystkie, czekające na weryfikację (nowe + w analizie, żółta pigułka
 * „Wymaga uwagi” tylko > 0), zagrożenia i bezpieczne (pigułki z udziałem procentowym tylko przy niezerowej liczbie). Liczby z `counts`
 * API listy - w wybranym OKRESIE, bez pozostałych filtrów (jak liczniki zakładek), więc karty nie zmieniają się przy szukaniu.
 * `counts` null = jeszcze nie wczytano albo błąd API (kreska, nie zero).
 */
export default function ReportStats({ counts, periodLabel }: { counts: Record<ReportStatus, number> | null; periodLabel: string }) {
  const total = counts ? counts.NEW + counts.IN_REVIEW + counts.THREAT + counts.SAFE : null;
  const pending = counts ? counts.NEW + counts.IN_REVIEW : null;
  const threatShare = counts && total !== null && counts.THREAT > 0 ? reportShare(counts.THREAT, total) : null;
  const safeShare = counts && total !== null && counts.SAFE > 0 ? reportShare(counts.SAFE, total) : null;
  return (
    <StatGrid label="Podsumowanie zgłoszeń">
      <StatCard label="Wszystkie zgłoszenia" icon={Flag} value={total} detail={periodLabel} />
      <StatCard
        label="W analizie"
        icon={Search}
        value={pending}
        badge={pending ? <Pill tone="warn">Wymaga uwagi</Pill> : undefined}
        detail="Nowe i w analizie - oczekujące na weryfikację"
      />
      <StatCard
        label="Zagrożenie"
        icon={ShieldAlert}
        value={counts?.THREAT ?? null}
        badge={threatShare !== null ? <Pill tone="danger">{threatShare}%</Pill> : undefined}
        detail="Potwierdzony phishing"
      />
      <StatCard
        label="Bezpieczne"
        icon={CircleCheck}
        value={counts?.SAFE ?? null}
        badge={safeShare !== null ? <Pill tone="ok">{safeShare}%</Pill> : undefined}
        detail="Fałszywy alarm"
      />
    </StatGrid>
  );
}
