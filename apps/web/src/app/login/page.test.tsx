import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import LoginPage from './page';

const pushMock = vi.fn();
const refreshMock = vi.fn();
let searchParams = new URLSearchParams();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock, refresh: refreshMock }),
  useSearchParams: () => searchParams,
}));

describe('LoginPage', () => {
  beforeEach(() => {
    pushMock.mockClear();
    refreshMock.mockClear();
    searchParams = new URLSearchParams();
  });
  // Podmienione location/fetch nie przeciekają do kolejnych testów, także gdy asercja się wywali.
  afterEach(() => vi.unstubAllGlobals());

  it('blokuje wysyłkę przy pustych polach i nie woła API', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    render(<LoginPage />);

    fireEvent.click(screen.getByRole('button', { name: /zaloguj się/i }));

    expect(await screen.findByText('Podaj adres e-mail.')).toBeInTheDocument();
    expect(screen.getByText('Podaj hasło.')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('logowanie z okienka dodatku Outlook (?po=outlook): powrót na STAŁĄ stronę łączenia, nie na redirectTo z odpowiedzi (D-285)', async () => {
    searchParams = new URLSearchParams({ po: 'outlook' });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ success: true, redirectTo: '/dashboard' }) }));
    const assign = vi.fn();
    vi.stubGlobal('location', { ...window.location, assign });
    render(<LoginPage />);

    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'a@firma.example' } });
    fireEvent.change(screen.getByLabelText('Hasło'), { target: { value: 'SuperSecret123!' } });
    fireEvent.click(screen.getByRole('button', { name: /zaloguj się/i }));

    await waitFor(() => expect(assign).toHaveBeenCalledWith('/outlook/connect.html'));
    expect(pushMock).not.toHaveBeenCalled();
  });

  it('inna wartość parametru po= nie zmienia przekierowania', async () => {
    searchParams = new URLSearchParams({ po: 'https://zla-strona.example' });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ success: true, redirectTo: '/dashboard' }) }));
    render(<LoginPage />);

    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'a@firma.example' } });
    fireEvent.change(screen.getByLabelText('Hasło'), { target: { value: 'SuperSecret123!' } });
    fireEvent.click(screen.getByRole('button', { name: /zaloguj się/i }));

    await waitFor(() => expect(pushMock).toHaveBeenCalledWith('/dashboard'));
  });

  it('blokuje wysyłkę przy niepoprawnym formacie e-mail', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    render(<LoginPage />);

    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'nie-email' } });
    fireEvent.change(screen.getByLabelText('Hasło'), { target: { value: 'haslo123' } });
    fireEvent.click(screen.getByRole('button', { name: /zaloguj się/i }));

    expect(await screen.findByText('Podaj poprawny adres e-mail.')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('woła /api/auth/login i przekierowuje na redirectTo z odpowiedzi po sukcesie', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: true, redirectTo: '/dashboard' }),
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<LoginPage />);

    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'admin@example.test' } });
    fireEvent.change(screen.getByLabelText('Hasło'), { target: { value: 'SuperSecret123!' } });
    fireEvent.click(screen.getByRole('button', { name: /zaloguj się/i }));

    await waitFor(() => expect(pushMock).toHaveBeenCalledWith('/dashboard'));

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/auth/login',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ email: 'admin@example.test', password: 'SuperSecret123!' }),
      }),
    );
  });

  it('pokazuje generyczny komunikat błędu logowania, bez wskazania, które pole jest złe', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({ message: 'Nieprawidłowy e-mail lub hasło' }),
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<LoginPage />);

    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'admin@example.test' } });
    fireEvent.change(screen.getByLabelText('Hasło'), { target: { value: 'zlehaslo' } });
    fireEvent.click(screen.getByRole('button', { name: /zaloguj się/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Nieprawidłowy e-mail lub hasło');
    expect(pushMock).not.toHaveBeenCalled();
  });

  it('pokazuje komunikat błędu połączenia, gdy fetch się nie uda', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error('network down'));
    vi.stubGlobal('fetch', fetchMock);
    render(<LoginPage />);

    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'admin@example.test' } });
    fireEvent.change(screen.getByLabelText('Hasło'), { target: { value: 'SuperSecret123!' } });
    fireEvent.click(screen.getByRole('button', { name: /zaloguj się/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/nie udało się połączyć/i);
    expect(pushMock).not.toHaveBeenCalled();
  });

  it('pokazuje baner sukcesu resetu hasła, gdy w URL jest ?reset=success', () => {
    searchParams = new URLSearchParams({ reset: 'success' });
    render(<LoginPage />);

    // Ten sam baner po aktywacji konta i po resecie hasła (B-190).
    expect(screen.getByRole('status')).toHaveTextContent('Hasło zapisane. Zaloguj się.');
  });

  it('nie pokazuje banera sukcesu bez parametru ?reset=success', () => {
    render(<LoginPage />);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('przy EMAIL_NOT_VERIFIED pokazuje komunikat i pozwala wysłać link weryfikacyjny ponownie', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 403,
        json: async () => ({ message: 'Adres e-mail nie został jeszcze potwierdzony.', code: 'EMAIL_NOT_VERIFIED' }),
      })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ message: 'Wysłaliśmy nowy link weryfikacyjny.' }) });
    vi.stubGlobal('fetch', fetchMock);
    render(<LoginPage />);

    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'jan@test.pl' } });
    fireEvent.change(screen.getByLabelText('Hasło'), { target: { value: 'SuperSecret123!' } });
    fireEvent.click(screen.getByRole('button', { name: /zaloguj się/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/nie został jeszcze potwierdzony/i);
    fireEvent.click(screen.getByRole('button', { name: /wyślij link weryfikacyjny ponownie/i }));

    await waitFor(() => expect(screen.getByText('Wysłaliśmy nowy link weryfikacyjny.')).toBeInTheDocument());
    expect(fetchMock).toHaveBeenLastCalledWith(
      '/api/auth/resend-verification',
      expect.objectContaining({ body: JSON.stringify({ email: 'jan@test.pl' }) }),
    );
    expect(pushMock).not.toHaveBeenCalled();
  });

  it('błąd ponownej wysyłki linku jest czerwonym alertem, nie zieloną ramką sukcesu (B-190)', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 403,
        json: async () => ({ message: 'Adres e-mail nie został jeszcze potwierdzony.', code: 'EMAIL_NOT_VERIFIED' }),
      })
      .mockResolvedValueOnce({ ok: false, status: 429, json: async () => ({ message: 'Zbyt wiele prób.' }) });
    vi.stubGlobal('fetch', fetchMock);
    render(<LoginPage />);

    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'jan@test.pl' } });
    fireEvent.change(screen.getByLabelText('Hasło'), { target: { value: 'SuperSecret123!' } });
    fireEvent.click(screen.getByRole('button', { name: /zaloguj się/i }));
    await screen.findByRole('alert');
    fireEvent.click(screen.getByRole('button', { name: /wyślij link weryfikacyjny ponownie/i }));

    const message = await screen.findByText('Zbyt wiele prób.');
    expect(message).toHaveAttribute('role', 'alert');
    expect(message).toHaveClass('bg-danger-soft');
  });

  it('bez EMAIL_NOT_VERIFIED (zwykły błąd logowania) nie pokazuje przycisku ponownej wysyłki', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: false, status: 401, json: async () => ({ message: 'Nieprawidłowy e-mail lub hasło' }) }),
    );
    render(<LoginPage />);

    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'jan@test.pl' } });
    fireEvent.change(screen.getByLabelText('Hasło'), { target: { value: 'SuperSecret123!' } });
    fireEvent.click(screen.getByRole('button', { name: /zaloguj się/i }));

    await screen.findByRole('alert');
    expect(screen.queryByRole('button', { name: /wyślij link weryfikacyjny/i })).not.toBeInTheDocument();
  });

  it('ma link do /forgot-password (bez formy rodzajowej)', () => {
    render(<LoginPage />);
    expect(screen.getByRole('link', { name: 'Nie pamiętasz hasła?' })).toHaveAttribute('href', '/forgot-password');
  });

  it('ma link do /register', () => {
    render(<LoginPage />);
    expect(screen.getByRole('link', { name: /załóż organizację/i })).toHaveAttribute('href', '/register');
  });

  it('„Zaloguj kontem Microsoft”: start przez BFF i przejście na adres Microsoftu z odpowiedzi (D-322)', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ authorizationUrl: 'https://login.microsoftonline.com/organizations/x' }) });
    vi.stubGlobal('fetch', fetchMock);
    const assign = vi.fn();
    vi.stubGlobal('location', { ...window.location, assign });
    render(<LoginPage />);

    fireEvent.click(screen.getByRole('button', { name: 'Zaloguj kontem Microsoft' }));

    await waitFor(() => expect(assign).toHaveBeenCalledWith('https://login.microsoftonline.com/organizations/x'));
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/microsoft/start', { method: 'POST' });
  });

  it('logowanie Microsoft niedostępne: komunikat z odpowiedzi, przycisk znów aktywny', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, json: async () => ({ message: 'Logowanie kontem Microsoft jest chwilowo niedostępne.' }) }));
    render(<LoginPage />);

    fireEvent.click(screen.getByRole('button', { name: 'Zaloguj kontem Microsoft' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('chwilowo niedostępne');
    expect(screen.getByRole('button', { name: 'Zaloguj kontem Microsoft' })).toBeEnabled();
  });

  it('?sso=blad po powrocie od Microsoftu: nasz stały komunikat; nieznana wartość - nic', () => {
    searchParams = new URLSearchParams({ sso: 'blad' });
    const { unmount } = render(<LoginPage />);
    expect(screen.getByRole('alert')).toHaveTextContent('Nie udało się zalogować kontem Microsoft.');
    unmount();

    searchParams = new URLSearchParams({ sso: '<b>Twoje hasło wygasło</b>' });
    render(<LoginPage />);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it.each(['__proto__', 'toString', 'constructor', 'sesja', 'podlaczono'])('?sso=%s: brak komunikatu, ekran działa', (value) => {
    searchParams = new URLSearchParams({ sso: value });
    render(<LoginPage />);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Zaloguj kontem Microsoft' })).toBeInTheDocument();
  });

  it.each(['//evil.com', '/\evil.com', '/\t/evil.com', 'https://evil.com', 'javascript:alert(1)', undefined])(
    'wrogie redirectTo %j nie powoduje wyjścia poza aplikację - fallback /courses',
    async (redirectTo) => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ success: true, redirectTo }) }));
      render(<LoginPage />);

      fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'user@example.test' } });
      fireEvent.change(screen.getByLabelText('Hasło'), { target: { value: 'SuperSecret123!' } });
      fireEvent.click(screen.getByRole('button', { name: /zaloguj się/i }));

      await waitFor(() => expect(pushMock).toHaveBeenCalledWith('/courses'));
      expect(pushMock).toHaveBeenCalledTimes(1);
    },
  );
});
