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
    CoercionType: { Text: 'text', Html: 'html' },
    EventType: { DialogMessageReceived: 'message', DialogEventReceived: 'event' },
    onReady: (cb: (info: { host: string }) => void) => cb({ host }),
    context: {
      mailbox: { item, userProfile: { emailAddress: 'anna@firma.pl' } },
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
  document.body.removeAttribute('data-ready');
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

  it('otwarte z „Sprawdź maila” (?po-sprawdzeniu=1): zgłoszenie z afterAnalysis; bez parametru pola nie ma', async () => {
    for (const [search, expected] of [['?po-sprawdzeniu=1', true], ['', undefined]] as const) {
      window.history.replaceState({}, '', `/outlook/taskpane.html${search}`);
      window.localStorage.setItem(STORAGE_KEY, TOKEN);
      installOffice();
      const fetchMock = stubFetch({
        '/api/outlook/me': [{ status: 200, body: { email: 'a@firma.example' } }],
        '/api/outlook/report': [{ status: 201, body: { id: 'r1', isSimulation: false } }],
      });
      mountPage('taskpane.html');
      await runScript('taskpane.js');

      await waitFor(() => expect($('preview').hidden).toBe(false));
      $('send-button').click();
      await waitFor(() => expect($('done').hidden).toBe(false));
      const reportCall = fetchMock.mock.calls.find(([url]) => url === '/api/outlook/report')!;
      expect(JSON.parse((reportCall[1] as RequestInit).body as string).afterAnalysis).toBe(expected);
    }
    window.history.replaceState({}, '', '/');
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

describe('check.js („Sprawdź maila”, D-288)', () => {
  function suspiciousItem() {
    const bodies: Record<string, string> = {
      html: '<p>Twoje konto zostanie zablokowane.</p><a href="https://evil.example/x">https://www.mbank.pl</a>',
      text: 'Twoje konto zostanie zablokowane. Zaloguj się pilnie.',
    };
    return {
      from: { displayName: 'mBank <bezpieczenstwo@mbank.pl>', emailAddress: 'alert@evil.example' },
      subject: '<img src=x onerror="alert(1)">',
      attachments: [{ name: 'skan.pdf.html', isInline: false }],
      body: { getAsync: (type: string, cb: (result: unknown) => void) => cb({ status: 'succeeded', value: bodies[type] }) },
      getAllInternetHeadersAsync: (cb: (result: unknown) => void) => cb({ status: 'succeeded', value: 'Authentication-Results: dmarc=fail' }),
    };
  }

  it('podejrzana wiadomość: „Wysokie ryzyko”, powody jako tekst, bez żadnego żądania sieciowego', async () => {
    installOffice({ item: suspiciousItem() });
    const fetchMock = stubFetch({});
    mountPage('check.html');
    await runScript('check.js');

    await waitFor(() => expect($('result').hidden).toBe(false));
    expect($('verdict').textContent).toBe('Wysokie ryzyko');
    expect($('verdict').dataset.level).toBe('high');
    const reasons = [...document.querySelectorAll('#reasons li')].map((entry) => entry.textContent);
    expect(reasons.join('\n')).toMatch(/DMARC/);
    expect(reasons.join('\n')).toMatch(/skan\.pdf\.html/);
    expect($('partial').hidden).toBe(true);
    expect($('report-link').getAttribute('href')).toBe('/outlook/taskpane.html?po-sprawdzeniu=1');
    expect(document.querySelector('img[src="x"]')).toBeNull();
    // Bez połączonego dodatku: żadnego żądania i bez przycisku AI.
    expect(fetchMock).not.toHaveBeenCalled();
    expect($('ai').hidden).toBe(true);
  });

  describe('ocena AI', () => {
    function plainItem() {
      const bodies: Record<string, string> = {
        html: '<p>Faktura</p><a href="https://nam01.safelinks.protection.outlook.com/?url=https%3A%2F%2Fpay.evil.example%2Fx">Zapłać</a>',
        text: 'Faktura do zapłaty "pilnie" - ąęś',
      };
      return {
        from: { displayName: 'Księgowość', emailAddress: 'faktury@dostawca.example' },
        subject: 'Faktura',
        attachments: [],
        body: { getAsync: (type: string, cb: (result: unknown) => void) => cb({ status: 'succeeded', value: bodies[type] }) },
        getAllInternetHeadersAsync: (cb: (result: unknown) => void) =>
          cb({ status: 'succeeded', value: 'Received: from x\r\nTo: anna@firma.pl\r\nReply-To: zwrot@evil.example\r\nCc: zarzad@firma.pl' }),
      };
    }

    async function openAi(item: unknown, analyzeResponses: Array<{ status: number; body?: unknown }>) {
      window.localStorage.setItem(STORAGE_KEY, TOKEN);
      installOffice({ item });
      const fetchMock = stubFetch({
        '/api/outlook/me': [{ status: 200, body: { email: 'a@firma.example', aiAnalysis: true } }],
        '/api/outlook/analyze': analyzeResponses,
      });
      mountPage('check.html');
      await runScript('check.js');
      await waitFor(() => expect($('ai').hidden).toBe(false));
      return fetchMock;
    }

    it('organizacja z wyłączoną oceną AI: tylko /me, bez przycisku i bez wysyłania treści', async () => {
      window.localStorage.setItem(STORAGE_KEY, TOKEN);
      installOffice({ item: plainItem() });
      const fetchMock = stubFetch({ '/api/outlook/me': [{ status: 200, body: { email: 'a@firma.example', aiAnalysis: false } }] });
      mountPage('check.html');
      await runScript('check.js');

      await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
      expect(fetchMock.mock.calls[0][0]).toBe('/api/outlook/me');
      expect(fetchMock.mock.calls[0][1]?.body).toBeUndefined();
      expect($('ai').hidden).toBe(true);
    });

    it('włączona: treść idzie dopiero po kliknięciu; wynik AI podnosi ocenę, powody jako tekst z oznaczeniem „może się mylić”', async () => {
      window.localStorage.setItem(STORAGE_KEY, TOKEN);
      installOffice({ item: plainItem() });
      const fetchMock = stubFetch({
        '/api/outlook/me': [{ status: 200, body: { email: 'a@firma.example', aiAnalysis: true } }],
        '/api/outlook/analyze': [{ status: 200, body: { level: 'high', reasons: ['Nietypowa prośba o płatność <img src=z onerror="alert(1)">', 7] } }],
      });
      mountPage('check.html');
      await runScript('check.js');

      await waitFor(() => expect($('ai').hidden).toBe(false));
      expect($('verdict').dataset.level).not.toBe('high');
      expect(fetchMock.mock.calls.some(([url]) => url === '/api/outlook/analyze')).toBe(false);

      $('ai-button').click();
      await waitFor(() => expect($('ai-result').hidden).toBe(false));
      const call = fetchMock.mock.calls.find(([url]) => url === '/api/outlook/analyze')!;
      const init = call[1] as RequestInit;
      expect((init.headers as Record<string, string>)['X-Report-Token']).toBe(TOKEN);
      expect(JSON.parse(init.body as string)).toEqual({
        sender: 'Księgowość <faktury@dostawca.example>',
        subject: 'Faktura',
        body: 'Faktura do zapłaty "pilnie" - ąęś',
        // Tylko nagłówki nadawcy - adresaci (To, Cc) i trasy (Received) nie wychodzą z Outlooka.
        headers: 'Reply-To: zwrot@evil.example',
        // Safe Links rozpakowane do adresu docelowego.
        links: [{ href: 'https://pay.evil.example/x', text: 'Zapłać' }],
      });
      expect($('verdict').dataset.level).toBe('high');
      expect($('ai-result').textContent).toMatch(/może się mylić/);
      expect([...document.querySelectorAll('#ai-reasons li')].map((entry) => entry.textContent)).toEqual(['Nietypowa prośba o płatność <img src=z onerror="alert(1)">']);
      expect(document.querySelector('img[src="z"]')).toBeNull();
      expect($('ai-button').hidden).toBe(true);
      // Czytnik ekranu: wynik w regionie statusu, fokus na nagłówku wyniku (przycisk z fokusem zniknął).
      expect($('ai-status').textContent).toMatch(/^Ocena AI gotowa\. AI ocenia ryzyko jako wysokie\.$/);
      expect(document.activeElement).toBe($('ai-title'));
    });

    it('401 z oceny: token usunięty, komunikat o ponownym połączeniu', async () => {
      await openAi(plainItem(), [{ status: 401, body: { code: 'REPORT_TOKEN_INVALID' } }]);
      $('ai-button').click();
      await waitFor(() => expect($('ai-status').textContent).toMatch(/wygasło/));
      expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
      expect($('ai-result').hidden).toBe(true);
    });

    it('403 (wyłączone w międzyczasie): komunikat API, przycisk zablokowany; 429 globalnego limitu żądań: polski tekst i można ponowić', async () => {
      await openAi(plainItem(), [
        { status: 429, body: { statusCode: 429, message: 'ThrottlerException: Too Many Requests' } },
        { status: 403, body: { code: 'MAIL_ANALYSIS_DISABLED', message: 'Ocena przez AI nie jest włączona w Twojej organizacji.' } },
      ]);
      $('ai-button').click();
      await waitFor(() => expect($('ai-status').textContent).toBe('Za dużo ocen w krótkim czasie. Spróbuj później.'));
      expect(($('ai-button') as HTMLButtonElement).disabled).toBe(false);

      $('ai-button').click();
      await waitFor(() => expect($('ai-status').textContent).toBe('Ocena przez AI nie jest włączona w Twojej organizacji.'));
      expect(($('ai-button') as HTMLButtonElement).disabled).toBe(true);
    });

    it('nieoczekiwany kształt odpowiedzi 200: komunikat ogólny, bez wyniku; błąd sieci: komunikat i można ponowić', async () => {
      const fetchMock = await openAi(plainItem(), [{ status: 200, body: { level: 'safe', reasons: [] } }]);
      $('ai-button').click();
      await waitFor(() => expect($('ai-status').textContent).toMatch(/Nie udało się ocenić/));
      expect($('ai-result').hidden).toBe(true);
      expect(($('ai-button') as HTMLButtonElement).disabled).toBe(false);

      fetchMock.mockRejectedValueOnce(new Error('offline'));
      $('ai-button').click();
      await waitFor(() => expect($('ai-status').textContent).toMatch(/Nie udało się połączyć/));
      expect(($('ai-button') as HTMLButtonElement).disabled).toBe(false);
    });

    it('długa wiadomość: wynik z informacją o ocenie początku; bez wersji tekstowej treść z HTML', async () => {
      const long = 'ąę"'.repeat(20000);
      const item = {
        ...plainItem(),
        body: {
          getAsync: (type: string, cb: (result: unknown) => void) =>
            cb(type === 'html' ? { status: 'succeeded', value: `<p>${long}</p>` } : { status: 'failed' }),
        },
      };
      const fetchMock = await openAi(item, [{ status: 200, body: { level: 'medium', reasons: ['Pośpiech.'] } }]);
      $('ai-button').click();
      await waitFor(() => expect($('ai-result').hidden).toBe(false));
      expect($('ai-status').textContent).toMatch(/AI oceniło jej początek/);
      const call = fetchMock.mock.calls.find(([url]) => url === '/api/outlook/analyze')!;
      const sent = JSON.parse((call[1] as RequestInit).body as string);
      expect(sent.body.startsWith('ąę"ąę"')).toBe(true);
      expect(new TextEncoder().encode((call[1] as RequestInit).body as string).length).toBeLessThanOrEqual(90000);
    });

    it('AI nie obniża oceny reguł: „low” z AI przy „high” z reguł zostawia „Wysokie ryzyko”', async () => {
      window.localStorage.setItem(STORAGE_KEY, TOKEN);
      installOffice({ item: suspiciousItem() });
      stubFetch({
        '/api/outlook/me': [{ status: 200, body: { email: 'a@firma.example', aiAnalysis: true } }],
        '/api/outlook/analyze': [{ status: 200, body: { level: 'low', reasons: ['Nie znalazłem w tej wiadomości typowych oznak phishingu.'] } }],
      });
      mountPage('check.html');
      await runScript('check.js');

      await waitFor(() => expect($('ai').hidden).toBe(false));
      $('ai-button').click();
      await waitFor(() => expect($('ai-result').hidden).toBe(false));
      expect($('verdict').textContent).toBe('Wysokie ryzyko');
      expect($('ai-level').textContent).toMatch(/to nie gwarancja/);
    });

    it('limit (429): komunikat z API, przycisk zablokowany; błąd dostawcy (503): można ponowić', async () => {
      window.localStorage.setItem(STORAGE_KEY, TOKEN);
      installOffice({ item: plainItem() });
      stubFetch({
        '/api/outlook/me': [{ status: 200, body: { email: 'a@firma.example', aiAnalysis: true } }],
        '/api/outlook/analyze': [{ status: 503, body: { message: 'Ocena AI jest chwilowo niedostępna.' } }, { status: 429, body: { code: 'MAIL_ANALYSIS_LIMIT', message: 'Wykorzystano dzienny limit 5 ocen AI. Spróbuj jutro.' } }],
      });
      mountPage('check.html');
      await runScript('check.js');
      await waitFor(() => expect($('ai').hidden).toBe(false));

      $('ai-button').click();
      await waitFor(() => expect($('ai-status').textContent).toBe('Ocena AI jest chwilowo niedostępna.'));
      expect(($('ai-button') as HTMLButtonElement).disabled).toBe(false);

      $('ai-button').click();
      await waitFor(() => expect($('ai-status').textContent).toBe('Wykorzystano dzienny limit 5 ocen AI. Spróbuj jutro.'));
      expect(($('ai-button') as HTMLButtonElement).disabled).toBe(true);
      expect($('ai-result').hidden).toBe(true);
    });

    it('token wygasły (401 z /me): usunięty, bez przycisku AI; ocena regułami zostaje', async () => {
      window.localStorage.setItem(STORAGE_KEY, TOKEN);
      installOffice({ item: plainItem() });
      stubFetch({ '/api/outlook/me': [{ status: 401, body: { code: 'REPORT_TOKEN_INVALID' } }] });
      mountPage('check.html');
      await runScript('check.js');

      await waitFor(() => expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull());
      expect($('ai').hidden).toBe(true);
      expect($('verdict').hidden).toBe(false);
    });
  });

  it('zwykła wiadomość bez nagłówków (starszy Outlook): „Nie znalazłem typowych sygnałów” i informacja o niepełnym sprawdzeniu', async () => {
    installOffice({
      item: {
        from: { displayName: 'Jan', emailAddress: 'jan@firma.pl' },
        subject: 'Notatka',
        attachments: [],
        body: { getAsync: (_type: string, cb: (result: unknown) => void) => cb({ status: 'succeeded', value: 'Notatka ze spotkania' }) },
      },
    });
    stubFetch({});
    mountPage('check.html');
    await runScript('check.js');

    await waitFor(() => expect($('result').hidden).toBe(false));
    expect($('verdict').textContent).toBe('Nie znalazłem typowych sygnałów');
    expect($('reasons-title').hidden).toBe(true);
    expect($('partial').hidden).toBe(false);
  });

  it('nazwa załącznika z HTML trafia do powodu jako tekst, nie jako element', async () => {
    const item = { ...suspiciousItem(), attachments: [{ name: '<img src=y onerror="alert(1)">.exe', isInline: false }] };
    installOffice({ item });
    stubFetch({});
    mountPage('check.html');
    await runScript('check.js');

    await waitFor(() => expect($('result').hidden).toBe(false));
    expect($('reasons').textContent).toContain('<img src=y onerror="alert(1)">.exe');
    expect(document.querySelector('img[src="y"]')).toBeNull();
  });

  it('treści nie udało się odczytać (błąd albo wyjątek Office.js): komunikat zamiast oceny, przycisk zgłoszenia zostaje', async () => {
    for (const getAsync of [
      (_type: string, cb: (result: unknown) => void) => cb({ status: 'failed', error: { code: 9020 } }),
      () => {
        throw new Error('boom');
      },
    ]) {
      installOffice({ item: { ...suspiciousItem(), body: { getAsync } } });
      mountPage('check.html');
      await runScript('check.js');

      await waitFor(() => expect($('result').hidden).toBe(false));
      expect($('error').textContent).toMatch(/Nie udało się odczytać treści/);
      expect($('verdict').hidden).toBe(true);
      expect($('report-link').hidden).toBe(false);
      // Bez oceny to nie jest zgłoszenie „po sprawdzeniu”.
      expect($('report-link').getAttribute('href')).toBe('/outlook/taskpane.html');
    }
  });

  it('błąd odczytu nagłówków (API jest): dopisek o nieudanym odczycie, nie o „tej wersji Outlooka”', async () => {
    const item = { ...suspiciousItem(), getAllInternetHeadersAsync: (cb: (result: unknown) => void) => cb({ status: 'failed' }) };
    installOffice({ item });
    mountPage('check.html');
    await runScript('check.js');

    await waitFor(() => expect($('result').hidden).toBe(false));
    expect($('partial').textContent).toMatch(/Nie udało się odczytać nagłówków/);
  });

  it('check-timeout.js: bez gotowego wyniku po 20 s komunikat i przycisk zgłoszenia; po zakończeniu pracy nic nie zmienia', async () => {
    vi.useFakeTimers();
    try {
      mountPage('check.html');
      document.body.removeAttribute('data-ready');
      await runScript('check-timeout.js');
      vi.advanceTimersByTime(20_000);
      expect($('loading').textContent).toMatch(/Nie udało się sprawdzić/);
      expect($('report-fallback').hidden).toBe(false);

      mountPage('check.html');
      document.body.dataset.ready = 'true';
      await runScript('check-timeout.js');
      vi.advanceTimersByTime(20_000);
      expect($('loading').textContent).toBe('Wczytywanie…');
    } finally {
      vi.useRealTimers();
      document.body.removeAttribute('data-ready');
    }
  });

  it('bez otwartej wiadomości i poza Outlookiem: tylko komunikat', async () => {
    installOffice({ item: null });
    mountPage('check.html');
    await runScript('check.js');
    expect($('loading').textContent).toMatch(/Otwórz wiadomość/);
    expect($('result').hidden).toBe(true);

    installOffice({ host: 'Excel' });
    mountPage('check.html');
    await runScript('check.js');
    expect($('loading').textContent).toBe('Ten dodatek działa w Outlooku.');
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
