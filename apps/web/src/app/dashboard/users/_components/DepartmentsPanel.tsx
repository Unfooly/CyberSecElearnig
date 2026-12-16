'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Building2, Plus } from '@/components/icons';
import Button from '@/components/ui/Button';
import EmptyState from '@/components/ui/EmptyState';
import { RowList, RowListSkeleton, RowMenu, type RowColumn } from '@/components/ui/RowList';
import { TableFooter, TableToolbar } from '@/components/ui/Table';
import { plural } from '@/lib/plural';
import type { DepartmentListItem } from '@/lib/users-types';
import { FIELD_CLASS, FieldLabel, UserFormFooter, UserFormModal } from './UserFormModal';

// Zakładka „Działy” na stronie Zespół (D-351): lista z liczbą osób, dodanie, zmiana nazwy i usunięcie pustego działu. Każdy zapis zwraca
// pełną listę działów - rodzic podmienia swoją (karta „Działy”, filtr i okna korzystają z tej samej).

const COLUMNS: readonly RowColumn<DepartmentListItem>[] = [
  {
    key: 'name',
    header: 'Dział',
    cell: (department) => (
      <span className="block truncate font-semibold" title={department.name}>
        {department.name}
      </span>
    ),
  },
  {
    key: 'people',
    header: 'Osoby',
    className: 'w-[110px] sm:w-[40%]',
    cell: (department) => (
      <span className="tabular-nums">{department.people === undefined ? '–' : `${department.people} ${plural(department.people, 'osoba', 'osoby', 'osób')}`}</span>
    ),
  },
];

function NameModal({ department, onClose, onSaved }: { department: DepartmentListItem | null; onClose: () => void; onSaved: (departments: DepartmentListItem[]) => void }) {
  const [name, setName] = useState(department?.name ?? '');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim()) {
      setError('Podaj nazwę działu.');
      return;
    }
    setError(null);
    setIsSubmitting(true);
    try {
      const response = await fetch(department ? `/api/users/departments/${department.id}` : '/api/users/departments', {
        method: department ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim() }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !Array.isArray(data)) {
        // Walidacja API zwraca listę komunikatów, pozostałe błędy - jeden tekst.
        const message = Array.isArray(data?.message) ? data.message[0] : data?.message;
        setError(message ?? 'Nie udało się zapisać działu.');
        return;
      }
      onSaved(data as DepartmentListItem[]);
    } catch {
      setError('Nie udało się połączyć z serwerem. Spróbuj ponownie.');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <UserFormModal
      titleId="department-title"
      title={department ? 'Zmień nazwę działu' : 'Nowy dział'}
      subtitle={department ? department.name : 'Osoby przypiszesz na liście pracowników albo w oknie edycji.'}
      onClose={onClose}
    >
      <form onSubmit={submit} noValidate>
        <FieldLabel htmlFor="department-name">Nazwa działu</FieldLabel>
        <input
          id="department-name"
          value={name}
          maxLength={100}
          autoComplete="off"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? 'department-error' : undefined}
          onChange={(event) => setName(event.target.value)}
          className={FIELD_CLASS}
        />
        {error && (
          <p id="department-error" role="alert" className="mt-3 rounded-btn bg-danger-soft px-3 py-2 text-sm text-danger-ink">
            {error}
          </p>
        )}
        <UserFormFooter onCancel={onClose} isSubmitting={isSubmitting} submitLabel={department ? 'Zapisz' : 'Dodaj dział'} submittingLabel="Zapisywanie…" />
      </form>
    </UserFormModal>
  );
}

function DeleteConfirm({ name, disabled, onConfirm, onCancel }: { name: string; disabled: boolean; onConfirm: () => void; onCancel: () => void }) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => cancelRef.current?.focus(), []);
  return (
    <div
      role="group"
      aria-label="Potwierdzenie usunięcia"
      onKeyDown={(event) => event.key === 'Escape' && onCancel()}
      className="flex flex-wrap items-center justify-end gap-2"
    >
      <span className="mr-auto min-w-0 break-words text-sm">Usunąć dział {name}?</span>
      <Button variant="dangerOutline" size="sm" disabled={disabled} onClick={onConfirm}>
        Usuń
      </Button>
      <button ref={cancelRef} type="button" onClick={onCancel} className="h-8 rounded-btn px-3 text-[13px] font-semibold text-muted hover:bg-hover hover:text-ink [@media(pointer:coarse)]:h-11">
        Anuluj
      </button>
    </div>
  );
}

