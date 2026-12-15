'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Download, Printer } from '@/components/icons';
import Button, { ButtonLink, FOCUS_RING } from '@/components/ui/Button';
import type { SummaryPeriodDays } from '@/lib/dashboard-summary-types';

const FALLBACK_FILENAME = 'raport-organizacja.csv';

function filenameFrom(disposition: string | null): string {
  const match = disposition?.match(/filename="([^"]+)"/);
  return match?.[1] ?? FALLBACK_FILENAME;
}

export type CsvProblem = 'disabled' | 'error' | null;

/**
 * Pobranie CSV organizacji (e-mail i postęp każdej osoby) - tylko przy włączonych wynikach osobowych, każdy eksport w dzienniku (D-279):
 * plik przez BFF-proxy (cookie httpOnly jedzie z przeglądarką), zapis z bloba, żeby przy 403 pokazać komunikat zamiast pliku z treścią
 * błędu. Wspólne dla przycisku w nagłówku i panelu „Materiały i raporty audytowe” (D-314).
 */
export function useOrganizationCsv() {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<CsvProblem>(null);

  async function download() {
    setProblem(null);
    setBusy(true);
    try {
      const response = await fetch('/api/dashboard/export');
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { code?: string } | null;
        setProblem(body?.code === 'PERSONAL_RESULTS_DISABLED' ? 'disabled' : 'error');
        return;
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = filenameFrom(response.headers.get('content-disposition'));
      document.body.appendChild(link);
      link.click();
      link.remove();
      // Odwołanie po chwili - natychmiastowe potrafi przerwać pobieranie (starsze Firefox i Safari).
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setProblem('error');
    } finally {
      setBusy(false);
    }
  }

  return { download, busy, problem };
}

export function CsvProblemMessage({ problem, className = '' }: { problem: CsvProblem; className?: string }) {
  if (!problem) return null;
  return (
    <p role="alert" className={`text-xs text-danger-ink print:hidden ${className}`}>
      {problem === 'disabled' ? (
        <>
          CSV zawiera dane każdej osoby, więc wymaga włączonych wyników osobowych.{' '}
          <Link href="/dashboard/settings?sekcja=prywatnosc" className={`rounded font-semibold underline ${FOCUS_RING}`}>
            Włącz je w ustawieniach
          </Link>
        </>
      ) : (
        'Nie udało się pobrać CSV. Spróbuj ponownie za chwilę.'
      )}
    </p>
  );
}

/**
 * Przyciski w nagłówku dashboardu (D-314): „Eksport CSV” z obrysem (D-342) i JEDNO pełne fioletowe CTA - „Raport dla zarządu” (systemowy druk
 * strony, „Zapisz jako PDF”; style @media print chowają nawigację i wymuszają jasny motyw, D-237) albo w zakładce „Zgodność i audyt”
 * „Pobierz pakiet dowodów” (/dashboard/evidence z tym samym okresem).
 */
export default function ReportActions({ primary = 'report', days }: { primary?: 'report' | 'evidence'; days?: SummaryPeriodDays }) {
  const csv = useOrganizationCsv();
  return (
    <>
      {/* W „Zgodności i audycie” CSV jest w karcie „Materiały i raporty audytowe” - nagłówek ma tylko pakiet dowodów (D-349, makieta). */}
      {primary === 'report' && (
        <Button
          variant="outline"
          size="sm"
          onClick={() => void csv.download()}
          disabled={csv.busy}
          icon={<Download size={16} strokeWidth={2} aria-hidden="true" />}
        >
          Eksport CSV
        </Button>
      )}
      {primary === 'evidence' ? (
        <ButtonLink
          href={days ? `/dashboard/evidence?days=${days}` : '/dashboard/evidence'}
          size="sm"
          icon={<Download size={16} strokeWidth={2} aria-hidden="true" />}
        >
          Pobierz pakiet dowodów
        </ButtonLink>
      ) : (
        <Button size="sm" onClick={() => window.print()} icon={<Printer size={16} strokeWidth={2} aria-hidden="true" />}>
          Raport dla zarządu
        </Button>
      )}
      <CsvProblemMessage problem={csv.problem} className="basis-full text-right" />
    </>
  );
}
