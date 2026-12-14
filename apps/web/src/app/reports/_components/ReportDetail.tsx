'use client';

import Link from 'next/link';
import { FormEvent, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, Check, Copy } from '@/components/icons';
import Button, { FOCUS_RING } from '@/components/ui/Button';
import Card, { CardHeader } from '@/components/ui/Card';
import Pill from '@/components/ui/Pill';
import { formatDateTime } from '@/lib/datetime';
import { REPORT_STATUSES, STATUS_LABELS, STATUS_TONES, type AdminReportDetail, type ReportActionResult, type ReportStatus } from '@/lib/threat-report-types';

const NOTE_MAX = 1000;

/** Kropka koloru statusu w przełączniku (kolor nigdy sam nie niesie stanu - obok jest nazwa). */
const STATUS_DOT: Record<ReportStatus, string> = { NEW: 'bg-accent', IN_REVIEW: 'bg-warning', THREAT: 'bg-danger', SAFE: 'bg-success' };

// Pole treści zgłoszenia: etykieta nad wartością. Treść to czysty tekst: pre-wrap + escapowanie Reacta, nigdy HTML.
function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <h3 className="mb-1.5 text-[13px] font-medium text-muted">{label}</h3>
      {children}
    </div>
  );
}

const TEXT_BLOCK = 'whitespace-pre-wrap break-words rounded-btn border border-border bg-raised px-4 py-3 font-sans text-[14.5px] leading-relaxed text-ink';

/**
 * Szczegóły zgłoszenia dla ORG_ADMIN (układ D-314): lewa kolumna - treść zgłoszenia, nagłówki (monospace, kopiowanie) i notatki z
 * historią; prawa (przyklejona od lg) - klasyfikacja i status (wybór + jeden zapis) oraz dziennik wglądów. Każda zmiana i notatka trafia
 * do dziennika zdarzeń (autor, czas) po stronie API; UI tylko odzwierciedla stan zwrócony przez serwer.
 */
