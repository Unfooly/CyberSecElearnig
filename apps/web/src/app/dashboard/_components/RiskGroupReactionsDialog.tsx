'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import Modal from '@/components/ui/Modal';
import { SelectField } from '@/components/ui/Fields';
import { FOCUS_RING } from '@/components/ui/Button';
import { DEFAULT_TIMEZONE, formatDateTime } from '@/lib/datetime';
import {
  isClickGroup,
  isReactionGroup,
  PERSONAL_RESULTS_SETTINGS_HREF,
  REACTION_COPY,
  REACTION_GROUPS,
  reactionTarget,
  type ReactionGroup,
  type ReactionHistoryEntry,
  type ReactionValue,
  type RiskGroupReactions,
} from '@/lib/risk-group-reactions';

// Okno „Reakcje automatyczne” (D-244): jedna pozycja na grupę ryzyka - przełącznik, wybór kursu albo ścieżki, opis tego, co się stanie, i
// historia zmian (kto, kiedy, co). Wszystko domyślnie wyłączone. Zapis wysyła tylko zmienione grupy (BFF -> PUT /dashboard/risk-groups/reactions,
// jedna transakcja po stronie API, wpis w dzienniku zmian). Reakcje wykonuje job API (co godzinę, w dni robocze 8-18 w strefie
// organizacji, D-248) - zapis niczego nie przypisuje od razu.

type Load = { state: 'loading' } | { state: 'error' } | { state: 'ready'; data: RiskGroupReactions };
// Historia: null = wczytywanie, 'error' = nie udało się (osobny komunikat - nie „nikt nie zmieniał”).
type History = ReactionHistoryEntry[] | null | 'error';

const HISTORY_SHOWN = 10;
const GENERIC_SAVE_ERROR = 'Nie udało się zapisać reakcji. Spróbuj ponownie.';

// Komunikat z API tylko przy 400 (walidacja po polsku); inne statusy - własne teksty, bez przepuszczania treści serwera.
function messageOf(body: unknown, status: number): string {
  if (status === 403) return 'Reakcje automatyczne może ustawić tylko administrator organizacji.';
  if (status === 429) return 'Za dużo zmian naraz - spróbuj za minutę.';
  if (status === 400) {
    const message = (body as { message?: unknown } | null)?.message;
    if (typeof message === 'string') return message;
    if (Array.isArray(message) && typeof message[0] === 'string') return message[0];
  }
  return GENERIC_SAVE_ERROR;
}

const valueOf = (data: RiskGroupReactions): Record<ReactionGroup, ReactionValue> =>
  Object.fromEntries(
    REACTION_GROUPS.map((group) => {
      const row = data.groups.find((item) => item.group === group);
      return [group, { enabled: row?.enabled ?? false, courseId: row?.courseId ?? null, pathId: row?.pathId ?? null }];
    }),
  ) as Record<ReactionGroup, ReactionValue>;

/** Pierwsza grupa włączona bez wybranego kursu/ścieżki (walidacja przed wysłaniem) albo null. */
export function missingTarget(values: Record<ReactionGroup, ReactionValue>): ReactionGroup | null {
  for (const group of REACTION_GROUPS) {
    const value = values[group];
    const target = reactionTarget(group);
    if (value.enabled && ((target === 'COURSE' && !value.courseId) || (target === 'PATH' && !value.pathId))) return group;
  }
  return null;
}

/** Zmienione grupy do PUT; pola celu tylko tam, gdzie grupa go ma. */
export function changedItems(before: Record<ReactionGroup, ReactionValue>, after: Record<ReactionGroup, ReactionValue>) {
  return REACTION_GROUPS.filter((group) => {
    const a = before[group];
    const b = after[group];
    return a.enabled !== b.enabled || a.courseId !== b.courseId || a.pathId !== b.pathId;
  }).map((group) => {
    const target = reactionTarget(group);
    const value = after[group];
    return {
      group,
      enabled: value.enabled,
      ...(target === 'COURSE' ? { courseId: value.courseId } : {}),
      ...(target === 'PATH' ? { pathId: value.pathId } : {}),
    };
  });
}

