'use client';

import { useId, useState } from 'react';
import { useRouter } from 'next/navigation';
import Button, { buttonClasses } from '@/components/ui/Button';
import Card, { CardHeader } from '@/components/ui/Card';
import Switch from '@/components/ui/Switch';

/**
 * Dodatek „Zgłoś phishing” w Outlooku (D-285) w ustawieniach organizacji: plik dodatku do wgrania w Microsoft 365, krótka instrukcja,
 * przełącznik oceny maila przez AI (D-288, domyślnie wyłączony) i awaryjne odłączenie dodatku u wszystkich pracowników (np. po
 * incydencie). Odłączenie wymaga drugiego kliknięcia.
 */
export default function OutlookAddinSettings({ initialAiEnabled = false }: { initialAiEnabled?: boolean }) {
  const router = useRouter();
  const aiId = useId();
  const [aiEnabled, setAiEnabled] = useState(initialAiEnabled);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiMessage, setAiMessage] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  async function changeAi(next: boolean) {
    // aria-disabled zamiast disabled: kontrolka zachowuje fokus w trakcie zapisu, a zmiany w tym czasie są ignorowane.
    if (aiBusy) return;
    setAiBusy(true);
    setAiMessage(null);
    try {
      const response = await fetch('/api/organization/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mailAnalysisAiEnabled: next }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || typeof data?.mailAnalysisAiEnabled !== 'boolean') {
        setAiMessage({ kind: 'error', text: data?.message ?? 'Nie udało się zapisać ustawienia.' });
        return;
      }
      setAiEnabled(data.mailAnalysisAiEnabled);
      setAiMessage({ kind: 'success', text: data.mailAnalysisAiEnabled ? 'Ocena AI włączona.' : 'Ocena AI wyłączona.' });
      // Nowy wpis w karcie „Historia zmian” (D-246).
      router.refresh();
    } catch {
      setAiMessage({ kind: 'error', text: 'Nie udało się połączyć z serwerem.' });
    } finally {
      setAiBusy(false);
    }
  }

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
          sprawdzenie odbywa się w Outlooku, treść nie jest nigdzie wysyłana (chyba że włączysz niżej ocenę AI i pracownik o nią poprosi).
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
          {/* Opis z lewej, przełącznik z prawej (makieta 09, D-263). */}
          <div className="flex items-start justify-between gap-4">
            <div>
              <label htmlFor={`${aiId}-switch`} className="font-semibold">
                Ocena AI w „Sprawdź maila”
              </label>
              <p id={aiId} className="mt-0.5 text-muted">
                Pracownik może poprosić o dokładniejszą ocenę wiadomości przyciskiem „Oceń dokładniej (AI)”. Dopiero wtedy nadawca, temat,
                treść, linki (pełne adresy) i nagłówki nadawcy tej jednej wiadomości trafiają do Unfooly i do dostawcy AI (Anthropic,
                przetwarzanie w USA) - nie zapisujemy ich.
                Wynik jest oznaczony jako ocena AI, która może się mylić. Limit: 20 ocen na osobę na godzinę i 200 na organizację na dobę.
              </p>
            </div>
            <Switch
              id={`${aiId}-switch`}
              checked={aiEnabled}
              aria-disabled={aiBusy}
              aria-describedby={aiId}
              onChange={(event) => void changeAi(event.target.checked)}
              className="mt-0.5"
            />
          </div>
          {/* Stałe regiony: czytnik ogłasza zmianę tekstu (region wstawiony razem z treścią bywa pomijany). */}
          <p role="status" className={aiMessage?.kind === 'success' ? 'mt-3 rounded-btn bg-success-soft px-3 py-2 font-semibold text-success' : 'sr-only'}>
            {aiMessage?.kind === 'success' ? aiMessage.text : ''}
          </p>
          <p role="alert" className={aiMessage?.kind === 'error' ? 'mt-3 rounded-btn bg-danger-soft px-3 py-2 font-semibold text-danger' : 'sr-only'}>
            {aiMessage?.kind === 'error' ? aiMessage.text : ''}
          </p>
        </div>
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
