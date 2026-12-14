'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Users } from '@/components/icons';
import { FOCUS_RING } from '@/components/ui/Button';
import EmptyState from '@/components/ui/EmptyState';
import InitialsAvatar, { initialsFrom } from '@/components/ui/InitialsAvatar';
import Pill from '@/components/ui/Pill';
import { RowList, RowListSkeleton, RowMenu, type RowColumn, type RowMenuItem } from '@/components/ui/RowList';
import { ROLE_LABELS, type UserListItem } from '@/lib/users-types';

const STATUS_LABELS: Record<UserListItem['status'], string> = {
  ACTIVE: 'Aktywny',
  INVITED: 'Zaproszony',
};

const fullNameOf = (user: UserListItem) => [user.firstName, user.lastName].filter(Boolean).join(' ');

// Kolumny wg makiety „zespol” (redesign saas): Pracownik, E-mail, Dział, Rola, Status, „•••”. Poniżej md zostają Pracownik, Status
// i akcje - e-mail i dział idą wtedy pod nazwiskiem (wiersz-karta w układzie pionowym).
const COLUMNS: readonly RowColumn<UserListItem>[] = [
  {
    key: 'name',
    header: 'Pracownik',
    sortKey: 'name',
    cell: (user) => {
      const fullName = fullNameOf(user);
      return (
        <div className="flex min-w-0 items-center gap-3.5">
          <InitialsAvatar initials={initialsFrom(user.firstName, user.lastName, user.email)} size={34} />
          <div className="min-w-0">
            <div className="truncate font-semibold" title={fullName || undefined}>
              {fullName ? fullName : <span className="font-medium text-muted">Nie uzupełniono</span>}
            </div>
            {/* Telefon (kolumna Rola ukryta): oznaczenie kierownictwa idzie do drugiej linii. */}
            <div className="truncate text-[13px] text-muted md:hidden">
              {user.isManagement && <span className="font-semibold text-ink">Kierownictwo · </span>}
              {user.email}
              {user.department && <span> · {user.department.name}</span>}
            </div>
          </div>
        </div>
      );
    },
  },
  {
    key: 'email',
    header: 'E-mail',
    sortKey: 'email',
    hideOnPhone: true,
    className: 'md:w-[24%]',
    cell: (user) => (
      <span className="block truncate" title={user.email}>
        {user.email}
      </span>
    ),
  },
  {
    key: 'department',
    header: 'Dział',
    sortKey: 'department',
    hideOnPhone: true,
    className: 'md:w-[15%]',
    // Kolumny drugorzędne (Dział, Rola; D-316): `font-medium text-ink-2` - słabsze od nazwiska, mocniejsze od tekstu pomocniczego.
    cellClassName: 'font-medium text-ink-2',
    cell: (user) => (
      <span className="block truncate">{user.department ? user.department.name : <span className="text-muted">Brak działu</span>}</span>
    ),
  },
  {
    key: 'role',
    header: 'Rola',
    sortKey: 'role',
    hideOnPhone: true,
    className: 'md:w-[22%]',
    cellClassName: 'font-medium text-ink-2',
    // Kierownictwo (D-241, liczone w szkoleniach NIS2 dla zarządu) obok roli, nie przy nazwisku (D-314) - neutralna pigułka w tej samej
    // linii, gdy się mieści; długa rola („Administrator organizacji”) spycha pigułkę do drugiej linii zamiast obcinać nazwę roli.
    cell: (user) => (
      <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
        <span className="min-w-0 truncate" title={ROLE_LABELS[user.role]}>
          {ROLE_LABELS[user.role]}
        </span>
        {user.isManagement && (
          <span className="shrink-0">
            <Pill tone="off">Kierownictwo</Pill>
          </span>
        )}
      </span>
    ),
  },
  {
    key: 'status',
    header: 'Status',
    sortKey: 'status',
    className: 'w-[112px] sm:w-[128px]',
    cell: (user) => <Pill tone={user.status === 'ACTIVE' ? 'ok' : 'warn'}>{STATUS_LABELS[user.status]}</Pill>,
  },
];

const ACTION = `min-h-11 rounded-btn px-3 text-sm font-semibold ${FOCUS_RING}`;

/** Potwierdzenie usunięcia pod wierszem: e-mail w pytaniu (na telefonie kolumna E-mail jest ukryta), fokus na bezpiecznym „Anuluj”. */
function DeleteConfirm({ user, disabled, onConfirm, onCancel }: { user: UserListItem; disabled: boolean; onConfirm: () => void; onCancel: () => void }) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => cancelRef.current?.focus(), []);
  return (
    <div
      role="group"
      aria-label="Potwierdzenie usunięcia"
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          onCancel();
        }
      }}
      className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1"
    >
      <span className="mr-auto min-w-0 break-all text-sm">Usunąć {user.email}?</span>
      <button type="button" disabled={disabled} onClick={onConfirm} className={`${ACTION} text-danger-ink hover:bg-danger-soft disabled:opacity-50`}>
        Usuń
      </button>
      <button ref={cancelRef} type="button" onClick={onCancel} className={`${ACTION} text-muted hover:bg-raised`}>
        Anuluj
      </button>
    </div>
  );
}

