// Przepływy okienka dodatku Outlook (public/outlook/taskpane.js) i okna łączenia (connect.js) w jsdom z atrapą Office.js (D-286).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { waitFor } from '@testing-library/react';

const ADDIN_DIR = path.join(__dirname, '../../public/outlook');
const TOKEN = 'T'.repeat(43);
const STORAGE_KEY = 'unfooly.reportToken';

/** Treść <body> strony dodatku (strona statyczna - ten sam HTML, który serwuje Next). */
function mountPage(file: string) {
  const html = readFileSync(path.join(ADDIN_DIR, file), 'utf8');
  document.body.innerHTML = /<body>([\s\S]*)<\/body>/.exec(html)![1];
}

/** Świeży moduł strony przy każdym teście (Office.onReady woła się przy imporcie). */
async function runScript(file: string) {
  vi.resetModules();
  await import(/* @vite-ignore */ pathToFileURL(path.join(ADDIN_DIR, file)).href);
}

type Handler = (arg: Record<string, unknown>) => void;

function installOffice({ host = 'Outlook', item = mailItem() }: { host?: string; item?: unknown } = {}) {
  const handlers: Record<string, Handler> = {};
  const dialog = { addEventHandler: vi.fn((type: string, fn: Handler) => (handlers[type] = fn)), close: vi.fn() };
  const office = {
    HostType: { Outlook: 'Outlook' },
    AsyncResultStatus: { Succeeded: 'succeeded', Failed: 'failed' },
    CoercionType: { Text: 'text' },
    EventType: { DialogMessageReceived: 'message', DialogEventReceived: 'event' },
    onReady: (cb: (info: { host: string }) => void) => cb({ host }),
    context: {
      mailbox: { item },
      requirements: { isSetSupported: (name: string) => name === 'DialogOrigin' },
      ui: {
        displayDialogAsync: vi.fn((_url: string, _options: unknown, cb: (result: unknown) => void) => cb({ status: 'succeeded', value: dialog })),
        messageParent: vi.fn(),
      },
    },
  };
  vi.stubGlobal('Office', office);
  return { office, dialog, handlers };
}

function mailItem(over: Record<string, unknown> = {}) {
  return {
    from: { displayName: 'Kurier', emailAddress: 'info@paczka.example' },
    subject: 'Dopłata do przesyłki',
    body: { getAsync: (_type: string, cb: (result: unknown) => void) => cb({ status: 'succeeded', value: 'Zapłać 1,99 zł: http://x.example' }) },
    getAllInternetHeadersAsync: (cb: (result: unknown) => void) => cb({ status: 'succeeded', value: 'Received: from x' }),
    ...over,
  };
}

