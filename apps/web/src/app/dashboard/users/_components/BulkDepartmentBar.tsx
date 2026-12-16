'use client';

import { useState } from 'react';
import Button from '@/components/ui/Button';
import { SelectField } from '@/components/ui/Fields';
import { plural } from '@/lib/plural';
import type { DepartmentOption } from '@/lib/users-types';

// Pasek pod wyszukiwarką, gdy na liście są zaznaczone osoby (D-351): jedna zbiorcza akcja - zmiana działu.

/** Wartość opcji „Bez działu” - pusty tekst to „nie wybrano”. */
const NONE = 'brak';

export default function BulkDepartmentBar({
  count,
  departments,
  busy,
  onApply,
  onClear,
}: {
  count: number;
  departments: readonly DepartmentOption[];
  busy: boolean;
  /** null = usunięcie przypisania do działu. */
  onApply: (departmentId: string | null) => void;
  onClear: () => void;
}) {
  const [target, setTarget] = useState('');
  return (
    <div role="group" aria-label="Zaznaczone osoby" className="flex flex-wrap items-center gap-2.5 border-b border-border bg-raised px-4 py-3 sm:px-5">
      <p role="status" className="mr-auto text-sm font-semibold tabular-nums">
        Zaznaczono: {count} {plural(count, 'osoba', 'osoby', 'osób')}
      </p>
      <SelectField aria-label="Nowy dział zaznaczonych osób" value={target} onChange={(event) => setTarget(event.target.value)} className="sm:w-auto">
        <option value="">Wybierz dział…</option>
        {departments.map((department) => (
          <option key={department.id} value={department.id}>
            {department.name}
          </option>
        ))}
        <option value={NONE}>Bez działu</option>
      </SelectField>
      <Button variant="secondary" disabled={busy || target === ''} onClick={() => onApply(target === NONE ? null : target)}>
        {busy ? 'Zapisywanie…' : 'Zmień dział'}
      </Button>
      <Button variant="ghost" disabled={busy} onClick={onClear}>
        Odznacz
      </Button>
    </div>
  );
}
