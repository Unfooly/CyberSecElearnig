'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Download, Printer } from 'lucide-react';
import Button, { FOCUS_RING } from '@/components/ui/Button';

const FALLBACK_FILENAME = 'raport-organizacja.csv';

function filenameFrom(disposition: string | null): string {
  const match = disposition?.match(/filename="([^"]+)"/);
  return match?.[1] ?? FALLBACK_FILENAME;
}

// Przyciski raportu dla zarządu. CSV (e-mail i postęp każdej osoby) - tylko przy włączonych wynikach osobowych, każdy eksport w dzienniku
// (D-279): pobieramy plik przez BFF-proxy (cookie httpOnly jedzie z przeglądarką) i zapisujemy go z bloba, żeby przy 403 pokazać
// komunikat zamiast pliku z treścią błędu. „Raport dla zarządu” = systemowy druk strony („Zapisz jako PDF”) - style @media print w
// globals.css chowają nawigację i przyciski i wymuszają jasny motyw (D-237).
export default function ReportActions() {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<'disabled' | 'error' | null>(null);

  async function downloadCsv() {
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

  return (
    <>
      <Button
        variant="secondary"
        size="sm"
        onClick={() => void downloadCsv()}
        disabled={busy}
        icon={<Download size={16} strokeWidth={2.2} aria-hidden="true" />}
      >
        CSV
      </Button>
      <Button size="sm" onClick={() => window.print()} icon={<Printer size={16} strokeWidth={2.2} aria-hidden="true" />}>
        Raport dla zarządu
      </Button>
      {problem && (
        <p role="alert" className="basis-full text-right text-xs text-danger-ink print:hidden">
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
      )}
    </>
  );
}
