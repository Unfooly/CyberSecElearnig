import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import MicrosoftSsoSettings from './MicrosoftSsoSettings';
import type { SsoStatus } from '@/lib/sso-status';

const refreshMock = vi.fn();
let searchParams = new URLSearchParams();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: refreshMock, push: vi.fn() }),
  useSearchParams: () => searchParams,
}));

const CONNECTED: SsoStatus = { available: true, connected: true, requireSso: false, connectedAt: '2026-12-14T10:00:00.000Z' };
const DISCONNECTED: SsoStatus = { available: true, connected: false, requireSso: false, connectedAt: null };

const json = (status: number, body: unknown) => ({ ok: status >= 200 && status < 300, status, json: async () => body });

describe('MicrosoftSsoSettings (D-322)', () => {
  beforeEach(() => {
    refreshMock.mockClear();
    searchParams = new URLSearchParams();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('niepodłączone: „Podłącz Microsoft 365” startuje podłączenie i przechodzi na adres Microsoftu', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json(200, { authorizationUrl: 'https://login.microsoftonline.com/x' }));
    vi.stubGlobal('fetch', fetchMock);
    const assign = vi.fn();
    vi.stubGlobal('location', { ...window.location, assign });
    render(<MicrosoftSsoSettings initialStatus={DISCONNECTED} />);

    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Podłącz Microsoft 365' }));

    await waitFor(() => expect(assign).toHaveBeenCalledWith('https://login.microsoftonline.com/x'));
    expect(fetchMock).toHaveBeenCalledWith('/api/organization/sso/connect/start', { method: 'POST' });
  });

  it('nieskonfigurowane na instalacji: wyjaśnienie, bez przycisków; błąd wczytania: komunikat', () => {
    const { unmount } = render(<MicrosoftSsoSettings initialStatus={{ ...DISCONNECTED, available: false }} />);
    expect(screen.getByText(/nie jest jeszcze włączone/)).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    unmount();

    render(<MicrosoftSsoSettings initialStatus={null} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Nie udało się wczytać ustawień logowania.');
  });

  it('podłączone: przełącznik „Wymagaj” zapisuje od razu (PATCH) i odświeża historię', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json(200, { ...CONNECTED, requireSso: true }));
    vi.stubGlobal('fetch', fetchMock);
    render(<MicrosoftSsoSettings initialStatus={CONNECTED} />);

    fireEvent.click(screen.getByRole('switch', { name: /Wymagaj logowania kontem Microsoft/ }));

    await waitFor(() => expect(screen.getByRole('switch', { name: /Wymagaj logowania kontem Microsoft/ })).toBeChecked());
    expect(fetchMock).toHaveBeenCalledWith('/api/organization/sso', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requireSso: true }),
    });
    expect(screen.getByText('Pracownicy logują się teraz wyłącznie kontem Microsoft.')).toBeInTheDocument();
    expect(refreshMock).toHaveBeenCalled();
  });

  it('błąd zapisu przełącznika: komunikat, stan bez zmian', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(500, { message: 'Błąd serwera.' })));
    render(<MicrosoftSsoSettings initialStatus={CONNECTED} />);

    fireEvent.click(screen.getByRole('switch', { name: /Wymagaj logowania kontem Microsoft/ }));

    expect(await screen.findByText('Błąd serwera.')).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: /Wymagaj logowania kontem Microsoft/ })).not.toBeChecked();
  });

  it('odłączenie: dopiero po potwierdzeniu w oknie (DELETE), potem przycisk podłączenia', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json(200, DISCONNECTED));
    vi.stubGlobal('fetch', fetchMock);
    render(<MicrosoftSsoSettings initialStatus={CONNECTED} />);

    fireEvent.click(screen.getByRole('button', { name: 'Odłącz' }));
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Tak, odłącz' }));

    expect(await screen.findByRole('button', { name: 'Podłącz Microsoft 365' })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith('/api/organization/sso', { method: 'DELETE' });
  });

  it('powrót z podłączania (?sso=): nasz komunikat; nieznana wartość - nic', () => {
    searchParams = new URLSearchParams({ sso: 'podlaczono' });
    const { unmount } = render(<MicrosoftSsoSettings initialStatus={CONNECTED} />);
    expect(screen.getByText('Logowanie kontem Microsoft jest podłączone.')).toBeInTheDocument();
    unmount();

    searchParams = new URLSearchParams({ sso: 'sesja' });
    const second = render(<MicrosoftSsoSettings initialStatus={DISCONNECTED} />);
    expect(screen.getByText(/sesja wygasła w trakcie podłączania/)).toBeInTheDocument();
    second.unmount();

    searchParams = new URLSearchParams({ sso: '__proto__' });
    const third = render(<MicrosoftSsoSettings initialStatus={DISCONNECTED} />);
    expect(screen.getByRole('button', { name: 'Podłącz Microsoft 365' })).toBeInTheDocument();
    third.unmount();

    searchParams = new URLSearchParams({ sso: 'wstrzykniety tekst' });
    render(<MicrosoftSsoSettings initialStatus={DISCONNECTED} />);
    expect(screen.queryByText('wstrzykniety tekst')).not.toBeInTheDocument();
  });
});
