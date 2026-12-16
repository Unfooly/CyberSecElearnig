import { describe, it, expect, vi, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import { cookies } from 'next/headers';
import { GET as getCalendar } from './calendar/route';
import { GET as getUsersStatus } from './users-status/route';
import { GET as getExport } from './export/route';
import { GET as getRiskPeople } from './risk/people/route';
import { GET as getRiskGroupPeople } from './risk-groups/people/route';

vi.mock('next/headers', () => ({ cookies: vi.fn() }));

function mockCookie(value: string | undefined) {
  vi.mocked(cookies).mockReturnValue({
    get: () => (value === undefined ? undefined : { name: 'access_token', value }),
  } as unknown as ReturnType<typeof cookies>);
}

describe('BFF /api/dashboard/*', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('users-status: 401 bez cookie i bez wywołania backendu', async () => {
    mockCookie(undefined);
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const response = await getUsersStatus(new NextRequest('http://localhost/api/dashboard/users-status'));

    expect(response.status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('users-status: przekazuje query i Bearer do backendu', async () => {
    mockCookie('tok');
    const fetchMock = vi.fn().mockResolvedValue({ status: 200, json: async () => ({ items: [] }) });
    vi.stubGlobal('fetch', fetchMock);

    const response = await getUsersStatus(new NextRequest('http://localhost/api/dashboard/users-status?page=2&search=jan'));

    expect(response.status).toBe(200);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain('/dashboard/users-status?page=2&search=jan');
    expect(init.headers.Authorization).toBe('Bearer tok');
  });

  it('users-status: 502 przy awarii sieci', async () => {
    mockCookie('tok');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('down')));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    expect((await getUsersStatus(new NextRequest('http://localhost/api/dashboard/users-status'))).status).toBe(502);
  });

  it('calendar (D-350): 401 bez cookie; przekazuje tylko `month` i Bearer; status backendu 1:1; 502 przy awarii; zawsze no-store', async () => {
    const request = () => new NextRequest('http://localhost/api/dashboard/calendar?month=2026-11%26x%3D1&organizationId=inna');
    mockCookie(undefined);
    const unused = vi.fn();
    vi.stubGlobal('fetch', unused);
    const anonymous = await getCalendar(request());
    expect(anonymous.status).toBe(401);
    expect(anonymous.headers.get('cache-control')).toBe('no-store');
    expect(unused).not.toHaveBeenCalled();

    mockCookie('tok');
    const fetchMock = vi.fn().mockResolvedValue({ status: 400, json: async () => ({ message: 'Nieprawidłowy miesiąc' }) });
    vi.stubGlobal('fetch', fetchMock);
    const rejected = await getCalendar(request());
    expect(rejected.status).toBe(400);
    expect(rejected.headers.get('cache-control')).toBe('no-store');
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/\/dashboard\/calendar\?month=2026-11%26x%3D1$/);
    expect(init.headers.Authorization).toBe('Bearer tok');

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('down')));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const down = await getCalendar(request());
    expect(down.status).toBe(502);
    expect(down.headers.get('cache-control')).toBe('no-store');
  });

  it('risk/people (D-230): 401 bez cookie i bez backendu; stała ścieżka z Bearer; 403 z kodem przekazany; zawsze no-store', async () => {
    mockCookie(undefined);
    const unused = vi.fn();
    vi.stubGlobal('fetch', unused);
    const anonymous = await getRiskPeople();
    expect(anonymous.status).toBe(401);
    expect(anonymous.headers.get('cache-control')).toBe('no-store');
    expect(unused).not.toHaveBeenCalled();

    mockCookie('tok');
    const fetchMock = vi.fn().mockResolvedValue({ status: 403, json: async () => ({ code: 'PERSONAL_RESULTS_DISABLED' }) });
    vi.stubGlobal('fetch', fetchMock);
    const response = await getRiskPeople();

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ code: 'PERSONAL_RESULTS_DISABLED' });
    expect(response.headers.get('cache-control')).toBe('no-store');
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/\/dashboard\/risk\/people$/);
    expect(init.headers.Authorization).toBe('Bearer tok');
  });

  it('risk-groups/people (D-239): 401 bez cookie i bez backendu; stała ścieżka z Bearer; 403 z kodem przekazany; zawsze no-store', async () => {
    mockCookie(undefined);
    const unused = vi.fn();
    vi.stubGlobal('fetch', unused);
    const anonymous = await getRiskGroupPeople();
    expect(anonymous.status).toBe(401);
    expect(anonymous.headers.get('cache-control')).toBe('no-store');
    expect(unused).not.toHaveBeenCalled();

    mockCookie('tok');
    const fetchMock = vi.fn().mockResolvedValue({ status: 403, json: async () => ({ code: 'PERSONAL_RESULTS_DISABLED' }) });
    vi.stubGlobal('fetch', fetchMock);
    const response = await getRiskGroupPeople();

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ code: 'PERSONAL_RESULTS_DISABLED' });
    expect(response.headers.get('cache-control')).toBe('no-store');
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/\/dashboard\/risk-groups\/people$/);
    expect(init.headers.Authorization).toBe('Bearer tok');
  });

  it('export: 401 bez cookie', async () => {
    mockCookie(undefined);
    expect((await getExport()).status).toBe(401);
  });

  it('export: przekazuje CSV i Content-Disposition z backendu', async () => {
    mockCookie('tok');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        text: async () => 'a,b\n1,2\n',
        headers: new Headers({
          'content-type': 'text/csv; charset=utf-8',
          'content-disposition': 'attachment; filename="raport-organizacja.csv"',
        }),
      }),
    );

    const response = await getExport();

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/csv');
    expect(response.headers.get('content-disposition')).toContain('raport-organizacja.csv');
    expect(await response.text()).toBe('a,b\n1,2\n');
  });

  it('export: przekazuje błąd backendu (np. 403) zamiast pliku, z no-store (D-279)', async () => {
    mockCookie('tok');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 403, json: async () => ({ code: 'PERSONAL_RESULTS_DISABLED' }) }));

    const response = await getExport();
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ code: 'PERSONAL_RESULTS_DISABLED' });
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('content-disposition')).toBeNull();
  });

  it('users-status (D-279): zawsze no-store - sukces, 403 z kodem, 401 i 502', async () => {
    mockCookie(undefined);
    expect((await getUsersStatus(new NextRequest('http://localhost/api/dashboard/users-status'))).headers.get('cache-control')).toBe('no-store');

    mockCookie('tok');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ status: 200, json: async () => ({ items: [] }) }));
    expect((await getUsersStatus(new NextRequest('http://localhost/api/dashboard/users-status'))).headers.get('cache-control')).toBe('no-store');

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ status: 403, json: async () => ({ code: 'PERSONAL_RESULTS_DISABLED' }) }));
    const denied = await getUsersStatus(new NextRequest('http://localhost/api/dashboard/users-status'));
    expect(denied.status).toBe(403);
    expect(await denied.json()).toEqual({ code: 'PERSONAL_RESULTS_DISABLED' });
    expect(denied.headers.get('cache-control')).toBe('no-store');

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('down')));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect((await getUsersStatus(new NextRequest('http://localhost/api/dashboard/users-status'))).headers.get('cache-control')).toBe('no-store');
  });
});
