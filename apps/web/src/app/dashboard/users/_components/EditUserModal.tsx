'use client';

import { useState, type FormEvent } from 'react';
import Modal from '@/components/ui/Modal';
import { FOCUS_RING } from '@/components/ui/Button';
import { ASSIGNABLE_ROLES, ROLE_LABELS, type AssignableRole, type DepartmentOption, type UserListItem } from '@/lib/users-types';

export default function EditUserModal({
  user,
  departments,
  onClose,
  onSaved,
}: {
  user: UserListItem;
  departments: DepartmentOption[];
  onClose: () => void;
  onSaved: (user: UserListItem) => void;
}) {
  const [firstName, setFirstName] = useState(user.firstName ?? '');
  const [lastName, setLastName] = useState(user.lastName ?? '');
  const [departmentId, setDepartmentId] = useState(user.department?.id ?? '');
  const [role, setRole] = useState<AssignableRole>(user.role);
  const [isManagement, setIsManagement] = useState(user.isManagement);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    if (!firstName.trim() || !lastName.trim()) {
      setFormError('Imię i nazwisko nie mogą być puste.');
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await fetch(`/api/users/${user.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          // null (jawnie) = usuń przypisanie do działu, zgodnie z
          // UpdateUserDto na backendzie.
          departmentId: departmentId || null,
          role,
          isManagement,
        }),
      });
      const data = await response.json().catch(() => null);

      if (!response.ok) {
        setFormError(data?.message ?? 'Nie udało się zapisać zmian.');
        return;
      }

      onSaved(data as UserListItem);
    } catch {
      setFormError('Nie udało się połączyć z serwerem. Spróbuj ponownie.');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    // Wspólne okno (D-223): pułapka i powrót fokusu, Escape (klik w tło nie zamyka - formularz); poniżej sm arkusz od dołu.
    <Modal labelledBy="edit-user-title" onClose={onClose}>
        <h2 id="edit-user-title" className="mb-4 text-lg font-bold tracking-[-0.01em]">
          Edytuj pracownika
        </h2>
        <p className="mb-4 text-sm text-muted">{user.email}</p>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div>
            <label htmlFor="edit-firstName" className="mb-1 block text-sm font-semibold text-ink">
              Imię
            </label>
            <input
              id="edit-firstName"
              value={firstName}
              onChange={(event) => setFirstName(event.target.value)}
              className="h-10 w-full rounded-btn border border-border-strong bg-surface px-3 text-sm font-medium focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
            />
          </div>

          <div>
            <label htmlFor="edit-lastName" className="mb-1 block text-sm font-semibold text-ink">
              Nazwisko
            </label>
            <input
              id="edit-lastName"
              value={lastName}
              onChange={(event) => setLastName(event.target.value)}
              className="h-10 w-full rounded-btn border border-border-strong bg-surface px-3 text-sm font-medium focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
            />
          </div>

          <div>
            <label htmlFor="edit-department" className="mb-1 block text-sm font-semibold text-ink">
              Dział
            </label>
            <select
              id="edit-department"
              value={departmentId}
              onChange={(event) => setDepartmentId(event.target.value)}
              className="h-10 w-full rounded-btn border border-border-strong bg-surface px-3 text-sm font-medium focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
            >
              <option value="">Bez działu</option>
              {departments.map((department) => (
                <option key={department.id} value={department.id}>
                  {department.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="edit-role" className="mb-1 block text-sm font-semibold text-ink">
              Rola
            </label>
            <select
              id="edit-role"
              value={role}
              onChange={(event) => setRole(event.target.value as AssignableRole)}
              className="h-10 w-full rounded-btn border border-border-strong bg-surface px-3 text-sm font-medium focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
            >
              {ASSIGNABLE_ROLES.map((value) => (
                <option key={value} value={value}>
                  {ROLE_LABELS[value]}
                </option>
              ))}
            </select>
          </div>

          {/* Kierownictwo (D-241): osoba objęta szkoleniem kierownictwa z NIS2 - liczona w grupie ryzyka i w karcie zgodności. */}
          <div className="flex items-start gap-2.5">
            <input
              id="edit-management"
              type="checkbox"
              checked={isManagement}
              onChange={(event) => setIsManagement(event.target.checked)}
              aria-describedby="edit-management-help"
              className={`mt-0.5 h-5 w-5 shrink-0 accent-accent ${FOCUS_RING}`}
            />
            <div>
              <label htmlFor="edit-management" className="block text-sm font-semibold text-ink">
                Kierownictwo (organ zarządzający - szkolenia NIS2)
              </label>
              <p id="edit-management-help" className="text-xs text-muted">
                Zaznacz członków zarządu i osoby kierujące firmą. Dashboard pokaże, czy ukończyli ścieżkę NIS2 dla zarządu (wskazujesz ją w Przypisaniach).
              </p>
            </div>
          </div>

          {formError && (
            <p role="alert" className="rounded-btn bg-danger-soft px-3 py-2 text-sm text-danger">
              {formError}
            </p>
          )}

          <div className="flex flex-wrap gap-2 sm:justify-end [&>*]:flex-1 sm:[&>*]:flex-none">
            <button
              type="button"
              onClick={onClose}
              className="h-10 rounded-btn px-4 text-sm font-bold text-accent-ink hover:bg-accent-soft"
            >
              Anuluj
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="h-10 rounded-btn bg-accent-solid px-4 text-sm font-bold text-white hover:bg-accent-hover disabled:opacity-50"
            >
              {isSubmitting ? 'Zapisywanie…' : 'Zapisz'}
            </button>
          </div>
        </form>
    </Modal>
  );
}