/** Opis zmiany w historii (bez identyfikatorów - nazwy kursów i ścieżek z bieżących opcji). */
export function describeChange(entry: ReactionHistoryEntry, data: RiskGroupReactions | null): string {
  const group = isReactionGroup(entry.group) ? REACTION_COPY[entry.group].label : 'Reakcja';
  const before = entry.oldValue;
  const after = entry.newValue;
  const courseName = (id: string | null) => (id ? (data?.courses.find((course) => course.id === id)?.title ?? 'usunięty kurs') : 'brak kursu');
  const pathName = (id: string | null) => (id ? (data?.paths.find((path) => path.id === id)?.name ?? 'usunięta ścieżka') : 'brak ścieżki');
  const parts: string[] = [];
  if (after && (before?.enabled ?? false) !== after.enabled) parts.push(after.enabled ? 'włączono' : 'wyłączono');
  if (after && (before?.courseId ?? null) !== after.courseId) parts.push(`kurs: ${courseName(after.courseId)}`);
  if (after && (before?.pathId ?? null) !== after.pathId) parts.push(`ścieżka: ${pathName(after.pathId)}`);
  return `${group}: ${parts.length > 0 ? parts.join(', ') : 'zapisano'}`;
}

export default function RiskGroupReactionsDialog({
  onClose,
  onSaved,
  timezone = DEFAULT_TIMEZONE,
  initialData,
  initialHistory,
}: {
  onClose: () => void;
  onSaved: () => void;
  timezone?: string;
  /** Podgląd (harness) i testy - bez pobierania. */
  initialData?: RiskGroupReactions;
  initialHistory?: ReactionHistoryEntry[];
}) {
  const [load, setLoad] = useState<Load>(initialData ? { state: 'ready', data: initialData } : { state: 'loading' });
  const [values, setValues] = useState<Record<ReactionGroup, ReactionValue> | null>(initialData ? valueOf(initialData) : null);
  const [history, setHistory] = useState<History>(initialHistory ?? null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (initialData) return;
    let cancelled = false;
    fetch('/api/dashboard/risk-groups/reactions', { cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw new Error(String(response.status));
        const data = (await response.json()) as RiskGroupReactions;
        if (cancelled) return;
        setValues(valueOf(data));
        setLoad({ state: 'ready', data });
      })
      .catch(() => {
        if (!cancelled) setLoad({ state: 'error' });
      });
    return () => {
      cancelled = true;
    };
  }, [initialData]);

  useEffect(() => {
    if (initialHistory) return;
    let cancelled = false;
    fetch('/api/dashboard/risk-groups/reactions/history', { cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw new Error(String(response.status));
        const data = (await response.json()) as ReactionHistoryEntry[];
        if (!cancelled) setHistory(Array.isArray(data) ? data : 'error');
      })
      .catch(() => {
        if (!cancelled) setHistory('error');
      });
    return () => {
      cancelled = true;
    };
  }, [initialHistory]);

  const update = (group: ReactionGroup, patch: Partial<ReactionValue>) =>
    setValues((current) => (current ? { ...current, [group]: { ...current[group], ...patch } } : current));

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (load.state !== 'ready' || !values || saving) return;
    const missing = missingTarget(values);
    if (missing) {
      setError(`Wybierz ${reactionTarget(missing) === 'PATH' ? 'ścieżkę' : 'kurs'} dla reakcji „${REACTION_COPY[missing].label}” albo ją wyłącz.`);
      // Pole wyboru celu, a gdy go nie ma (organizacja bez ścieżek) - odnośnik o tym samym id; w ostateczności przełącznik grupy.
      const form = formRef.current;
      (form?.querySelector<HTMLElement>(`#reaction-${missing}-target`) ?? form?.querySelector<HTMLElement>(`#reaction-${missing}`))?.focus();
      return;
    }
    const items = changedItems(valueOf(load.data), values);
    if (items.length === 0) {
      onClose();
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const response = await fetch('/api/dashboard/risk-groups/reactions', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items }),
      });
      if (!response.ok) {
        setError(messageOf(await response.json().catch(() => null), response.status));
        return;
      }
      onSaved();
    } catch {
      setError('Nie udało się połączyć z serwerem. Spróbuj ponownie.');
    } finally {
      setSaving(false);
    }
  }

  const data = load.state === 'ready' ? load.data : null;

  return (
    <Modal labelledBy="reactions-dialog-title" describedBy="reactions-dialog-help" onClose={onClose} panelClassName="sm:max-w-2xl">
      <h2 id="reactions-dialog-title" className="mb-2 text-lg font-bold tracking-[-0.01em]">
        Reakcje automatyczne
      </h2>
      <p id="reactions-dialog-help" className="mb-4 text-sm text-muted">
        Platforma w dni robocze między 8 a 18 (czas organizacji z Ustawień) sprawdza grupy ryzyka i sama wykonuje włączone reakcje - każdą najwyżej raz na to samo zdarzenie. Pracownik widzi
        tylko nowe szkolenie albo przypomnienie, bez wzmianki o symulacji. Wszystkie reakcje są domyślnie wyłączone.
      </p>

      {load.state === 'loading' && (
        <p role="status" className="text-sm text-muted">
          Wczytywanie ustawień…
        </p>
      )}
      {load.state === 'error' && (
        <p role="alert" className="rounded-btn bg-danger-soft px-3 py-2 text-sm text-danger">
          Nie udało się wczytać ustawień. Zamknij okno i spróbuj ponownie za chwilę.
        </p>
      )}

      <form ref={formRef} onSubmit={handleSubmit} noValidate className="space-y-4">
        {data && values && (
          <ul className="divide-y divide-border rounded-btn border border-border" aria-label="Grupy ryzyka">
            {REACTION_GROUPS.map((group) => {
              const copy = REACTION_COPY[group];
              const value = values[group];
              const target = reactionTarget(group);
              const loaded = data.groups.find((item) => item.group === group);
              const switchId = `reaction-${group}`;
              const helpId = `reaction-${group}-help`;
              const targetId = `reaction-${group}-target`;
              // „Wybierz ponownie”: kurs albo ścieżka zniknęły (API: needsTarget), dopóki administrator nie wybierze nowego celu.
              const reselect = loaded?.needsTarget === true && (target === 'COURSE' ? !value.courseId : !value.pathId);
              // Reakcje na kliknięcia bez imiennych wyników (decyzja właściciela 2026-12-02): nie da się ich włączyć ani zmienić kursu;
              // włączoną wcześniej można wyłączyć (API i tak jej nie wykonuje).
              const clickLocked = isClickGroup(group) && !data.personalResultsEnabled;
              const lockedNoteId = `reaction-${group}-locked`;
              return (
                <li key={group} className="flex flex-col gap-2 px-3 py-3">
                  <div className="flex items-start gap-3">
                    <input
                      id={switchId}
                      type="checkbox"
                      role="switch"
                      checked={value.enabled}
                      disabled={clickLocked && !value.enabled}
                      aria-describedby={clickLocked ? `${helpId} ${lockedNoteId}` : helpId}
                      onChange={(event) => update(group, { enabled: event.target.checked })}
                      className="mt-1 h-4 w-4 shrink-0 accent-accent"
                    />
                    <div className="min-w-0">
                      <label htmlFor={switchId} className="text-sm font-semibold">
                        {copy.label}
                      </label>
                      <p id={helpId} className="mt-0.5 text-xs text-muted">
                        {copy.action}
                      </p>
                      {clickLocked && (
                        <p id={lockedNoteId} className="mt-1 text-xs font-semibold text-warning-ink">
                          Działa tylko przy włączonych imiennych wynikach symulacji.{' '}
                          <Link href={PERSONAL_RESULTS_SETTINGS_HREF} className={`rounded underline hover:no-underline ${FOCUS_RING}`}>
                            Włącz je w ustawieniach
                          </Link>
                        </p>
                      )}
                      {group === 'OVERDUE_TRAINING' && !data.remindersEnabled && (
                        <p className="mt-1 text-xs font-semibold text-warning-ink">
                          Przypomnienia są wyłączone w całej organizacji - ta reakcja nic nie wyśle.{' '}
                          <Link href="/dashboard/settings?sekcja=powiadomienia" className={`rounded underline hover:no-underline ${FOCUS_RING}`}>
                            Ustawienia przypomnień
                          </Link>
                        </p>
                      )}
                    </div>
                  </div>
                  {target === 'COURSE' && (
                    <div className="flex flex-col gap-1 pl-7 sm:flex-row sm:items-center sm:gap-3">
                      <label htmlFor={targetId} className="text-xs font-semibold text-ink-2 sm:w-16 sm:shrink-0">
                        Kurs
                      </label>
                      <SelectField
                        id={targetId}
                        className="sm:max-w-sm"
                        value={value.courseId ?? ''}
                        disabled={clickLocked}
                        aria-invalid={value.enabled && !value.courseId ? true : undefined}
                        onChange={(event) => update(group, { courseId: event.target.value || null })}
                      >
                        <option value="">Wybierz kurs…</option>
                        {data.courses.map((course) => (
                          <option key={course.id} value={course.id}>
                            {course.title} · {course.durationMinutes} min
                          </option>
                        ))}
                      </SelectField>
                    </div>
                  )}
                  {target === 'PATH' &&
                    (data.paths.length === 0 ? (
                      <p className="pl-7 text-xs text-muted">
                        Organizacja nie ma jeszcze ścieżek.{' '}
                        <Link
                          id={targetId}
                          href="/dashboard/assignments"
                          className={`rounded font-semibold text-accent-ink hover:underline ${FOCUS_RING}`}
                        >
                          Utwórz ścieżkę w Przypisaniach
                        </Link>
                      </p>
                    ) : (
                      <div className="flex flex-col gap-1 pl-7 sm:flex-row sm:items-center sm:gap-3">
                        <label htmlFor={targetId} className="text-xs font-semibold text-ink-2 sm:w-16 sm:shrink-0">
                          Ścieżka
                        </label>
                        <SelectField
                          id={targetId}
                          className="sm:max-w-sm"
                          value={value.pathId ?? ''}
                          aria-invalid={value.enabled && !value.pathId ? true : undefined}
                          onChange={(event) => update(group, { pathId: event.target.value || null })}
                        >
                          <option value="">Wybierz ścieżkę…</option>
                          {data.paths.map((path) => (
                            <option key={path.id} value={path.id} disabled={path.courses === 0}>
                              {path.name}
                              {path.courses === 0 ? ' (bez kursów)' : ''}
                            </option>
                          ))}
                        </SelectField>
                      </div>
                    ))}
                  {reselect && (
                    <p className="pl-7 text-xs font-semibold text-warning-ink">
                      {target === 'COURSE' ? 'Wybrany kurs został usunięty - wybierz ponownie.' : 'Wybrana ścieżka została usunięta - wybierz ponownie.'} Do tego
                      czasu reakcja nic nie robi.
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {error && (
          <p role="alert" className="rounded-btn bg-danger-soft px-3 py-2 text-sm text-danger">
            {error}
          </p>
        )}

        <div className="flex flex-wrap gap-2 sm:justify-end [&>*]:flex-1 sm:[&>*]:flex-none">
          <button type="button" onClick={onClose} className={`h-10 rounded-btn px-4 text-sm font-bold text-accent-ink hover:bg-accent-soft ${FOCUS_RING}`}>
            Anuluj
          </button>
          {data && (
            <button
              type="submit"
              disabled={saving}
              className={`h-10 rounded-btn bg-accent-solid px-4 text-sm font-bold text-white hover:bg-accent-hover disabled:opacity-50 ${FOCUS_RING}`}
            >
              {saving ? 'Zapisywanie…' : 'Zapisz'}
            </button>
          )}
        </div>
      </form>

      <section aria-labelledby="reactions-history-title" className="mt-6 border-t border-border pt-4">
        <h3 id="reactions-history-title" className="text-sm font-bold">
          Historia zmian
        </h3>
        {history === null ? (
          <p className="mt-2 text-xs text-muted">Wczytywanie historii…</p>
        ) : history === 'error' ? (
          <p role="alert" className="mt-2 text-xs text-danger">
            Nie udało się wczytać historii zmian. Zamknij okno i spróbuj ponownie za chwilę.
          </p>
        ) : history.length === 0 ? (
          <p className="mt-2 text-xs text-muted">Nikt jeszcze nie zmieniał reakcji.</p>
        ) : (
          <ul className="mt-2 space-y-1.5">
            {history.slice(0, HISTORY_SHOWN).map((entry) => (
              <li key={entry.id} className="text-xs">
                <span className="text-muted">
                  <time dateTime={entry.createdAt}>{formatDateTime(entry.createdAt, timezone)}</time> · {entry.actorEmail}
                </span>
                <span className="block break-words">{describeChange(entry, data)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </Modal>
  );
}
