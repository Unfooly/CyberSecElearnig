'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Users } from 'lucide-react';
import EmptyState from '@/components/ui/EmptyState';
import InitialsAvatar, { initialsFrom } from '@/components/ui/InitialsAvatar';
import Pill from '@/components/ui/Pill';
import { Table, Td, Th, Tr } from '@/components/ui/Table';
import { ROLE_LABELS, type UserListItem } from '@/lib/users-types';

const STATUS_LABELS: Record<UserListItem['status'], string> = {
  ACTIVE: 'Aktywny',
  INVITED: 'Zaproszony',
};

function StatusBadge({ status }: { status: UserListItem['status'] }) {
  return (
    <Pill tone={status === 'ACTIVE' ? 'ok' : 'warn'} dot>
      {STATUS_LABELS[status]}
    </Pill>
  );
}

// Na ekranie dotykowym akcje wiersza mają 44 px wysokości (cel dotyku, D-223); z myszą zwarte jak dotąd.
const ACTION = 'rounded px-1.5 py-1 text-sm font-semibold hover:underline [@media(pointer:coarse)]:min-h-11';

function DeleteAction({ user, onConfirm, disabled }: { user: UserListItem; onConfirm: (user: UserListItem) => void; disabled: boolean }) {
  const [confirming, setConfirming] = useState(false);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  // Przełączanie przycisk ↔ potwierdzenie odmontowywało element z fokusem (fokus spadał na <body>, B-190): po otwarciu fokus na
  // bezpieczne „Anuluj”, po anulowaniu z powrotem na „Usuń”.
  const returnFocus = useRef(false);
  useEffect(() => {
    if (confirming) cancelRef.current?.focus();
    else if (returnFocus.current) {
      returnFocus.current = false;
      triggerRef.current?.focus();
    }
  }, [confirming]);

  if (confirming) {
    return (
      <span className="inline-flex items-center gap-2">
        {/* Usunięcie konta jest nieodwracalne - e-mail w pytaniu, nie tylko "Na pewno?", żeby na telefonie (gdzie
            kolumna E-mail jest ukryta) nie dało się pomylić osoby po samym imieniu/nazwisku. */}
        <span className="text-xs text-muted">Usunąć {user.email}?</span>
        <button type="button" disabled={disabled} onClick={() => onConfirm(user)} className={`${ACTION} text-danger disabled:opacity-50`}>
          Usuń
        </button>
        <button
          ref={cancelRef}
          type="button"
          onClick={() => {
            returnFocus.current = true;
            setConfirming(false);
          }}
          className={`${ACTION} text-muted`}
        >
          Anuluj
        </button>
      </span>
    );
  }

  return (
    <button ref={triggerRef} type="button" disabled={disabled} onClick={() => setConfirming(true)} className={`${ACTION} text-danger disabled:opacity-50`}>
      Usuń
    </button>
  );
}

export default function UsersTable({
  users,
  isLoading,
  onEdit,
  onDelete,
  onResendInvite,
  busyUserId = null,
  isFiltered = false,
  emptyAction,
}: {
  users: UserListItem[];
  isLoading: boolean;
  onEdit: (user: UserListItem) => void;
  onDelete: (user: UserListItem) => void;
  onResendInvite?: (user: UserListItem) => void;
  // Wiersz z akcją w toku (usuwanie, ponowne zaproszenie) - jego przyciski są nieaktywne do odpowiedzi API.
  busyUserId?: string | null;
  // Puste wyniki przy aktywnym wyszukiwaniu/filtrze to co innego niż pusty zespół.
  isFiltered?: boolean;
  emptyAction?: ReactNode;
}) {
  if (!isLoading && users.length === 0) {
    return (
      <EmptyState
        icon={Users}
        title={isFiltered ? 'Brak pasujących pracowników' : 'Twój zespół jest jeszcze pusty'}
        description={
          isFiltered
            ? 'Zmień wyszukiwaną frazę albo wybierz inny dział.'
            : 'Zaproś pierwszą osobę albo zaimportuj cały zespół z pliku CSV.'
        }
        action={isFiltered ? undefined : emptyAction}
      />
    );
  }

  return (
    <Table>
      <thead>
        <tr>
          <Th className="w-[130px]">Status</Th>
          <Th>Pracownik</Th>
          <Th className="hidden md:table-cell">E-mail</Th>
          <Th className="hidden md:table-cell">Dział</Th>
          <Th className="hidden md:table-cell">Rola</Th>
          <Th className="text-right">Akcje</Th>
        </tr>
      </thead>
      <tbody>
        {isLoading ? (
          <tr>
            <td colSpan={6} className="px-5 py-6 text-center text-muted">
              Ładowanie…
            </td>
          </tr>
        ) : (
          users.map((user) => {
            const fullName = [user.firstName, user.lastName].filter(Boolean).join(' ');
            return (
              <Tr key={user.id}>
                <Td>
                  <StatusBadge status={user.status} />
                </Td>
                <Td>
                  <div className="flex items-center gap-2.5">
                    <InitialsAvatar initials={initialsFrom(user.firstName, user.lastName, user.email)} />
                    <div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="whitespace-nowrap font-semibold">
                          {fullName ? fullName : <span className="font-medium text-muted">Nie uzupełniono</span>}
                        </span>
                        {/* Kierownictwo (D-241) - liczone w szkoleniach NIS2 dla zarządu na dashboardzie. */}
                        {user.isManagement && <Pill tone="acc">Kierownictwo</Pill>}
                      </div>
                      {/* Kolumna E-mail jest ukryta poniżej md (item 2) - bez imienia/nazwiska wiersz nie miałby na
                          telefonie NIC odróżniającego go od innych ("Nie uzupełniono" + status + akcje wszędzie
                          takie same). Gdy imię jest, samo ono już odróżnia wiersz - dodatkowa podlinia niepotrzebna. */}
                      {!fullName && <div className="break-all text-xs text-muted md:hidden">{user.email}</div>}
                    </div>
                  </div>
                </Td>
                <Td className="hidden text-muted md:table-cell">{user.email}</Td>
                <Td className="hidden md:table-cell">{user.department ? user.department.name : <span className="text-muted">Brak działu</span>}</Td>
                <Td className="hidden md:table-cell">{ROLE_LABELS[user.role]}</Td>
                <Td className="whitespace-nowrap text-right">
                  <button type="button" onClick={() => onEdit(user)} className={`${ACTION} text-accent-ink`}>
                    Edytuj
                  </button>
                  {user.status === 'INVITED' && onResendInvite && (
                    <>
                      <span aria-hidden="true" className="text-muted-2">
                        {' · '}
                      </span>
                      <button
                        type="button"
                        // Jedna akcja naraz w całej tabeli (strona i tak ignoruje kolejne) - nieaktywne wszystkie, nie tylko ten wiersz.
                        disabled={busyUserId !== null}
                        onClick={() => onResendInvite(user)}
                        className={`${ACTION} text-accent-ink disabled:opacity-50`}
                      >
                        {busyUserId === user.id ? 'Wysyłanie…' : 'Wyślij zaproszenie ponownie'}
                      </button>
                    </>
                  )}
                  <span aria-hidden="true" className="text-muted-2">
                    {' · '}
                  </span>
                  <DeleteAction user={user} onConfirm={onDelete} disabled={busyUserId !== null} />
                </Td>
              </Tr>
            );
          })
        )}
      </tbody>
    </Table>
  );
}
