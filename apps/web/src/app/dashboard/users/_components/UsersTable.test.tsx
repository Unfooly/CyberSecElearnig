import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import UsersTable from './UsersTable';
import { Role, UserStatus } from '@cyberszkolo/shared';
import type { UserStatusRow } from '@/lib/dashboard-types';
import type { UserListItem } from '@/lib/users-types';

const users: UserListItem[] = [
  {
    id: 'u1',
    email: 'jan@test.pl',
    firstName: 'Jan',
    lastName: 'Kowalski',
    role: Role.EMPLOYEE,
    status: UserStatus.ACTIVE,
    department: { id: 'd1', name: 'IT' },
    isManagement: true,
    createdAt: new Date().toISOString(),
  },
  {
    id: 'u2',
    email: 'anna@test.pl',
    firstName: 'Anna',
    lastName: 'Nowak',
    role: Role.ORG_ADMIN,
    status: UserStatus.INVITED,
    department: null,
    isManagement: false,
    createdAt: new Date().toISOString(),
  },
];

const openMenu = (name: string) => fireEvent.click(screen.getByRole('button', { name: `Akcje: ${name}` }));

describe('UsersTable (wspólny wzór listy)', () => {
  it('pusta lista: komunikat z akcją; przy filtrze inny komunikat bez akcji', () => {
    const { rerender } = render(<UsersTable users={[]} isLoading={false} onEdit={vi.fn()} onDelete={vi.fn()} emptyAction={<button>Zaproś</button>} />);
    expect(screen.getByRole('heading', { name: 'Twój zespół jest jeszcze pusty' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Zaproś' })).toBeInTheDocument();
    rerender(<UsersTable users={[]} isLoading={false} isFiltered onEdit={vi.fn()} onDelete={vi.fn()} emptyAction={<button>Zaproś</button>} />);
    expect(screen.getByRole('heading', { name: 'Brak pasujących pracowników' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Zaproś' })).not.toBeInTheDocument();
  });

  it('pierwsze wczytanie: szkielet z ogłoszeniem dla czytnika', () => {
    render(<UsersTable users={[]} isLoading onEdit={vi.fn()} onDelete={vi.fn()} />);
    expect(screen.getByRole('status')).toHaveTextContent('Ładowanie…');
  });

  it('kolumny wg makiety „Zespół” (D-351); statusy słowem, e-mail pod nazwiskiem, postęp ukryty do wczytania', () => {
    render(<UsersTable users={users} isLoading={false} onEdit={vi.fn()} onDelete={vi.fn()} />);
    expect(screen.getByRole('table', { name: 'Pracownicy' })).toBeInTheDocument();
    expect(screen.getAllByRole('columnheader').map((header) => header.textContent)).toEqual([
      'Pracownik',
      'Dział',
      'Rola',
      'Postęp szkoleń',
      'Ostatnia aktywność',
      'Status',
      'Akcje',
    ]);
    expect(screen.getByText('jan@test.pl').closest('td')).toHaveTextContent('Jan Kowalski');
    expect(screen.getAllByText('ukryte')).toHaveLength(4);
    expect(screen.getByText('Aktywny')).toBeInTheDocument();
    expect(screen.getByText('Zaproszony')).toBeInTheDocument();
    expect(screen.getByText('Brak działu')).toBeInTheDocument();
  });

  it('kierownictwo (D-241, D-351): pomarańczowa pigułka w kolumnie Rola tylko przy oznaczonej osobie; na telefonie w drugiej linii', () => {
    render(<UsersTable users={users} isLoading={false} onEdit={vi.fn()} onDelete={vi.fn()} />);
    const pills = screen.getAllByText('Kierownictwo · NIS2');
    expect(pills).toHaveLength(1);
    expect(pills[0].closest('tr')).toHaveTextContent('Jan Kowalski');
    const roleCell = pills[0].closest('td');
    expect(roleCell).toHaveTextContent(/^Pracownik\s*Kierownictwo · NIS2$/);
    expect(roleCell?.className.split(' ')).toEqual(expect.arrayContaining(['hidden', 'md:table-cell']));
    expect(pills[0]).toHaveClass('bg-warning-soft');
    expect(screen.getByText('Kierownictwo ·')).toHaveClass('md:hidden');
    // Rola z dodatkowymi uprawnieniami w fioletowej pigułce, zwykły pracownik bez pigułki.
    expect(screen.getByText('Administrator organizacji')).toHaveClass('bg-accent-soft');
  });

  it('postęp i aktywność (D-351): dane tylko wczytanych osób; brak obowiązkowych kursów i brak wiersza opisane słowem', () => {
    const now = new Date('2026-12-16T12:00:00.000Z');
    const row = { id: 'u1', completionPercentage: 50, lastActivityAt: '2026-12-15T12:00:00.000Z' } as UserStatusRow;
    const show = (rows: UserStatusRow[]) => (
      <UsersTable
        users={users}
        isLoading={false}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
        progress={{ kind: 'ready', now, rows: new Map(rows.map((item) => [item.id, item])) }}
      />
    );
    const { rerender } = render(show([row]));
    const jan = screen.getByText('Jan Kowalski').closest('tr') as HTMLElement;
    expect(jan).toHaveTextContent('50%');
    expect(jan).toHaveTextContent('Wczoraj');
    expect(within(screen.getByText('Anna Nowak').closest('tr') as HTMLElement).getAllByText('brak danych')).toHaveLength(2);
    rerender(show([{ ...row, completionPercentage: null, lastActivityAt: null }]));
    expect(jan).toHaveTextContent('Brak obowiązkowych');
  });

  it('pola wyboru (D-351): pojedynczo i cała strona; stan pośredni w nagłówku', () => {
    const onSelect = vi.fn();
    const props = { users, isLoading: false, onEdit: vi.fn(), onDelete: vi.fn(), onSelect };
    const { rerender } = render(<UsersTable {...props} selected={new Set()} />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Zaznacz: Jan Kowalski' }));
    expect(onSelect).toHaveBeenLastCalledWith(new Set(['u1']));
    rerender(<UsersTable {...props} selected={new Set(['u1'])} />);
    const all = screen.getByRole('checkbox', { name: 'Zaznacz wszystkie na tej stronie' }) as HTMLInputElement;
    expect(all.indeterminate).toBe(true);
    fireEvent.click(all);
    expect(onSelect).toHaveBeenLastCalledWith(new Set(['u1', 'u2']));
    rerender(<UsersTable {...props} selected={new Set(['u1', 'u2'])} />);
    expect(all.checked).toBe(true);
    fireEvent.click(all);
    expect(onSelect).toHaveBeenLastCalledWith(new Set());
  });

  it('awatar z inicjałami jest neutralny (D-314): bez fioletu, z ramką', () => {
    const { container } = render(<UsersTable users={users} isLoading={false} onEdit={vi.fn()} onDelete={vi.fn()} />);
    const avatar = container.querySelector('tbody tr span[aria-hidden="true"].rounded-full');
    expect(avatar?.className).toContain('border-border-strong');
    expect(avatar?.className).not.toMatch(/accent/);
  });

  it('poniżej md chowa Dział i Rolę, poniżej 1360 px postęp i aktywność (nagłówek i komórki); dział idzie pod nazwisko', () => {
    render(<UsersTable users={users} isLoading={false} onEdit={vi.fn()} onDelete={vi.fn()} />);
    for (const [header, from] of [['Dział', 'md'], ['Rola', 'md'], ['Postęp szkoleń', '[@media(min-width:1360px)]'], ['Ostatnia aktywność', '[@media(min-width:1360px)]']]) {
      const classes = screen.getByRole('columnheader', { name: header }).className.split(' ');
      expect(classes).toEqual(expect.arrayContaining(['hidden', `${from}:table-cell`]));
    }
    const row = screen.getByText('Jan Kowalski').closest('tr') as HTMLElement;
    const cells = within(row).getAllByRole('cell');
    expect(cells.filter((cell) => cell.className.split(' ').includes('hidden'))).toHaveLength(4);
    expect(within(cells[0]).getByText('· IT')).toHaveClass('md:hidden');
  });

  it('sortowanie: aria-sort na nagłówkach, klik = rosnąco, drugi klik tej samej kolumny = malejąco', () => {
    const onSort = vi.fn();
    const { rerender } = render(<UsersTable users={users} isLoading={false} onEdit={vi.fn()} onDelete={vi.fn()} sort={null} onSort={onSort} />);
    expect(screen.getByRole('columnheader', { name: /Pracownik/ })).toHaveAttribute('aria-sort', 'none');
    fireEvent.click(screen.getByRole('button', { name: 'Pracownik' }));
    expect(onSort).toHaveBeenLastCalledWith('name');

    rerender(<UsersTable users={users} isLoading={false} onEdit={vi.fn()} onDelete={vi.fn()} sort="name" onSort={onSort} />);
    expect(screen.getByRole('columnheader', { name: /Pracownik/ })).toHaveAttribute('aria-sort', 'ascending');
    fireEvent.click(screen.getByRole('button', { name: 'Pracownik' }));
    expect(onSort).toHaveBeenLastCalledWith('-name');
    fireEvent.click(screen.getByRole('button', { name: 'Dział' }));
    expect(onSort).toHaveBeenLastCalledWith('department');
  });

  it('menu „•••”: Edytuj woła onEdit; „Wyślij zaproszenie ponownie” tylko dla zaproszonych', () => {
    const onEdit = vi.fn();
    render(<UsersTable users={users} isLoading={false} onEdit={onEdit} onDelete={vi.fn()} onResendInvite={vi.fn()} />);
    openMenu('Jan Kowalski');
    expect(screen.queryByRole('menuitem', { name: 'Wyślij zaproszenie ponownie' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Edytuj' }));
    expect(onEdit).toHaveBeenCalledWith(users[0]);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();

    openMenu('Anna Nowak');
    expect(screen.getByRole('menuitem', { name: 'Wyślij zaproszenie ponownie' })).toBeInTheDocument();
  });

  it('menu z klawiatury: fokus na pierwszej pozycji, strzałki, Escape wraca na „•••”', () => {
    render(<UsersTable users={users} isLoading={false} onEdit={vi.fn()} onDelete={vi.fn()} />);
    const trigger = screen.getByRole('button', { name: 'Akcje: Jan Kowalski' });
    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    const menu = screen.getByRole('menu');
    expect(screen.getByRole('menuitem', { name: 'Edytuj' })).toHaveFocus();
    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    expect(screen.getByRole('menuitem', { name: 'Usuń' })).toHaveFocus();
    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    expect(screen.getByRole('menuitem', { name: 'Edytuj' })).toHaveFocus();
    fireEvent.keyDown(menu, { key: 'End' });
    expect(screen.getByRole('menuitem', { name: 'Usuń' })).toHaveFocus();
    fireEvent.keyDown(menu, { key: 'Home' });
    expect(screen.getByRole('menuitem', { name: 'Edytuj' })).toHaveFocus();
    fireEvent.keyDown(menu, { key: 'ArrowUp' });
    expect(screen.getByRole('menuitem', { name: 'Usuń' })).toHaveFocus();
    fireEvent.keyDown(menu, { key: 'Escape' });
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('menu: strzałka w górę na „•••” otwiera na ostatniej pozycji; Tab i klik obok zamykają', () => {
    render(<UsersTable users={users} isLoading={false} onEdit={vi.fn()} onDelete={vi.fn()} />);
    const trigger = screen.getByRole('button', { name: 'Akcje: Jan Kowalski' });
    fireEvent.keyDown(trigger, { key: 'ArrowUp' });
    expect(screen.getByRole('menuitem', { name: 'Usuń' })).toHaveFocus();
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Tab' });
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();

    fireEvent.click(trigger);
    expect(screen.getByRole('menu')).toBeInTheDocument();
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('usuwanie wymaga potwierdzenia pod wierszem (z e-mailem osoby) przed wywołaniem onDelete', () => {
    const onDelete = vi.fn();
    render(<UsersTable users={[users[0]]} isLoading={false} onEdit={vi.fn()} onDelete={onDelete} />);
    openMenu('Jan Kowalski');
    fireEvent.click(screen.getByRole('menuitem', { name: 'Usuń' }));
    expect(onDelete).not.toHaveBeenCalled();
    const confirm = screen.getByRole('group', { name: 'Potwierdzenie usunięcia' });
    expect(confirm).toHaveTextContent('Usunąć jan@test.pl?');
    expect(within(confirm).getByRole('button', { name: 'Anuluj' })).toHaveFocus();
    fireEvent.click(within(confirm).getByRole('button', { name: 'Usuń' }));
    expect(onDelete).toHaveBeenCalledWith(users[0]);
    // Potwierdzenie znika - fokus na „•••” wiersza (przy błędzie wiersz zostaje i fokus też; po sukcesie przejmuje go komunikat strony).
    expect(screen.getByRole('button', { name: 'Akcje: Jan Kowalski' })).toHaveFocus();
  });

  it('Escape w potwierdzeniu anuluje usuwanie', () => {
    const onDelete = vi.fn();
    render(<UsersTable users={[users[0]]} isLoading={false} onEdit={vi.fn()} onDelete={onDelete} />);
    openMenu('Jan Kowalski');
    fireEvent.click(screen.getByRole('menuitem', { name: 'Usuń' }));
    fireEvent.keyDown(screen.getByRole('button', { name: 'Anuluj' }), { key: 'Escape' });
    expect(screen.queryByRole('group', { name: 'Potwierdzenie usunięcia' })).not.toBeInTheDocument();
    expect(onDelete).not.toHaveBeenCalled();
  });

  it('wiersz potwierdzenia obejmuje tylko kolumny widoczne na telefonie (colSpan z ukrytymi psuł układ table-fixed)', () => {
    const matchMedia = vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    vi.stubGlobal('matchMedia', matchMedia);
    render(<UsersTable users={[users[0]]} isLoading={false} onEdit={vi.fn()} onDelete={vi.fn()} />);
    openMenu('Jan Kowalski');
    fireEvent.click(screen.getByRole('menuitem', { name: 'Usuń' }));
    expect(screen.getByRole('group', { name: 'Potwierdzenie usunięcia' }).closest('td')).toHaveAttribute('colspan', '3');
    vi.unstubAllGlobals();
  });

  it('anulowanie chowa potwierdzenie bez onDelete i oddaje fokus „•••” wiersza (B-190)', () => {
    const onDelete = vi.fn();
    render(<UsersTable users={[users[0]]} isLoading={false} onEdit={vi.fn()} onDelete={onDelete} />);
    openMenu('Jan Kowalski');
    fireEvent.click(screen.getByRole('menuitem', { name: 'Usuń' }));
    fireEvent.click(screen.getByRole('button', { name: 'Anuluj' }));
    expect(screen.queryByText('Usunąć jan@test.pl?')).not.toBeInTheDocument();
    expect(onDelete).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Akcje: Jan Kowalski' })).toHaveFocus();
  });

  it('akcja w toku: pozycje ponownego zaproszenia i usuwania nieaktywne', () => {
    render(<UsersTable users={users} isLoading={false} onEdit={vi.fn()} onDelete={vi.fn()} onResendInvite={vi.fn()} busyUserId="u2" />);
    openMenu('Anna Nowak');
    // aria-disabled (pozycja zostaje fokusowalna, wzorzec APG); klik nic nie robi.
    expect(screen.getByRole('menuitem', { name: 'Wysyłanie…' })).toHaveAttribute('aria-disabled', 'true');
    const remove = screen.getByRole('menuitem', { name: 'Usuń' });
    expect(remove).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('menuitem', { name: 'Edytuj' })).not.toHaveAttribute('aria-disabled');
    fireEvent.click(remove);
    expect(screen.queryByRole('group', { name: 'Potwierdzenie usunięcia' })).not.toBeInTheDocument();
  });
});
