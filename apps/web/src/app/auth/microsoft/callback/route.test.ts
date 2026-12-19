// @vitest-environment node
import { describe, it, expect, vi, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from './route';
import { ENTRA_FLOW_COOKIE } from '@/lib/entra-flow-cookie';

vi.mock('next/headers', () => ({ headers: vi.fn(() => new Headers()) }));

const TICKET = 'Bilet_przeplywu-1';
const STATE = 'S'.repeat(43);

function jwt(payload: Record<string, unknown>): string {
  const full = { sub: 'u1', organizationId: 'o1', email: 'a@firma.example', exp: 4_000_000_000, ...payload };
  return `h.${Buffer.from(JSON.stringify(full)).toString('base64url')}.s`;
}

function request(query: string, cookies: Record<string, string> = {}): NextRequest {
  const cookieHeader = Object.entries(cookies)
    .map(([name, value]) => `${name}=${value}`)
    .join('; ');
  return new NextRequest(`http://localhost:3000/auth/microsoft/callback${query}`, { headers: cookieHeader ? { cookie: cookieHeader } : {} });
}

const apiResponse = (status: number, body: unknown) => ({ ok: status >= 200 && status < 300, status, json: async () => body });

function setCookies(response: Response): string[] {
  return response.headers.getSetCookie();
}

const flowCleared = (response: Response) =>
  setCookies(response).some((cookie) => cookie.startsWith(`${ENTRA_FLOW_COOKIE}=;`) && /Max-Age=0/i.test(cookie));

describe('GET /auth/microsoft/callback (D-322)', () => {
  const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  afterEach(() => {
    vi.unstubAllGlobals();
    consoleErrorSpy.mockClear();
  });

  it('logowanie: kod, state i bilet z CIASTECZKA trafiają do API; sesja w ciasteczkach, strona startowa roli, bilet skasowany', async () => {
    const fetchMock = vi.fn().mockResolvedValue(apiResponse(200, { accessToken: jwt({ role: 'EMPLOYEE' }), refreshToken: 'r1' }));
    vi.stubGlobal('fetch', fetchMock);

    const response = await GET(request(`?code=kod-1&state=${STATE}`, { [ENTRA_FLOW_COOKIE]: `login.${TICKET}` }));

    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe('/courses');
    expect(response.headers.get('referrer-policy')).toBe('no-referrer');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/auth\/entra\/callback$/);
    expect(JSON.parse(init.body)).toEqual({ code: 'kod-1', state: STATE, ticket: TICKET });
    expect(setCookies(response).some((cookie) => cookie.startsWith('access_token=h.'))).toBe(true);
    expect(setCookies(response).some((cookie) => cookie.startsWith('refresh_token=r1'))).toBe(true);
    expect(flowCleared(response)).toBe(true);
  });

  it('za reverse proxy (request.url = wewnętrzny 0.0.0.0:3000) przekierowanie jest względne, bez adresu serwera', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(apiResponse(200, {})));
    const internal = new NextRequest(`https://0.0.0.0:3000/auth/microsoft/callback?code=k&state=${STATE}`, {
      headers: { cookie: `${ENTRA_FLOW_COOKIE}=connect.${TICKET}; access_token=tok`, host: 'unfooly.com', 'x-forwarded-host': 'unfooly.com' },
    });
    const response = await GET(internal);
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe('/dashboard/settings?sekcja=bezpieczenstwo&sso=podlaczono');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('referrer-policy')).toBe('no-referrer');
    expect(flowCleared(response)).toBe(true);
  });

  it('ORG_ADMIN po zalogowaniu trafia na /dashboard', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(apiResponse(200, { accessToken: jwt({ role: 'ORG_ADMIN' }), refreshToken: 'r1' })));
    const response = await GET(request(`?code=k&state=${STATE}`, { [ENTRA_FLOW_COOKIE]: `login.${TICKET}` }));
    expect(response.headers.get('location')).toBe('/dashboard');
  });

  it('porażka logowania: /login?sso=blad, bez ciasteczek sesji (treść komunikatu z API nie trafia do adresu)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(apiResponse(401, { code: 'SSO_FAILED', message: 'cokolwiek' })));
    const response = await GET(request(`?code=k&state=${STATE}`, { [ENTRA_FLOW_COOKIE]: `login.${TICKET}` }));
    expect(response.headers.get('location')).toBe('/login?sso=blad');
    expect(setCookies(response).some((cookie) => cookie.startsWith('access_token='))).toBe(false);
    expect(flowCleared(response)).toBe(true);
  });

  it('503 albo awaria sieci: sso=niedostepne; zły kształt odpowiedzi 200: niedostepne bez sesji', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(apiResponse(503, { code: 'SSO_UNAVAILABLE' })));
    expect((await GET(request(`?code=k&state=${STATE}`, { [ENTRA_FLOW_COOKIE]: `login.${TICKET}` }))).headers.get('location')).toMatch(
      /sso=niedostepne$/,
    );
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('ECONNREFUSED')));
    expect((await GET(request(`?code=k&state=${STATE}`, { [ENTRA_FLOW_COOKIE]: `login.${TICKET}` }))).headers.get('location')).toMatch(
      /sso=niedostepne$/,
    );
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(apiResponse(200, { ok: true })));
    const response = await GET(request(`?code=k&state=${STATE}`, { [ENTRA_FLOW_COOKIE]: `login.${TICKET}` }));
    expect(response.headers.get('location')).toMatch(/sso=niedostepne$/);
    expect(setCookies(response).some((cookie) => cookie.startsWith('access_token='))).toBe(false);
  });

  it.each([
    ['bez ciasteczka przepływu (np. inna przeglądarka, login CSRF z cudzym kodem)', `?code=k&state=${STATE}`, {}],
    ['ciasteczko o złym kształcie', `?code=k&state=${STATE}`, { [ENTRA_FLOW_COOKIE]: 'inny.tryb' }],
    ['bez kodu', `?state=${STATE}`, { [ENTRA_FLOW_COOKIE]: `login.${TICKET}` }],
  ])('%s: /login?sso=blad bez wołania API', async (_name, query, cookies) => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const response = await GET(request(query, cookies));
    expect(response.headers.get('location')).toBe('/login?sso=blad');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('błąd od Microsoftu (anulowanie): sso=anulowano bez wołania API', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const response = await GET(request('?error=access_denied&error_description=x', { [ENTRA_FLOW_COOKIE]: `login.${TICKET}` }));
    expect(response.headers.get('location')).toBe('/login?sso=anulowano');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('podłączenie: API z tokenem administratora, powrót do ustawień z wynikiem; bez sesji - ekran logowania', async () => {
    const fetchMock = vi.fn().mockResolvedValue(apiResponse(200, { connected: true }));
    vi.stubGlobal('fetch', fetchMock);
    const response = await GET(request(`?code=k&state=${STATE}`, { [ENTRA_FLOW_COOKIE]: `connect.${TICKET}`, access_token: 'tok-admina' }));
    expect(response.headers.get('location')).toBe('/dashboard/settings?sekcja=bezpieczenstwo&sso=podlaczono');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/organization\/sso\/connect\/callback$/);
    expect(init.headers.Authorization).toBe('Bearer tok-admina');
    expect(flowCleared(response)).toBe(true);
    // Podłączenie nie ustawia sesji.
    expect(setCookies(response).some((cookie) => cookie.startsWith('access_token='))).toBe(false);

    fetchMock.mockClear();
    const noSession = await GET(request(`?code=k&state=${STATE}`, { [ENTRA_FLOW_COOKIE]: `connect.${TICKET}` }));
    expect(noSession.headers.get('location')).toBe('/login?sso=blad');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('podłączenie nieudane albo anulowane: wynik w ustawieniach', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(apiResponse(400, { code: 'SSO_CONNECT_FAILED' })));
    const failed = await GET(request(`?code=k&state=${STATE}`, { [ENTRA_FLOW_COOKIE]: `connect.${TICKET}`, access_token: 't' }));
    expect(failed.headers.get('location')).toBe('/dashboard/settings?sekcja=bezpieczenstwo&sso=blad');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(apiResponse(401, { message: 'Unauthorized' })));
    const expired = await GET(request(`?code=k&state=${STATE}`, { [ENTRA_FLOW_COOKIE]: `connect.${TICKET}`, access_token: 'stary' }));
    expect(expired.headers.get('location')).toBe('/dashboard/settings?sekcja=bezpieczenstwo&sso=sesja');
    const cancelled = await GET(request('?error=access_denied', { [ENTRA_FLOW_COOKIE]: `connect.${TICKET}`, access_token: 't' }));
    expect(cancelled.headers.get('location')).toBe('/dashboard/settings?sekcja=bezpieczenstwo&sso=anulowano');
  });
});
