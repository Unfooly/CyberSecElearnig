import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import EditUserModal from './EditUserModal';
import { Role, UserStatus } from '@cyberszkolo/shared';
import type { UserListItem } from '@/lib/users-types';

const departments = [{ id: 'd1', name: 'IT' }];

const user: UserListItem = {
  id: 'u1',
  email: 'jan@test.pl',
  firstName: 'Jan',
  lastName: 'Kowalski',
  role: Role.EMPLOYEE,
  status: UserStatus.ACTIVE,
  department: { id: 'd1', name: 'IT' },
  isManagement: false,
  createdAt: new Date().toISOString(),
};

describe('EditUserModal', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('wypełnia formularz danymi przekazanego użytkownika', () => {
    render(<EditUserModal user={user} departments={departments} onClose={vi.fn()} onSaved={vi.fn()} />);

    expect(screen.getByLabelText('Imię')).toHaveValue('Jan');
    expect(screen.getByLabelText('Nazwisko')).toHaveValue('Kowalski');
    expect(screen.getByText('jan@test.pl')).toBeInTheDocument();
    // D-314: e-mail osoby to podtytuł i opis okna; fokus startuje w pierwszym polu, nie na „×”.
    expect(screen.getByRole('dialog', { name: 'Edytuj pracownika' })).toHaveAccessibleDescription('jan@test.pl');
    expect(screen.getByLabelText('Imię')).toHaveFocus();
  });

  it('wysyła PATCH /api/users/:id ze zmienionymi danymi i wywołuje onSaved', async () => {
    const updatedUser = { ...user, firstName: 'Janusz' };
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => updatedUser });
    vi.stubGlobal('fetch', fetchMock);
    const onSaved = vi.fn();

    render(<EditUserModal user={user} departments={departments} onClose={vi.fn()} onSaved={onSaved} />);

    fireEvent.change(screen.getByLabelText('Imię'), { target: { value: 'Janusz' } });
    fireEvent.click(screen.getByRole('button', { name: 'Zapisz' }));

    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(updatedUser));

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/users/u1',
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({ firstName: 'Janusz', lastName: 'Kowalski', departmentId: 'd1', role: 'EMPLOYEE', isManagement: false }),
      }),
    );
  });

  it('kierownictwo (D-241): pole zaznaczone wg danych osoby, z opisem; zmiana wysyła isManagement', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ...user, isManagement: true }) });
    vi.stubGlobal('fetch', fetchMock);
    const onSaved = vi.fn();

    render(<EditUserModal user={user} departments={departments} onClose={vi.fn()} onSaved={onSaved} />);

    const checkbox = screen.getByRole('switch', { name: 'Kierownictwo (organ zarządzający - szkolenia NIS2)' });
    expect(checkbox).not.toBeChecked();
    expect(checkbox).toHaveAccessibleDescription(/ścieżkę NIS2 dla zarządu/);
    fireEvent.click(checkbox);
    fireEvent.click(screen.getByRole('button', { name: 'Zapisz' }));

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ isManagement: true });
  });

  it('kierownictwo: osoba już oznaczona - pole zaznaczone', () => {
    render(<EditUserModal user={{ ...user, isManagement: true }} departments={departments} onClose={vi.fn()} onSaved={vi.fn()} />);
    expect(screen.getByRole('switch', { name: /Kierownictwo/ })).toBeChecked();
  });

  it('wysyła departmentId: null, gdy wybrano "Bez działu"', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => user });
    vi.stubGlobal('fetch', fetchMock);

    render(<EditUserModal user={user} departments={departments} onClose={vi.fn()} onSaved={vi.fn()} />);

    fireEvent.change(screen.getByLabelText('Dział'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Zapisz' }));

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/users/u1',
        expect.objectContaining({ body: expect.stringContaining('"departmentId":null') }),
      ),
    );
  });

  it('panel ma ograniczoną wysokość z przewijaniem (mobile: długi formularz nie wychodzi poza ekran)', () => {
    render(<EditUserModal user={user} departments={departments} onClose={vi.fn()} onSaved={vi.fn()} />);

    // Rolę dialog ma sam panel (wspólny Modal, D-223), tło jest jego rodzicem.
    const panel = screen.getByRole('dialog');
    expect(panel.className).toMatch(/max-h-\[92dvh\]/);
    expect(panel.className).toMatch(/overflow-y-auto/);
  });

  it('poniżej sm modal jest arkuszem przyklejonym do dołu ekranu (bez tła dookoła), od sm wyśrodkowany jak dziś', () => {
    render(<EditUserModal user={user} departments={departments} onClose={vi.fn()} onSaved={vi.fn()} />);

    const backdropClasses = (screen.getByRole('dialog').parentElement as HTMLElement).className.split(' ');
    expect(backdropClasses).toContain('items-end');
    expect(backdropClasses).toContain('sm:items-center');
    expect(backdropClasses).toContain('p-0');
    expect(backdropClasses).toContain('sm:p-4');
  });

  it('przyciski w stopce dzielą pełną szerokość na telefonie (flex-wrap)', () => {
    render(<EditUserModal user={user} departments={departments} onClose={vi.fn()} onSaved={vi.fn()} />);

    const footer = screen.getByRole('button', { name: 'Zapisz' }).closest('div') as HTMLElement;
    expect(footer.className.split(' ')).toContain('flex-wrap');
  });

  it('blokuje wysyłkę, gdy imię lub nazwisko jest puste', () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    render(<EditUserModal user={user} departments={departments} onClose={vi.fn()} onSaved={vi.fn()} />);

    fireEvent.change(screen.getByLabelText('Imię'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Zapisz' }));

    expect(screen.getByRole('alert')).toHaveTextContent(/nie mogą być puste/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
