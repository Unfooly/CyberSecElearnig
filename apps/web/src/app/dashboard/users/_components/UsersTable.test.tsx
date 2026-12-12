import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import UsersTable from './UsersTable';
import { Role, UserStatus } from '@cyberszkolo/shared';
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

  it('kolumny wg makiety „zespol”: Pracownik, E-mail, Dział, Rola, Status i akcje; statusy słowem', () => {
    render(<UsersTable users={users} isLoading={false} onEdit={vi.fn()} onDelete={vi.fn()} />);
    expect(screen.getByRole('table', { name: 'Pracownicy' })).toBeInTheDocument();
    expect(screen.getAllByRole('columnheader').map((header) => header.textContent)).toEqual(['Pracownik', 'E-mail', 'Dział', 'Rola', 'Status', 'Akcje']);
    expect(screen.getByText('Aktywny')).toBeInTheDocument();
    expect(screen.getByText('Zaproszony')).toBeInTheDocument();
    expect(screen.getByText('Brak działu')).toBeInTheDocument();
  });

  it('kierownictwo (D-241, D-314): neutralna pigułka w kolumnie Rola tylko przy oznaczonej osobie; na telefonie w drugiej linii', () => {
    render(<UsersTable users={users} isLoading={false} onEdit={vi.fn()} onDelete={vi.fn()} />);
    const pills = screen.getAllByText('Kierownictwo');
    expect(pills).toHaveLength(1);
    expect(pills[0].closest('tr')).toHaveTextContent('Jan Kowalski');
    const roleCell = pills[0].closest('td');
    expect(roleCell).toHaveTextContent(/^Pracownik\s*Kierownictwo$/);
    expect(roleCell?.className.split(' ')).toEqual(expect.arrayContaining(['hidden', 'md:table-cell']));
    expect(pills[0].className).not.toMatch(/accent/);
    expect(screen.getByText(/Kierownictwo ·/).closest('.md\\:hidden')).toHaveTextContent('Kierownictwo · jan@test.pl · IT');
  });

  it('awatar z inicjałami jest neutralny (D-314): bez fioletu, z ramką', () => {
    const { container } = render(<UsersTable users={users} isLoading={false} onEdit={vi.fn()} onDelete={vi.fn()} />);
    const avatar = container.querySelector('tbody tr span[aria-hidden="true"].rounded-full');
    expect(avatar?.className).toContain('border-border-strong');
    expect(avatar?.className).not.toMatch(/accent/);
  });

  it('poniżej md chowa E-mail, Dział i Rolę (nagłówek i komórki); e-mail i dział idą pod nazwisko', () => {
    render(<UsersTable users={users} isLoading={false} onEdit={vi.fn()} onDelete={vi.fn()} />);
    for (const header of ['E-mail', 'Dział', 'Rola']) {
      const classes = screen.getByRole('columnheader', { name: header }).className.split(' ');
      expect(classes).toEqual(expect.arrayContaining(['hidden', 'md:table-cell']));
    }
    const row = screen.getByText('Jan Kowalski').closest('tr') as HTMLElement;
    const cells = within(row).getAllByRole('cell');
    expect(cells.filter((cell) => cell.className.split(' ').includes('hidden'))).toHaveLength(3);
    const mobileLine = within(cells[0]).getByText('jan@test.pl', { exact: false });
    expect(mobileLine.className.split(' ')).toContain('md:hidden');
    expect(mobileLine).toHaveTextContent('jan@test.pl · IT');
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
