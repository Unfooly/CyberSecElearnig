import { describe, it, expect, vi, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import { cookies, headers } from 'next/headers';
import { GET, PUT } from './route';
import { GET as GET_HISTORY } from './history/route';
import { API_URL } from '@/lib/config';

vi.mock('next/headers', () => ({ cookies: vi.fn(), headers: vi.fn() }));

function mockSession(origin = 'http://localhost:3000') {
  vi.mocked(cookies).mockReturnValue({ get: () => ({ name: 'access_token', value: 'token-a' }) } as unknown as ReturnType<typeof cookies>);
  const values: Record<string, string> = { origin, host: 'localhost:3000' };
  vi.mocked(headers).mockReturnValue({ get: (name: string) => values[name.toLowerCase()] ?? null } as unknown as ReturnType<typeof headers>);
}

const putRequest = (body: unknown) =>
  new NextRequest('http://localhost:3000/api/dashboard/risk-groups/reactions', {
    method: 'PUT',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  });

describe('BFF /api/dashboard/risk-groups/reactions (D-244)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('PUT przekazuje wyłącznie grupę, przełącznik i cel (obce pola odpadają; pominięty cel nie jest dopisywany)', async () => {
    mockSession();
    const fetchMock = vi.fn().mockResolvedValue({ status: 200, json: async () => ({ groups: [] }) });
    vi.stubGlobal('fetch', fetchMock);

    const response = await PUT(
      putRequest({
        organizationId: 'org-b',
        items: [
          { group: 'FIRST_CLICK', enabled: true, courseId: 'c1', organizationId: 'org-b' },
          { group: 'NEW_EMPLOYEES', enabled: false, pathId: null },
          { group: 'OVERDUE_TRAINING', enabled: true },
        ],
      }),
    );

    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledWith(
      `${API_URL}/dashboard/risk-groups/reactions`,
      expect.objectContaining({ method: 'PUT', headers: expect.objectContaining({ Authorization: 'Bearer token-a' }) }),
    );
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      items: [
        { group: 'FIRST_CLICK', enabled: true, courseId: 'c1' },
        { group: 'NEW_EMPLOYEES', enabled: false, pathId: null },
        { group: 'OVERDUE_TRAINING', enabled: true },
      ],
    });
  });

  it.each([
    ['brak items', {}],
    ['pusta lista', { items: [] }],
    ['nieznana grupa', { items: [{ group: 'MANAGEMENT_NIS2', enabled: true }] }],
    ['enabled nie boolean', { items: [{ group: 'FIRST_CLICK', enabled: 'tak' }] }],
    ['niebezpieczny identyfikator kursu', { items: [{ group: 'FIRST_CLICK', enabled: true, courseId: '../users' }] }],
    ['za dużo wpisów', { items: Array.from({ length: 5 }, () => ({ group: 'FIRST_CLICK', enabled: false })) }],
    ['wpis nie jest obiektem', { items: ['FIRST_CLICK'] }],
  ])('PUT 400 bez wołania API: %s', async (_label, body) => {
    mockSession();
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    expect((await PUT(putRequest(body))).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('PUT z obcym Origin - 403 bez wołania API', async () => {
    mockSession('https://evil.example');
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    expect((await PUT(putRequest({ items: [{ group: 'OVERDUE_TRAINING', enabled: true }] }))).status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('GET ustawień i historii - stałe ścieżki API, bez cache', async () => {
    mockSession();
    const fetchMock = vi.fn().mockResolvedValue({ status: 200, json: async () => [] });
    vi.stubGlobal('fetch', fetchMock);
    const settings = await GET();
    const history = await GET_HISTORY();
    expect(fetchMock.mock.calls.map((call) => call[0])).toEqual([`${API_URL}/dashboard/risk-groups/reactions`, `${API_URL}/dashboard/risk-groups/reactions/history`]);
    expect(settings.headers.get('Cache-Control')).toBe('no-store');
    expect(history.headers.get('Cache-Control')).toBe('no-store');
  });
});
