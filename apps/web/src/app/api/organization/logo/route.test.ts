import { describe, it, expect, vi, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import { cookies, headers } from 'next/headers';
import { DELETE, GET, POST } from './route';
import { API_URL } from '@/lib/config';
import { MAX_LOGO_UPLOAD_BYTES, organizationLogoSrc } from '@/lib/organization-logo';

vi.mock('next/headers', () => ({ cookies: vi.fn(), headers: vi.fn() }));

function mockCookie(value: string | undefined, sameOrigin = true) {
  vi.mocked(cookies).mockReturnValue({
    get: () => (value === undefined ? undefined : { name: 'access_token', value }),
  } as unknown as ReturnType<typeof cookies>);
  const map: Record<string, string> = sameOrigin ? { origin: 'http://localhost:3000', host: 'localhost:3000' } : { origin: 'http://evil.test', host: 'localhost:3000' };
  vi.mocked(headers).mockReturnValue({ get: (name: string) => map[name.toLowerCase()] ?? null } as unknown as ReturnType<typeof headers>);
}

/** Żądanie z gotowym `formData` (jsdom nie parsuje multipart) - jak w teście trasy avatara; pełną ścieżkę z plikiem pokrywa e2e API. */
function uploadRequest(form: FormData): NextRequest {
  const request = new NextRequest('http://localhost:3000/api/organization/logo', { method: 'POST' });
  Object.defineProperty(request, 'formData', { value: async () => form });
  return request;
}
function withFile(blob: Blob = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' }), extra: Record<string, string> = {}): FormData {
  const form = new FormData();
  form.append('file', blob, '../../zla-nazwa.png');
  for (const [key, value] of Object.entries(extra)) form.append(key, value);
  return form;
}

describe('BFF /api/organization/logo (D-358)', () => {
  const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

  afterEach(() => {
    vi.unstubAllGlobals();
    consoleErrorSpy.mockClear();
  });

  it('POST: do API idzie wyłącznie plik (bez innych pól i bez nazwy od klienta), z tokenem z cookie', async () => {
    mockCookie('tok');
    const fetchMock = vi.fn().mockResolvedValue({ status: 200, json: async () => ({ hash: '0123456789abcdef' }) });
    vi.stubGlobal('fetch', fetchMock);

    const response = await POST(uploadRequest(withFile(undefined, { organizationId: 'obca', hash: 'x' })));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ hash: '0123456789abcdef' });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${API_URL}/organization/logo`);
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('Bearer tok');
    const sent = init.body as FormData;
    expect([...sent.keys()]).toEqual(['file']);
    expect((sent.get('file') as File).name).toBe('logo');
  });

  it('POST: brak pliku, pole tekstowe zamiast pliku i plik ponad limit => 400 bez wołania API', async () => {
    mockCookie('tok');
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    expect((await POST(uploadRequest(new FormData()))).status).toBe(400);
    const text = new FormData();
    text.append('file', 'to nie plik');
    expect((await POST(uploadRequest(text))).status).toBe(400);
    const big = new Blob([new Uint8Array(MAX_LOGO_UPLOAD_BYTES + 1)], { type: 'image/png' });
    expect((await POST(uploadRequest(withFile(big)))).status).toBe(400);
    // Zadeklarowany rozmiar ponad limit: odmowa bez czytania treści żądania.
    const declared = new NextRequest('http://localhost:3000/api/organization/logo', { method: 'POST', headers: { 'content-length': String(MAX_LOGO_UPLOAD_BYTES + 100_000) } });
    const formData = vi.fn();
    Object.defineProperty(declared, 'formData', { value: formData });
    expect((await POST(declared)).status).toBe(400);
    expect(formData).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('POST i DELETE: obca strona => 403, brak cookie => 401 - API nie jest wołane', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    mockCookie('tok', false);
    expect((await POST(uploadRequest(withFile()))).status).toBe(403);
    expect((await DELETE()).status).toBe(403);
    mockCookie(undefined);
    expect((await POST(uploadRequest(withFile()))).status).toBe(401);
    expect((await DELETE()).status).toBe(401);
    expect((await GET()).status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('DELETE: 204 z API przechodzi bez ciała; błąd API jako JSON', async () => {
    mockCookie('tok');
    const fetchMock = vi.fn().mockResolvedValue({ status: 204, json: async () => null });
    vi.stubGlobal('fetch', fetchMock);

    const response = await DELETE();
    expect(response.status).toBe(204);
    expect([fetchMock.mock.calls[0][0], fetchMock.mock.calls[0][1].method]).toEqual([`${API_URL}/organization/logo`, 'DELETE']);

    fetchMock.mockResolvedValue({ status: 403, json: async () => ({ message: 'Brak uprawnień.' }) });
    const denied = await DELETE();
    expect(denied.status).toBe(403);
    expect(await denied.json()).toEqual({ message: 'Brak uprawnień.' });
  });

  it('GET: obraz zawsze jako image/png z nosniff i prywatnym cache (typ z odpowiedzi API nie decyduje); brak logo => JSON 404', async () => {
    mockCookie('tok');
    const bytes = new Uint8Array([137, 80, 78, 71]);
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, headers: new Headers({ 'content-type': 'text/html' }), arrayBuffer: async () => bytes.buffer });
    vi.stubGlobal('fetch', fetchMock);

    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('image/png');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(response.headers.get('cache-control')).toBe('private, max-age=300');
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(bytes);
    expect(fetchMock.mock.calls[0][0]).toBe(`${API_URL}/organization/logo`);

    fetchMock.mockResolvedValue({ ok: false, status: 404, json: async () => ({ message: 'Organizacja nie ma logo.' }) });
    const missing = await GET();
    expect(missing.status).toBe(404);
    expect(missing.headers.get('content-type')).toContain('application/json');
  });

  it('awaria połączenia z API => 502 z ogólnym komunikatem', async () => {
    mockCookie('tok');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('ECONNREFUSED')));
    expect((await POST(uploadRequest(withFile()))).status).toBe(502);
    expect((await DELETE()).status).toBe(502);
    expect((await GET()).status).toBe(502);
  });

  it('adres obrazu: nasz origin ze skrótem treści', () => {
    expect(organizationLogoSrc('0123456789abcdef')).toBe('/api/organization/logo?v=0123456789abcdef');
  });
});
