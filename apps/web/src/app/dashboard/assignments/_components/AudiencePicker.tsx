'use client';

import { useEffect, useState } from 'react';
import { SearchInput } from '@/components/ui/Fields';
import type { DepartmentOption, UserListItem, UsersListResponse } from '@/lib/users-types';
import type { AssignmentAudience } from '@/lib/assignment-types';

export interface AudienceValue {
  audience: AssignmentAudience;
  departmentIds: string[];
  selectedUsers: UserListItem[];
}

export const EMPTY_AUDIENCE: AudienceValue = { audience: 'ALL', departmentIds: [], selectedUsers: [] };

const displayName = (user: { firstName: string | null; lastName: string | null; email: string }) =>
  [user.firstName, user.lastName].filter(Boolean).join(' ') || user.email;

/** Komunikat, gdy wybór jest niepełny (albo null). */
export function audienceError(value: AudienceValue): string | null {
  if (value.audience === 'DEPARTMENTS' && value.departmentIds.length === 0) return 'Zaznacz co najmniej jeden dział.';
  if (value.audience === 'USERS' && value.selectedUsers.length === 0) return 'Dodaj co najmniej jedną osobę.';
  return null;
}

/** Pola odbiorców w ciele żądania (API odrzuca nadmiarowe listy). */
export function audiencePayload(value: AudienceValue) {
  return {
    audience: value.audience,
    ...(value.audience === 'DEPARTMENTS' ? { departmentIds: value.departmentIds } : {}),
    ...(value.audience === 'USERS' ? { userIds: value.selectedUsers.map((user) => user.id) } : {}),
  };
}

/** Wybór odbiorców przypisania (D-232, D-235): cała organizacja, działy albo wskazane osoby (wyszukiwarka). */
export default function AudiencePicker({
  value,
  onChange,
  departments,
  name,
}: {
  value: AudienceValue;
  onChange: (value: AudienceValue) => void;
  departments: DepartmentOption[];
  /** Nazwa grupy radio (unikalna w oknie). */
  name: string;
}) {
  const [search, setSearch] = useState('');
  const [found, setFound] = useState<UserListItem[]>([]);
  const [searched, setSearched] = useState(false);

  useEffect(() => {
    if (value.audience !== 'USERS' || search.trim().length < 2) {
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
  }, [value.audience, search]);

  return (
    <>
      <fieldset className="space-y-2">
        <legend className="mb-1 text-sm font-semibold text-ink">Komu</legend>
        {(
          [
            ['ALL', 'Wszystkim w organizacji'],
            ['DEPARTMENTS', 'Wybranym działom'],
            ['USERS', 'Wskazanym osobom'],
          ] as [AssignmentAudience, string][]
        ).map(([audience, label]) => (
          <label key={audience} className="flex items-center gap-2 text-sm">
            <input type="radio" name={name} checked={value.audience === audience} onChange={() => onChange({ ...value, audience })} />
            {label}
          </label>
        ))}
      </fieldset>

      {value.audience === 'DEPARTMENTS' && (
        <fieldset className="grid gap-2 sm:grid-cols-2">
          <legend className="sr-only">Działy</legend>
          {departments.length === 0 && <p className="text-sm text-muted">Brak działów w organizacji.</p>}
          {departments.map((department) => (
            <label key={department.id} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={value.departmentIds.includes(department.id)}
                onChange={(event) =>
                  onChange({
                    ...value,
                    departmentIds: event.target.checked ? [...value.departmentIds, department.id] : value.departmentIds.filter((id) => id !== department.id),
                  })
                }
              />
              {department.name}
            </label>
          ))}
        </fieldset>
      )}

      {value.audience === 'USERS' && (
        <div className="space-y-2">
          <SearchInput value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Szukaj pracownika (min. 2 znaki)" aria-label="Szukaj pracownika" />
          <p className="text-xs text-muted" aria-live="polite">
            {searched && (found.length === 0 ? 'Brak wyników.' : `Wyniki: ${found.length}`)}
          </p>
          <ul className="space-y-1 text-sm">
            {found
              .filter((user) => !value.selectedUsers.some((selected) => selected.id === user.id))
              .map((user) => (
                <li key={user.id}>
                  <button type="button" className="text-accent-ink hover:underline" onClick={() => onChange({ ...value, selectedUsers: [...value.selectedUsers, user] })}>
                    Dodaj: {displayName(user)}
                  </button>
                </li>
              ))}
          </ul>
          {value.selectedUsers.length > 0 && (
            <ul className="flex flex-wrap gap-2 text-sm" aria-label="Wybrane osoby">
              {value.selectedUsers.map((user) => (
                <li key={user.id} className="rounded-full bg-accent-soft px-3 py-1 text-accent-ink">
                  {displayName(user)}{' '}
                  <button
                    type="button"
                    aria-label={`Usuń ${displayName(user)}`}
                    onClick={() => onChange({ ...value, selectedUsers: value.selectedUsers.filter((item) => item.id !== user.id) })}
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </>
  );
}