/** fetch odpowiadający po adresie: { '/api/outlook/me': { status, body } }. */
function stubFetch(routes: Record<string, Array<{ status: number; body?: unknown }>>) {
  const fetchMock = vi.fn(async (url: string, _init?: RequestInit) => {
    const queue = routes[url];
    const next = queue?.length ? (queue.length > 1 ? queue.shift()! : queue[0]) : { status: 500, body: {} };
    return { status: next.status, json: async () => next.body ?? null } as Response;
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const $ = (id: string) => document.getElementById(id)!;

beforeEach(() => window.localStorage.clear());
afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

describe('taskpane.js', () => {
  it('bez tokenu: „Połącz” otwiera okno łączenia; wiadomość z obcego originu jest ignorowana, z naszego - token, podgląd i zgłoszenie', async () => {
    const { office, dialog, handlers } = installOffice();
    const fetchMock = stubFetch({
      '/api/outlook/me': [{ status: 200, body: { email: 'a@firma.example' } }],
      '/api/outlook/report': [{ status: 201, body: { id: 'r1', isSimulation: true } }],
    });
    mountPage('taskpane.html');
    await runScript('taskpane.js');

    await waitFor(() => expect($('connect').hidden).toBe(false));
    $('connect-button').click();
    expect(office.context.ui.displayDialogAsync).toHaveBeenCalledWith(`${window.location.origin}/outlook/connect.html`, expect.anything(), expect.any(Function));

    handlers.message({ origin: 'https://zla-strona.example', message: JSON.stringify({ type: 'unfooly-report-token', token: TOKEN }) });
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(dialog.close).not.toHaveBeenCalled();

    handlers.message({ origin: window.location.origin, message: JSON.stringify({ type: 'unfooly-report-token', token: TOKEN }) });
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(TOKEN);
    await waitFor(() => expect($('preview').hidden).toBe(false));
    expect(fetchMock).toHaveBeenCalledWith('/api/outlook/me', expect.objectContaining({ headers: expect.objectContaining({ 'X-Report-Token': TOKEN }) }));
    expect($('account-email').textContent).toBe('Połączono jako a@firma.example');
    expect($('preview-sender').textContent).toBe('Kurier <info@paczka.example>');

    ($('comment') as HTMLTextAreaElement).value = 'Dziwny link';
    $('send-button').click();
    await waitFor(() => expect($('done').hidden).toBe(false));
    expect($('done-title').textContent).toBe('Brawo - to była symulacja!');
    const reportCall = fetchMock.mock.calls.find(([url]) => url === '/api/outlook/report')!;
    expect(JSON.parse((reportCall[1] as RequestInit).body as string)).toEqual({
      sender: 'Kurier <info@paczka.example>',
      subject: 'Dopłata do przesyłki',
      body: 'Zapłać 1,99 zł: http://x.example',
      headers: 'Received: from x',
      comment: 'Dziwny link',
    });
  });

  it('treść wiadomości trafia na stronę jako tekst (HTML w temacie nie tworzy elementów)', async () => {
    window.localStorage.setItem(STORAGE_KEY, TOKEN);
    installOffice({ item: mailItem({ subject: '<img src=x onerror="alert(1)">' }) });
    stubFetch({ '/api/outlook/me': [{ status: 200, body: { email: 'a@firma.example' } }] });
    mountPage('taskpane.html');
    await runScript('taskpane.js');

    await waitFor(() => expect($('preview').hidden).toBe(false));
    expect($('preview-subject').textContent).toBe('<img src=x onerror="alert(1)">');
    expect(document.querySelector('img[src="x"]')).toBeNull();
  });

  it('token wygasły (401 z /me): usunięty z pamięci, ekran „Połącz” z komunikatem', async () => {
    window.localStorage.setItem(STORAGE_KEY, TOKEN);
    installOffice();
    stubFetch({ '/api/outlook/me': [{ status: 401, body: { code: 'REPORT_TOKEN_INVALID' } }] });
    mountPage('taskpane.html');
    await runScript('taskpane.js');

    await waitFor(() => expect($('connect').hidden).toBe(false));
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect($('error').textContent).toMatch(/wygasło/);
  });

  it('błąd serwera: komunikat i „Spróbuj ponownie”, które ponawia połączenie', async () => {
    window.localStorage.setItem(STORAGE_KEY, TOKEN);
    installOffice();
    const fetchMock = stubFetch({ '/api/outlook/me': [{ status: 502, body: {} }, { status: 200, body: { email: 'a@firma.example' } }] });
    mountPage('taskpane.html');
    await runScript('taskpane.js');

    await waitFor(() => expect($('retry-button').hidden).toBe(false));
    expect($('error').hidden).toBe(false);
    $('retry-button').click();
    await waitFor(() => expect($('preview').hidden).toBe(false));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect($('retry-button').hidden).toBe(true);
  });

  it('okno łączenia zamknięte przez użytkownika (12006) - bez komunikatu; niewczytane (12002) - komunikat', async () => {
    const { handlers } = installOffice();
    stubFetch({});
    mountPage('taskpane.html');
    await runScript('taskpane.js');
    await waitFor(() => expect($('connect').hidden).toBe(false));

    $('connect-button').click();
    handlers.event({ error: 12006 });
    expect($('error').hidden).toBe(true);
    handlers.event({ error: 12002 });
    expect($('error').hidden).toBe(false);
  });

  it('„Rozłącz”: DELETE z tokenem, token usunięty, ekran „Połącz”', async () => {
    window.localStorage.setItem(STORAGE_KEY, TOKEN);
    installOffice();
    const fetchMock = stubFetch({ '/api/outlook/me': [{ status: 200, body: { email: 'a@firma.example' } }], '/api/outlook/session': [{ status: 204 }] });
    mountPage('taskpane.html');
    await runScript('taskpane.js');
    await waitFor(() => expect($('account').hidden).toBe(false));

    $('disconnect-button').click();
    await waitFor(() => expect($('connect').hidden).toBe(false));
    expect(fetchMock).toHaveBeenCalledWith('/api/outlook/session', expect.objectContaining({ method: 'DELETE', headers: expect.objectContaining({ 'X-Report-Token': TOKEN }) }));
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('poza Outlookiem nic nie robi', async () => {
    installOffice({ host: 'Excel' });
    const fetchMock = stubFetch({});
    mountPage('taskpane.html');
    await runScript('taskpane.js');

    expect($('loading').textContent).toBe('Ten dodatek działa w Outlooku.');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('connect.js', () => {
  it('token powstaje dopiero po kliknięciu „Połącz dodatek” i trafia do okienka wyłącznie z naszego originu', async () => {
    const { office } = installOffice();
    const fetchMock = stubFetch({ '/api/report-tokens': [{ status: 201, body: { token: TOKEN, expiresAt: '2027-04-01T00:00:00.000Z' } }] });
    mountPage('connect.html');
    await runScript('connect.js');

    expect(fetchMock).not.toHaveBeenCalled();
    expect($('connect-button').hidden).toBe(false);
    $('connect-button').click();

    await waitFor(() => expect(office.context.ui.messageParent).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledWith('/api/report-tokens', expect.objectContaining({ method: 'POST' }));
    expect(office.context.ui.messageParent).toHaveBeenCalledWith(JSON.stringify({ type: 'unfooly-report-token', token: TOKEN }), {
      targetOrigin: window.location.origin,
    });
    expect($('status').textContent).toMatch(/Połączono/);
  });

  it('bez sesji (401): link do logowania, nic nie trafia do okienka', async () => {
    const { office } = installOffice();
    stubFetch({ '/api/report-tokens': [{ status: 401, body: {} }] });
    mountPage('connect.html');
    await runScript('connect.js');

    $('connect-button').click();
    await waitFor(() => expect($('login-link').hidden).toBe(false));
    expect($('login-link').getAttribute('href')).toBe('/login?po=outlook');
    expect(office.context.ui.messageParent).not.toHaveBeenCalled();
  });

  it('poza hostem Outlook: brak przycisku i brak wydania tokenu', async () => {
    installOffice({ host: 'Word' });
    const fetchMock = stubFetch({});
    mountPage('connect.html');
    await runScript('connect.js');

    expect($('connect-button').hidden).toBe(true);
    expect($('status').textContent).toMatch(/w Outlooku/);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
