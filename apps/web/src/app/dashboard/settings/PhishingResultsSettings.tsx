'use client';

import { useEffect, useRef, useState } from 'react';
import Button from '@/components/ui/Button';
import { formatDateTime } from '@/lib/datetime';
import { AUDIT_ACTION_LABELS, PEOPLE_FILTER_LABELS, type PeopleFilter, type PersonalResultsSettings, type VisibilityAuditEntry } from '@/lib/phishing-types';
import { ConfirmDialog, FieldError, LiveRegion, Spinner, Subsection, type LiveMessage } from './settings-ui';

const MIN_JUSTIFICATION = 20;
const MAX_JUSTIFICATION = 500;
/** Zakresy wglądów z dashboardu w dzienniku (D-230, D-239, D-279). */
const DASHBOARD_SCOPE_LABELS: Record<string, string> = {
  RISK_PEOPLE: 'Ryzyko osób (dashboard)',
  RISK_GROUPS: 'Osoby w grupach ryzyka (dashboard)',
  USERS_STATUS: 'Status pracowników i CSV (dashboard)',
};

/**
 * Sekcja „Prywatność wyników” (ustawienia v3, D-291) - logika bez zmian, nowy wygląd. Domyślnie WYŁĄCZONE: bez wyników osobowych są tylko
 * zagregowane per dział (z progiem liczebności). Włączenie wymaga uzasadnienia (min. 20 znaków) i potwierdzenia w oknie; zapisuje się w
 * dzienniku audytu razem z każdym wglądem i eksportem. UI tylko odzwierciedla stan - flagę, uzasadnienie i uprawnienia egzekwuje API.
 * `onDirtyChange` - wpisane, niewysłane uzasadnienie liczy się jako niezapisana zmiana (strona pyta przed wyjściem). `resetSignal` - zmiana
 * wartości czyści samo uzasadnienie i komunikaty („Odrzuć zmiany”); stan ustawienia i dziennik zostają (bez ponownego montowania, które
 * wróciłoby do danych z chwili wejścia na stronę).
 */
