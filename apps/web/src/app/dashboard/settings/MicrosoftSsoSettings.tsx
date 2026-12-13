'use client';

import { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { KeyRound } from 'lucide-react';
import Button from '@/components/ui/Button';
import { formatDateLong } from '@/lib/datetime';
import { ssoConnectMessage } from '@/lib/sso-outcome';
import { ConfirmDialog, LiveRegion, SettingsSection, SwitchList, SwitchRow, type LiveMessage } from './settings-ui';

/** Kontrakt `GET /organization/sso` (apps/api, D-322). */
export interface SsoStatus {
  available: boolean;
  connected: boolean;
  requireSso: boolean;
  connectedAt: string | null;
}

export const isSsoStatus = (value: unknown): value is SsoStatus => {
  const candidate = value as SsoStatus | null;
  return (
    typeof candidate === 'object' &&
    candidate !== null &&
    typeof candidate.available === 'boolean' &&
    typeof candidate.connected === 'boolean' &&
    typeof candidate.requireSso === 'boolean' &&
    (candidate.connectedAt === null || typeof candidate.connectedAt === 'string')
  );
};

const CONNECTION_ERROR = 'Nie udało się połączyć z serwerem. Sprawdź połączenie i spróbuj ponownie.';

/**
 * „Logowanie kontem Microsoft” (D-322) w sekcji „Pracownicy”. Podłączenie dzierżawy: administrator loguje się kontem Microsoft 365 firmy
 * (adres w zweryfikowanej domenie) - wynik wraca adresem `?sso=` z /auth/microsoft/callback. Przełącznik „Wymagaj” i odłączenie działają
 * od razu (bez „Zapisz zmiany” - jak odłączenie dodatku Outlook), odłączenie z oknem potwierdzenia.
 */
export default function MicrosoftSsoSettings({ initialStatus }: { initialStatus: SsoStatus | null }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [status, setStatus] = useState<SsoStatus | null>(initialStatus);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const returned = ssoConnectMessage(searchParams.get('sso'));
  const [message, setMessage] = useState<LiveMessage>(returned ? { kind: returned.ok ? 'success' : 'error', text: returned.text } : null);

  async function connect() {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch('/api/organization/sso/connect/start', { method: 'POST' });
      const data = await response.json().catch(() => null);
      if (!response.ok || typeof data?.authorizationUrl !== 'string') {
        setMessage({ kind: 'error', text: data?.message ?? 'Nie udało się rozpocząć podłączania. Spróbuj ponownie za chwilę.' });
        setBusy(false);
        return;
      }
      window.location.assign(data.authorizationUrl);
    } catch {
      setMessage({ kind: 'error', text: CONNECTION_ERROR });
      setBusy(false);
    }
  }

  async function update(method: 'PATCH' | 'DELETE', body: Record<string, unknown> | undefined, success: string, failure: string) {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch('/api/organization/sso', {
        method,
        ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !isSsoStatus(data)) {
        setMessage({ kind: 'error', text: data?.message ?? failure });
        return;
      }
      setStatus(data);
      setMessage({ kind: 'success', text: success });
      // Nowy wpis w „Historii zmian”.
      router.refresh();
    } catch {
      setMessage({ kind: 'error', text: CONNECTION_ERROR });
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  }

  const setRequired = (next: boolean) =>
    void update(
      'PATCH',
      { requireSso: next },
      next ? 'Pracownicy logują się teraz wyłącznie kontem Microsoft.' : 'Pracownicy mogą znów logować się hasłem.',
      'Nie udało się zapisać zmiany. Spróbuj ponownie za chwilę.',
    );

  const disconnect = () =>
    void update('DELETE', undefined, 'Logowanie kontem Microsoft jest odłączone.', 'Nie udało się odłączyć logowania. Spróbuj ponownie za chwilę.');

  return (
    <>
      <SettingsSection
        id="logowanie-microsoft"
        icon={KeyRound}
        title="Logowanie kontem Microsoft"
        description="Pracownicy logują się swoim kontem Microsoft 365 (Entra ID)."
      >
        {status === null ? (
          <p role="alert" className="text-sm text-danger">
            Nie udało się wczytać ustawień logowania. Spróbuj odświeżyć stronę za chwilę.
          </p>
        ) : !status.available ? (
          <p className="text-sm text-muted">Logowanie kontem Microsoft nie jest jeszcze włączone w tej instalacji Unfooly.</p>
        ) : !status.connected ? (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="min-w-0 text-sm text-muted">
              Zaloguj się kontem Microsoft 365 swojej firmy z adresem w zweryfikowanej domenie. Logować się będą tylko osoby, które mają już
              konto w <span translate="no">Unfooly</span>.
            </p>
            <Button className="shrink-0" disabled={busy} onClick={() => void connect()}>
              {busy ? 'Przekierowanie…' : 'Podłącz Microsoft 365'}
            </Button>
          </div>
        ) : (
          <>
            <p className="mb-4 text-sm text-muted">
              Podłączone{status.connectedAt ? ` ${formatDateLong(status.connectedAt)}` : ''}. Przy pierwszym logowaniu konto Microsoft
              wiąże się z kontem w <span translate="no">Unfooly</span> po adresie e-mail.
            </p>
            <SwitchList>
              <SwitchRow
                id="ustawienia-wymagaj-sso"
                name="wymagajSso"
                label="Wymagaj logowania kontem Microsoft"
                checked={status.requireSso}
                disabled={busy}
                onChange={setRequired}
                description="Pracownicy i kierownicy działów nie zalogują się hasłem. Administratorzy zachowują hasło na wypadek awarii. Zmiana działa od razu."
              />
            </SwitchList>
            <div role="group" aria-labelledby="odlacz-sso-strefa" className="mt-5 rounded-[10px] border border-danger/35 bg-danger-soft px-4 py-4 sm:px-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 text-sm">
                  <p id="odlacz-sso-strefa" className="font-semibold text-danger">
                    Odłącz logowanie Microsoft
                  </p>
                  <p className="mt-0.5 text-[13px] text-muted">Wszyscy wrócą do logowania hasłem.</p>
                </div>
                <Button variant="dangerOutline" className="shrink-0" disabled={busy} onClick={() => setConfirming(true)}>
                  Odłącz
                </Button>
              </div>
            </div>
          </>
        )}
        <LiveRegion message={message} className="mt-3 empty:mt-0 empty:min-h-0" />
      </SettingsSection>

      {confirming && (
        <ConfirmDialog
          id="odlacz-sso"
          title="Odłączyć logowanie kontem Microsoft?"
          confirmLabel="Tak, odłącz"
          confirmVariant="danger"
          busy={busy}
          onConfirm={disconnect}
          onCancel={() => setConfirming(false)}
        >
          <p>
            Nikt nie zaloguje się kontem Microsoft, a „Wymagaj logowania kontem Microsoft” przestanie obowiązywać. Osoby bez ustawionego hasła
            ustawią je przez „Nie pamiętasz hasła?”. Po ponownym podłączeniu konta powiążą się od nowa.
          </p>
        </ConfirmDialog>
      )}
    </>
  );
}
