'use client';

import { useState, type FormEvent } from 'react';
import Button from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';
import { plural } from '@/lib/plural';
import type { DepartmentOption } from '@/lib/users-types';
import type { AssignLearningPathResult, LearningPath } from '@/lib/assignment-types';
import AudiencePicker, { EMPTY_AUDIENCE, audienceError, audiencePayload, type AudienceValue } from './AudiencePicker';

export function pathAssignSummary(result: AssignLearningPathResult): string {
  const parts = [
    `Ścieżka przypisana ${result.people} ${plural(result.people, 'osobie', 'osobom', 'osobom')} (${result.courses} ${plural(result.courses, 'kurs', 'kursy', 'kursów')})`,
    `nowych przypisań: ${result.created}`,
  ];
  if (result.updated > 0) parts.push(`już rozpoczęte lub przypisane: ${result.updated}`);
  if (result.skippedCompleted > 0) parts.push(`ukończone wcześniej: ${result.skippedCompleted}`);
  // Ścieżka z nowym kursem - wcześniejsze certyfikaty tej ścieżki straciły ważność (D-236).
  if (result.invalidatedCertificates > 0) parts.push(`certyfikaty, które straciły ważność: ${result.invalidatedCertificates}`);
  return `${parts.join('; ')}.`;
}

/** Przypisanie ścieżki (D-235): wszystkie kursy naraz, obowiązkowe, każdy z terminem „+N dni” ze ścieżki. */
export default function AssignPathModal({
  path,
  departments,
  onClose,
  onAssigned,
}: {
  path: LearningPath;
  departments: DepartmentOption[];
  onClose: () => void;
  onAssigned: (result: AssignLearningPathResult) => void;
}) {
  const [audience, setAudience] = useState<AudienceValue>(EMPTY_AUDIENCE);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(audienceError(audience));
    if (audienceError(audience)) return;
    setSubmitting(true);
    try {
      const response = await fetch(`/api/learning-paths/${encodeURIComponent(path.id)}/assign`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(audiencePayload(audience)),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        setError(typeof data?.message === 'string' ? data.message : 'Nie udało się przypisać ścieżki.');
        return;
      }
      onAssigned(data as AssignLearningPathResult);
    } catch {
      setError('Nie udało się połączyć z serwerem. Spróbuj ponownie.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal labelledBy="assign-path-title" onClose={onClose}>
      <h2 id="assign-path-title" className="text-lg font-bold tracking-[-0.01em]">
        Przypisz ścieżkę
      </h2>
      <p className="mb-4 mt-1 text-sm text-muted">{path.name}</p>
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <AudiencePicker value={audience} onChange={setAudience} departments={departments} name="assign-path-audience" />
        <div className="rounded-btn bg-paper px-3 py-2 text-sm">
          <p className="font-semibold">Każda osoba dostanie od razu wszystkie kursy jako obowiązkowe:</p>
          <ul className="mt-1 space-y-0.5 text-muted">
            {path.courses.map((course) => (
              <li key={course.courseId}>
                {course.title} - termin za {course.dueInDays} {plural(course.dueInDays, 'dzień', 'dni', 'dni')}
              </li>
            ))}
          </ul>
          <p className="mt-1 text-xs text-muted">Kto już ma kurs, zachowuje postęp; wcześniejszy termin zostaje.</p>
        </div>
        {error && (
          <p role="alert" className="rounded-btn bg-danger-soft px-3 py-2 text-sm text-danger">
            {error}
          </p>
        )}
        <div className="flex flex-wrap gap-2 sm:justify-end [&>*]:flex-1 sm:[&>*]:flex-none">
          <Button variant="ghost" onClick={onClose}>
            Anuluj
          </Button>
          <Button type="submit" disabled={submitting}>
            {submitting ? 'Przypisywanie…' : 'Przypisz ścieżkę'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
