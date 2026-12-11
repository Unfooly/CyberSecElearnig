'use client';

import { useState } from 'react';
import Button, { buttonClasses, FOCUS_RING } from '@/components/ui/Button';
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
    <Subsection id="outlook" title="Przycisk „Zgłoś phishing” w Outlooku">
      <div className="space-y-3 text-sm">
        <p className="text-muted">Zgłaszanie i sprawdzanie podejrzanych wiadomości jednym przyciskiem w Outlooku.</p>
        <a href="/outlook/manifest.xml" download className={buttonClasses('secondary')}>
          Pobierz plik dodatku
        </a>
        {/* Instrukcja wdrożenia zwinięta (D-313: minimum tekstu na ekranie). */}
        <details>
          <summary className={`w-fit cursor-pointer rounded font-semibold text-accent-ink ${FOCUS_RING}`}>
            Jak wdrożyć?
          </summary>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-muted">
            <li>
              Microsoft 365: Ustawienia → Zintegrowane aplikacje → Przekaż aplikacje niestandardowe → „Dodatek pakietu Office” → pobrany plik.
            </li>
            <li>Przypisz dodatek wszystkim albo wybranym osobom. Przycisk pojawi się w Outlooku w ciągu kilku godzin.</li>
            <li>
              Przy pierwszym zgłoszeniu pracownik loguje się do <span translate="no">Unfooly</span> jeden raz.
            </li>
            <li>Starszy dodatek bez „Sprawdź maila”: wgraj plik ponownie.</li>
          </ol>
        </details>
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
              Na prośbę pracownika nadawca, temat, treść, linki (pełne adresy) i nagłówki tej jednej wiadomości trafiają do dostawcy AI (Anthropic,
              USA). My ich nie zapisujemy. Ocena AI może się mylić. Limit: 5 ocen na osobę i 200 na organizację na dobę.
            </>
          }
        />
      </div>
      <div className="mt-4 text-sm">
        <p className="font-semibold">Odłącz dodatek u wszystkich</p>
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
          <p>
            Unieważnia połączenia dodatku wszystkich pracowników (np. gdy zginął komputer). Dodatek zostaje w Outlooku, a każdy przy następnym
            zgłoszeniu zaloguje się ponownie. Działa od razu, bez zapisywania.
          </p>
        </ConfirmDialog>
      )}
    </Subsection>
  );
}
