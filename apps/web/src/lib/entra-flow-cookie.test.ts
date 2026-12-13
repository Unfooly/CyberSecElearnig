// @vitest-environment node
import { describe, it, expect, vi, afterEach } from 'vitest';
import { headers, cookies } from 'next/headers';
import { POST as startLogin } from '@/app/api/auth/microsoft/start/route';
import { POST as startConnect } from '@/app/api/organization/sso/connect/start/route';
import { ENTRA_FLOW_COOKIE, parseEntraFlowCookie, parseEntraStart } from './entra-flow-cookie';

vi.mock('next/headers', () => ({ headers: vi.fn(), cookies: vi.fn() }));

const SAME_ORIGIN = { origin: 'http://localhost:3000', host: 'localhost:3000' };
const AUTHORIZATION_URL = 'https://login.microsoftonline.com/organizations/oauth2/v2.0/authorize?x=1';

function mockRequest(headerValues: Record<string, string>, accessToken?: string) {
  vi.mocked(headers).mockReturnValue({ get: (name: string) => headerValues[name.toLowerCase()] ?? null } as unknown as ReturnType<typeof headers>);
  vi.mocked(cookies).mockReturnValue({
    get: (name: string) => (name === 'access_token' && accessToken ? { name, value: accessToken } : undefined),
  } as unknown as ReturnType<typeof cookies>);
}

const apiResponse = (status: number, body: unknown) => ({ ok: status >= 200 && status < 300, status, json: async () => body });

describe('ciasteczko przepływu logowania Microsoft (D-322, D-324 pkt 7)', () => {
  const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  afterEach(() => {
    vi.unstubAllGlobals();
    consoleErrorSpy.mockClear();
  });

  it('start logowania: bilet WYŁĄCZNIE w ciasteczku httpOnly, SameSite=Lax, 10 min; przeglądarka dostaje sam adres Microsoftu', async () => {
    mockRequest(SAME_ORIGIN);
    const fetchMock = vi.fn().mockResolvedValue(apiResponse(200, { authorizationUrl: AUTHORIZATION_URL, ticket: 'bilet-1' }));
    vi.stubGlobal('fetch', fetchMock);

    const response = await startLogin();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ authorizationUrl: AUTHORIZATION_URL });
    const cookie = response.headers.getSetCookie().find((value) => value.startsWith(`${ENTRA_FLOW_COOKIE}=`));
    expect(cookie).toMatch(new RegExp(`^${ENTRA_FLOW_COOKIE}=login\\.bilet-1;`));
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=lax/i);
    expect(cookie).toMatch(/Max-Age=600/i);
    expect(cookie).toMatch(/Path=\//i);
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/auth\/entra\/start$/);
  });

  it('start podłączenia: z tokenem administratora, tryb connect; bez sesji 401 bez wołania API', async () => {
    mockRequest(SAME_ORIGIN, 'tok');
    const fetchMock = vi.fn().mockResolvedValue(apiResponse(200, { authorizationUrl: AUTHORIZATION_URL, ticket: 'bilet-2' }));
    vi.stubGlobal('fetch', fetchMock);

    const response = await startConnect();
    expect(response.headers.getSetCookie().some((value) => value.startsWith(`${ENTRA_FLOW_COOKIE}=connect.bilet-2;`))).toBe(true);
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer tok');

    fetchMock.mockClear();
    mockRequest(SAME_ORIGIN);
    expect((await startConnect()).status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('błąd API (503, 409) przechodzi ze statusem i kodem, bez ciasteczka; zły kształt = 502', async () => {
    mockRequest(SAME_ORIGIN, 'tok');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(apiResponse(409, { code: 'SSO_ALREADY_CONNECTED', message: 'Już podłączone.' })));
    const conflict = await startConnect();
    expect(conflict.status).toBe(409);
    expect((await conflict.json()).code).toBe('SSO_ALREADY_CONNECTED');
    expect(conflict.headers.getSetCookie()).toEqual([]);

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(apiResponse(200, { authorizationUrl: 'javascript:alert(1)', ticket: 'b' })));
    expect((await startLogin()).status).toBe(502);
  });

  it('parseEntraFlowCookie: tylko login/connect i bilet base64url', () => {
    expect(parseEntraFlowCookie('login.abc_-1')).toEqual({ mode: 'login', ticket: 'abc_-1' });
    expect(parseEntraFlowCookie('connect.abc')).toEqual({ mode: 'connect', ticket: 'abc' });
    for (const bad of [undefined, '', 'abc', 'admin.abc', 'login.', 'login.a b', 'login.a.b', `login.${'a'.repeat(2049)}`]) {
      expect(parseEntraFlowCookie(bad)).toBeNull();
    }
  });

  it('parseEntraStart: adres https (http tylko poza produkcją), bilet base64url', () => {
    expect(parseEntraStart({ authorizationUrl: AUTHORIZATION_URL, ticket: 't' })).toEqual({ authorizationUrl: AUTHORIZATION_URL, ticket: 't' });
    expect(parseEntraStart({ authorizationUrl: 'data:text/html,x', ticket: 't' })).toBeNull();
    expect(parseEntraStart({ authorizationUrl: AUTHORIZATION_URL, ticket: 'a;b' })).toBeNull();
    expect(parseEntraStart(null)).toBeNull();
  });
});
