import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { cookies, headers } from 'next/headers';
import { API_URL } from '@/lib/config';
import { buildDraftBody } from '@/lib/campaign-body';
import { isCampaignDraft, isCampaignDraftList } from '@/lib/phishing-types';
import { GET as list, POST as create } from './route';
import { PUT as update, DELETE as remove } from './[id]/route';
import { POST as launch } from '../campaigns/route';

vi.mock('next/headers', () => ({ cookies: vi.fn(), headers: vi.fn() }));

function mockSession(token: string | undefined, headerValues: Record<string, string> = { origin: 'http://localhost:3000', host: 'localhost:3000' }) {
  vi.mocked(cookies).mockReturnValue({
    get: () => (token === undefined ? undefined : { name: 'access_token', value: token }),
  } as unknown as ReturnType<typeof cookies>);
  vi.mocked(headers).mockReturnValue({ get: (name: string) => headerValues[name.toLowerCase()] ?? null } as unknown as ReturnType<typeof headers>);
}

const jsonRequest = (body: unknown, method = 'POST') =>
  new NextRequest('http://localhost:3000/api/x', { method, body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } });
const params = (id: string) => ({ params: { id } });

const DRAFT = {
  name: 'Robocza',
  templateId: 'phishtpl_kurier',
  audience: { type: 'USERS', userIds: ['u1'] },
  windowStart: '2027-01-01T08:00:00.000Z',
  windowEnd: null,
};

describe('BFF /api/phishing/campaign-drafts/* (D-357)', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockResolvedValue({ status: 200, json: async () => ({ ok: true }) });
    vi.stubGlobal('fetch', fetchMock);
    mockSession('tok');
  });
  afterEach(() => vi.unstubAllGlobals());

  it('lista: stała ścieżka API z tokenem z cookie; bez cookie 401 bez wołania API', async () => {
    await list();
    expect(fetchMock).toHaveBeenCalledWith(`${API_URL}/phishing/campaign-drafts`, expect.objectContaining({ headers: expect.objectContaining({ Authorization: 'Bearer tok' }) }));
    fetchMock.mockClear();
    mockSession(undefined);
    expect((await list()).status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('POST i PUT: tylko dozwolone pola (organizationId, createdByUserId, id nie przechodzą); null czyści szablon i okno', async () => {
    await create(jsonRequest({ ...DRAFT, organizationId: 'obca', createdByUserId: 'u9', id: 'x' }));
    expect(fetchMock.mock.calls[0][0]).toBe(`${API_URL}/phishing/campaign-drafts`);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual(DRAFT);

    await update(jsonRequest({ templateId: null, status: 'RUNNING' }, 'PUT'), params('szkic_1'));
    const [url, init] = fetchMock.mock.calls[1];
    expect([url, init.method]).toEqual([`${API_URL}/phishing/campaign-drafts/szkic_1`, 'PUT']);
    expect(JSON.parse(init.body)).toEqual({ templateId: null });
  });

  it.each([
    ['nie obiekt', 'tekst'],
    ['tablica', []],
    ['nazwa nie jako tekst', { name: 5 }],
    ['identyfikator szablonu ze ścieżką', { templateId: '../x' }],
    ['nieznany typ grona', { audience: { type: 'EVERYONE' } }],
    ['identyfikator osoby ze znakiem specjalnym', { audience: { type: 'USERS', userIds: ['a/b'] } }],
    ['data jako liczba', { windowStart: 123 }],
  ])('zły kształt (%s) => 400 i API nie jest wołane', async (_label, body) => {
    expect((await create(jsonRequest(body))).status).toBe(400);
    expect((await update(jsonRequest(body, 'PUT'), params('s1'))).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('PUT i DELETE: niebezpieczny identyfikator w ścieżce => 400; DELETE oddaje 204 bez ciała', async () => {
    expect((await update(jsonRequest({ name: 'x' }, 'PUT'), params('../campaigns'))).status).toBe(400);
    expect((await remove(new Request('http://localhost:3000/api/x', { method: 'DELETE' }), params('a/b'))).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();

    fetchMock.mockResolvedValue({ status: 204, json: async () => null });
    const response = await remove(new Request('http://localhost:3000/api/x', { method: 'DELETE' }), params('szkic_1'));
    expect(response.status).toBe(204);
    expect([fetchMock.mock.calls[0][0], fetchMock.mock.calls[0][1].method]).toEqual([`${API_URL}/phishing/campaign-drafts/szkic_1`, 'DELETE']);
  });

  it('żądanie zmieniające stan z obcej strony => 403 (CSRF), API nie jest wołane', async () => {
    mockSession('tok', { origin: 'https://zla-strona.example', host: 'localhost:3000' });
    expect((await create(jsonRequest(DRAFT))).status).toBe(403);
    expect((await remove(new Request('http://localhost:3000/api/x', { method: 'DELETE' }), params('s1'))).status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('uruchomienie kampanii: draftId przechodzi tylko jako bezpieczny identyfikator', async () => {
    const campaign = { name: 'Kampania', templateId: 't1', audience: { type: 'ALL' }, windowStart: '2027-01-01T08:00:00.000Z', windowEnd: '2027-01-01T16:00:00.000Z', acknowledged: true };
    await launch(jsonRequest({ ...campaign, draftId: 'szkic_1' }));
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ ...campaign, draftId: 'szkic_1' });
    await launch(jsonRequest({ ...campaign, draftId: '../x' }));
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual(campaign);
  });
});

describe('szkic kampanii: kształt danych', () => {
  it('buildDraftBody: pusty obiekt jest poprawny (pusty szkic); pola nieznane pomijane', () => {
    expect(buildDraftBody({})).toEqual({});
    expect(buildDraftBody({ name: '', junk: 1, windowEnd: null })).toEqual({ name: '', windowEnd: null });
    expect(buildDraftBody(null)).toBeNull();
  });

  it('isCampaignDraft / isCampaignDraftList: odrzucają odpowiedź o innym kształcie', () => {
    const draft = { id: 's1', name: '', templateId: null, audienceType: 'ALL', departmentIds: [], users: [], windowStart: null, windowEnd: null, updatedAt: '2027-01-01T00:00:00.000Z' };
    expect(isCampaignDraft(draft)).toBe(true);
    expect(isCampaignDraft({ ...draft, users: [{ id: 'u1', email: 'a@firma-demo.test', firstName: null, lastName: 'N' }] })).toBe(true);
    for (const bad of [null, {}, { ...draft, audienceType: 'X' }, { ...draft, users: [{ id: 1 }] }, { ...draft, departmentIds: 'd1' }, { ...draft, windowStart: 5 }]) {
      expect(isCampaignDraft(bad)).toBe(false);
    }
    const item = { id: 's1', name: 'x', templateId: null, templateName: null, audienceType: 'USERS', departmentCount: 0, userCount: 2, windowStart: null, windowEnd: null, updatedAt: '2027-01-01T00:00:00.000Z' };
    expect(isCampaignDraftList([item])).toBe(true);
    expect(isCampaignDraftList([])).toBe(true);
    expect(isCampaignDraftList({ items: [item] })).toBe(false);
    expect(isCampaignDraftList([{ ...item, userCount: '2' }])).toBe(false);
  });
});
