'use client';

import { useState } from 'react';
import { Download, Mail, Sparkles } from '@/components/icons';
import Button, { buttonClasses } from '@/components/ui/Button';
import { ConfirmDialog, LiveRegion, SettingsSection, SwitchList, SwitchRow, type LiveMessage } from './settings-ui';

const STEPS = [
  <>
    Pobierz plik dodatku (<span translate="no">manifest.xml</span>) przyciskiem „Pobierz plik dodatku”.
  </>,
  <>Microsoft 365: Ustawienia → Zintegrowane aplikacje → Przekaż aplikacje niestandardowe → „Dodatek pakietu Office” → pobrany plik.</>,
  <>Przypisz dodatek wszystkim albo wybranym osobom. Przycisk pojawi się w Outlooku w ciągu kilku godzin.</>,
  <>
    Przy pierwszym zgłoszeniu pracownik loguje się do <span translate="no">Unfooly</span> jeden raz.
  </>,
];

/**
 * Dodatek „Zgłoś phishing” w Outlooku (D-285) w sekcji „Bezpieczeństwo i integracje” (D-356) - dwie karty (D-314): instrukcja wdrożenia krok po kroku z plikiem
 * dodatku oraz „Funkcje i analiza AI”: przełącznik oceny maila przez AI (D-288, domyślnie wyłączony; zapisywany razem z sekcją przyciskiem
 * „Zapisz zmiany” - stan trzyma strona) i strefa niebezpieczna z awaryjnym odłączeniem dodatku u wszystkich (akcja natychmiastowa z oknem
 * potwierdzenia, D-291).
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
    <>
      <SettingsSection
        id="outlook"
        icon={Mail}
        title="Przycisk „Zgłoś phishing” w Outlooku"
        description="Zgłaszanie i sprawdzanie podejrzanych wiadomości jednym przyciskiem w Outlooku."
        action={
          <a href="/outlook/manifest.xml" download className={buttonClasses('secondary', 'sm')}>
            <Download className="h-4 w-4" aria-hidden="true" />
            Pobierz plik dodatku
          </a>
        }
      >
        <ol aria-label="Jak wdrożyć dodatek" className="space-y-3 text-sm">
          {STEPS.map((step, index) => (
            <li key={index} className="flex gap-3">
              <span
                aria-hidden="true"
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-border bg-raised text-xs font-semibold tabular-nums text-muted"
              >
                {index + 1}
              </span>
              <span className="min-w-0 pt-0.5 [overflow-wrap:anywhere]">{step}</span>
            </li>
          ))}
        </ol>
        <p className="mt-4 text-[13px] text-muted">Masz starszy dodatek bez „Sprawdź maila”? Wgraj plik ponownie.</p>
      </SettingsSection>

      <SettingsSection id="funkcje-ai" icon={Sparkles} title="Funkcje i analiza AI" description="Ocena podejrzanych wiadomości w dodatku do Outlooka.">
        <SwitchList>
          <SwitchRow
            id="ustawienia-ocena-ai"
            name="ocenaAi"
            label="Ocena AI w „Sprawdź maila”"
            checked={aiEnabled}
            onChange={onAiChange}
            error={aiError}
            description={
              <>
                Na prośbę pracownika nadawca, temat, treść, linki (pełne adresy) i nagłówki tej jednej wiadomości trafiają do dostawcy AI
                (Anthropic, USA). My ich nie zapisujemy. Ocena AI może się mylić. Limit: 5 ocen na osobę i 200 na organizację na dobę.
              </>
            }
          />
        </SwitchList>

        {/* Strefa niebezpieczna: delikatnie czerwone tło i obrys, akcja natychmiastowa (bez „Zapisz zmiany”). */}
        <div role="group" aria-labelledby="odlacz-dodatek-strefa" className="mt-5 rounded-[10px] border border-danger/35 bg-danger-soft px-4 py-4 sm:px-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 text-sm">
              <p id="odlacz-dodatek-strefa" className="font-semibold text-danger">
                Odłącz dodatek u wszystkich
              </p>
              <p className="mt-0.5 text-[13px] text-muted">Np. gdy zginął komputer. Każdy przy następnym zgłoszeniu zaloguje się ponownie.</p>
            </div>
            <Button variant="dangerOutline" className="shrink-0" onClick={() => setConfirming(true)}>
              Odłącz u wszystkich
            </Button>
          </div>
          {/* Pusty region nie zajmuje miejsca (zostaje w drzewie dostępności, więc komunikat nadal jest ogłaszany). */}
          <LiveRegion message={message} className="mt-2 empty:mt-0 empty:min-h-0" />
        </div>
      </SettingsSection>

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
    </>
  );
}
