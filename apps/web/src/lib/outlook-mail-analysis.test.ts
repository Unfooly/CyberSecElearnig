// Reguły „Sprawdź maila” (public/outlook/mail-analysis.js, D-288) na przykładowych wiadomościach: wykrywanie phishingu ORAZ brak
// fałszywych alarmów na zwykłej poczcie firmowej. jsdom: DOMParser do linków.
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, it, expect } from 'vitest';

type Severity = 'high' | 'medium' | 'low';
interface Reason {
  severity: Severity;
  text: string;
  content?: boolean;
}
interface Analysis {
  level: Severity;
  reasons: Reason[];
  headersChecked: boolean;
}
interface Mail {
  fromAddress?: string;
  fromName?: string;
  subject?: string;
  html?: string;
  text?: string;
  headers?: string;
  attachments?: Array<{ name: string; isInline?: boolean }>;
  userAddress?: string;
}
interface AnalysisModule {
  analyzeMail(mail: Mail): Analysis;
  levelFor(reasons: Reason[]): Severity;
  registrableDomain(host: string): string;
  unicodeHost(host: string): string;
  extractLinks(html: string): Array<{ href: string; text: string }>;
  linksForAnalysis(html: string, max?: number): Array<{ href: string; text: string }>;
}

const { analyzeMail, levelFor, registrableDomain, unicodeHost, extractLinks, linksForAnalysis } = (await import(
  /* @vite-ignore */ pathToFileURL(path.join(__dirname, '../../public/outlook/mail-analysis.js')).href
)) as AnalysisModule;

const PASS = 'Authentication-Results: spf=pass (sender IP is 203.0.113.1) smtp.mailfrom=firma.pl; dkim=pass (signature was verified) header.d=firma.pl;dmarc=pass action=none header.from=firma.pl;compauth=pass reason=100';

function check(over: Mail): Analysis {
  return analyzeMail({
    fromAddress: 'jan.kowalski@firma.pl',
    fromName: 'Jan Kowalski',
    subject: 'Notatka ze spotkania',
    html: '<p>Cześć, w załączniku notatka. Szczegóły: <a href="https://intranet.firma.pl/notatki">intranet</a></p>',
    text: 'Cześć, w załączniku notatka.',
    headers: `Received: from mx.firma.pl\r\n${PASS}`,
    attachments: [],
    userAddress: 'anna.nowak@firma.pl',
    ...over,
  });
}

const texts = (analysis: Analysis) => analysis.reasons.map((reason) => reason.text);
const LEGAL_FOOTER =
  'Treść tej wiadomości jest poufna. Jeśli nie jesteś adresatem, prosimy niezwłocznie poinformować nadawcę i usunąć wiadomość. ' +
  'If you received this message in error, please notify the sender immediately.';

