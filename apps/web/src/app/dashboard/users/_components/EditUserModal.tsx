'use client';

import { useState, type FormEvent } from 'react';
import { FIELD_CLASS, FieldLabel, FieldRow, ManagementBox, UserFormFooter, UserFormModal } from './UserFormModal';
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
    <UserFormModal titleId="edit-user-title" title="Edytuj pracownika" subtitle={user.email} onClose={onClose}>
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <FieldRow>
          <div>
            <FieldLabel htmlFor="edit-firstName">Imię</FieldLabel>
            <input id="edit-firstName" value={firstName} onChange={(event) => setFirstName(event.target.value)} className={FIELD_CLASS} />
          </div>
          <div>
            <FieldLabel htmlFor="edit-lastName">Nazwisko</FieldLabel>
            <input id="edit-lastName" value={lastName} onChange={(event) => setLastName(event.target.value)} className={FIELD_CLASS} />
          </div>
        </FieldRow>

        <FieldRow>
          <div>
            <FieldLabel htmlFor="edit-department">Dział</FieldLabel>
            <select id="edit-department" value={departmentId} onChange={(event) => setDepartmentId(event.target.value)} className={FIELD_CLASS}>
              <option value="">Bez działu</option>
              {departments.map((department) => (
                <option key={department.id} value={department.id}>
                  {department.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <FieldLabel htmlFor="edit-role">Rola</FieldLabel>
            <select id="edit-role" value={role} onChange={(event) => setRole(event.target.value as AssignableRole)} className={FIELD_CLASS}>
              {ASSIGNABLE_ROLES.map((value) => (
                <option key={value} value={value}>
                  {ROLE_LABELS[value]}
                </option>
              ))}
            </select>
          </div>
        </FieldRow>

        <ManagementBox id="edit-management" checked={isManagement} onChange={setIsManagement} />

        {formError && (
          <p role="alert" className="rounded-btn bg-danger-soft px-3 py-2 text-sm text-danger">
            {formError}
          </p>
        )}

        <UserFormFooter onCancel={onClose} isSubmitting={isSubmitting} submitLabel="Zapisz" submittingLabel="Zapisywanie…" />
      </form>
    </UserFormModal>
  );
}
