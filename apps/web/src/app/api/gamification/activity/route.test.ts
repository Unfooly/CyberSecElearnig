import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { cookies, headers } from 'next/headers';
import { GET } from './route';
import { API_URL } from '@/lib/config';

vi.mock('next/headers', () => ({ cookies: vi.fn(), headers: vi.fn() }));

const SAME_ORIGIN = { origin: 'http://localhost:3000', host: 'localhost:3000' };

function mockSession(token: string | undefined) {
  vi.mocked(cookies).mockReturnValue({
    get: () => (token === undefined ? undefined : { name: 'access_token', value: token }),
  } as unknown as ReturnType<typeof cookies>);
  vi.mocked(headers).mockReturnValue({ get: (name: string) => (SAME_ORIGIN as Record<string, string>)[name.toLowerCase()] ?? null } as unknown as ReturnType<typeof headers>);
}

const request = (query = '') => new NextRequest(`http://localhost:3000/api/gamification/activity${query}`);

describe('GET /api/gamification/activity (D-307)', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockResolvedValue({ status: 200, json: async () => ({ items: [], nextCursor: null }) });
    vi.stubGlobal('fetch', fetchMock);
    mockSession('access-token-value');
  });
  afterEach(() => vi.unstubAllGlobals());

  it('401 bez sesji, bez wołania API', async () => {
    mockSession(undefined);
    expect((await GET(request())).status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('przekazuje kursor zakodowany, z tokenem z ciasteczka; bez kursora - pierwsza strona', async () => {
    const cursor = '2026-12-11T09:00:00.000Z|BADGE:abc';
    const response = await GET(request(`?before=${encodeURIComponent(cursor)}`));
    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledWith(
      `${API_URL}/gamification/activity?before=${encodeURIComponent(cursor)}`,
      expect.objectContaining({ method: 'GET', headers: expect.objectContaining({ Authorization: 'Bearer access-token-value' }) }),
    );
    await GET(request());
    expect(fetchMock.mock.calls[1][0]).toBe(`${API_URL}/gamification/activity`);
  });

  it('pusty albo za długi kursor - 400 bez wołania API; obce parametry nie idą dalej', async () => {
    expect((await GET(request('?before='))).status).toBe(400);
    expect((await GET(request(`?before=${'x'.repeat(121)}`))).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
    await GET(request('?userId=someone-else'));
    expect(fetchMock.mock.calls[0][0]).toBe(`${API_URL}/gamification/activity`);
  });
});