describe('mail-analysis.js: zwykła poczta bez fałszywych alarmów', () => {
  it('wiadomość od współpracownika z linkiem do firmy: niski poziom, bez powodów, nagłówki sprawdzone', () => {
    expect(check({})).toEqual({ level: 'low', reasons: [], headersChecked: true });
  });

  it('faktura od kontrahenta („prosimy o przelew”) ze stopką prawną: niski', () => {
    const analysis = check({
      fromAddress: 'faktury@dostawca.com.pl',
      fromName: 'Dostawca Sp. z o.o.',
      subject: 'Faktura FV/12/2026',
      text: `W załączniku faktura. Prosimy o przelew w terminie 14 dni.\n\n${LEGAL_FOOTER}`,
      attachments: [{ name: 'FV_12_2026.pdf' }],
    });
    expect(analysis.level).toBe('low');
  });

  it('potwierdzenie zamówienia ze sklepu (Przelewy24, „Zaloguj się, aby śledzić”) i stopka „Forgot your password?”: niski', () => {
    expect(check({ fromAddress: 'sklep@sklep.example', text: 'Płatność Przelewy24 przyjęta. Zaloguj się, aby śledzić paczkę.' }).level).toBe('low');
    expect(check({ fromAddress: 'news@saas.example', text: `Weekly digest. Forgot your password? Reset it here.\n${LEGAL_FOOTER}` }).level).toBe('low');
  });

  it('dmarc=fail przy domenie bez wymuszania i compauth=pass (źle ustawiony system fakturowania): średni, nie wysoki', () => {
    const analysis = check({ headers: 'Authentication-Results: spf=fail smtp.mailfrom=firma.pl; dkim=none; dmarc=fail action=none header.from=firma.pl;compauth=pass reason=105' });
    expect(analysis.level).toBe('medium');
    expect(texts(analysis)[0]).toMatch(/DMARC.*nie wymusza/);
  });

  it('regionalne domeny i nadawcy marek: PayPal .de, Amazon .co.uk/.it, DHL Parcel, Office 365 z SharePoint, Teams z .microsoft', () => {
    const senders: Array<[string, string]> = [
      ['PayPal', 'service@paypal.de'],
      ['Amazon.co.uk', 'auto-confirm@amazon.co.uk'],
      ['Amazon.it', 'conferma@amazon.it'],
      ['DHL Parcel Polska', 'powiadomienia@dhlparcel.pl'],
      ['Office 365', 'no-reply@sharepointonline.sharepoint.com'],
      ['Microsoft Teams', 'no-reply@teams.mail.microsoft'],
    ];
    for (const [name, address] of senders) expect(check({ fromName: name, fromAddress: address }).reasons, address).toEqual([]);
  });

  it('newsletter przez serwer śledzący (tekst linku www.marka.pl) z Reply-To do agencji: najwyżej średni', () => {
    const analysis = check({
      fromAddress: 'news@marka.pl',
      fromName: 'Marka',
      headers: `${PASS}\r\nReply-To: kontakt@agencja-marketingowa.pl`,
      html: '<a href="https://marka.us1.list-manage.com/track/click?u=1">www.marka.pl</a>',
    });
    expect(analysis.level).toBe('medium');
  });

  it('Reply-To kontrahenta na jego drugą domenę w zwykłej końcówce (dostawca.pl i dostawca.com): bez powodu', () => {
    expect(check({ fromAddress: 'biuro@dostawca.pl', headers: `${PASS}\r\nReply-To: biuro@dostawca.com` }).reasons).toEqual([]);
  });

  it('prawdziwe domeny marek z nazwą w środku albo w końcówce kraju: bez powodów', () => {
    for (const host of [
      'allegrolokalnie.pl',
      'santanderconsumer.pl',
      'www.microsoft365.com',
      'm.media-amazon.com',
      'www.googleadservices.com',
      'www.apple.com.cn',
      'www.amazon.com.be',
      'www.google.de',
      'www.paypal.pl',
    ]) {
      expect(check({ html: `<a href="https://${host}/x">Zobacz</a>` }).reasons, host).toEqual([]);
    }
    expect(check({ fromAddress: 'powiadomienia@allegrolokalnie.pl', fromName: 'Allegro Lokalnie' }).reasons).toEqual([]);
  });

  it('„nowy rachunek” za prąd i „rachunkowość” to nie oszustwo „na fakturę”', () => {
    expect(check({ text: 'W załączniku nowy rachunek za usługi telekomunikacyjne.' }).reasons).toEqual([]);
    expect(check({ text: 'Nowoczesna rachunkowość dla Twojej firmy.' }).reasons).toEqual([]);
  });

  it('podobne krótkie słowa nie udają marek (bank.pl to nie mBank); polska domena ze znakami narodowymi nie jest „innym alfabetem”', () => {
    expect(check({ fromAddress: 'redakcja@bank.pl', fromName: 'Redakcja' }).reasons).toEqual([]);
    const polish = new URL('https://księgarnia-dobra.pl').hostname;
    expect(polish).toMatch(/^xn--/);
    expect(unicodeHost(polish)).toBe('księgarnia-dobra.pl');
    expect(check({ fromAddress: `zamowienia@${polish}` }).reasons).toEqual([]);
  });

  it('link do drukarki/intranetu po adresie prywatnym, nazwa pliku w tekście linku, filtr Proofpoint: bez powodów', () => {
    const analysis = check({
      html: [
        '<a href="http://10.0.0.5/drukarka">panel drukarki</a>',
        '<a href="https://firma.pl/pliki/1">zdjecie.webp</a>',
        '<a href="https://firma.pl/pliki/2">faktura.pdf</a>',
        '<a href="https://urldefense.com/v3/__https://firma.pl__;!!x">https://www.firma.pl</a>',
      ].join(' '),
    });
    expect(analysis.reasons).toEqual([]);
  });

  it('nazwa firmy w adresie usługi SaaS (firma.sharepoint.com) i subdomeny marek nie są podejrzane', () => {
    const analysis = check({
      html: '<a href="https://firma.sharepoint.com/sites/x">Plik</a> <a href="https://accounts.google.com/">Google</a> <a href="https://www.paypal.pl/">PayPal</a>',
    });
    expect(analysis.reasons).toEqual([]);
  });

  it('newsletter marki z jej domeny, bez nagłówków: bez powodów, headersChecked=false', () => {
    const analysis = check({
      fromAddress: 'newsletter@allegromail.pl',
      fromName: 'Allegro',
      html: '<a href="https://click.allegromail.pl/abc">Zobacz oferty</a> <a href="https://allegro.pl/x">allegro.pl</a>',
      headers: '',
    });
    expect(analysis.reasons).toEqual([]);
    expect(analysis.headersChecked).toBe(false);
  });

  it('skrzynka w domenie funkcjonalnej (firma.info.pl): domeną firmy jest firma.info.pl, nie info.pl', () => {
    expect(registrableDomain('mail.firma.info.pl')).toBe('firma.info.pl');
    const analysis = check({ userAddress: 'anna@firma.info.pl', fromAddress: 'x@inna.info.pl', html: '', headers: `${PASS}\r\nReply-To: y@obca.info.pl` });
    expect(texts(analysis)).toEqual([expect.stringContaining('y@obca.info.pl')]);
  });
});

