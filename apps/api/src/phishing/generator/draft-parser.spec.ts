import {
  DEFAULT_DRAFT_NAME,
  DEFAULT_LOCAL_PART,
  DEFAULT_SENDER_NAME,
  normalizeLocalPart,
  parseDraft,
  REDACTED_ACCOUNT,
  REDACTED_EMAIL,
  REDACTED_PHONE,
  REDACTED_URL,
  redactAddresses,
} from './draft-parser';

const LESSON = '<p>Ta wiadomość udawała kuriera.</p><ul><li>Presja czasu.</li><li>Nieznany nadawca.</li></ul>';

function raw(overrides: Record<string, unknown> = {}) {
  return JSON.stringify({
    isEmail: true,
    name: 'Kurier - niedoręczona paczka',
    subject: 'Nie udało się doręczyć przesyłki',
    senderName: 'Szybka Paczka',
    senderLocalPart: 'powiadomienia',
    bodyHtml: '<p>Dzień dobry,</p><p><a href="{{trackingLink}}">Potwierdź adres</a></p>',
    lessonHtml: LESSON,
    ...overrides,
  });
}

function draftOf(overrides: Record<string, unknown> = {}) {
  const result = parseDraft(raw(overrides));
  if (result.kind !== 'draft') throw new Error(`oczekiwano szkicu, jest ${result.kind}`);
  return result.draft;
}