export default function PhishingResultsSettings({
  initial,
  initialAudit,
  timezone,
  onDirtyChange,
  resetSignal = 0,
}: {
  initial: PersonalResultsSettings;
  initialAudit: VisibilityAuditEntry[];
  timezone?: string;
  onDirtyChange?: (dirty: boolean) => void;
  resetSignal?: number;
}) {
  const [settings, setSettings] = useState(initial);
  const [audit, setAudit] = useState(initialAudit);
  const [justification, setJustification] = useState('');
  const [busy, setBusy] = useState(false);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [message, setMessage] = useState<LiveMessage>(null);
  const [confirming, setConfirming] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const busyRef = useRef(false);

  const length = justification.trim().length;
  const dirty = !settings.personalResultsEnabled && justification.trim().length > 0;
  useEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange]);
  useEffect(() => {
    if (resetSignal === 0) return;
    setJustification('');
    setFieldError(null);
    setMessage(null);
  }, [resetSignal]);

  function requestEnable() {
    setMessage(null);
    if (length < MIN_JUSTIFICATION) {
      setFieldError(`Napisz uzasadnienie - co najmniej ${MIN_JUSTIFICATION} znaków (teraz: ${length}).`);
      textareaRef.current?.focus();
      return;
    }
    setFieldError(null);
    setConfirming(true);
  }

  async function change(enabled: boolean) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setFieldError(null);
    setMessage(null);
    try {
      const response = await fetch('/api/phishing/results/settings/personal-results', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(enabled ? { enabled, justification: justification.trim() } : { enabled }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        const text = Array.isArray(data?.message) ? data.message.join(' ') : (data?.message ?? 'Nie udało się zmienić ustawienia. Spróbuj ponownie za chwilę.');
        if (enabled) {
          setFieldError(text);
          setConfirming(false);
          // Fokus na pole z błędem dopiero po zamknięciu okna (okno oddaje fokus przyciskowi, który je otworzył).
          setTimeout(() => textareaRef.current?.focus(), 0);
        } else {
          setMessage({ kind: 'error', text });
        }
        return;
      }
      setSettings(data as PersonalResultsSettings);
      setJustification('');
      setMessage({ kind: 'success', text: enabled ? 'Wyniki osobowe włączone.' : 'Wyniki osobowe wyłączone.' });
      const log = await fetch('/api/phishing/results/settings/audit').catch(() => null);
      if (log?.ok) {
        setAudit((await log.json().catch(() => audit)) as VisibilityAuditEntry[]);
      }
    } catch {
      setMessage({ kind: 'error', text: 'Nie udało się połączyć z serwerem. Sprawdź połączenie i spróbuj ponownie.' });
    } finally {
      busyRef.current = false;
      setBusy(false);
      setConfirming(false);
    }
  }

  return (
    <>
      <Subsection title="Wyniki osobowe symulacji" description="Czy administrator widzi, kto kliknął w symulację phishingu.">
        <div className="space-y-4 text-sm">
          <p className="text-muted">
            Domyślnie wyniki symulacji są pokazywane wyłącznie zbiorczo, per dział (grupy poniżej 3 osób są ukrywane). Włączenie wyników osobowych
            pozwala administratorowi zobaczyć, którzy pracownicy kliknęli w symulację. To dane osobowe: włączenie wymaga uzasadnienia, a każde
            włączenie, wyłączenie, wgląd i eksport jest zapisywane w dzienniku poniżej.
          </p>
          <p className="rounded-[12px] bg-raised px-[18px] py-3.5 [overflow-wrap:anywhere]">
            Stan: <strong>{settings.personalResultsEnabled ? 'włączone' : 'wyłączone'}</strong>
            {settings.updatedAt && settings.changedByEmail && (
              <span className="text-muted">
                {' '}
                (zmienił(a) {settings.changedByEmail}, {formatDateTime(settings.updatedAt, timezone)})
              </span>
            )}
          </p>
          {settings.personalResultsEnabled && settings.justification && (
            <p className="rounded-[12px] bg-raised px-[18px] py-3.5 [overflow-wrap:anywhere]">
              <span className="text-[13px] font-medium text-muted">Uzasadnienie</span>
              <br />
              {settings.justification}
            </p>
          )}

          {settings.personalResultsEnabled ? (
            <Button variant="secondary" onClick={() => void change(false)} aria-disabled={busy} aria-busy={busy}>
              {busy ? (
                <>
                  <Spinner />
                  Zapisywanie…
                </>
              ) : (
                'Wyłącz wyniki osobowe'
              )}
            </Button>
          ) : (
            <div>
              <label htmlFor="ustawienia-uzasadnienie" className="block text-[13px] font-semibold">
                Uzasadnienie włączenia (min. {MIN_JUSTIFICATION} znaków)
              </label>
              <textarea
                ref={textareaRef}
                id="ustawienia-uzasadnienie"
                name="uzasadnienie"
                autoComplete="off"
                value={justification}
                onChange={(event) => setJustification(event.target.value)}
                maxLength={MAX_JUSTIFICATION}
                rows={3}
                aria-invalid={fieldError ? true : undefined}
                aria-describedby={fieldError ? 'ustawienia-uzasadnienie-licznik ustawienia-uzasadnienie-blad' : 'ustawienia-uzasadnienie-licznik'}
                className="mt-1.5 w-full rounded-btn border border-border-strong bg-field px-3.5 py-2.5 text-[15px] text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent aria-[invalid=true]:border-danger"
              />
              <p id="ustawienia-uzasadnienie-licznik" className="mt-1 text-[13px] tabular-nums text-muted">
                {length} / {MAX_JUSTIFICATION} znaków{length < MIN_JUSTIFICATION ? ` - jeszcze ${MIN_JUSTIFICATION - length} do minimum` : ''}
              </p>
              <FieldError id="ustawienia-uzasadnienie-blad" message={fieldError} />
              <Button className="mt-3" onClick={requestEnable} aria-disabled={busy}>
                Włącz wyniki osobowe
              </Button>
            </div>
          )}
          <LiveRegion message={message} />
        </div>
      </Subsection>

      {/* Zmiany ustawienia osobno (decyzja właściciela 2026-12-07, D-279): wglądy w Status pracowników (każda strona tabeli) nie mogą
          wypchnąć z widoku, kto i dlaczego włączył wyniki osobowe. */}
      <AuditList
        title="Zmiany ustawienia"
        description="Kto i dlaczego włączył albo wyłączył wyniki osobowe."
        entries={audit.filter((entry) => FLAG_ACTIONS.has(entry.action))}
        timezone={timezone}
      />
      <AuditList
        title="Wglądy i eksporty"
        description="Każde otwarcie wyników osobowych i każdy eksport, ostatnie 20."
        entries={audit.filter((entry) => !FLAG_ACTIONS.has(entry.action))}
        timezone={timezone}
      />

      {confirming && (
        <ConfirmDialog
          id="wlacz-wyniki"
          title="Włączyć wyniki osobowe?"
          confirmLabel="Tak, włącz"
          busy={busy}
          onConfirm={() => void change(true)}
          onCancel={() => setConfirming(false)}
        >
          <p>Administratorzy zobaczą, którzy pracownicy kliknęli w symulację. Włączenie zapisze się w dzienniku razem z uzasadnieniem.</p>
        </ConfirmDialog>
      )}
    </>
  );
}

const FLAG_ACTIONS = new Set(['ENABLED', 'DISABLED']);

function AuditList({ title, description, entries, timezone }: { title: string; description: string; entries: VisibilityAuditEntry[]; timezone?: string }) {
  return (
    <Subsection title={title} description={description}>
      {entries.length === 0 ? (
        <p className="text-sm text-muted">Brak wpisów.</p>
      ) : (
        <ul className="divide-y divide-border text-sm">
          {entries.slice(0, 20).map((entry) => (
            <li key={entry.id} className="py-2 [overflow-wrap:anywhere]">
              <span className="font-semibold">{AUDIT_ACTION_LABELS[entry.action]}</span>{' '}
              <span className="text-muted">
                - {entry.actorEmail}, <time dateTime={entry.createdAt}>{formatDateTime(entry.createdAt, timezone)}</time>
              </span>
              {entry.justification && <div className="text-xs text-muted">Uzasadnienie: {entry.justification}</div>}
              {entry.rowCount !== null && (
                <div className="text-xs text-muted">
                  Zakres: {DASHBOARD_SCOPE_LABELS[entry.filter ?? ''] ?? PEOPLE_FILTER_LABELS[entry.filter as PeopleFilter] ?? entry.filter}, osób:{' '}
                  {entry.rowCount}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </Subsection>
  );
}