export default function ReportDetail({ id }: { id: string }) {
  const [report, setReport] = useState<AdminReportDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  // Status wybrany w przełączniku - zapisywany dopiero przyciskiem (wybór sam niczego nie zmienia).
  const [selected, setSelected] = useState<ReportStatus | null>(null);
  // Potwierdzenie ostatniego zapisu statusu (region role="status" - czytnik słyszy wynik, wzrok widzi go pod przyciskiem).
  const [saved, setSaved] = useState<ReportStatus | null>(null);

  const load = useCallback(async () => {
    try {
      const response = await fetch(`/api/threat-reports/inbox/${id}`);
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        setError(response.status === 404 ? 'Nie znaleziono zgłoszenia.' : typeof body?.message === 'string' ? body.message : 'Nie udało się pobrać zgłoszenia.');
        return;
      }
      setReport(body as AdminReportDetail);
    } catch {
      setError('Nie udało się połączyć z serwerem. Spróbuj ponownie później.');
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  // Nowy stan z serwera (zapis, konflikt 409) zdejmuje wybór - przełącznik pokazuje faktyczny status. Bez wyboru zaznaczony jest status
  // z serwera już w pierwszym renderze (bez efektu, który ustawiałby go z opóźnieniem).
  const currentStatus = report?.status ?? null;
  useEffect(() => {
    setSelected(null);
  }, [currentStatus]);
  const choice = selected ?? currentStatus;

  async function send(path: string, payload: Record<string, unknown>): Promise<boolean> {
    setBusy(true);
    setActionError(null);
    try {
      const response = await fetch(`/api/threat-reports/inbox/${id}/${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        setActionError(Array.isArray(body?.message) ? body.message.join(' ') : (body?.message ?? 'Nie udało się zapisać zmiany.'));
        if (response.status === 409) {
          await load(); // status zmieniony w międzyczasie - pokaż aktualny stan
        }
        return false;
      }
      // Odpowiedź akcji niesie tylko status i historię (bez treści): podmieniamy tylko te pola, resztę zostawiamy.
      const result = body as ReportActionResult;
      setReport((current) => (current ? { ...current, status: result.status, events: result.events } : current));
      return true;
    } catch {
      setActionError('Nie udało się połączyć z serwerem. Spróbuj ponownie później.');
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function addNote(event: FormEvent) {
    event.preventDefault();
    if (note.trim().length === 0) {
      return;
    }
    if (await send('notes', { note })) {
      setNote('');
    }
  }

  const canSave = !busy && choice !== null && choice !== report?.status;
  async function saveStatus(event: FormEvent) {
    event.preventDefault();
    // Przycisk ma aria-disabled (nie disabled) - zostaje w kolejności Tab i nie gubi fokusu po zapisie; blokada jest tutaj.
    if (!report || !choice || !canSave) return;
    setSaved(null);
    if (await send('status', { status: choice })) setSaved(choice);
  }

  if (error) {
    return (
      <div className="space-y-4">
        <p role="alert" className="rounded-btn bg-danger-soft px-3 py-2 text-sm font-semibold text-danger">
          {error}
        </p>
        <BackLink />
      </div>
    );
  }
  if (!report) {
    return <p className="text-muted">Ładowanie…</p>;
  }

  return (
    <div>
      <div className="mb-6">
        <BackLink />
        <div className="mt-3 flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          <h1 className="min-w-0 break-words text-[25px] font-bold leading-tight tracking-[-0.02em]">{report.subject ?? '(treść usunięta po 90 dniach)'}</h1>
          <Pill tone={STATUS_TONES[report.status]}>{STATUS_LABELS[report.status]}</Pill>
        </div>
        <p className="mt-1.5 text-sm text-muted">
          Zgłoszono {formatDateTime(report.createdAt)}
          {report.reporter ? (
            <>
              {' '}
              przez <strong className="font-semibold text-ink">{report.reporter.name ?? report.reporter.email}</strong>
              {report.reporter.name ? ` (${report.reporter.email})` : ''}
            </>
          ) : (
            ' przez usuniętego pracownika'
          )}
          {report.departmentName ? `, dział: ${report.departmentName}` : ''}
        </p>
      </div>

      {/* ~65/35 od lg. Panel statusu jest w DOM przed treścią (na telefonie zaraz pod nagłówkiem, bez przewijania długiego maila), od lg
          w prawej kolumnie. Kolumny rozciągnięte na wysokość wiersza - karta statusu przyklejona w swojej kolumnie przy przewijaniu treści;
          przyklejona jest tylko ona (niska), więc nie wystaje poza okno. */}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.85fr)_minmax(0,1fr)]">
        <aside aria-label="Klasyfikacja i status" className="min-w-0 lg:col-start-2 lg:row-start-1">
          <Card className="lg:sticky lg:top-6">
            <CardHeader title="Klasyfikacja i status" />
            <form onSubmit={saveStatus} className="space-y-4 px-5 py-5">
              {actionError && (
                <p role="alert" className="rounded-btn bg-danger-soft px-3 py-2 text-sm font-semibold text-danger">
                  {actionError}
                </p>
              )}
              <fieldset>
                <legend className="sr-only">Status zgłoszenia</legend>
                <div className="grid grid-cols-2 gap-2">
                  {REPORT_STATUSES.map((value) => (
                    // Fokus jako obrys z odstępem (jak FOCUS_RING) - odróżnia się od obwódki zaznaczenia (fokus z Tab trafia na zaznaczone).
                    <label
                      key={value}
                      className="flex cursor-pointer items-center gap-2 rounded-btn border border-border px-3 py-2.5 text-sm font-semibold text-muted hover:bg-hover has-[:checked]:border-accent has-[:checked]:text-ink has-[:checked]:ring-1 has-[:checked]:ring-accent has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent"
                    >
                      <input
                        type="radio"
                        name="report-status"
                        value={value}
                        checked={choice === value}
                        onChange={() => {
                          setSelected(value);
                          setSaved(null);
                        }}
                        className="sr-only"
                      />
                      <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${STATUS_DOT[value]}`} />
                      <span className="min-w-0">
                        {STATUS_LABELS[value]}
                        {/* Zapisany status widać także po wybraniu innego. */}
                        {value === report.status && (
                          <span className="block text-xs font-medium text-muted">
                            {' '}
                            <span className="sr-only">(</span>obecny<span className="sr-only">)</span>
                          </span>
                        )}
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <Button type="submit" className="w-full aria-disabled:cursor-default aria-disabled:opacity-50 aria-disabled:shadow-none aria-disabled:hover:bg-accent-solid" aria-disabled={!canSave}>
                {busy ? 'Zapisywanie…' : 'Zapisz status'}
              </Button>
              <p role="status" className={saved ? 'text-sm font-semibold text-success-ink' : 'sr-only'}>
                {saved ? `Zapisano status: ${STATUS_LABELS[saved]}` : ''}
              </p>
            </form>
          </Card>
        </aside>

        <div className="min-w-0 space-y-6 lg:col-start-1 lg:row-start-1">
          <Card>
            <CardHeader title="Treść zgłoszenia" />
            <div className="space-y-5 px-5 py-5">
              {!report.hasContent && (
                <p className="rounded-btn border border-border bg-raised px-4 py-3 text-sm text-muted">
                  Treść tego zgłoszenia została usunięta po 90 dniach (retencja). Zostaje status, daty i dziennik zdarzeń.
                </p>
              )}
              <div className="grid gap-5 sm:grid-cols-2">
                <Field label="Nadawca">
                  <p className="break-words text-[14.5px] font-semibold text-ink">{report.senderText ?? (report.senderDomain ? `domena: ${report.senderDomain}` : '-')}</p>
                </Field>
                {report.hasContent && (
                  <Field label="Temat">
                    <p className="break-words text-[14.5px] font-semibold text-ink">{report.subject ?? '-'}</p>
                  </Field>
                )}
              </div>
              {report.hasContent && (
                <>
                  <Field label="Treść wiadomości">
                    {/* tabIndex: przewijany blok da się przewinąć klawiaturą (Firefox, Safari). */}
                    <pre tabIndex={0} role="region" aria-label="Treść wiadomości" className={`max-h-[28rem] overflow-auto ${TEXT_BLOCK} ${FOCUS_RING}`}>
                      {report.body ?? '-'}
                    </pre>
                  </Field>
                  <Field label="Komentarz zgłaszającego">
                    <p className={TEXT_BLOCK}>{report.comment ?? '-'}</p>
                  </Field>
                </>
              )}
            </div>
          </Card>

          {report.hasContent && <HeadersCard headers={report.headers} />}

          <Card>
            <CardHeader title="Notatki i historia" />
            <div className="space-y-4 px-5 py-4">
              <ul className="divide-y divide-border text-sm">
                {report.events.length === 0 && <li className="py-2 text-muted">Brak wpisów.</li>}
                {report.events.map((event) => (
                  <li key={event.id} className="py-2.5">
                    <div className="text-xs text-muted">
                      {formatDateTime(event.createdAt)} - {event.actorEmail}
                    </div>
                    {event.type === 'STATUS_CHANGED' ? (
                      <div>
                        Zmiana statusu: {event.fromStatus ? STATUS_LABELS[event.fromStatus] : '-'} → <strong>{event.toStatus ? STATUS_LABELS[event.toStatus] : '-'}</strong>
                      </div>
                    ) : (
                      <div className="whitespace-pre-wrap break-words">{event.note ?? <span className="text-muted">(treść notatki usunięta po 90 dniach)</span>}</div>
                    )}
                  </li>
                ))}
              </ul>
              <form onSubmit={addNote} className="space-y-2">
                <label className="block text-sm font-medium text-ink-2">
                  Nowa notatka
                  <textarea
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                    maxLength={NOTE_MAX}
                    rows={3}
                    className="mt-1.5 w-full rounded-btn border border-border-strong bg-field px-3 py-2 font-medium focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
                  />
                </label>
                <Button type="submit" variant="secondary" size="sm" disabled={busy || note.trim().length === 0}>
                  Dodaj notatkę
                </Button>
              </form>
            </div>
          </Card>

          <Card>
            <CardHeader title="Wglądy w to zgłoszenie" />
            <div className="space-y-2 px-5 py-4 text-sm">
              <p className="text-xs text-muted">Każde otwarcie szczegółów zgłoszenia (treść i dane zgłaszającego) jest zapisywane: kto i kiedy.</p>
              <h3 className="pt-1 text-[13px] font-medium text-muted">Kto oglądał</h3>
              <ul className="max-h-56 divide-y divide-border overflow-y-auto">
                {report.viewers.map((viewer) => (
                  <li key={viewer.actorEmail} className="py-2">
                    <strong className="break-all font-semibold">{viewer.actorEmail}</strong>
                    <span className="block text-xs text-muted">
                      wglądów: {viewer.count}, pierwszy {formatDateTime(viewer.firstAt)}, ostatni {formatDateTime(viewer.lastAt)}
                    </span>
                  </li>
                ))}
              </ul>
              <h3 className="pt-1 text-[13px] font-medium text-muted">Ostatnie wglądy</h3>
              <ul className="max-h-56 divide-y divide-border overflow-y-auto">
                {report.views.length === 0 && <li className="py-2 text-muted">Brak wpisów.</li>}
                {report.views.map((view) => (
                  <li key={view.id} className="break-all py-2">
                    {formatDateTime(view.createdAt)} - {view.actorEmail}
                  </li>
                ))}
              </ul>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

function BackLink() {
  return (
    <Link href="/reports" className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted hover:text-ink">
      <ArrowLeft aria-hidden="true" className="h-4 w-4" />
      Wróć do listy
    </Link>
  );
}

/** Nagłówki techniczne (monospace, przewijane w poziomie) z kopiowaniem do schowka - do analizy w zewnętrznych narzędziach. */
function HeadersCard({ headers }: { headers: string | null }) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(timer.current), []);

  async function copy() {
    if (!headers) return;
    try {
      await navigator.clipboard.writeText(headers);
      setCopied(true);
      setFailed(false);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      // Brak dostępu do schowka (np. HTTP, brak uprawnień) - nagłówki i tak da się zaznaczyć ręcznie.
      setFailed(true);
    }
  }

  return (
    <Card>
      <CardHeader
        title="Nagłówki wiadomości"
        action={
          headers ? (
            <Button variant="secondary" size="sm" onClick={() => void copy()}>
              {copied ? <Check aria-hidden="true" className="h-4 w-4 text-success" /> : <Copy aria-hidden="true" className="h-4 w-4" />}
              {copied ? 'Skopiowano' : 'Kopiuj nagłówki'}
            </Button>
          ) : undefined
        }
      />
      <div className="px-5 py-5">
        <p role="status" className={failed ? 'mb-3 text-sm font-semibold text-danger' : 'sr-only'}>
          {failed ? 'Nie udało się skopiować - zaznacz nagłówki ręcznie.' : copied ? 'Nagłówki skopiowane do schowka.' : ''}
        </p>
        {headers ? (
          <pre
            tabIndex={0}
            role="region"
            aria-label="Nagłówki wiadomości"
            className={`max-h-80 overflow-auto whitespace-pre rounded-btn border border-border bg-raised px-4 py-3 font-mono text-[13px] leading-relaxed text-ink ${FOCUS_RING}`}
          >
            {headers}
          </pre>
        ) : (
          <p className="text-sm text-muted">Zgłaszający nie dołączył nagłówków.</p>
        )}
      </div>
    </Card>
  );
}
