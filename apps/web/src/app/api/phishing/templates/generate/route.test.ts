import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { cookies, headers } from 'next/headers';
import { API_URL } from '@/lib/config';
import { POST } from './route';

vi.mock('next/headers', () => ({ cookies: vi.fn(), headers: vi.fn() }));

function mockSession(token: string | undefined, sameOrigin = true) {
  vi.mocked(cookies).mockReturnValue({
    get: () => (token === undefined ? undefined : { name: 'access_token', value: token }),
  } as unknown as ReturnType<typeof cookies>);
  const map: Record<string, string> = sameOrigin
    ? { origin: 'http://localhost:3000', host: 'localhost:3000' }
    : { origin: 'http://evil.test', host: 'localhost:3000' };
  vi.mocked(headers).mockReturnValue({ get: (name: string) => map[name.toLowerCase()] ?? null } as unknown as ReturnType<typeof headers>);
}

/** Żądanie z gotowym `formData` (jsdom nie parsuje multipart - jak w teście avatara). */
function uploadRequest(fields: Array<[string, Blob | string]>): NextRequest {
  const form = new FormData();
  for (const [name, value] of fields) {
    if (typeof value === 'string') form.append(name, value);
    else form.append(name, value, 'zrzut.png');
  }
  const request = new NextRequest('http://localhost:3000/api/phishing/templates/generate', { method: 'POST' });
  Object.defineProperty(request, 'formData', { value: async () => form });
  return request;
}

const png = (size = 3) => new Blob([new Uint8Array(size)], { type: 'image/png' });

describe('BFF /api/phishing/templates/generate (D-284)', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockResolvedValue({ status: 200, json: async () => ({ draft: { name: 'x' }, remaining: 19 }) });
    vi.stubGlobal('fetch', fetchMock);
    mockSession('tok');
  });
  afterEach(() => vi.unstubAllGlobals());

  it('przekazuje TYLKO plik na STAŁĄ ścieżkę API z tokenem z cookie; odpowiedź 1:1', async () => {
    const response = await POST(uploadRequest([['file', png()], ['organizationId', 'inna'], ['model', 'x']]));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ draft: { name: 'x' }, remaining: 19 });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${API_URL}/phishing/templates/generate`);
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual(expect.objectContaining({ Authorization: 'Bearer tok' }));
    expect([...(init.body as FormData).keys()]).toEqual(['file']);
    expect(((init.body as FormData).get('file') as File).name).toBe('zrzut');
  });

  it('bez cookie 401, obcy Origin 403, brak pliku i plik ponad 5 MB 400 - bez wołania API', async () => {
    mockSession(undefined);
    expect((await POST(uploadRequest([['file', png()]]))).status).toBe(401);
    mockSession('tok', false);
    expect((await POST(uploadRequest([['file', png()]]))).status).toBe(403);
    mockSession('tok');
    expect((await POST(uploadRequest([['file', 'tekst zamiast pliku']]))).status).toBe(400);
    expect((await POST(uploadRequest([]))).status).toBe(400);
    expect((await POST(uploadRequest([['file', png(5 * 1024 * 1024 + 1)]]))).status).toBe(400);

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('błędy API (429 limit z czasem zwolnienia, 422) przechodzą 1:1; brak połączenia z API -> 502', async () => {
    fetchMock.mockResolvedValueOnce({ status: 429, json: async () => ({ code: 'GENERATION_LIMIT_REACHED', resetsAt: '2027-01-01T10:00:00.000Z' }) });
    const limited = await POST(uploadRequest([['file', png()]]));
    expect(limited.status).toBe(429);
    expect((await limited.json()).resetsAt).toBe('2027-01-01T10:00:00.000Z');

    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    fetchMock.mockRejectedValueOnce(new Error('ECONNREFUSED'));
    expect((await POST(uploadRequest([['file', png()]]))).status).toBe(502);
    errorSpy.mockRestore();
  });
});
