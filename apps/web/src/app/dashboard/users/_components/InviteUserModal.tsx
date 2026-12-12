'use client';

import { useState, type FormEvent } from 'react';
import { Role } from '@cyberszkolo/shared';
import { FIELD_CLASS, FieldLabel, FieldRow, ManagementBox, UserFormFooter, UserFormModal } from './UserFormModal';
import { ASSIGNABLE_ROLES, ROLE_LABELS, type AssignableRole, type DepartmentOption, type InviteUserResult } from '@/lib/users-types';
import { EMAIL_REGEX } from '@/lib/email';
import { NAME_PATTERN, NAME_PATTERN_MESSAGE } from '@/lib/name-pattern';


interface FieldErrors {
  email?: string;
  firstName?: string;
  lastName?: string;
}

export default function InviteUserModal({
  departments,
  onClose,
  onCreated,
}: {
  departments: DepartmentOption[];
  onClose: () => void;
  onCreated: (user: InviteUserResult) => void;
}) {
  const [email, setEmail] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [role, setRole] = useState<AssignableRole>(Role.EMPLOYEE);
  const [isManagement, setIsManagement] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [settingsPath, setSettingsPath] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  function validate(): boolean {
    const errors: FieldErrors = {};
    if (!email.trim()) {
      errors.email = 'Podaj adres e-mail.';
    } else if (!EMAIL_REGEX.test(email.trim())) {
      errors.email = 'Podaj poprawny adres e-mail.';
    }
    if (!firstName.trim()) {
      errors.firstName = 'Podaj imię.';
    } else if (!NAME_PATTERN.test(firstName.trim())) {
      errors.firstName = NAME_PATTERN_MESSAGE;
    }
    if (!lastName.trim()) {
      errors.lastName = 'Podaj nazwisko.';
    } else if (!NAME_PATTERN.test(lastName.trim())) {
      errors.lastName = NAME_PATTERN_MESSAGE;
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setSettingsPath(null);

    if (!validate()) {
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await fetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email.trim(),
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          departmentId: departmentId || undefined,
          role,
          // Kierownictwo już przy zaproszeniu (D-314) - API zapisuje oznaczenie w dzienniku zmian jak przy edycji.
          isManagement,
        }),
      });
      const data = await response.json().catch(() => null);

      if (!response.ok) {
        setFormError(data?.message ?? 'Nie udało się zaprosić pracownika.');
        // Limit licencji (409 SEAT_LIMIT): komunikat mówi, ile miejsc zostało; odsyłacz do ustawień (zmiana planu) tylko dla
        // ścieżki wewnątrz panelu - nie ufamy dowolnemu adresowi z odpowiedzi.
        const path = data?.code === 'SEAT_LIMIT' && typeof data?.settingsPath === 'string' && /^\/dashboard\/[a-z-]*$/.test(data.settingsPath) ? data.settingsPath : null;
        setSettingsPath(path);
        return;
      }

      onCreated(data as InviteUserResult);
    } catch {
      setFormError('Nie udało się połączyć z serwerem. Spróbuj ponownie.');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <UserFormModal
      titleId="invite-user-title"
      title="Zaproś pracownika"
      subtitle="Na podany adres e-mail wyślemy link aktywacyjny do konta w unfooly."
      onClose={onClose}
    >
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <FieldRow>
            <div>
              <FieldLabel htmlFor="invite-firstName">Imię</FieldLabel>
              <input
                id="invite-firstName"
                value={firstName}
                onChange={(event) => setFirstName(event.target.value)}
                className={FIELD_CLASS}
                aria-invalid={Boolean(fieldErrors.firstName)}
              />
              {fieldErrors.firstName && <p className="mt-1 text-sm text-danger">{fieldErrors.firstName}</p>}
            </div>
            <div>
              <FieldLabel htmlFor="invite-lastName">Nazwisko</FieldLabel>
              <input
                id="invite-lastName"
                value={lastName}
                onChange={(event) => setLastName(event.target.value)}
                className={FIELD_CLASS}
                aria-invalid={Boolean(fieldErrors.lastName)}
              />
              {fieldErrors.lastName && <p className="mt-1 text-sm text-danger">{fieldErrors.lastName}</p>}
            </div>
          </FieldRow>

          <div>
            <FieldLabel htmlFor="invite-email">Adres e-mail</FieldLabel>
            <input
              id="invite-email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className={FIELD_CLASS}
              aria-invalid={Boolean(fieldErrors.email)}
            />
            {fieldErrors.email && <p className="mt-1 text-sm text-danger">{fieldErrors.email}</p>}
          </div>

          <FieldRow>
            <div>
              <FieldLabel htmlFor="invite-department">Dział</FieldLabel>
              <select id="invite-department" value={departmentId} onChange={(event) => setDepartmentId(event.target.value)} className={FIELD_CLASS}>
                <option value="">Bez działu</option>
                {departments.map((department) => (
                  <option key={department.id} value={department.id}>
                    {department.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <FieldLabel htmlFor="invite-role">Rola</FieldLabel>
              <select id="invite-role" value={role} onChange={(event) => setRole(event.target.value as AssignableRole)} className={FIELD_CLASS}>
                {ASSIGNABLE_ROLES.map((value) => (
                  <option key={value} value={value}>
                    {ROLE_LABELS[value]}
                  </option>
                ))}
              </select>
            </div>
          </FieldRow>

          <ManagementBox id="invite-management" checked={isManagement} onChange={setIsManagement} />

          {formError && (
            <p role="alert" className="rounded-btn bg-danger-soft px-3 py-2 text-sm text-danger">
              {formError}
              {settingsPath && (
                <>
                  {' '}
                  <a href={settingsPath} className="font-bold underline">
                    Przejdź do ustawień
                  </a>
                </>
              )}
            </p>
          )}

          <UserFormFooter onCancel={onClose} isSubmitting={isSubmitting} submitLabel="Wyślij zaproszenie" submittingLabel="Wysyłanie…" />
        </form>
    </UserFormModal>
  );
}
