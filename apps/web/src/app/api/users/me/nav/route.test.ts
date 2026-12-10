import { describe, it, expect, vi, afterEach } from 'vitest';
import { cookies } from 'next/headers';
import { GET } from './route';
import { API_URL } from '@/lib/config';
import { sanitizeNavSummary } from '@/lib/nav-summary';

vi.mock('next/headers', () => ({
  cookies: vi.fn(),
}));

function mockCookie(value: string | undefined) {
  vi.mocked(cookies).mockReturnValue({
    get: () => (value === undefined ? undefined : { name: 'access_token', value }),
  } as unknown as ReturnType<typeof cookies>);
}

describe('GET /api/users/me/nav (D-298)', () => {
  const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

  afterEach(() => {
    vi.unstubAllGlobals();
    consoleErrorSpy.mockClear();
  });

  it('401 bez wołania backendu, gdy brak cookie access_token', async () => {
    mockCookie(undefined);
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const response = await GET();

    expect(response.status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('woła apps/api z tokenem; do przeglądarki WYŁĄCZNIE pięć pól (nazwisko i e-mail odcięte), no-store', async () => {
    mockCookie('access-token-value');
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ firstName: 'Anna', lastInitial: 'K', level: 4, newReports: 2, rankingEnabled: true, lastName: 'Kowalska', email: 'a@x.test', organizationId: 'org' }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const response = await GET();

    expect(fetchMock).toHaveBeenCalledWith(
      `${API_URL}/users/me/nav`,
      expect.objectContaining({ headers: expect.objectContaining({ Authorization: 'Bearer access-token-value' }) }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(await response.json()).toEqual({ firstName: 'Anna', lastInitial: 'K', level: 4, newReports: 2, rankingEnabled: true });
  });

  it('błąd API (organizacja PENDING): status przekazany, z treści tylko komunikat i kod', async () => {
    mockCookie('access-token-value');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 403,
        json: async () => ({ message: 'Zablokowane', code: 'ORGANIZATION_PENDING_DOMAIN_VERIFICATION', stack: 'sekret', email: 'a@x.test' }),
      }),
    );

    const response = await GET();

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ message: 'Zablokowane', code: 'ORGANIZATION_PENDING_DOMAIN_VERIFICATION' });
  });

  it('502 przy błędzie połączenia z API', async () => {
    mockCookie('access-token-value');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('ECONNREFUSED')));

    const response = await GET();

    expect(response.status).toBe(502);
    expect(consoleErrorSpy).toHaveBeenCalled();
  });
});

describe('sanitizeNavSummary', () => {
  it.each([
    [null, { firstName: null, lastInitial: null, level: null, newReports: null, rankingEnabled: null }],
    [
      { firstName: '  ', lastInitial: '', level: -1, newReports: 1.5, rankingEnabled: 'tak' },
      { firstName: null, lastInitial: null, level: null, newReports: null, rankingEnabled: null },
    ],
    [
      { firstName: ' Ewa ', lastInitial: 'Ł', level: 0, newReports: '3', rankingEnabled: false },
      { firstName: 'Ewa', lastInitial: 'Ł', level: 0, newReports: null, rankingEnabled: false },
    ],
    [
      { firstName: 7, lastInitial: { x: 1 }, level: Number.NaN, newReports: 0, rankingEnabled: true },
      { firstName: null, lastInitial: null, level: null, newReports: 0, rankingEnabled: true },
    ],
  ])('%j → %j', (input, expected) => {
    expect(sanitizeNavSummary(input)).toEqual(expected);
  });
});