export default function DepartmentsPanel({
  departments,
  failed,
  onRetry,
  onChanged,
}: {
  /** null = jeszcze nie wczytano. */
  departments: DepartmentListItem[] | null;
  failed: boolean;
  onRetry: () => void;
  /** Lista działów po zapisie. */
  onChanged: (departments: DepartmentListItem[]) => void;
}) {
  const [editing, setEditing] = useState<DepartmentListItem | 'new' | null>(null);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const messageRef = useRef<HTMLParagraphElement>(null);
  // Wiersz z fokusem znika po usunięciu - fokus na komunikat, nie na `body`.
  useEffect(() => {
    if (message) messageRef.current?.focus();
  }, [message]);

  /** Potwierdzenie znika razem z fokusem - fokus wraca na „•••” wiersza (jak na liście pracowników, B-190). */
  function cancelRemove(departmentId: string) {
    setConfirmingId(null);
    document.getElementById(`menu-dzialu-${departmentId}`)?.querySelector('button')?.focus();
  }

  async function remove(department: DepartmentListItem) {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch(`/api/users/departments/${department.id}`, { method: 'DELETE' });
      const data = await response.json().catch(() => null);
      if (!response.ok || !Array.isArray(data)) {
        setMessage({ kind: 'error', text: data?.message ?? 'Nie udało się usunąć działu.' });
        return;
      }
      setMessage({ kind: 'ok', text: `Usunięto dział ${department.name}.` });
      onChanged(data as DepartmentListItem[]);
    } catch {
      setMessage({ kind: 'error', text: 'Nie udało się połączyć z serwerem.' });
    } finally {
      setBusy(false);
      setConfirmingId(null);
    }
  }

  if (failed && departments === null) {
    return (
      <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-btn bg-danger-soft px-4 py-3 text-sm font-semibold text-danger-ink">
        <span>Nie udało się załadować działów.</span>
        <Button variant="secondary" size="sm" onClick={onRetry}>
          Spróbuj ponownie
        </Button>
      </div>
    );
  }
  if (departments === null) return <RowListSkeleton label="Ładowanie działów…" rows={4} />;

  const addButton = (
    <Button variant="secondary" onClick={() => setEditing('new')} icon={<Plus size={16} strokeWidth={2.4} aria-hidden="true" />}>
      Dodaj dział
    </Button>
  );
  return (
    <>
      {message && (
        <p
          ref={messageRef}
          tabIndex={-1}
          role={message.kind === 'error' ? 'alert' : 'status'}
          className={`mb-4 rounded-btn px-3 py-2 text-sm font-semibold outline-none ${message.kind === 'error' ? 'bg-danger-soft text-danger-ink' : 'bg-success-soft text-success-ink'}`}
        >
          {message.text}
        </p>
      )}
      <RowList
        label="Działy"
        columns={COLUMNS}
        rows={departments}
        rowKey={(department) => department.id}
        toolbar={
          <TableToolbar>
            <p className="text-sm text-muted">Dział z osobami usuniesz dopiero po przeniesieniu ich do innego działu.</p>
            {addButton}
          </TableToolbar>
        }
        empty={<EmptyState headingLevel={2} icon={Building2} title="Nie ma jeszcze działów" description="Dodaj pierwszy dział albo zaimportuj zespół z pliku CSV z kolumną działu." />}
        actions={(department) => (
          <div id={`menu-dzialu-${department.id}`}>
          <RowMenu
            label={department.name}
            items={[
              {
                label: 'Zmień nazwę',
                onSelect: () => {
                  setMessage(null);
                  setEditing(department);
                },
              },
              { label: (department.people ?? 0) > 0 ? 'Usuń (dział ma osoby)' : 'Usuń', danger: true, disabled: busy || (department.people ?? 0) > 0, onSelect: () => setConfirmingId(department.id) },
            ]}
          />
          </div>
        )}
        below={(department) =>
          confirmingId === department.id ? (
            <DeleteConfirm name={department.name} disabled={busy} onConfirm={() => void remove(department)} onCancel={() => cancelRemove(department.id)} />
          ) : null
        }
        footer={<TableFooter summary={`${departments.length} ${plural(departments.length, 'dział', 'działy', 'działów')}`} />}
      />
      {editing && (
        <NameModal
          department={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={(next) => {
            setEditing(null);
            onChanged(next);
          }}
        />
      )}
    </>
  );
}
