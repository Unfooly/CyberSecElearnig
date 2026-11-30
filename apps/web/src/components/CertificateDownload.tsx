'use client';

import { useState } from 'react';
import { Award } from 'lucide-react';

/**
 * Pobranie PDF certyfikatu ukończenia (D-234) przez trasę BFF. Fetch zamiast zwykłego linku: błąd (np. brak nazwiska na koncie)
 * pokazujemy jako komunikat obok przycisku, a nie surowy JSON w nowej karcie.
 */
export default function CertificateDownload({
  assignmentId,
  label = 'Pobierz certyfikat',
  className,
  accessibleName,
}: {
  assignmentId: string;
  label?: string;
  className?: string;
  accessibleName?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function download() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/certificates/${encodeURIComponent(assignmentId)}/pdf`);
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        setError(typeof data?.message === 'string' ? data.message : 'Nie udało się pobrać certyfikatu.');
        return;
      }
      const blob = await response.blob();
      const name = /filename="([^"]+)"/.exec(response.headers.get('Content-Disposition') ?? '')?.[1] ?? 'certyfikat.pdf';
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = name;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setError('Nie udało się połączyć z serwerem.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex flex-col items-stretch gap-1">
      <button
        type="button"
        onClick={() => void download()}
        aria-disabled={busy}
        aria-busy={busy}
        aria-label={accessibleName && busy ? `Pobieranie: ${accessibleName}` : accessibleName}
        className={
          className ??
          'inline-flex h-8 items-center justify-center gap-1.5 rounded-btn border border-border bg-surface px-3 text-[13px] font-bold text-ink hover:bg-paper [@media(pointer:coarse)]:h-11'
        }
      >
        <Award aria-hidden="true" className="h-4 w-4" />
        {busy ? 'Pobieranie…' : label}
      </button>
      <span role="alert" className={error ? 'text-xs font-semibold text-danger' : 'sr-only'}>
        {error ?? ''}
      </span>
    </span>
  );
}
