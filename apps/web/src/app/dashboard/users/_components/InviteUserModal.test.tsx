import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import InviteUserModal from './InviteUserModal';

const departments = [{ id: 'd1', name: 'IT' }];

describe('InviteUserModal', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('blokuje wysyłkę przy pustych polach i nie woła API', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    render(<InviteUserModal departments={departments} onClose={vi.fn()} onCreated={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Wyślij zaproszenie' }));

    expect(await screen.findByText('Podaj imię.')).toBeInTheDocument();
    expect(screen.getByText('Podaj nazwisko.')).toBeInTheDocument();
    expect(screen.getByText('Podaj adres e-mail.')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('wysyła POST /api/users z wypełnionymi danymi i wywołuje onCreated', async () => {
    const createdUser = {
      id: 'u1',
      email: 'nowy@test.pl',
      firstName: 'Jan',
      lastName: 'Kowalski',
      role: 'EMPLOYEE',
      status: 'INVITED',
      department: null,
      createdAt: new Date().toISOString(),
    };
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => createdUser });
    vi.stubGlobal('fetch', fetchMock);
    const onCreated = vi.fn();

    render(<InviteUserModal departments={departments} onClose={vi.fn()} onCreated={onCreated} />);

    fireEvent.change(screen.getByLabelText('Imię'), { target: { value: 'Jan' } });
    fireEvent.change(screen.getByLabelText('Nazwisko'), { target: { value: 'Kowalski' } });
    fireEvent.change(screen.getByLabelText('Adres e-mail'), { target: { value: 'nowy@test.pl' } });
    fireEvent.click(screen.getByRole('button', { name: 'Wyślij zaproszenie' }));

    await waitFor(() => expect(onCreated).toHaveBeenCalledWith(createdUser));

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/users',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          email: 'nowy@test.pl',
          firstName: 'Jan',
          lastName: 'Kowalski',
          departmentId: undefined,
          role: 'EMPLOYEE',
          isManagement: false,
        }),
      }),
    );
  });

  it('kierownictwo (D-314): przełącznik w osobnym boksie, domyślnie wyłączony; włączony wysyła isManagement: true', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ id: 'u1', isManagement: true }) });
    vi.stubGlobal('fetch', fetchMock);
    const onCreated = vi.fn();
    render(<InviteUserModal departments={departments} onClose={vi.fn()} onCreated={onCreated} />);

    const toggle = screen.getByRole('switch', { name: 'Kierownictwo (organ zarządzający - szkolenia NIS2)' });
    expect(toggle).not.toBeChecked();
    expect(toggle).toHaveAccessibleDescription(/ścieżkę NIS2 dla zarządu/);
    fireEvent.change(screen.getByLabelText('Imię'), { target: { value: 'Zofia' } });
    fireEvent.change(screen.getByLabelText('Nazwisko'), { target: { value: 'Prezes' } });
    fireEvent.change(screen.getByLabelText('Adres e-mail'), { target: { value: 'prezes@test.pl' } });
    fireEvent.click(toggle);
    fireEvent.click(screen.getByRole('button', { name: 'Wyślij zaproszenie' }));

    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ email: 'prezes@test.pl', isManagement: true });
  });

  it('układ D-314: podtytuł o linku aktywacyjnym, szerokie okno bez połysku karty, „×” zamyka, fokus na pierwszym polu', () => {
    const onClose = vi.fn();
    render(<InviteUserModal departments={departments} onClose={onClose} onCreated={vi.fn()} />);

    const dialog = screen.getByRole('dialog', { name: 'Zaproś pracownika' });
    expect(dialog).toHaveAccessibleDescription('Na podany adres e-mail wyślemy link aktywacyjny do konta w unfooly.');
    expect(dialog.className.split(' ')).toEqual(expect.arrayContaining(['sm:max-w-xl', 'border-border']));
    expect(dialog.className.split(' ')).not.toContain('card-surface');
    expect(screen.getByLabelText('Imię')).toHaveFocus();
    // Imię i Nazwisko w jednym wierszu dwukolumnowym, e-mail poza nim (pełna szerokość).
    const row = screen.getByLabelText('Imię').closest('.sm\\:grid-cols-2');
    expect(row).toContainElement(screen.getByLabelText('Nazwisko'));
    expect(row).not.toContainElement(screen.getByLabelText('Adres e-mail'));
    // Jedyny fiolet w oknie: akcja główna; Anuluj neutralny.
    expect(screen.getByRole('button', { name: 'Anuluj' }).className).not.toMatch(/(^|\s)(bg|text)-accent/);
    expect(screen.getByRole('button', { name: 'Wyślij zaproszenie' }).className).toMatch(/bg-accent/);

    fireEvent.click(screen.getByRole('button', { name: 'Zamknij' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('pokazuje komunikat błędu z backendu (np. dział spoza organizacji) bez wywołania onCreated', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      json: async () => ({ message: 'Wybrany dział nie istnieje w tej organizacji.' }),
    });
    vi.stubGlobal('fetch', fetchMock);
    const onCreated = vi.fn();

    render(<InviteUserModal departments={departments} onClose={vi.fn()} onCreated={onCreated} />);

    fireEvent.change(screen.getByLabelText('Imię'), { target: { value: 'Jan' } });
    fireEvent.change(screen.getByLabelText('Nazwisko'), { target: { value: 'Kowalski' } });
    fireEvent.change(screen.getByLabelText('Adres e-mail'), { target: { value: 'nowy@test.pl' } });
    fireEvent.click(screen.getByRole('button', { name: 'Wyślij zaproszenie' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/nie istnieje w tej organizacji/i);
    expect(onCreated).not.toHaveBeenCalled();
  });

  describe('limit licencji (409 SEAT_LIMIT)', () => {
    const fillAndSubmit = () => {
      fireEvent.change(screen.getByLabelText('Imię'), { target: { value: 'Jan' } });
      fireEvent.change(screen.getByLabelText('Nazwisko'), { target: { value: 'Kowalski' } });
      fireEvent.change(screen.getByLabelText('Adres e-mail'), { target: { value: 'nowy@test.pl' } });
      fireEvent.click(screen.getByRole('button', { name: 'Wyślij zaproszenie' }));
    };
    const seatLimit = (over: Record<string, unknown> = {}) => ({
      ok: false,
      json: async () => ({
        code: 'SEAT_LIMIT',
        message: 'Brak wolnych licencji. Wykorzystano 10 z 10 licencji, zostało miejsc: 0. Aby dodać więcej osób, zmień plan w ustawieniach organizacji (/dashboard/settings).',
        settingsPath: '/dashboard/settings',
        ...over,
      }),
    });

    it('pokazuje komunikat z liczbą pozostałych miejsc i odsyłacz do ustawień (zmiana planu)', async () => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(seatLimit()));
      render(<InviteUserModal departments={departments} onClose={vi.fn()} onCreated={vi.fn()} />);

      fillAndSubmit();

      expect(await screen.findByRole('alert')).toHaveTextContent('zostało miejsc: 0');
      expect(screen.getByRole('link', { name: 'Przejdź do ustawień' })).toHaveAttribute('href', '/dashboard/settings');
    });

    it('odsyłacz tylko do ścieżki wewnątrz panelu: obcy adres z odpowiedzi nie tworzy linku', async () => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(seatLimit({ settingsPath: 'https://evil.example/plan' })));
      render(<InviteUserModal departments={departments} onClose={vi.fn()} onCreated={vi.fn()} />);

      fillAndSubmit();

      expect(await screen.findByRole('alert')).toHaveTextContent('zostało miejsc: 0');
      expect(screen.queryByRole('link', { name: 'Przejdź do ustawień' })).not.toBeInTheDocument();
    });

    it('zwykły błąd (inny kod) nie pokazuje odsyłacza do ustawień', async () => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, json: async () => ({ message: 'Nie można użyć tego adresu e-mail.', settingsPath: '/dashboard/settings' }) }));
      render(<InviteUserModal departments={departments} onClose={vi.fn()} onCreated={vi.fn()} />);

      fillAndSubmit();

      expect(await screen.findByRole('alert')).toHaveTextContent('Nie można użyć tego adresu e-mail.');
      expect(screen.queryByRole('link', { name: 'Przejdź do ustawień' })).not.toBeInTheDocument();
    });
  });

  it('panel ma ograniczoną wysokość z przewijaniem (mobile: długi formularz nie wychodzi poza ekran)', () => {
    render(<InviteUserModal departments={departments} onClose={vi.fn()} onCreated={vi.fn()} />);

    // Rolę dialog ma sam panel (wspólny Modal, D-223), tło jest jego rodzicem.
    const panel = screen.getByRole('dialog');
    expect(panel.className).toMatch(/max-h-\[92dvh\]/);
    expect(panel.className).toMatch(/overflow-y-auto/);
  });

  it('poniżej sm modal jest arkuszem przyklejonym do dołu ekranu (bez tła dookoła), od sm wyśrodkowany jak dziś', () => {
    render(<InviteUserModal departments={departments} onClose={vi.fn()} onCreated={vi.fn()} />);

    const backdropClasses = (screen.getByRole('dialog').parentElement as HTMLElement).className.split(' ');
    expect(backdropClasses).toContain('items-end');
    expect(backdropClasses).toContain('sm:items-center');
    expect(backdropClasses).toContain('p-0');
    expect(backdropClasses).toContain('sm:p-4');
  });

  it('przyciski w stopce dzielą pełną szerokość na telefonie (flex-wrap)', () => {
    render(<InviteUserModal departments={departments} onClose={vi.fn()} onCreated={vi.fn()} />);

    const footer = screen.getByRole('button', { name: 'Wyślij zaproszenie' }).closest('div') as HTMLElement;
    expect(footer.className.split(' ')).toContain('flex-wrap');
  });

  it('Escape zamyka modal', () => {
    const onClose = vi.fn();
    render(<InviteUserModal departments={departments} onClose={onClose} onCreated={vi.fn()} />);

    fireEvent.keyDown(document, { key: 'Escape' });

    expect(onClose).toHaveBeenCalled();
  });
});
