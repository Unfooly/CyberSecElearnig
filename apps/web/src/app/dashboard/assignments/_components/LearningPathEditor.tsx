'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2 } from '@/components/icons';
import Button, { buttonClasses, FOCUS_RING } from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';
import { plural } from '@/lib/plural';
import type { CourseAssignmentOverview, LearningPath } from '@/lib/assignment-types';

const FIELD =
  'h-10 w-full rounded-btn border border-border-strong bg-surface px-3 text-sm font-normal focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40';
const MAX_COURSES = 20;

interface Row {
  // Stabilny klucz wiersza (nie indeks): po przesunięciu React przenosi wiersz razem z fokusem.
  key: number;
  courseId: string;
  dueInDays: number;
}

/** Tworzenie i edycja ścieżki szkoleń (D-235): nazwa, opis, kursy w kolejności z terminem „+N dni od przypisania”. */
export default function LearningPathEditor({
  path,
  courses,
  initialCourseIds = [],
  onClose,
  onSaved,
}: {
  /** Nowa ścieżka z kursów wybranych na liście (D-352): w kolejności listy, terminy co 7 dni. */
  initialCourseIds?: readonly string[];
  path: LearningPath | null;
  courses: CourseAssignmentOverview[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const nextKey = useRef(0);
  const newRow = (courseId: string, dueInDays: number): Row => ({ key: nextKey.current++, courseId, dueInDays });
  const [name, setName] = useState(path?.name ?? '');
  const [description, setDescription] = useState(path?.description ?? '');
  const [isBoardPath, setIsBoardPath] = useState(path?.isBoardPath ?? false);
  const [rows, setRows] = useState<Row[]>(() =>
    path
      ? path.courses.map((course) => newRow(course.courseId, course.dueInDays))
      : (initialCourseIds.length > 0 ? initialCourseIds.slice(0, MAX_COURSES) : [courses[0]?.courseId ?? '']).map((courseId, index) =>
          newRow(courseId, 7 * (index + 1)),
        ),
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // Po przesunięciu fokus wraca na przycisk przesuniętego wiersza (ten sam kierunek, a gdy już nieaktywny - przeciwny).
  const [pendingFocus, setPendingFocus] = useState<{ key: number; direction: 'up' | 'down' } | null>(null);
  const moveButtons = useRef(new Map<string, HTMLButtonElement | null>());
  const titleOf = (courseId: string) => courses.find((course) => course.courseId === courseId)?.title ?? 'Kurs';

  useEffect(() => {
    if (!pendingFocus) return;
    const index = rows.findIndex((row) => row.key === pendingFocus.key);
    const canSame = pendingFocus.direction === 'up' ? index > 0 : index < rows.length - 1;
    const direction = canSame ? pendingFocus.direction : pendingFocus.direction === 'up' ? 'down' : 'up';
    moveButtons.current.get(`${pendingFocus.key}-${direction}`)?.focus();
    setPendingFocus(null);
  }, [pendingFocus, rows]);

  const update = (key: number, patch: Partial<Row>) => setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  const move = (index: number, delta: number) => {
    const key = rows[index].key;
    setRows((current) => {
      const next = [...current];
      const [row] = next.splice(index, 1);
      next.splice(index + delta, 0, row);
      return next;
    });
    setPendingFocus({ key, direction: delta < 0 ? 'up' : 'down' });
  };
  const addRow = () => {
    const unused = courses.find((course) => !rows.some((row) => row.courseId === course.courseId));
    const lastDays = rows[rows.length - 1]?.dueInDays ?? 0;
    setRows((current) => [...current, newRow(unused?.courseId ?? '', Math.min(365, lastDays + 7))]);
  };

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (name.trim().length < 2) {
      setError('Podaj nazwę ścieżki (co najmniej 2 znaki).');
      return;
    }
    if (rows.length === 0 || rows.some((row) => !row.courseId)) {
      setError('Wybierz kurs w każdym wierszu.');
      return;
    }
    if (new Set(rows.map((row) => row.courseId)).size !== rows.length) {
      setError('Kurs może być w ścieżce tylko raz.');
      return;
    }
    if (rows.some((row) => !Number.isInteger(row.dueInDays) || row.dueInDays < 1 || row.dueInDays > 365)) {
      setError('Termin to od 1 do 365 dni.');
      return;
    }
    setSaving(true);
    try {
      const response = await fetch(path ? `/api/learning-paths/${encodeURIComponent(path.id)}` : '/api/learning-paths', {
        method: path ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          ...(description.trim() ? { description: description.trim() } : {}),
          courses: rows.map((row) => ({ courseId: row.courseId, dueInDays: row.dueInDays })),
          // Tylko przy zmianie (nowa ścieżka - tylko true): zwykła edycja nie nadpisze oznaczenia, które w międzyczasie przeszło na inną
          // ścieżkę (np. w drugiej karcie), i nie bierze blokady ścieżki zarządu.
          ...(isBoardPath !== (path?.isBoardPath ?? false) ? { isBoardPath } : {}),
        }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        // Komunikaty serwisu są po polsku; techniczne komunikaty walidacji (tablica) zastępujemy ogólnym.
        setError(typeof data?.message === 'string' ? data.message : 'Nie udało się zapisać ścieżki - sprawdź kursy i terminy.');
        return;
      }
      onSaved();
    } catch {
      setError('Nie udało się połączyć z serwerem. Spróbuj ponownie.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal labelledBy="path-editor-title" onClose={onClose}>
      <h2 id="path-editor-title" className="mb-4 text-lg font-bold tracking-[-0.01em]">
        {path ? 'Edytuj ścieżkę' : 'Nowa ścieżka szkoleń'}
      </h2>
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div>
          <label htmlFor="path-name" className="mb-1 block text-sm font-medium text-ink-2">
            Nazwa
          </label>
          <input id="path-name" value={name} maxLength={120} onChange={(event) => setName(event.target.value)} className={FIELD} placeholder="np. Onboarding" />
        </div>
        <div>
          <label htmlFor="path-description" className="mb-1 block text-sm font-medium text-ink-2">
            Opis (opcjonalnie)
          </label>
          <input id="path-description" value={description} maxLength={500} onChange={(event) => setDescription(event.target.value)} className={FIELD} />
        </div>

        {/* Ścieżka NIS2 dla zarządu (D-241): najwyżej jedna - zaznaczenie tutaj zdejmuje oznaczenie z poprzedniej (serwer, jedna transakcja). */}
        <div className="flex items-start gap-2.5">
          <input
            id="path-board"
            type="checkbox"
            checked={isBoardPath}
            onChange={(event) => setIsBoardPath(event.target.checked)}
            aria-describedby="path-board-help"
            className={`mt-0.5 h-5 w-5 shrink-0 accent-accent ${FOCUS_RING}`}
          />
          <div>
            <label htmlFor="path-board" className="block text-sm font-medium text-ink-2">
              Ścieżka NIS2 dla zarządu (jedna w organizacji)
            </label>
            <p id="path-board-help" className="text-xs text-muted">
              Dashboard pokaże, ile osób z kierownictwa ją ukończyło. Jeśli inna ścieżka była już tak oznaczona, oznaczenie przejdzie na tę.
            </p>
          </div>
        </div>

        <fieldset className="space-y-2">
          <legend className="mb-1 text-sm font-semibold text-ink">Kursy i terminy (dni od przypisania)</legend>
          <ol className="space-y-2">
            {rows.map((row, index) => (
              <li key={row.key} className="flex flex-wrap items-center gap-2">
                <span className="w-5 text-sm font-bold text-muted">{index + 1}.</span>
                <select
                  aria-label={`Kurs ${index + 1}`}
                  value={row.courseId}
                  onChange={(event) => update(row.key, { courseId: event.target.value })}
                  className={`${FIELD} min-w-0 flex-1 basis-48`}
                >
                  {courses.map((course) => (
                    <option key={course.courseId} value={course.courseId}>
                      {course.title}
                    </option>
                  ))}
                </select>
                <span className="flex items-center gap-1 text-sm">
                  <span aria-hidden="true">+</span>
                  <input
                    aria-label={`Termin kursu ${index + 1} w dniach`}
                    type="number"
                    min={1}
                    max={365}
                    value={row.dueInDays}
                    onChange={(event) => update(row.key, { dueInDays: Number(event.target.value) })}
                    className="h-10 w-20 rounded-btn border border-border-strong bg-surface px-2 text-sm"
                  />
                  <span aria-hidden="true">{plural(row.dueInDays, 'dzień', 'dni', 'dni')}</span>
                </span>
                <span className="flex gap-1">
                  {/* Zwykłe <button> (Button nie przekazuje ref) - potrzebny do przeniesienia fokusu po przesunięciu. */}
                  <button
                    type="button"
                    ref={(element) => {
                      moveButtons.current.set(`${row.key}-up`, element);
                    }}
                    className={buttonClasses('ghost', 'sm')}
                    aria-label={`Przesuń w górę: ${titleOf(row.courseId)}`}
                    disabled={index === 0}
                    onClick={() => move(index, -1)}
                  >
                    <ArrowUp aria-hidden="true" size={16} />
                  </button>
                  <button
                    type="button"
                    ref={(element) => {
                      moveButtons.current.set(`${row.key}-down`, element);
                    }}
                    className={buttonClasses('ghost', 'sm')}
                    aria-label={`Przesuń w dół: ${titleOf(row.courseId)}`}
                    disabled={index === rows.length - 1}
                    onClick={() => move(index, 1)}
                  >
                    <ArrowDown aria-hidden="true" size={16} />
                  </button>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Usuń ze ścieżki: ${titleOf(row.courseId)}`}
                    disabled={rows.length === 1}
                    onClick={() => setRows((current) => current.filter((item) => item.key !== row.key))}
                  >
                    <Trash2 aria-hidden="true" size={16} />
                  </Button>
                </span>
              </li>
            ))}
          </ol>
          {rows.length < Math.min(MAX_COURSES, courses.length) && (
            <Button size="sm" variant="secondary" icon={<Plus aria-hidden="true" size={16} />} onClick={addRow}>
              Dodaj kurs
            </Button>
          )}
        </fieldset>

        {error && (
          <p role="alert" className="rounded-btn bg-danger-soft px-3 py-2 text-sm text-danger">
            {error}
          </p>
        )}

        <div className="flex flex-wrap gap-2 sm:justify-end [&>*]:flex-1 sm:[&>*]:flex-none">
          <Button variant="ghost" onClick={onClose}>
            Anuluj
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? 'Zapisywanie…' : 'Zapisz ścieżkę'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