/** Wczytywanie pod paskiem filtrów: komunikat dla czytnika i kilka pulsujących wierszy (bez własnej ramki - jest w ramce listy). */
function LoadingRows() {
  return (
    <div>
      <p role="status" className="sr-only">
        Ładowanie…
      </p>
      <ul aria-hidden="true" className="divide-y divide-border">
        <li className="h-11 bg-raised" />
        {Array.from({ length: 6 }, (_, index) => (
          <li key={index} className="flex h-[62px] items-center gap-6 px-[22px]">
            <span className="h-[34px] w-[34px] shrink-0 animate-pulse rounded-full bg-raised motion-reduce:animate-none" />
            <span className="h-4 w-40 animate-pulse rounded bg-raised motion-reduce:animate-none" />
            <span className="hidden h-4 w-48 animate-pulse rounded bg-raised motion-reduce:animate-none md:block" />
            <span className="ml-auto h-7 w-24 animate-pulse rounded-full bg-raised motion-reduce:animate-none" />
          </li>
        ))}
      </ul>
    </div>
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
  sort = null,
  onSort,
  footer,
  toolbar,
  clearFiltersAction,
  error,
}: {
  users: UserListItem[];
  isLoading: boolean;
  onEdit: (user: UserListItem) => void;
  onDelete: (user: UserListItem) => void;
  onResendInvite?: (user: UserListItem) => void;
  // Wiersz z akcją w toku (usuwanie, ponowne zaproszenie) - akcje są nieaktywne do odpowiedzi API.
  busyUserId?: string | null;
  // Puste wyniki przy aktywnym wyszukiwaniu/filtrze to co innego niż pusty zespół.
  isFiltered?: boolean;
  emptyAction?: ReactNode;
  sort?: string | null;
  onSort?: (sort: string) => void;
  /** Stopka w ramce listy (D-314): licznik wyników i stronicowanie. */
  footer?: ReactNode;
  /** Pasek szukania i filtrów w ramce listy (`TableToolbar`, D-329). */
  toolbar?: ReactNode;
  /** Akcja pustego wyniku przy aktywnych filtrach (np. „Wyczyść filtry”). */
  clearFiltersAction?: ReactNode;
  /** Błąd ładowania pod paskiem filtrów (zamiast wierszy; wołający podaje wtedy pustą listę). */
  error?: ReactNode;
}) {
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const menuWrappers = useRef(new Map<string, HTMLElement>());
  // Nowa zawartość listy (strona, sortowanie, filtr) zamyka otwarte potwierdzenie - nie wraca samo, gdy wiersz pojawi się ponownie.
  useEffect(() => setConfirmingId(null), [users]);

  // Bez paska (dawny układ): szkielet i pusty stan poza ramką listy.
  if (!toolbar && isLoading && users.length === 0) return <RowListSkeleton label="Ładowanie…" />;

  const emptyState = (
    <EmptyState
      headingLevel={2}
      icon={Users}
      title={isFiltered ? 'Brak pasujących pracowników' : 'Twój zespół jest jeszcze pusty'}
      description={isFiltered ? 'Zmień wyszukiwaną frazę albo filtry.' : 'Zaproś pierwszą osobę albo zaimportuj cały zespół z pliku CSV.'}
      action={isFiltered ? clearFiltersAction : emptyAction}
    />
  );

  if (!toolbar && users.length === 0) return <div className="rounded-card bg-surface">{emptyState}</div>;

  const busy = busyUserId !== null;
  // Fokus wraca na „•••” tego wiersza (potwierdzenie znika razem z fokusem, B-190). Po udanym usunięciu wiersz znika - wtedy fokus
  // przejmuje komunikat strony (UsersPageClient).
  const closeConfirm = (user: UserListItem) => {
    setConfirmingId(null);
    menuWrappers.current.get(user.id)?.querySelector('button')?.focus();
  };

  return (
    <div aria-busy={isLoading || undefined}>
      <RowList
        label="Pracownicy"
        columns={COLUMNS}
        rows={users}
        rowKey={(user) => user.id}
        sort={sort}
        onSort={onSort}
        footer={footer}
        toolbar={toolbar}
        // Z paskiem (D-329) wczytywanie i brak wyników idą pod tym samym paskiem w tej samej ramce (ta sama pozycja w drzewie) - pole
        // szukania i filtry nie są montowane od nowa i nie tracą fokusu, gdy wynik jest pusty albo się wczytuje.
        empty={toolbar ? (error ?? (isLoading ? <LoadingRows /> : emptyState)) : undefined}
        actions={(user) => {
          const items: RowMenuItem[] = [{ label: 'Edytuj', onSelect: () => onEdit(user) }];
          if (user.status === 'INVITED' && onResendInvite) {
            items.push({
              label: busyUserId === user.id ? 'Wysyłanie…' : 'Wyślij zaproszenie ponownie',
              disabled: busy,
              onSelect: () => onResendInvite(user),
            });
          }
          items.push({ label: 'Usuń', danger: true, disabled: busy, onSelect: () => setConfirmingId(user.id) });
          return (
            <span
              ref={(element) => {
                if (element) menuWrappers.current.set(user.id, element);
                else menuWrappers.current.delete(user.id);
              }}
            >
              <RowMenu label={fullNameOf(user) || user.email} items={items} />
            </span>
          );
        }}
        below={(user) =>
          confirmingId === user.id ? (
            <DeleteConfirm
              user={user}
              disabled={busy}
              onConfirm={() => {
                closeConfirm(user);
                onDelete(user);
              }}
              onCancel={() => closeConfirm(user)}
            />
          ) : null
        }
      />
    </div>
  );
}
