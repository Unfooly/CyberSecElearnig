import { describe, it, expect, vi, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import { cookies, headers } from 'next/headers';
import { PUT } from './route';
import { API_URL } from '@/lib/config';

vi.mock('next/headers', () => ({ cookies: vi.fn(), headers: vi.fn() }));

function mockSession(origin = 'http://localhost:3000') {
  vi.mocked(cookies).mockReturnValue({ get: () => ({ name: 'access_token', value: 'token-a' }) } as unknown as ReturnType<typeof cookies>);
  const values: Record<string, string> = { origin, host: 'localhost:3000' };
  vi.mocked(headers).mockReturnValue({ get: (name: string) => values[name.toLowerCase()] ?? null } as unknown as ReturnType<typeof headers>);
}

const putRequest = (body: unknown) =>
  new NextRequest('http://localhost:3000/api/users/departments/simulation-difficulty', {
    method: 'PUT',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  });

describe('PUT /api/users/departments/simulation-difficulty (D-242)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('przekazuje do API wyłącznie departmentId i difficulty każdego wpisu (obce pola odpadają)', async () => {
    mockSession();
    const fetchMock = vi.fn().mockResolvedValue({ status: 200, json: async () => [{ id: 'd1', name: 'Finanse', simulationDifficulty: 'HARD' }] });
    vi.stubGlobal('fetch', fetchMock);

    const response = await PUT(putRequest({ items: [{ departmentId: 'd1', difficulty: 'HARD', organizationId: 'org-b' }], organizationId: 'org-b' }));

    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledWith(
      `${API_URL}/users/departments/simulation-difficulty`,
      expect.objectContaining({ method: 'PUT', headers: expect.objectContaining({ Authorization: 'Bearer token-a' }) }),
    );
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ items: [{ departmentId: 'd1', difficulty: 'HARD' }] });
  });

  it.each([
    ['brak items', {}],
    ['pusta lista', { items: [] }],
    ['nieznany poziom', { items: [{ departmentId: 'd1', difficulty: 'EXTREME' }] }],
    ['niebezpieczny identyfikator', { items: [{ departmentId: '../users', difficulty: 'EASY' }] }],
    ['za dużo wpisów', { items: Array.from({ length: 201 }, (_, i) => ({ departmentId: `d${i}`, difficulty: 'EASY' })) }],
    ['wpis nie jest obiektem', { items: ['EASY'] }],
  ])('400 bez wołania API: %s', async (_label, body) => {
    mockSession();
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    expect((await PUT(putRequest(body))).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('obcy Origin - 403 bez wołania API', async () => {
    mockSession('https://evil.example');
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    expect((await PUT(putRequest({ items: [{ departmentId: 'd1', difficulty: 'EASY' }] }))).status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
