'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Button from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';
import { SearchInput } from '@/components/ui/Fields';
import { isoToZonedInput, zonedInputToIso } from '@/lib/datetime';
import { plural } from '@/lib/plural';
import type { DepartmentOption, UserListItem, UsersListResponse } from '@/lib/users-types';
import { MAX_DUE_DAYS, endOfDayIso, type AssignCourseResult, type AssignmentAudience, type CourseAssignmentOverview } from '@/lib/assignment-types';

const DAY_MS = 24 * 60 * 60 * 1000;
const FIELD =
  'h-10 w-full rounded-btn border border-border bg-surface px-3 text-sm font-medium focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40';

const displayName = (user: { firstName: string | null; lastName: string | null; email: string }) =>
  [user.firstName, user.lastName].filter(Boolean).join(' ') || user.email;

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
  departments,
  onClose,
  onAssigned,
}: {
  course: CourseAssignmentOverview;
  departments: DepartmentOption[];
  onClose: () => void;
  onAssigned: (result: AssignCourseResult) => void;
}) {
  const [audience, setAudience] = useState<AssignmentAudience>('ALL');
  const [departmentIds, setDepartmentIds] = useState<string[]>([]);
  const [selectedUsers, setSelectedUsers] = useState<UserListItem[]>([]);
  const [search, setSearch] = useState('');
  const [found, setFound] = useState<UserListItem[]>([]);
  const [withDueDate, setWithDueDate] = useState(true);
  // Pole daty to dzień w strefie organizacji (lib/datetime.ts); termin = koniec tego dnia.
  const [dueDate, setDueDate] = useState(() => isoToZonedInput(new Date(Date.now() + 14 * DAY_MS)).slice(0, 10));
  const [mandatory, setMandatory] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [searched, setSearched] = useState(false);
  const today = isoToZonedInput(new Date()).slice(0, 10);
  const maxDay = isoToZonedInput(new Date(Date.now() + MAX_DUE_DAYS * DAY_MS)).slice(0, 10);

  useEffect(() => {
    if (audience !== 'USERS' || search.trim().length < 2) {
      setFound([]);
      setSearched(false);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/users?search=${encodeURIComponent(search.trim())}&pageSize=20`);
        const data: UsersListResponse | null = await response.json().catch(() => null);
        if (!cancelled && response.ok && data) {
          // Operator platformy nie przechodzi szkoleń - API i tak odrzuciłoby taką listę.
          setFound(data.items.filter((user) => (user.role as string) !== 'SUPER_ADMIN'));
          setSearched(true);
        }
      } catch {
        // wyszukiwanie jest wygodą - błąd sieci nie blokuje formularza
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [audience, search]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (audience === 'DEPARTMENTS' && departmentIds.length === 0) {
      setError('Zaznacz co najmniej jeden dział.');
      return;
    }
    if (audience === 'USERS' && selectedUsers.length === 0) {
      setError('Dodaj co najmniej jedną osobę.');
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
          courseId: course.courseId,
          audience,
          ...(audience === 'DEPARTMENTS' ? { departmentIds } : {}),
          ...(audience === 'USERS' ? { userIds: selectedUsers.map((user) => user.id) } : {}),
          ...(dueIso ? { dueDate: dueIso } : {}),
          mandatory,
        }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        setError(typeof data?.message === 'string' ? data.message : 'Nie udało się przypisać kursu.');
        return;
      }
      onAssigned(data as AssignCourseResult);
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
      <p className="mb-4 mt-1 text-sm text-muted">{course.title}</p>

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <fieldset className="space-y-2">
          <legend className="mb-1 text-sm font-semibold text-ink">Komu</legend>
          {(
            [
              ['ALL', 'Wszystkim w organizacji'],
              ['DEPARTMENTS', 'Wybranym działom'],
              ['USERS', 'Wskazanym osobom'],
            ] as [AssignmentAudience, string][]
          ).map(([value, label]) => (
            <label key={value} className="flex items-center gap-2 text-sm">
              <input type="radio" name="assign-audience" checked={audience === value} onChange={() => setAudience(value)} />
              {label}
            </label>
          ))}
        </fieldset>

        {audience === 'DEPARTMENTS' && (
          <fieldset className="grid gap-2 sm:grid-cols-2">
            <legend className="sr-only">Działy</legend>
            {departments.length === 0 && <p className="text-sm text-muted">Brak działów w organizacji.</p>}
            {departments.map((department) => (
              <label key={department.id} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={departmentIds.includes(department.id)}
                  onChange={(event) =>
                    setDepartmentIds((ids) => (event.target.checked ? [...ids, department.id] : ids.filter((id) => id !== department.id)))
                  }
                />
                {department.name}
              </label>
            ))}
          </fieldset>
        )}

        {audience === 'USERS' && (
          <div className="space-y-2">
            <SearchInput value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Szukaj pracownika (min. 2 znaki)" aria-label="Szukaj pracownika" />
            <p className="text-xs text-muted" aria-live="polite">
              {searched && (found.length === 0 ? 'Brak wyników.' : `Wyniki: ${found.length}`)}
            </p>
            <ul className="space-y-1 text-sm">
              {found
                .filter((user) => !selectedUsers.some((selected) => selected.id === user.id))
                .map((user) => (
                  <li key={user.id}>
                    <button type="button" className="text-accent-ink hover:underline" onClick={() => setSelectedUsers((users) => [...users, user])}>
                      Dodaj: {displayName(user)}
                    </button>
                  </li>
                ))}
            </ul>
            {selectedUsers.length > 0 && (
              <ul className="flex flex-wrap gap-2 text-sm" aria-label="Wybrane osoby">
                {selectedUsers.map((user) => (
                  <li key={user.id} className="rounded-full bg-accent-soft px-3 py-1 text-accent-ink">
                    {displayName(user)}{' '}
                    <button type="button" aria-label={`Usuń ${displayName(user)}`} onClick={() => setSelectedUsers((users) => users.filter((item) => item.id !== user.id))}>
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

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
          <p role="alert" className="rounded-btn bg-danger-soft px-3 py-2 text-sm text-danger">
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
