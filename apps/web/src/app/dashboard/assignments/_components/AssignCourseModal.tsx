'use client';

import { useState, type FormEvent } from 'react';
import Button from '@/components/ui/Button';
import { SelectField } from '@/components/ui/Fields';
import Modal from '@/components/ui/Modal';
import { isoToZonedInput, zonedInputToIso } from '@/lib/datetime';
import { plural } from '@/lib/plural';
import type { DepartmentOption } from '@/lib/users-types';
import { MAX_DUE_DAYS, endOfDayIso, type AssignCourseResult, type CourseAssignmentOverview } from '@/lib/assignment-types';
import AudiencePicker, { EMPTY_AUDIENCE, audienceError, audiencePayload, type AudienceValue } from './AudiencePicker';

const DAY_MS = 24 * 60 * 60 * 1000;
const NO_COURSE = 'Wybierz kurs.';
const FIELD =
  'h-10 w-full rounded-btn border border-border-strong bg-surface px-3 text-sm font-normal focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40';

/** Podsumowanie wyniku przypisania (komunikat po zamknięciu okna). */
export function assignSummary(result: AssignCourseResult): string {
  const parts = [`Przypisano ${result.created} ${plural(result.created, 'osobie', 'osobom', 'osobom')}`];
  if (result.updated > 0) {
    parts.push(`${result.updated} ${plural(result.updated, 'osoba miała', 'osoby miały', 'osób miało')} już ten kurs (postęp bez zmian)`);
  }
  if (result.skippedCompleted > 0) {
    parts.push(`${result.skippedCompleted} ${plural(result.skippedCompleted, 'osoba ukończyła', 'osoby ukończyły', 'osób ukończyło')} go wcześniej`);
  }
  return `${parts.join('; ')}.`;
}

export default function AssignCourseModal({
  course,
  courses = [],
  departments,
  onClose,
  onAssigned,
}: {
  /** null = kurs wybiera się w oknie („Przypisz kurs” w nagłówku strony, D-352). */
  course: CourseAssignmentOverview | null;
  /** Kursy do wyboru, gdy `course` jest null. */
  courses?: readonly CourseAssignmentOverview[];
  departments: DepartmentOption[];
  onClose: () => void;
  onAssigned: (result: AssignCourseResult, courseId: string) => void;
}) {
  const [courseId, setCourseId] = useState(course?.courseId ?? '');
  const [audience, setAudience] = useState<AudienceValue>(EMPTY_AUDIENCE);
  const [withDueDate, setWithDueDate] = useState(true);
  // Pole daty to dzień w strefie organizacji (lib/datetime.ts); termin = koniec tego dnia.
  const [dueDate, setDueDate] = useState(() => isoToZonedInput(new Date(Date.now() + 14 * DAY_MS)).slice(0, 10));
  const [mandatory, setMandatory] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const today = isoToZonedInput(new Date()).slice(0, 10);
  const maxDay = isoToZonedInput(new Date(Date.now() + MAX_DUE_DAYS * DAY_MS)).slice(0, 10);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!courseId) {
      setError(NO_COURSE);
      return;
    }
    const audienceProblem = audienceError(audience);
    if (audienceProblem) {
      setError(audienceProblem);
      return;
    }
    const dueIso = withDueDate ? endOfDayIso(dueDate, (local) => zonedInputToIso(local)) : null;
    if (withDueDate && (!dueIso || new Date(dueIso).getTime() <= Date.now())) {
      setError('Wybierz termin od dziś wzwyż.');
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch('/api/course-assignments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          courseId,
          ...audiencePayload(audience),
          ...(dueIso ? { dueDate: dueIso } : {}),
          mandatory,
        }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        setError(typeof data?.message === 'string' ? data.message : 'Nie udało się przypisać kursu.');
        return;
      }
      onAssigned(data as AssignCourseResult, courseId);
    } catch {
      setError('Nie udało się połączyć z serwerem. Spróbuj ponownie.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal labelledBy="assign-course-title" onClose={onClose}>
      <h2 id="assign-course-title" className="text-lg font-bold tracking-[-0.01em]">
        Przypisz kurs
      </h2>
      {course && <p className="mt-1 text-sm text-muted">{course.title}</p>}

      <form onSubmit={handleSubmit} noValidate className="mt-4 space-y-4">
        {!course && (
          <SelectField
            aria-label="Kurs do przypisania"
            aria-invalid={error === NO_COURSE || undefined}
            aria-describedby={error === NO_COURSE ? 'assign-course-error' : undefined}
            value={courseId} onChange={(event) => setCourseId(event.target.value)}>
            <option value="">Wybierz kurs…</option>
            {courses.map((item) => (
              <option key={item.courseId} value={item.courseId}>
                {item.title}
              </option>
            ))}
          </SelectField>
        )}
        <AudiencePicker value={audience} onChange={setAudience} departments={departments} name="assign-audience" />

        <div className="space-y-2">
          <label className="flex items-center gap-2 text-sm font-semibold text-ink">
            <input type="checkbox" checked={withDueDate} onChange={(event) => setWithDueDate(event.target.checked)} />
            Termin ukończenia
          </label>
          {withDueDate && (
            <input
              type="date"
              aria-label="Data terminu"
              value={dueDate}
              min={today}
              max={maxDay}
              onChange={(event) => setDueDate(event.target.value)}
              className={FIELD}
            />
          )}
        </div>

        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-0.5" checked={mandatory} onChange={(event) => setMandatory(event.target.checked)} />
          <span>
            <span className="font-semibold text-ink">Obowiązkowy</span>
            <span className="block text-muted">Liczy się do zgodności i zaległości w dashboardzie.</span>
          </span>
        </label>

        <p className="text-xs text-muted">
          Kto już ma ten kurs, zachowuje postęp. Obowiązek i termin mogą się tylko zaostrzyć (wcześniejszy termin wygrywa) - luzujesz je na liście
          osób. Ukończony kurs dostaje najwyżej oznaczenie „obowiązkowy”.
        </p>

        {error && (
          <p id="assign-course-error" role="alert" className="rounded-btn bg-danger-soft px-3 py-2 text-sm text-danger">
            {error}
          </p>
        )}

        <div className="flex flex-wrap gap-2 sm:justify-end [&>*]:flex-1 sm:[&>*]:flex-none">
          <Button variant="ghost" onClick={onClose}>
            Anuluj
          </Button>
          <Button type="submit" disabled={submitting}>
            {submitting ? 'Przypisywanie…' : 'Przypisz'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
