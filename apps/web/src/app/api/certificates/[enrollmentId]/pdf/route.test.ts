import { describe, it, expect, vi, afterEach } from 'vitest';
import { cookies, headers } from 'next/headers';
import { GET } from './route';
import { API_URL } from '@/lib/config';

vi.mock('next/headers', () => ({ cookies: vi.fn(), headers: vi.fn() }));

function mockSession(token: string | undefined) {
  vi.mocked(cookies).mockReturnValue({
    get: () => (token === undefined ? undefined : { name: 'access_token', value: token }),
  } as unknown as ReturnType<typeof cookies>);
  vi.mocked(headers).mockReturnValue({ get: () => null } as unknown as ReturnType<typeof headers>);
}

const request = new Request('http://localhost:3000/api/certificates/a1/pdf');

describe('GET /api/certificates/[enrollmentId]/pdf (D-234, D-236)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('przekazuje bajty PDF z ustaloną nazwą pliku i no-store', async () => {
    mockSession('token-a');
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(new Uint8Array([37, 80, 68, 70, 45]), {
        status: 200,
        headers: { 'content-type': 'application/pdf', 'content-disposition': 'attachment; filename="certyfikat-UNF-2026-ABCDEFGH.pdf"' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const response = await GET(request, { params: { enrollmentId: 'a1' } });

    expect(fetchMock).toHaveBeenCalledWith(`${API_URL}/certificates/enrollments/a1/pdf`, expect.objectContaining({ headers: expect.objectContaining({ Authorization: 'Bearer token-a' }) }));
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('application/pdf');
    expect(response.headers.get('Content-Disposition')).toBe('attachment; filename="certyfikat-UNF-2026-ABCDEFGH.pdf"');
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(new Uint8Array([37, 80, 68, 70, 45]));
  });

  it('nietypowa nazwa pliku z API nie przechodzi dalej', async () => {
    mockSession('token-a');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('x', { status: 200, headers: { 'content-type': 'application/pdf', 'content-disposition': 'attachment; filename="../../zly.html"' } })),
    );
    const response = await GET(request, { params: { enrollmentId: 'a1' } });
    expect(response.headers.get('Content-Disposition')).toBe('attachment; filename="certyfikat.pdf"');
  });

  it('błąd API jako JSON z tym samym statusem; zły identyfikator i brak sesji bez wołania API', async () => {
    mockSession('token-a');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response(JSON.stringify({ message: 'Certyfikat będzie dostępny po ukończeniu wszystkich kursów ścieżki.' }), { status: 409, headers: { 'content-type': 'application/json' } })),
    );
    const conflict = await GET(request, { params: { enrollmentId: 'a1' } });
    expect(conflict.status).toBe(409);
    expect((await conflict.json()).message).toContain('po ukończeniu');

    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    expect((await GET(request, { params: { enrollmentId: '../users' } })).status).toBe(400);
    mockSession(undefined);
    expect((await GET(request, { params: { enrollmentId: 'a1' } })).status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
