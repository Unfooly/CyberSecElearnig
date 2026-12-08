'use client';

import { useState } from 'react';
import Button, { buttonClasses } from '@/components/ui/Button';
import Card, { CardHeader } from '@/components/ui/Card';

/**
 * Dodatek „Zgłoś phishing” w Outlooku (D-285) w ustawieniach organizacji: plik dodatku do wgrania w Microsoft 365, krótka instrukcja
 * i awaryjne odłączenie dodatku u wszystkich pracowników (np. po incydencie). Odłączenie wymaga drugiego kliknięcia.
 */
export default function OutlookAddinSettings() {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  async function revokeAll() {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch('/api/report-tokens/revoke-organization', { method: 'POST' });
      const data = await response.json().catch(() => null);
      if (!response.ok || typeof data?.revoked !== 'number') {
        setMessage({ kind: 'error', text: data?.message ?? 'Nie udało się odłączyć dodatku.' });
        return;
      }
      setMessage({
        kind: 'success',
        text: data.revoked === 0 ? 'Nikt nie miał połączonego dodatku.' : `Odłączono połączenia: ${data.revoked}. Pracownicy połączą dodatek ponownie przy następnym zgłoszeniu.`,
      });
      setConfirming(false);
    } catch {
      setMessage({ kind: 'error', text: 'Nie udało się połączyć z serwerem.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card id="outlook">
      <CardHeader title="Przycisk „Zgłoś phishing” w Outlooku" />
      <div className="space-y-4 p-5 text-sm">
        <p className="text-muted">
          Pracownicy zgłaszają podejrzaną wiadomość jednym przyciskiem w Outlooku, bez kopiowania jej treści. Zgłoszenie trafia do skrzynki
          zgłoszeń z oznaczeniem „z Outlooka”. Drugi przycisk, „Sprawdź maila”, pokazuje typowe oznaki phishingu w otwartej wiadomości -
          sprawdzenie odbywa się w Outlooku, treść nie jest nigdzie wysyłana.
        </p>
        <p className="text-muted">
          Jeśli wgraliście dodatek przed pojawieniem się przycisku „Sprawdź maila”, pobierz plik ponownie i zaktualizuj dodatek w centrum
          administracyjnym.
        </p>
        <ol className="list-decimal space-y-1 pl-5">
          <li>Pobierz plik dodatku.</li>
          <li>
            W centrum administracyjnym Microsoft 365 otwórz Ustawienia → Zintegrowane aplikacje → Przekaż aplikacje niestandardowe, wybierz
            „Dodatek pakietu Office” i wskaż pobrany plik. Przypisz dodatek wszystkim albo wybranym osobom.
          </li>
          <li>Przycisk pojawi się w Outlooku przy otwartej wiadomości (do kilku godzin po wdrożeniu). Przy pierwszym zgłoszeniu pracownik loguje się do Unfooly jeden raz.</li>
        </ol>
        <a href="/outlook/manifest.xml" download className={buttonClasses('secondary')}>
          Pobierz plik dodatku
        </a>
        <div className="border-t border-border pt-4">
          <p className="font-semibold">Odłącz dodatek u wszystkich</p>
          <p className="mt-0.5 text-muted">
            Unieważnia połączenia dodatku wszystkich pracowników (np. gdy komputer zginął). Dodatek zostaje w Outlooku - kolejne zgłoszenie
            wymaga ponownego logowania.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {confirming ? (
              <>
                <Button variant="danger" onClick={() => void revokeAll()} aria-disabled={busy}>
                  Tak, odłącz u wszystkich
                </Button>
                <Button variant="secondary" onClick={() => setConfirming(false)}>
                  Anuluj
                </Button>
              </>
            ) : (
              <Button variant="secondary" onClick={() => setConfirming(true)}>
                Odłącz u wszystkich
              </Button>
            )}
          </div>
        </div>
        <p role="status" className={message?.kind === 'success' ? 'rounded-btn bg-success-soft px-3 py-2 font-semibold text-success' : 'sr-only'}>
          {message?.kind === 'success' ? message.text : ''}
        </p>
        <p role="alert" className={message?.kind === 'error' ? 'rounded-btn bg-danger-soft px-3 py-2 font-semibold text-danger' : 'sr-only'}>
          {message?.kind === 'error' ? message.text : ''}
        </p>
      </div>
    </Card>
  );
}