describe('mail-analysis.js: nagłówki i nadawca', () => {
  it('compauth=fail albo dmarc=fail z wymuszeniem (bez compauth): wysoki; podrobiony „pass” niżej nie pomaga', () => {
    expect(check({ headers: 'Authentication-Results: spf=fail; dmarc=fail action=oreject header.from=firma.pl;compauth=fail reason=000' }).level).toBe('high');
    const analysis = check({
      headers: 'Authentication-Results: mx.example; spf=fail; dkim=none; dmarc=fail action=quarantine header.from=firma.pl\r\nAuthentication-Results: dmarc=pass',
    });
    expect(analysis.level).toBe('high');
    expect(texts(analysis)[0]).toMatch(/podrobiony/);
  });

  it('fail tylko w niższym nagłówku i „dmarc=pass” w komentarzu nie zmieniają oceny', () => {
    expect(check({ headers: `${PASS}\r\nAuthentication-Results: dmarc=fail` }).reasons).toEqual([]);
    const comment = check({ headers: 'Authentication-Results: spf=pass (dmarc=pass) smtp.mailfrom=x; dmarc=fail action=reject header.from=x' });
    expect(comment.level).toBe('high');
  });

  it('compauth=softfail i SPF softfail (nagłówek złożony w kilku liniach): średni', () => {
    expect(check({ headers: 'Authentication-Results: spf=pass; dmarc=pass;compauth=softfail reason=601' }).reasons).toEqual([
      { severity: 'medium', text: expect.stringMatching(/wątpliwą/) },
    ]);
    expect(check({ headers: 'Authentication-Results: spf=softfail\r\n smtp.mailfrom=firma.pl; dkim=pass; dmarc=pass' }).reasons).toEqual([
      { severity: 'medium', text: expect.stringMatching(/SPF\/DKIM/) },
    ]);
  });

  it('Reply-To na obcą domenę: średni z adresem', () => {
    const analysis = check({ headers: `${PASS}\r\nReply-To: "Prezes" <prezes.firma@gmail.com>` });
    expect(texts(analysis)).toEqual([expect.stringContaining('prezes.firma@gmail.com')]);
    expect(analysis.level).toBe('medium');
  });

  it('domeny łudząco podobne do marki i do domeny firmy: wysoki', () => {
    expect(texts(check({ fromAddress: 'service@paypa1.com', fromName: 'PayPal' }))[0]).toMatch(/paypa1\.com.*PayPal/);
    expect(check({ fromAddress: 'it@rnicrosoft.com', fromName: 'IT' }).level).toBe('high');
    expect(texts(check({ fromAddress: 'ksiegowosc@flrma.pl', fromName: 'Księgowość' }))[0]).toMatch(/domena Twojej firmy \(firma\.pl\)/);
    expect(check({ fromAddress: 'prezes@firmy.pl', fromName: 'Prezes' }).level).toBe('high');
    expect(check({ fromAddress: 'a@acmee.pl', fromName: 'A', userAddress: 'anna@acme.pl' }).level).toBe('high');
  });

  it('ta sama nazwa w innej końcówce (marka spoza jej listy, domena firmy): średni; z prośbą o zmianę konta - wysoki', () => {
    for (const [fromAddress, fromName] of [
      ['service@paypal.ws', 'PayPal'],
      ['x@mbank.co', 'mBank'],
      ['powiadomienia@allegro.ws', 'Allegro'],
      ['info@paypal.support', 'Info'],
      ['prezes@firma.io', 'Prezes'],
    ]) {
      const analysis = check({ fromAddress, fromName });
      expect(analysis.reasons, fromAddress).toEqual([{ severity: 'medium', text: expect.stringMatching(/tę samą nazwę.*inną końcówkę/) }]);
    }
    const ceoFraud = check({ fromAddress: 'prezes@firma.eu', fromName: 'Jan Prezes', text: 'Pilne. Nasz rachunek bankowy uległ zmianie, prosimy o przelew.' });
    expect(ceoFraud.level).toBe('high');
    expect(texts(check({ headers: `${PASS}\r\nReply-To: prezes@firma.eu` }))).toEqual([expect.stringContaining('prezes@firma.eu')]);
  });

  it('zwykłe słowa z listy domen marki w końcówce kraju (teams.de, me.pl, a2z.pl, gmail.de, office.it) nie są oficjalne', () => {
    for (const [fromAddress, fromName] of [
      ['support@teams.de', 'Microsoft Support'],
      ['id@me.pl', 'Apple'],
      ['x@a2z.pl', 'Amazon'],
      ['x@gmail.de', 'Google'],
    ]) {
      expect(check({ fromAddress, fromName }).level, fromAddress).not.toBe('low');
    }
    expect(check({ html: '<a href="https://login.office.it/x">Zaloguj</a>' }).level).not.toBe('low');
    expect(check({ fromAddress: 'service@paypal.de', fromName: 'PayPal' }).reasons).toEqual([]);
  });

  it('Reply-To do dokładnie domeny firmy użytkownika: bez sygnału; pospolite słowa z list marek (windows.pl) nie „udają” marki', () => {
    const analysis = check({ fromAddress: 'zarzad@firma.com', fromName: 'Zarząd', headers: `${PASS}\r\nReply-To: biuro@firma.pl` });
    expect(analysis.reasons).toEqual([{ severity: 'medium', text: expect.stringMatching(/tę samą nazwę/) }]);
    expect(check({ fromAddress: 'biuro@windows.pl', fromName: 'Okna PCV' }).reasons).toEqual([]);
    expect(check({ html: '<a href="https://revolut.me/jan">Zapłać</a> <a href="https://fb.me/x">FB</a>' }).reasons).toEqual([]);
  });

  it('marka pisząca z darmowej skrzynki (outlook.com, gmail.com): średni', () => {
    expect(check({ fromAddress: 'ms.support2026@outlook.com', fromName: 'Microsoft Support' }).reasons).toEqual([
      { severity: 'medium', text: expect.stringMatching(/Microsoft.*outlook\.com/) },
    ]);
    expect(check({ fromAddress: 'google.security.team@gmail.com', fromName: 'Google Security' }).level).toBe('medium');
  });

  it('oficjalna domena wklejona na początek obcej (firma.pl.helpdesk.top, paypal.com.secure-check.xyz): wysoki', () => {
    expect(texts(check({ fromAddress: 'it@firma.pl.helpdesk.top', fromName: 'IT' }))[0]).toMatch(/zaczyna się jak domena Twojej firmy.*helpdesk\.top/);
    expect(check({ html: '<a href="https://paypal.com.secure-check.xyz/login">Zaloguj</a>' }).level).toBe('high');
  });

  it('nazwa marki jako człon albo fragment członu obcej domeny: średni', () => {
    expect(check({ fromAddress: 'noreply@microsoft-support.com', fromName: 'Support' }).reasons).toEqual([
      { severity: 'medium', text: expect.stringMatching(/Microsoft/) },
    ]);
    expect(check({ html: '<a href="https://login-microsoft365.web.app/">Otwórz</a>' }).reasons).toEqual([
      { severity: 'medium', text: expect.stringMatching(/login-microsoft365\.web\.app/) },
    ]);
  });

  it('nazwa nadawcy pokazuje inny adres: wysoki; przedstawia się marką z obcej domeny (także z cyrylicą i znakiem zerowej szerokości): średni', () => {
    expect(texts(check({ fromAddress: 'x@evil.example', fromName: 'security@paypal.com' }))[0]).toMatch(/pokazuje adres security@paypal\.com/);
    expect(check({ fromAddress: 'x@evil.example', fromName: 'InPost Powiadomienia' }).reasons).toEqual([
      { severity: 'medium', text: expect.stringMatching(/InPost.*evil\.example/) },
    ]);
    expect(check({ fromAddress: 'x@evil.example', fromName: 'Microsоft' }).level).toBe('medium');
    expect(check({ fromAddress: 'x@evil.example', fromName: 'Pay​Pal' }).level).toBe('medium');
  });

  it('domena z cyrylicą udającą łacinkę: wysoki', () => {
    const host = new URL('https://аpple.com').hostname;
    const analysis = check({ fromAddress: `id@${host}`, fromName: 'Apple' });
    expect(analysis.level).toBe('high');
    expect(texts(analysis).join('\n')).toMatch(/innego alfabetu/);
  });
});

