'use client';

import { useState } from 'react';
import Button, { buttonClasses } from '@/components/ui/Button';
import { ConfirmDialog, LiveRegion, Subsection, SwitchRow, type LiveMessage } from './settings-ui';

/**
 * Dodatek „Zgłoś phishing” w Outlooku (D-285) w sekcji „Pracownicy”: plik dodatku do wgrania w Microsoft 365, krótka instrukcja,
 * przełącznik oceny maila przez AI (D-288, domyślnie wyłączony; zapisywany razem z sekcją przyciskiem „Zapisz” - stan trzyma strona)
 * i awaryjne odłączenie dodatku u wszystkich pracowników (akcja natychmiastowa z oknem potwierdzenia, D-291).
 */
export default function OutlookAddinSettings({
  aiEnabled,
  onAiChange,
  aiError,
}: {
  aiEnabled: boolean;
  onAiChange: (next: boolean) => void;
  aiError?: string | null;
}) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<LiveMessage>(null);

  async function revokeAll() {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch('/api/report-tokens/revoke-organization', { method: 'POST' });
      const data = await response.json().catch(() => null);
      if (!response.ok || typeof data?.revoked !== 'number') {
        setMessage({ kind: 'error', text: data?.message ?? 'Nie udało się odłączyć dodatku. Spróbuj ponownie za chwilę.' });
        return;
      }
      setMessage({
        kind: 'success',
        text: data.revoked === 0 ? 'Nikt nie miał połączonego dodatku.' : `Odłączono połączenia: ${data.revoked}. Pracownicy połączą dodatek ponownie przy następnym zgłoszeniu.`,
      });
    } catch {
      setMessage({ kind: 'error', text: 'Nie udało się połączyć z serwerem. Sprawdź połączenie i spróbuj ponownie.' });
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  }

  return (
    <Subsection id="outlook" title="Przycisk „Zgłoś phishing” w Outlooku" description="Zgłaszanie i sprawdzanie podejrzanych wiadomości prosto z Outlooka.">
      <div className="space-y-3 text-sm">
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
          <li>
            Przycisk pojawi się w Outlooku przy otwartej wiadomości (do kilku godzin po wdrożeniu). Przy pierwszym zgłoszeniu pracownik loguje
            się do <span translate="no">Unfooly</span> jeden raz.
          </li>
        </ol>
        <a href="/outlook/manifest.xml" download className={buttonClasses('secondary')}>
          Pobierz plik dodatku
        </a>
      </div>
      <div className="mt-4">
        <SwitchRow
          id="ustawienia-ocena-ai"
          name="ocenaAi"
          label="Ocena AI w „Sprawdź maila”"
          checked={aiEnabled}
          onChange={onAiChange}
          error={aiError}
          description={
            <>
              Pracownik może poprosić o dokładniejszą ocenę wiadomości przyciskiem „Oceń dokładniej (AI)”. Dopiero wtedy nadawca, temat, treść,
              linki (pełne adresy) i nagłówki nadawcy tej jednej wiadomości trafiają do <span translate="no">Unfooly</span> i do dostawcy AI
              (Anthropic, przetwarzanie w USA) - nie zapisujemy ich. Wynik jest oznaczony jako ocena AI, która może się mylić. Limit: 5 ocen na
              osobę i 200 na organizację na dobę.
            </>
          }
        />
      </div>
      <div className="mt-4 text-sm">
        <p className="font-semibold">Odłącz dodatek u wszystkich</p>
        <p className="mt-0.5 text-muted">
          Unieważnia połączenia dodatku wszystkich pracowników (np. gdy komputer zginął). Dodatek zostaje w Outlooku - kolejne zgłoszenie
          wymaga ponownego logowania.
        </p>
        <Button variant="secondary" className="mt-3" onClick={() => setConfirming(true)}>
          Odłącz u wszystkich
        </Button>
        <LiveRegion message={message} className="mt-2" />
      </div>
      {confirming && (
        <ConfirmDialog
          id="odlacz-dodatek"
          title="Odłączyć dodatek u wszystkich?"
          confirmLabel="Tak, odłącz u wszystkich"
          confirmVariant="danger"
          busy={busy}
          onConfirm={() => void revokeAll()}
          onCancel={() => setConfirming(false)}
        >
          <p>Każdy pracownik przy następnym zgłoszeniu zaloguje się w dodatku ponownie. Tej akcji nie trzeba zapisywać - działa od razu.</p>
        </ConfirmDialog>
      )}
    </Subsection>
  );
}