describe('parseDraft (odpowiedź modelu -> szkic szablonu, D-284)', () => {
  it('poprawna odpowiedź: pola bez zmian, link śledzący zostaje', () => {
    const draft = draftOf();

    expect(draft).toEqual({
      name: 'Kurier - niedoręczona paczka',
      subject: 'Nie udało się doręczyć przesyłki',
      senderName: 'Szybka Paczka',
      senderLocalPart: 'powiadomienia',
      bodyHtml: '<p>Dzień dobry,</p><p><a href="{{trackingLink}}">Potwierdź adres</a></p>',
      lessonHtml: LESSON,
    });
  });

  it('nie-JSON, zły kształt, brak pola albo nadmiarowo długie pole: invalid', () => {
    expect(parseDraft('to nie jest JSON')).toEqual({ kind: 'invalid' });
    expect(parseDraft('{"isEmail": true')).toEqual({ kind: 'invalid' });
    expect(parseDraft(JSON.stringify({ isEmail: true, name: 'x' }))).toEqual({ kind: 'invalid' });
    expect(parseDraft(raw({ subject: 42 }))).toEqual({ kind: 'invalid' });
    expect(parseDraft(raw({ bodyHtml: 'a'.repeat(60_001) }))).toEqual({ kind: 'invalid' });
  });

  it('obraz bez maila: not-an-email', () => {
    expect(parseDraft(raw({ isEmail: false, subject: '', bodyHtml: '', lessonHtml: '' }))).toEqual({ kind: 'not-an-email' });
  });

  it('bez linku śledzącego, bez tematu albo bez lekcji szkic jest odrzucany (invalid), a nie zwracany w połowie', () => {
    expect(parseDraft(raw({ bodyHtml: '<p>Kliknij <a href="https://zly.example">tutaj</a></p>' }))).toEqual({ kind: 'invalid' });
    expect(parseDraft(raw({ subject: ' ' }))).toEqual({ kind: 'invalid' });
    expect(parseDraft(raw({ lessonHtml: '<script>x</script>' }))).toEqual({ kind: 'invalid' });
  });

  it('wstrzyknięcie przez treść zrzutu: skrypty, obrazy, atrybuty i obce linki znikają, zostaje jeden link śledzący', () => {
    const draft = draftOf({
      bodyHtml:
        '<p onclick="steal()">Tekst</p><script>alert(1)</script><img src="https://tracker.example/p.gif">' +
        '<a href="https://prawdziwy-phishing.example/login">Zaloguj</a><a href="{{trackingLink}}" target="_blank">Potwierdź</a>' +
        '<iframe src="https://zly.example"></iframe><a href="javascript:alert(1)">x</a>',
      lessonHtml: `${LESSON}<a href="https://zly.example">więcej</a><img src=x onerror=alert(1)>`,
    });

    expect(draft.bodyHtml).not.toMatch(/script|img|iframe|onclick|javascript:|https?:/i);
    expect(draft.bodyHtml.match(/<a /g)).toHaveLength(1);
    expect(draft.bodyHtml).toContain('<a href="{{trackingLink}}">Potwierdź</a>');
    expect(draft.lessonHtml).not.toMatch(/<a |img|onerror|https?:/i);
  });

  it('pola nagłówków: bez znaków sterujących (wstrzyknięcie nagłówka), nazwa nadawcy bez < > "', () => {
    const draft = draftOf({
      subject: 'Faktura\r\nBcc: ofiara@firma.pl',
      senderName: 'Bank "Nadwiślański" <obsluga@bank.example>‮',
      name: 'Faktura\u0000 do zapłaty',
    });

    expect(draft.subject).not.toMatch(/[\r\n]/);
    expect(draft.subject).toBe(`Faktura Bcc: ${REDACTED_EMAIL}`);
    expect(draft.senderName).not.toMatch(/[<>"‮]/);
    expect(draft.name).toBe('Faktura do zapłaty');
  });

  it('puste albo zbyt krótkie nazwa i nadawca dostają wartości domyślne; długie pola są przycinane do limitów', () => {
    const draft = draftOf({ name: 'x', senderName: '', subject: 'T'.repeat(500) });

    expect(draft.name).toBe(DEFAULT_DRAFT_NAME);
    expect(draft.senderName).toBe(DEFAULT_SENDER_NAME);
    expect(draft.subject).toHaveLength(200);
  });

  it('część lokalna adresu: normalizacja polskich znaków i niedozwolonych znaków; nic sensownego -> "powiadomienia"', () => {
    expect(normalizeLocalPart('Obsługa Klienta')).toBe('obsluga-klienta');
    expect(normalizeLocalPart('faktury@bank.pl')).toBe('faktury');
    expect(normalizeLocalPart('..it..helpdesk..')).toBe('it.helpdesk');
    expect(normalizeLocalPart('Żółć')).toBe('zolc');
    expect(normalizeLocalPart('!!!')).toBe(DEFAULT_LOCAL_PART);
    expect(normalizeLocalPart('')).toBe(DEFAULT_LOCAL_PART);
    expect(normalizeLocalPart('a'.repeat(100))).toHaveLength(64);
  });

  it('adresy stron, domeny, e-maile i numery kont z tekstu zastępują znaczniki (klient poczty zrobiłby z nich link)', () => {
    const draft = draftOf({
      bodyHtml:
        '<p>Wejdź na https://bank-weryfikacja.example/login albo www.paczka-24.pl lub paczka-dostawa.com.</p>' +
        '<p>Pytania: pomoc@paczka-24.pl. Wpłać na PL61 1090 1014 0000 0712 1981 2874 albo 61109010140000071219812874.</p>' +
        '<p><a href="{{trackingLink}}">Potwierdź</a> - przesyłka PL48211937</p>',
    });

    expect(draft.bodyHtml).not.toMatch(/bank-weryfikacja|paczka-24|paczka-dostawa|1090 1014|61109010140000071219812874/);
    expect(draft.bodyHtml).toContain(REDACTED_URL);
    expect(draft.bodyHtml).toContain(REDACTED_EMAIL);
    expect(draft.bodyHtml).toContain(REDACTED_ACCOUNT);
    // Numer przesyłki to nie numer konta, a link śledzący zostaje nietknięty.
    expect(draft.bodyHtml).toContain('PL48211937');
    expect(draft.bodyHtml).toContain('<a href="{{trackingLink}}">Potwierdź</a>');
  });

  it('redactAddresses nie rusza zwykłego tekstu z kropkami i liczbami', () => {
    const text = 'Termin: 12.12.2026, kwota 1 250,00 zł. Zespół obsługi. Przesyłka PL48211937, zamówienie 12345678. Sp. z o.o.';

    expect(redactAddresses(text)).toBe(text);
  });

  it('spreparowane długie pola z modelu są przetwarzane w czasie liniowym (bez ReDoS)', () => {
    const started = Date.now();
    for (const filler of ['a', 'a.', 'a@', '1 ', 'a-']) {
      const long = filler.repeat(Math.floor(29_000 / filler.length));
      parseDraft(raw({ subject: long, senderName: long, name: long, bodyHtml: `<p>${long.slice(0, 19_000)}</p><p><a href="{{trackingLink}}">x</a></p>`, lessonHtml: `<p>${long.slice(0, 9_000)}</p>` }));
      redactAddresses(long.slice(0, 20_000));
    }

    expect(Date.now() - started).toBeLessThan(1_500);
  });

  it('redactAddresses: domena ze znakami spoza ASCII wycinana w całości', () => {
    expect(redactAddresses('Wejdź na łódź-paczki.pl dziś')).toBe(`Wejdź na ${REDACTED_URL} dziś`);
  });

  it('redactAddresses: skracacze i domeny z dowolną końcówką, adresy IP i numery telefonów', () => {
    expect(redactAddresses('Kliknij bit.ly/abc123 albo paczka.tk teraz')).toBe(`Kliknij ${REDACTED_URL} albo ${REDACTED_URL} teraz`);
    expect(redactAddresses('Panel: 192.0.2.10/login')).toBe(`Panel: ${REDACTED_URL}`);
    expect(redactAddresses('Zadzwoń: +48 600 123 456 lub (22) 123-45-67.')).toBe(`Zadzwoń: ${REDACTED_PHONE} lub ${REDACTED_PHONE}.`);
    expect(redactAddresses('Infolinia 600123456')).toBe(`Infolinia ${REDACTED_PHONE}`);
    // Link śledzący w HTML zostaje.
    expect(redactAddresses('<a href="{{trackingLink}}">Potwierdź</a>')).toBe('<a href="{{trackingLink}}">Potwierdź</a>');
  });
});