describe('mail-analysis.js: linki i załączniki', () => {
  it('adres IP i javascript: (wysokie), skracacz (średni), tekst linku z innym adresem (niski)', () => {
    const analysis = check({
      html: [
        '<a href="https://evil.example/login">https://www.mbank.pl/logowanie</a>',
        '<a href="http://203.0.113.7/x">Faktura</a>',
        '<a href="javascript:alert(1)">Kliknij</a>',
        '<a href="https://bit.ly/3abc">Zobacz</a>',
        '<a href="mailto:a@b.example">napisz</a>',
        '<a href="#gora">do góry</a>',
      ].join(' '),
    });
    expect(analysis.level).toBe('high');
    expect(analysis.reasons.map((reason) => reason.severity)).toEqual(['high', 'high', 'medium', 'low']);
    expect(texts(analysis).join('\n')).toMatch(/www\.mbank\.pl.*evil\.example/);
  });

  it('linki Safe Links oceniane po adresie docelowym; względne linki rozwiązywane względem <base href>', () => {
    const safe = (target: string) => `https://eur01.safelinks.protection.outlook.com/?url=${encodeURIComponent(target)}&data=05%7C01`;
    expect(check({ html: `<a href="${safe('https://firma.pl/a')}">firma.pl</a>` }).reasons).toEqual([]);
    expect(texts(check({ html: `<a href="${safe('http://203.0.113.9/login')}">Zaloguj</a>` }))[0]).toMatch(/adres IP/);
    expect(check({ html: '<base href="https://paypa1.com/"><a href="login">Zaloguj</a>' }).level).toBe('high');
  });

  it('HTML maila nie wykonuje się przy wyciąganiu linków (DOMParser bez skryptów i handlerów)', () => {
    let fired = false;
    (window as unknown as { pwned: () => void }).pwned = () => (fired = true);
    extractLinks('<img src="x" onerror="pwned()"><script>pwned()</script><a href="https://a.example">a</a>');
    expect(fired).toBe(false);
    expect(document.querySelector('img[src="x"]')).toBeNull();
  });

  it('załączniki: podwójne rozszerzenie, HTML, znak odwracający kierunek (wysokie), makra (średni), archiwum (niski)', () => {
    const analysis = check({
      attachments: [
        { name: 'Faktura_2026.pdf.exe' },
        { name: 'logowanie.html', isInline: true },
        { name: 'skan‮fdp.exe' },
        { name: 'program.exe.' },
        { name: 'raport.xlsm' },
        { name: 'dokumenty.zip' },
        { name: 'logo.png', isInline: true },
        { name: 'umowa.pdf' },
      ],
    });
    expect(analysis.reasons.map((reason) => reason.severity)).toEqual(['high', 'high', 'high', 'high', 'medium', 'low']);
    expect(texts(analysis)[0]).toMatch(/podwójne rozszerzenie/);
    expect(texts(analysis).join('\n')).toMatch(/odwracający kierunek/);
    expect(texts(analysis).join('\n')).not.toMatch(/‮/);
  });

  it('spreparowane długie dane (tekst linku, Reply-To, nazwa nadawcy) nie zawieszają oceny', () => {
    const started = performance.now();
    check({
      html: `<a href="https://a.example">${'www.a-'.repeat(200_000)}</a>`,
      headers: `${PASS}\r\nReply-To: ${'a'.repeat(300_000)}@${'a.'.repeat(50_000)}`,
      fromName: `${'a'.repeat(100_000)}@${'a.'.repeat(50_000)}`,
      text: 'x '.repeat(500_000),
    });
    expect(performance.now() - started).toBeLessThan(1500);
  });
});

