// @vitest-environment node
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { cookies, headers } from 'next/headers';
import { API_URL } from '@/lib/config';
import { GET as me } from './me/route';
import { POST as report } from './report/route';
import { POST as analyze } from './analyze/route';
import { DELETE as disconnect } from './session/route';

vi.mock('next/headers', () => ({ cookies: vi.fn(), headers: vi.fn() }));

const TOKEN = 'Ab-_'.repeat(10) + 'xyz';

function requestHeaders(values: Record<string, string> = { origin: 'http://localhost:3000', host: 'localhost:3000' }) {
  vi.mocked(headers).mockReturnValue({ get: (name: string) => values[name.toLowerCase()] ?? null } as unknown as ReturnType<typeof headers>);
  // Sesja panelu NIE może być użyta przez trasy dodatku: ciasteczko jest, ale nie trafia do API.
  vi.mocked(cookies).mockReturnValue({ get: () => ({ name: 'access_token', value: 'jwt-z-ciasteczka' }) } as unknown as ReturnType<typeof cookies>);
}

const build = (method: string, token: string | null, body?: unknown) =>
  new NextRequest('http://localhost:3000/api/outlook/x', {
    method,
    headers: { ...(token === null ? {} : { 'X-Report-Token': token }), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });

describe('BFF tras dodatku Outlook (D-285)', () => {
  const fetchMock = vi.fn();
  const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockResolvedValue({ status: 200, json: async () => ({ email: 'a@firma.example' }) });
    vi.stubGlobal('fetch', fetchMock);
    requestHeaders();
    consoleError.mockClear();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('GET /me: token z nagłówka trafia do API na STAŁĄ ścieżkę, bez Authorization z ciasteczka; odpowiedź bez cache', async () => {
    const response = await me(build('GET', TOKEN));

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${API_URL}/threat-reports/addin/me`);
    expect(init.headers['X-Report-Token']).toBe(TOKEN);
    expect(init.headers.Authorization).toBeUndefined();
  });

  it.each([
    ['brak tokenu', null],
    ['za krótki', 'A'.repeat(42)],
    ['niedozwolone znaki', `${'A'.repeat(42)}=`],
    ['wstrzyknięcie nagłówka', `${'A'.repeat(43)}\r\nX: y`],
  ])('zły token (%s): ta sama odpowiedź 401 co w API, API nie jest wołane', async (_label, token) => {
    let response: Response;
    try {
      response = await me(build('GET', token));
    } catch {
      // Konstruktor Headers odrzuca CR/LF jeszcze przed trasą - też nic nie dociera do API.
      expect(fetchMock).not.toHaveBeenCalled();
      return;
    }
    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ code: 'REPORT_TOKEN_INVALID' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('POST zgłoszenia: tylko pola z allowlisty, puste pola opcjonalne pominięte', async () => {
    fetchMock.mockResolvedValue({ status: 201, json: async () => ({ id: 'r1', isSimulation: false }) });
    const response = await report(
      build('POST', TOKEN, { sender: 'a@b.pl', subject: 'Temat', body: 'treść', headers: '', comment: 'k', organizationId: 'obca', source: 'WEB' }),
    );

    expect(response.status).toBe(201);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${API_URL}/threat-reports/addin`);
    expect(JSON.parse(init.body)).toEqual({ sender: 'a@b.pl', subject: 'Temat', body: 'treść', comment: 'k' });
  });

  it.each([
    ['brak tematu', { sender: 'a' }],
    ['treść jako obiekt', { sender: 'a', subject: 'x', body: { $ne: 1 } }],
  ])('POST zgłoszenia z nieprawidłowym ciałem (%s): 400 bez wołania API', async (_label, body) => {
    expect((await report(build('POST', TOKEN, body))).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('POST zgłoszenia z afterAnalysis (D-288): przekazane tylko true; false i brak pomijane, inny typ = 400', async () => {
    fetchMock.mockResolvedValue({ status: 201, json: async () => ({ id: 'r1', isSimulation: true }) });
    await report(build('POST', TOKEN, { sender: 'a', subject: 'b', afterAnalysis: true }));
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ sender: 'a', subject: 'b', afterAnalysis: true });
    await report(build('POST', TOKEN, { sender: 'a', subject: 'b', afterAnalysis: false }));
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ sender: 'a', subject: 'b' });
    expect((await report(build('POST', TOKEN, { sender: 'a', subject: 'b', afterAnalysis: 'tak' }))).status).toBe(400);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('POST oceny AI (D-288): stała ścieżka API, token z nagłówka, tylko pola z allowlisty (także w linkach), wynik i kod z API', async () => {
    fetchMock.mockResolvedValue({ status: 200, json: async () => ({ level: 'high', reasons: ['x'] }) });
    const response = await analyze(
      build('POST', TOKEN, {
        sender: 'a@b.pl',
        subject: 'Temat',
        body: 'treść',
        headers: '',
        links: [{ href: 'https://x.example', text: 'x', extra: 1 }],
        organizationId: 'obca',
        comment: 'k',
      }),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ level: 'high', reasons: ['x'] });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${API_URL}/threat-reports/addin/analyze`);
    expect(init.headers['X-Report-Token']).toBe(TOKEN);
    expect(init.headers.Authorization).toBeUndefined();
    expect(JSON.parse(init.body)).toEqual({ sender: 'a@b.pl', subject: 'Temat', body: 'treść', links: [{ href: 'https://x.example', text: 'x' }] });
  });

  it.each([
    ['brak nadawcy', { subject: 'x' }],
    ['linki nie tablicą', { sender: 'a', subject: 'x', links: 'https://x' }],
    ['link bez tekstu', { sender: 'a', subject: 'x', links: [{ href: 'https://x' }] }],
    ['za dużo linków', { sender: 'a', subject: 'x', links: Array.from({ length: 31 }, () => ({ href: 'h', text: 't' })) }],
    ['treść jako obiekt', { sender: 'a', subject: 'x', body: { $ne: 1 } }],
  ])('POST oceny z nieprawidłowym ciałem (%s): 400 bez wołania API', async (_label, body) => {
    expect((await analyze(build('POST', TOKEN, body))).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('POST oceny bez tokenu: 401 bez wołania API; obcy Origin: 403', async () => {
    expect((await analyze(build('POST', null, { sender: 'a', subject: 'b' }))).status).toBe(401);
    requestHeaders({ origin: 'https://zla-strona.example', host: 'localhost:3000' });
    expect((await analyze(build('POST', TOKEN, { sender: 'a', subject: 'b' }))).status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('DELETE /session: 204 z API przechodzi bez ciała', async () => {
    fetchMock.mockResolvedValue({ status: 204, json: async () => null });
    const response = await disconnect(build('DELETE', TOKEN));

    expect(response.status).toBe(204);
    expect(fetchMock.mock.calls[0][0]).toBe(`${API_URL}/threat-reports/addin/session`);
  });

  it('awaria sieci: 502, a w logu nie ma tokenu', async () => {
    fetchMock.mockRejectedValue(new Error('ECONNREFUSED'));
    const response = await me(build('GET', TOKEN));

    expect(response.status).toBe(502);
    expect(JSON.stringify(consoleError.mock.calls)).not.toContain(TOKEN);
  });

  it('obcy Origin przy zgłoszeniu: 403 bez wołania API', async () => {
    requestHeaders({ origin: 'https://zla-strona.example', host: 'localhost:3000' });
    expect((await report(build('POST', TOKEN, { sender: 'a', subject: 'b' }))).status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
