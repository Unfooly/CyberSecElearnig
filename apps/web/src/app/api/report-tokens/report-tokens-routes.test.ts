// @vitest-environment node
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { cookies, headers } from 'next/headers';
import { API_URL } from '@/lib/config';
import { GET, POST } from './route';
import { DELETE } from './[id]/route';
import { POST as revokeOrganization } from './revoke-organization/route';

vi.mock('next/headers', () => ({ cookies: vi.fn(), headers: vi.fn() }));

describe('BFF /api/report-tokens (D-285)', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    vi.mocked(cookies).mockReturnValue({ get: () => ({ name: 'access_token', value: 'jwt' }) } as unknown as ReturnType<typeof cookies>);
    const values: Record<string, string> = { origin: 'http://localhost:3000', host: 'localhost:3000' };
    vi.mocked(headers).mockReturnValue({ get: (name: string) => values[name.toLowerCase()] ?? null } as unknown as ReturnType<typeof headers>);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('POST: wydanie tokenu z sesji, bez ciała; surowy token w odpowiedzi bez cache', async () => {
    fetchMock.mockResolvedValue({ status: 201, json: async () => ({ token: 'T'.repeat(43), expiresAt: '2027-04-01T00:00:00.000Z' }) });
    const response = await POST();

    expect(response.status).toBe(201);
    expect(response.headers.get('cache-control')).toBe('no-store');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${API_URL}/report-tokens`);
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('Bearer jwt');
    expect(init.body).toBeUndefined();
  });

  it('GET: lista własnych połączeń', async () => {
    fetchMock.mockResolvedValue({ status: 200, json: async () => [] });
    expect((await GET()).status).toBe(200);
    expect(fetchMock.mock.calls[0][0]).toBe(`${API_URL}/report-tokens`);
  });

  it('DELETE: identyfikator z ścieżki tylko po isSafeId; zły => 400 bez wołania API', async () => {
    fetchMock.mockResolvedValue({ status: 204, json: async () => null });
    const request = new NextRequest('http://localhost:3000/api/report-tokens/x', { method: 'DELETE' });

    expect((await DELETE(request, { params: { id: 'cm1abc' } })).status).toBe(204);
    expect(fetchMock.mock.calls[0][0]).toBe(`${API_URL}/report-tokens/cm1abc`);

    fetchMock.mockClear();
    expect((await DELETE(request, { params: { id: '../users' } })).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('POST revoke-organization: stała ścieżka API (rolę sprawdza API)', async () => {
    fetchMock.mockResolvedValue({ status: 200, json: async () => ({ revoked: 2 }) });
    const response = await revokeOrganization();

    expect(response.status).toBe(200);
    expect(fetchMock.mock.calls[0][0]).toBe(`${API_URL}/report-tokens/revoke-organization`);
  });
});