describe('mail-analysis.js: treść i poziom', () => {
  it('presja, groźba blokady i prośba o logowanie (trzy różne sygnały treści): średni', () => {
    const analysis = check({
      subject: 'PILNE: weryfikacja konta',
      text: 'Twoje konto zostanie zablokowane w ciągu 24 godzin. Zaloguj się i potwierdź swoje dane.',
    });
    expect(analysis.reasons.map((reason) => reason.severity)).toEqual(['low', 'low', 'low']);
    expect(analysis.level).toBe('medium');
  });

  it('dwa sygnały treści same: niski; znaki niewidoczne nie omijają reguł („za\\u00ADloguj”)', () => {
    expect(check({ text: 'Twoja skrzynka wygasa. Za­loguj się.' }).level).toBe('low');
    expect(check({ text: 'Twoja skrzynka wygasa. Za­loguj się.' }).reasons).toHaveLength(2);
  });

  it('oszustwo „na fakturę” w różnych sformułowaniach: średni', () => {
    for (const text of [
      'Informujemy o zmianie numeru rachunku bankowego.',
      'Uprzejmie informujemy, że nasz rachunek bankowy uległ zmianie.',
      'Please note that our bank details have changed.',
      'Prosimy o wpłaty na nowy rachunek bankowy.',
      'Informujemy, że zmienił się nasz numer konta.',
      'Od dziś płatności prosimy kierować na nowy rachunek.',
      'Prosimy o przelew na nowe konto: PL12 1020 0000.',
      'Please update our banking details and remit payment to our new account.',
    ]) {
      expect(check({ text }).reasons[0], text).toEqual({ severity: 'medium', text: expect.stringMatching(/numeru konta/) });
    }
  });

  it('progi poziomu: sygnały treści liczą się razem', () => {
    const r = (severity: Severity, content = false) => ({ severity, text: severity + Math.random(), content });
    expect(levelFor([])).toBe('low');
    expect(levelFor([r('low')])).toBe('low');
    expect(levelFor([r('low'), r('low')])).toBe('medium');
    expect(levelFor([r('low', true), r('low', true)])).toBe('low');
    expect(levelFor([r('low', true), r('low', true), r('low', true)])).toBe('medium');
    expect(levelFor([r('low', true), r('low')])).toBe('medium');
    expect(levelFor([r('medium')])).toBe('medium');
    expect(levelFor([r('medium'), r('medium')])).toBe('high');
    expect(levelFor([r('high')])).toBe('high');
  });

  it('domena do porównań: dwa człony, trzy przy sufiksach typu com.pl', () => {
    expect(registrableDomain('a.b.firma.pl')).toBe('firma.pl');
    expect(registrableDomain('www.pekao.com.pl')).toBe('pekao.com.pl');
    expect(registrableDomain('firma.pl.')).toBe('firma.pl');
  });

  it('skrzynka na darmowej poczcie: bez „domeny firmy” do ochrony', () => {
    const analysis = check({ userAddress: 'ktos@gmail.com', fromAddress: 'a@gmali.com', fromName: 'A' });
    expect(texts(analysis).join()).not.toMatch(/Twojej firmy/);
  });
});

