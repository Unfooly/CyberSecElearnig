'use client';

import { useEffect, useRef, useState } from 'react';
import { Eye, History, Info, ShieldCheck } from 'lucide-react';
import Button from '@/components/ui/Button';
import Pill from '@/components/ui/Pill';
import { formatDateTime } from '@/lib/datetime';
import { AUDIT_ACTION_LABELS, PEOPLE_FILTER_LABELS, type PeopleFilter, type PersonalResultsSettings, type VisibilityAuditEntry } from '@/lib/phishing-types';
import { CardFooterBar, ConfirmDialog, FieldError, LiveRegion, SettingsCard, Spinner, type IconType, type LiveMessage } from './settings-ui';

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

  const enabled = settings.personalResultsEnabled;
  return (
    <>
      <SettingsCard
        id="wyniki-osobowe"
        icon={ShieldCheck}
        title="Wyniki osobowe symulacji"
        description="Czy administratorzy widzą, kto kliknął w symulację phishingu."
        footer={
          <CardFooterBar>
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <LiveRegion message={message} />
              {enabled ? (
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
                <Button onClick={requestEnable} aria-disabled={busy}>
                  Włącz wyniki osobowe
                </Button>
              )}
            </div>
          </CardFooterBar>
        }
      >
        <div className="space-y-5 text-sm">
          {/* Boks informacyjny (RODO: minimalizacja danych) - wyróżniony, ale bez pełnego fioletu (ten ma tylko główny przycisk). */}
          <div className="flex gap-3 rounded-[10px] border border-accent/30 bg-accent-soft px-4 py-3.5">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
            <p className="min-w-0 [overflow-wrap:anywhere]">
              <strong className="font-semibold">RODO: minimalizacja danych.</strong> Domyślnie wyniki są tylko zbiorcze, per dział (grupy od 3
              osób). Po włączeniu widać, kto kliknął; każda zmiana, wgląd i eksport trafia do dziennika poniżej.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="text-[13px] font-medium text-muted">Status</span>
            <Pill tone={enabled ? 'ok' : 'off'} dot>
              {enabled ? 'Włączone' : 'Wyłączone'}
            </Pill>
            {settings.updatedAt && settings.changedByEmail && (
              <span className="text-[13px] text-muted [overflow-wrap:anywhere]">
                zmienił(a) {settings.changedByEmail}, {formatDateTime(settings.updatedAt, timezone)}
              </span>
            )}
          </div>

          {enabled ? (
            settings.justification && (
              <div className="[overflow-wrap:anywhere]">
                <p className="text-[13px] font-medium text-muted">Uzasadnienie</p>
                <p className="mt-1">{settings.justification}</p>
              </div>
            )
          ) : (
            <div>
              <label htmlFor="ustawienia-uzasadnienie" className="block text-[13px] font-medium text-ink-2">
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
                className="mt-1.5 w-full rounded-btn border border-border-strong bg-field px-3.5 py-2.5 text-sm text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent aria-[invalid=true]:border-danger"
              />
              <div className="mt-1 flex flex-wrap justify-between gap-x-4">
                <FieldError id="ustawienia-uzasadnienie-blad" message={fieldError} />
                <p id="ustawienia-uzasadnienie-licznik" className="ml-auto text-[13px] tabular-nums text-muted">
                  {length} / {MAX_JUSTIFICATION} znaków{length < MIN_JUSTIFICATION ? ` - jeszcze ${MIN_JUSTIFICATION - length} do minimum` : ''}
                </p>
              </div>
            </div>
          )}
        </div>
      </SettingsCard>

      {/* Zmiany ustawienia osobno (decyzja właściciela 2026-12-07, D-279): wglądy w Status pracowników (każda strona tabeli) nie mogą
          wypchnąć z widoku, kto i dlaczego włączył wyniki osobowe. */}
      <AuditTable
        id="zmiany-ustawien"
        icon={History}
        title="Zmiany ustawień"
        description="Kto i dlaczego włączał lub wyłączał wyniki osobowe."
        detailLabel="Uzasadnienie"
        entries={audit.filter((entry) => FLAG_ACTIONS.has(entry.action))}
        timezone={timezone}
      />
      <AuditTable
        id="wglady-eksporty"
        icon={Eye}
        title="Wglądy i eksporty"
        description="Ostatnie 20 odczytów i eksportów wyników osobowych."
        detailLabel="Zakres"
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

/** Szczegół wpisu: uzasadnienie (zmiana ustawienia) albo zakres i liczba osób (wgląd, eksport). */
function entryDetail(entry: VisibilityAuditEntry): string | null {
  const parts: string[] = [];
  if (entry.justification) parts.push(entry.justification);
  if (entry.rowCount !== null) {
    const scope = DASHBOARD_SCOPE_LABELS[entry.filter ?? ''] ?? PEOPLE_FILTER_LABELS[entry.filter as PeopleFilter] ?? entry.filter;
    parts.push(`${scope}, osób: ${entry.rowCount}`);
  }
  return parts.length > 0 ? parts.join(' · ') : null;
}

const TH = 'px-5 py-2.5 text-left text-xs font-medium text-muted first:sm:pl-6 last:sm:pr-6';
const TD = 'px-5 py-3 align-top first:sm:pl-6 last:sm:pr-6';

function AuditTable({
  id,
  icon,
  title,
  description,
  detailLabel,
  entries,
  timezone,
}: {
  id: string;
  icon: IconType;
  title: string;
  description: string;
  detailLabel: string;
  entries: VisibilityAuditEntry[];
  timezone?: string;
}) {
  return (
    <SettingsCard id={id} icon={icon} title={title} description={description} flush>
      {entries.length === 0 ? (
        <p className="px-5 py-5 text-sm text-muted sm:px-6">Brak wpisów.</p>
      ) : (
        // Tabela przewija się w poziomie na wąskim ekranie (fokus z klawiatury: region z nazwą).
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-labelledby={`${id}-tytul`}>
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="border-b border-border">
                <th scope="col" className={TH}>
                  Zdarzenie
                </th>
                <th scope="col" className={TH}>
                  {detailLabel}
                </th>
                <th scope="col" className={TH}>
                  Kto
                </th>
                <th scope="col" className={TH}>
                  Kiedy
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {entries.slice(0, 20).map((entry) => (
                <tr key={entry.id}>
                  <td className={`${TD} font-medium`}>{AUDIT_ACTION_LABELS[entry.action]}</td>
                  <td className={`${TD} text-muted [overflow-wrap:anywhere]`}>{entryDetail(entry) ?? '-'}</td>
                  <td className={`${TD} text-muted [overflow-wrap:anywhere]`}>{entry.actorEmail}</td>
                  <td className={`${TD} whitespace-nowrap tabular-nums text-muted`}>
                    <time dateTime={entry.createdAt}>{formatDateTime(entry.createdAt, timezone)}</time>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </SettingsCard>
  );
}
