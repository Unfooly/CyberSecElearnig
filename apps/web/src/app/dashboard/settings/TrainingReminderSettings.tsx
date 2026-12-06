'use client';

import { useId, useState } from 'react';
import { useRouter } from 'next/navigation';
import Card, { CardHeader } from '@/components/ui/Card';
import Switch from '@/components/ui/Switch';

/** Przełącznik przypomnień o terminach szkoleń (D-233). Domyślnie włączone; stan egzekwuje job w API. */
export default function TrainingReminderSettings({ initialEnabled }: { initialEnabled: boolean }) {
  const router = useRouter();
  const [enabled, setEnabled] = useState(initialEnabled);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const descriptionId = useId();

  async function change(next: boolean) {
    // aria-disabled zamiast disabled: kontrolka zachowuje fokus w trakcie zapisu, a zmiany w tym czasie są ignorowane.
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch('/api/course-assignments/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ remindersEnabled: next }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || typeof data?.remindersEnabled !== 'boolean') {
        setMessage({ kind: 'error', text: data?.message ?? 'Nie udało się zapisać ustawienia.' });
        return;
      }
      setEnabled(data.remindersEnabled);
      setMessage({ kind: 'success', text: data.remindersEnabled ? 'Przypomnienia włączone.' : 'Przypomnienia wyłączone.' });
      // Nowy wpis w karcie „Historia zmian” (D-246) - świeże dane strony z serwera.
      router.refresh();
    } catch {
      setMessage({ kind: 'error', text: 'Nie udało się połączyć z serwerem.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card id="przypomnienia">
      <CardHeader title="Przypomnienia o terminach szkoleń" />
      <div className="p-5">
        {/* Opis z lewej, przełącznik z prawej (makieta 09, D-263). */}
        <div className="flex items-start justify-between gap-4 text-sm">
          <div>
            <label htmlFor={`${descriptionId}-switch`} className="font-semibold">
              Wysyłaj przypomnienia e-mailem
            </label>
            <p id={descriptionId} className="mt-0.5 text-muted">
              Pracownik, który nie ukończył kursu z terminem, dostaje e-mail do tygodnia przed terminem, dzień przed i dzień po terminie (w godzinach
              8-18). E-mail zawiera imię, nazwę kursu, termin i link do szkoleń.
            </p>
          </div>
          <Switch
            id={`${descriptionId}-switch`}
            checked={enabled}
            aria-disabled={busy}
            aria-describedby={descriptionId}
            onChange={(event) => void change(event.target.checked)}
            className="mt-0.5"
          />
        </div>
        {/* Stałe regiony: czytnik ogłasza zmianę tekstu (region wstawiony razem z treścią bywa pomijany). */}
        <p role="status" className={message?.kind === 'success' ? 'mt-4 rounded-btn bg-success-soft px-3 py-2 text-sm font-semibold text-success' : 'sr-only'}>
          {message?.kind === 'success' ? message.text : ''}
        </p>
        <p role="alert" className={message?.kind === 'error' ? 'mt-4 rounded-btn bg-danger-soft px-3 py-2 text-sm font-semibold text-danger' : 'sr-only'}>
          {message?.kind === 'error' ? message.text : ''}
        </p>
      </div>
    </Card>
  );
}