describe('mail-analysis.js: linki do oceny AI (D-288)', () => {
  it('adres docelowy po <base href> i Safe Links, link z kodem jako surowy adres; mailto i powtórzenia pominięte; tekst skrócony', () => {
    const html =
      '<base href="https://sklep.example/a/">' +
      '<a href="koszyk">  Twój\n koszyk </a>' +
      '<a href="koszyk">  Twój\n koszyk </a>' +
      '<a href="https://eur01.safelinks.protection.outlook.com/?url=https%3A%2F%2Fevil.example%2Flogin">Zaloguj</a>' +
      '<a href="javascript:alert(1)">kliknij</a>' +
      '<a href="mailto:a@b.example">napisz</a>' +
      `<a href="https://x.example/">${'t'.repeat(300)}</a>`;
    expect(linksForAnalysis(html)).toEqual([
      { href: 'https://sklep.example/a/koszyk', text: 'Twój koszyk' },
      { href: 'https://evil.example/login', text: 'Zaloguj' },
      { href: 'javascript:alert(1)', text: 'kliknij' },
      { href: 'https://x.example/', text: 't'.repeat(200) },
    ]);
  });

  it('najwyżej tyle linków, ile przyjmuje API', () => {
    const html = Array.from({ length: 50 }, (_, index) => `<a href="https://x.example/${index}">${index}</a>`).join('');
    expect(linksForAnalysis(html)).toHaveLength(30);
    expect(linksForAnalysis('')).toEqual([]);
  });
});
