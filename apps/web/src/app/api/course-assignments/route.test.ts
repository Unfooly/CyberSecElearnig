import { describe, it, expect, vi, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import { cookies, headers } from 'next/headers';
import { GET, POST } from './route';
import { GET as GET_COURSES } from './courses/route';
import { PATCH, DELETE } from './[id]/route';
import { API_URL } from '@/lib/config';

vi.mock('next/headers', () => ({
  cookies: vi.fn(),
  headers: vi.fn(),
}));

function mockSession(token: string | undefined) {
  vi.mocked(cookies).mockReturnValue({
    get: () => (token === undefined ? undefined : { name: 'access_token', value: token }),
  } as unknown as ReturnType<typeof cookies>);
  const sameOrigin: Record<string, string> = { origin: 'http://localhost:3000', host: 'localhost:3000' };
  vi.mocked(headers).mockReturnValue({ get: (name: string) => sameOrigin[name.toLowerCase()] ?? null } as unknown as ReturnType<typeof headers>);
}

const ok = (body: unknown) => vi.fn().mockResolvedValue({ status: 200, json: async () => body });

describe('BFF /api/course-assignments (D-232)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('GET: lista osób kursu - courseId po isSafeId, odpowiedź no-store', async () => {
    mockSession('token-a');
    const fetchMock = ok([]);
    vi.stubGlobal('fetch', fetchMock);

    const response = await GET(new NextRequest('http://localhost:3000/api/course-assignments?courseId=c1'));

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(fetchMock).toHaveBeenCalledWith(
      `${API_URL}/course-assignments?courseId=c1`,
      expect.objectContaining({ headers: expect.objectContaining({ Authorization: 'Bearer token-a' }) }),
    );
  });

  it('GET: courseId spoza wzorca => 400 bez wołania backendu', async () => {
    mockSession('token-a');
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const response = await GET(new NextRequest('http://localhost:3000/api/course-assignments?courseId=..%2Fusers'));

    expect(response.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('GET courses: stała ścieżka, no-store; brak sesji => 401', async () => {
    mockSession('token-a');
    const fetchMock = ok([]);
    vi.stubGlobal('fetch', fetchMock);
    const response = await GET_COURSES();
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(fetchMock).toHaveBeenCalledWith(`${API_URL}/course-assignments/courses`, expect.anything());

    mockSession(undefined);
    expect((await GET_COURSES()).status).toBe(401);
  });

  it('POST: przekazuje wyłącznie pola z allowlisty', async () => {
    mockSession('token-a');
    const fetchMock = ok({ created: 1, updated: 0, skippedCompleted: 0 });
    vi.stubGlobal('fetch', fetchMock);

    await POST(
      new NextRequest('http://localhost:3000/api/course-assignments', {
        method: 'POST',
        body: JSON.stringify({ courseId: 'c1', audience: 'USERS', userIds: ['u1'], mandatory: true, organizationId: 'obca', status: 'COMPLETED' }),
      }),
    );

    const [, init] = fetchMock.mock.calls[0];
    expect(JSON.parse(init.body)).toEqual({ courseId: 'c1', audience: 'USERS', userIds: ['u1'], mandatory: true });
  });

  it('PATCH/DELETE: id po isSafeId, PATCH tylko dueDate i mandatory', async () => {
    mockSession('token-a');
    const fetchMock = ok({ assignmentId: 'a1' });
    vi.stubGlobal('fetch', fetchMock);

    await PATCH(
      new NextRequest('http://localhost:3000/api/course-assignments/a1', { method: 'PATCH', body: JSON.stringify({ dueDate: null, status: 'COMPLETED' }) }),
      { params: { id: 'a1' } },
    );
    expect(fetchMock).toHaveBeenCalledWith(`${API_URL}/course-assignments/a1`, expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ dueDate: null }) }));

    const bad = await DELETE(new NextRequest('http://localhost:3000/api/course-assignments/x', { method: 'DELETE' }), { params: { id: '../users' } });
    expect(bad.status).toBe(400);
    await DELETE(new NextRequest('http://localhost:3000/api/course-assignments/a1', { method: 'DELETE' }), { params: { id: 'a1' } });
    expect(fetchMock).toHaveBeenLastCalledWith(`${API_URL}/course-assignments/a1`, expect.objectContaining({ method: 'DELETE' }));
  });
});
