// „Sprawdź maila” w dodatku Outlooka (D-288): ocena regułami WYŁĄCZNIE w okienku - treść wiadomości nie opuszcza Outlooka.
// Czyste funkcje bez Office.js i bez DOM poza DOMParser (dokument z DOMParser jest bezczynny: nie wykonuje skryptów i nie
// pobiera obrazków). Wynik to poziom ryzyka i powody; nigdy „bezpieczny” - reguły widzą tylko typowe oznaki.
// Bez lookbehind w wyrażeniach (starszy WebKit w Outlooku na Macu rzuciłby błąd przy wczytaniu modułu).
//
// Wejście analyzeMail: { fromAddress, fromName, subject, headers (surowe nagłówki; '' = brak), html, text,
// attachments: [{ name, isInline }], userAddress (adres skrzynki - domena firmy do wykrywania podszywania się) }.

/**
 * Znane marki: nazwa wyświetlana, klucz (podobne domeny), oficjalne domeny (jawna lista - inna końcówka z tą samą nazwą NIE jest
 * oficjalna, bo `paypal.co` czy `allegro.ws` kupi każdy); `regional` - ta sama nazwa w końcówce kraju z REGIONAL_SUFFIXES (google.de,
 * amazon.it) też jest oficjalna; `tlds` - cała domena najwyższego poziomu marki.
 */
const MICROSOFT_DOMAINS = [
  'microsoft.com', 'microsoft.pl', 'office.com', 'office365.com', 'outlook.com', 'live.com', 'microsoftonline.com', 'sharepoint.com',
  'onmicrosoft.com', 'azure.com', 'windows.net', 'msn.com', 'bing.com', 'skype.com', 'teams.com', 'microsoftstore.com', 'microsoft365.com',
  'office.net', 'aka.ms',
];
const BRANDS = [
  { label: 'Microsoft', key: 'microsoft', domains: MICROSOFT_DOMAINS, tlds: ['microsoft'], regional: true },
  { label: 'Office 365', key: 'office365', domains: MICROSOFT_DOMAINS, tlds: ['microsoft'] },
  { label: 'PayPal', key: 'paypal', domains: ['paypal.com', 'paypal.me', 'paypalobjects.com'], regional: true },
  {
    label: 'Google',
    key: 'google',
    domains: ['google.com', 'gmail.com', 'googlemail.com', 'youtube.com', 'googleapis.com', 'googleusercontent.com', 'gstatic.com', 'withgoogle.com', 'googleadservices.com', 'googletagmanager.com', 'googlesyndication.com', 'googlegroups.com'],
    regional: true,
  },
  { label: 'Apple', key: 'apple', domains: ['apple.com', 'icloud.com', 'me.com', 'apple.com.cn', 'mzstatic.com'], regional: true },
  { label: 'Amazon', key: 'amazon', domains: ['amazon.com', 'amazonaws.com', 'amazonses.com', 'a2z.com', 'media-amazon.com', 'ssl-images-amazon.com', 'amazon.com.be', 'amazon.com.tr'], regional: true },
  { label: 'Allegro', key: 'allegro', domains: ['allegro.pl', 'allegro.cz', 'allegro.sk', 'allegro.hu', 'allegromail.pl', 'allegroimg.com', 'allegrostatic.com', 'allegrolokalnie.pl'] },
  { label: 'InPost', key: 'inpost', domains: ['inpost.pl', 'inpost.eu', 'paczkomaty.pl'] },
  { label: 'DHL', key: 'dhl', domains: ['dhl.com', 'dhlparcel.pl', 'dhlparcel.com', 'dhlparcel.nl'], regional: true },
  { label: 'Poczta Polska', key: 'pocztapolska', domains: ['poczta-polska.pl', 'pocztapolska.pl', 'envelo.pl'] },
  { label: 'Facebook', key: 'facebook', domains: ['facebook.com', 'facebookmail.com', 'fb.com', 'fb.me', 'meta.com'] },
  { label: 'LinkedIn', key: 'linkedin', domains: ['linkedin.com', 'licdn.com', 'lnkd.in'] },
  { label: 'DocuSign', key: 'docusign', domains: ['docusign.com', 'docusign.net'] },
  { label: 'Dropbox', key: 'dropbox', domains: ['dropbox.com', 'dropboxmail.com', 'dropboxusercontent.com'] },
  { label: 'Netflix', key: 'netflix', domains: ['netflix.com'] },
  { label: 'PKO BP', key: 'pkobp', domains: ['pkobp.pl', 'ipko.pl'] },
  { label: 'mBank', key: 'mbank', domains: ['mbank.pl'] },
  { label: 'Santander', key: 'santander', domains: ['santander.pl', 'santanderconsumer.pl'] },
  { label: 'Pekao', key: 'pekao', domains: ['pekao.com.pl'] },
  { label: 'Revolut', key: 'revolut', domains: ['revolut.com', 'revolut.me'] },
  { label: 'ZUS', key: 'zus', domains: ['zus.pl'] },
];

/**
 * Darmowe skrzynki: ich domeny nie są „domeną firmy” (nie szukamy domen do niej podobnych) i nie są oficjalnym nadawcą marki -
 * „Microsoft Support <x@outlook.com>” to typowe oszustwo „na wsparcie techniczne”.
 */
const FREE_MAIL = new Set(['gmail.com', 'googlemail.com', 'outlook.com', 'hotmail.com', 'live.com', 'msn.com', 'wp.pl', 'onet.pl', 'o2.pl', 'interia.pl', 'yahoo.com', 'icloud.com', 'me.com', 'gazeta.pl', 'op.pl', 'tlen.pl', 'poczta.fm', 'proton.me', 'protonmail.com', 'gmx.com', 'aol.com']);

/** Pospolite słowa na listach domen marek - ta sama nazwa w innej końcówce nie jest sygnałem (to zwykłe domeny innych firm). */
const COMMON_WORDS = new Set(['me', 'live', 'teams', 'windows', 'bing', 'aka', 'fb', 'a2z', 'msn', 'azure', 'media']);

/** Końcówki krajów, w których marki z `regional` mają swoje domeny (UE, G7 i kilka dużych rynków). */
const REGIONAL_SUFFIXES = new Set([
  'pl', 'de', 'fr', 'it', 'es', 'nl', 'be', 'at', 'ch', 'se', 'dk', 'fi', 'no', 'ie', 'pt', 'cz', 'sk', 'hu', 'ro', 'bg', 'gr', 'hr', 'si', 'lt',
  'lv', 'ee', 'lu', 'eu', 'ca', 'us', 'co.uk', 'co.jp', 'com.au', 'com.br', 'com.mx', 'co.in', 'com.tr', 'com.sg', 'com.hk', 'com.cn',
]);

const SHORTENERS = new Set(['bit.ly', 'tinyurl.com', 'is.gd', 'cutt.ly', 'rebrand.ly', 'ow.ly', 'shorturl.at', 't.ly', 'rb.gy', 'tiny.cc', 'buff.ly', 'shorte.st']);

/** Filtry przepisujące linki (Proofpoint, Mimecast, Barracuda): celu nie znamy - takich linków nie oceniamy. Safe Links rozwijamy. */
const REWRITERS = new Set(['urldefense.com', 'proofpoint.com', 'mimecast.com', 'cudasvc.com', 'barracudanetworks.com']);

/** Sufiksy dwuczęściowe: domena „do zarejestrowania” ma wtedy trzy człony (firma.com.pl). Lista przybliżona, wystarczy do porównań. */
const TWO_PART_SUFFIXES = new Set([
  'com.pl', 'net.pl', 'org.pl', 'gov.pl', 'edu.pl', 'mil.pl', 'info.pl', 'biz.pl', 'nom.pl', 'shop.pl', 'sklep.pl', 'med.pl', 'auto.pl',
  'media.pl', 'pc.pl', 'mail.pl', 'tm.pl', 'waw.pl', 'krakow.pl', 'wroclaw.pl', 'poznan.pl', 'gda.pl', 'gdansk.pl', 'lodz.pl', 'katowice.pl',
  'szczecin.pl', 'lublin.pl', 'bialystok.pl', 'olsztyn.pl', 'torun.pl', 'rzeszow.pl', 'opole.pl', 'kielce.pl', 'bydgoszcz.pl', 'gdynia.pl',
  'co.uk', 'org.uk', 'ac.uk', 'gov.uk', 'com.au', 'net.au', 'org.au', 'co.jp', 'com.br', 'co.nz', 'co.za', 'com.tr', 'com.ua', 'co.in',
  'com.mx', 'com.cn', 'com.hk', 'com.sg', 'com.tw', 'com.be', 'com.ar', 'com.co', 'co.kr', 'co.il', 'com.my',
]);

/** Domeny najwyższego poziomu, przy których domena w tekście linku bez http/www jest traktowana jak adres. */
const COMMON_TLDS = new Set(['com', 'pl', 'net', 'org', 'eu', 'de', 'uk', 'io', 'info', 'biz', 'co', 'gov', 'edu', 'app', 'xyz', 'top', 'online', 'site', 'me', 'us', 'it', 'fr', 'nl', 'cz', 'es', 'ru', 'cn', 'ai', 'dev', 'shop', 'store', 'live', 'cloud', 'tech', 'link', 'click']);

const EXECUTABLE = new Set(['exe', 'scr', 'com', 'bat', 'cmd', 'pif', 'js', 'jse', 'vbs', 'vbe', 'wsf', 'wsh', 'hta', 'ps1', 'msi', 'lnk', 'jar', 'apk', 'reg', 'cpl', 'iso', 'img', 'vhd', 'vhdx', 'one']);
const HTML_LIKE = new Set(['html', 'htm', 'shtml', 'xhtml', 'svg']);
const MACRO = new Set(['docm', 'xlsm', 'pptm', 'dotm', 'xltm', 'xlam']);
const ARCHIVE = new Set(['zip', 'rar', '7z', 'gz', 'tar', 'cab', 'ace']);
const IMAGES = new Set(['png', 'jpg', 'jpeg', 'gif', 'bmp', 'webp', 'heic', 'tif', 'tiff']);

// --- domeny -----------------------------------------------------------------------------------------------------------------

export function hostOfAddress(address) {
  const at = typeof address === 'string' ? address.lastIndexOf('@') : -1;
  return at >= 0 ? address.slice(at + 1).trim().toLowerCase().replace(/[>\s]+$/, '').replace(/\.$/, '') : '';
}

/** Domena „do zarejestrowania” (ostatnie dwa człony, trzy przy sufiksach typu com.pl). */
export function registrableDomain(host) {
  const labels = String(host ?? '').toLowerCase().replace(/\.$/, '').split('.').filter(Boolean);
  if (labels.length <= 2) return labels.join('.');
  const lastTwo = labels.slice(-2).join('.');
  return TWO_PART_SUFFIXES.has(lastTwo) ? labels.slice(-3).join('.') : lastTwo;
}

function splitDomain(registrable) {
  const labels = registrable.split('.');
  const suffixLength = TWO_PART_SUFFIXES.has(labels.slice(-2).join('.')) ? 2 : 1;
  const nameLabels = labels.slice(0, Math.max(1, labels.length - suffixLength));
  return { name: nameLabels.join('.'), suffix: labels.slice(nameLabels.length).join('.') };
}
const domainName = (registrable) => splitDomain(registrable).name;


/** Dekodowanie punycode (RFC 3492) jednego członu bez prefiksu xn--. */
function punycodeDecode(input) {
  const base = 36;
  const tMin = 1;
  const tMax = 26;
  const adapt = (delta, points, first) => {
    let value = first ? Math.floor(delta / 700) : delta >> 1;
    value += Math.floor(value / points);
    let k = 0;
    while (value > ((base - tMin) * tMax) >> 1) {
      value = Math.floor(value / (base - tMin));
      k += base;
    }
    return Math.floor(k + ((base - tMin + 1) * value) / (value + 38));
  };
  const digitOf = (code) => {
    if (code >= 48 && code <= 57) return code - 22;
    if (code >= 65 && code <= 90) return code - 65;
    if (code >= 97 && code <= 122) return code - 97;
    return base;
  };
  const output = [];
  const basic = Math.max(0, input.lastIndexOf('-'));
  for (let j = 0; j < basic; j += 1) output.push(input.charCodeAt(j));
  let n = 128;
  let i = 0;
  let bias = 72;
  for (let index = basic > 0 ? basic + 1 : 0; index < input.length; ) {
    const oldI = i;
    let w = 1;
    for (let k = base; ; k += base) {
      if (index >= input.length) throw new Error('punycode');
      const digit = digitOf(input.charCodeAt(index++));
      if (digit >= base) throw new Error('punycode');
      i += digit * w;
      const t = k <= bias ? tMin : k >= bias + tMax ? tMax : k - bias;
      if (digit < t) break;
      w *= base - t;
      if (w > 1e9) throw new Error('punycode');
    }
    const count = output.length + 1;
    bias = adapt(i - oldI, count, oldI === 0);
    n += Math.floor(i / count);
    i %= count;
    if (n > 0x10ffff) throw new Error('punycode');
    output.splice(i++, 0, n);
  }
  return String.fromCodePoint(...output);
}

/** Host w postaci Unicode (człony xn-- rozkodowane; nieprawidłowe zostają bez zmian). */
export function unicodeHost(host) {
  return String(host ?? '')
    .split('.')
    .map((label) => {
      if (!/^xn--/i.test(label)) return label;
      try {
        return punycodeDecode(label.slice(4).toLowerCase());
      } catch {
        return label;
      }
    })
    .join('.')
    .replace(/[‪-‮⁦-⁩]/g, ''); // znaki kierunku tekstu zniekształciłyby zdanie powodu
}

/** Litery spoza alfabetu łacińskiego, które wyglądają jak łacińskie (cyrylica, greka, ormiański, czirokeski). Polskie znaki - nie. */
const FOREIGN_SCRIPT = /[Ͱ-ϿЀ-ԯ԰-֏Ꭰ-᏿ᲀ-᲏ⷠ-ⷿꙀ-ꚟ]/;

/** „Szkielet” nazwy: znaki udające inne litery sprowadzone do jednej postaci (paypa1, rnicrosoft, pay-pal, аpple z cyrylicą). */
const CONFUSABLE = { а: 'a', е: 'e', о: 'o', р: 'p', с: 'c', у: 'y', х: 'x', і: 'i', ј: 'j', ԁ: 'd', ӏ: 'l', ο: 'o', α: 'a', ε: 'e', ι: 'i', ν: 'v', ρ: 'p', τ: 't', ł: 'l', ɑ: 'a', ı: 'i', ɩ: 'i', ɡ: 'g', ʟ: 'l', ᴏ: 'o', ꞵ: 'b' };
function skeleton(name) {
  return [...name.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')]
    .map((char) => CONFUSABLE[char] ?? char)
    .join('')
    .replace(/rn/g, 'm')
    .replace(/vv/g, 'w')
    .replace(/0/g, 'o')
    .replace(/[1i|]/g, 'l')
    .replace(/3/g, 'e')
    .replace(/4/g, 'a')
    .replace(/5/g, 's')
    .replace(/7/g, 't')
    .replace(/8/g, 'b')
    .replace(/[-_.]/g, '');
}

/** Tekst bez znaków formatujących (zero-width, miękki dywiz, sterowanie kierunkiem) - inaczej omijają reguły („za­loguj”). */
const plainText = (value) => value.normalize('NFKC').replace(/\p{Cf}/gu, '');

function editDistance(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 3;
  const row = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    let previous = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const current = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1));
      previous = current;
    }
  }
  return row[b.length];
}

/**
 * Czy host to oficjalna domena wpisu: domena z jego listy (i subdomeny), TLD marki (.microsoft), a dla marek `regional` ta sama nazwa
 * w końcówce kraju (google.de). Domena firmy użytkownika: wyłącznie dokładnie ona (firma.eu przy firma.pl - NIE). `sender`: darmowa
 * skrzynka (outlook.com, gmail.com) nie jest oficjalnym nadawcą marki, choć należy do niej jako usługa.
 */
function isOfficial(entry, host, { sender = false } = {}) {
  const registrable = registrableDomain(host);
  if (sender && FREE_MAIL.has(registrable)) return false;
  if (entry.domains.includes(registrable)) return true;
  const labels = host.split('.');
  if (entry.tlds?.includes(labels[labels.length - 1])) return true;
  if (!entry.regional) return false;
  const { name, suffix } = splitDomain(registrable);
  // Tylko nazwa marki (paypal.de, microsoft.fr) - nie zwykłe słowa z jej listy domen (teams.de, me.pl, office.it, gmail.de kupi każdy).
  return REGIONAL_SUFFIXES.has(suffix) && name === entry.key;
}

/**
 * Czy host udaje chronioną domenę: { severity, target } albo null. Chronione: marki i domena firmy użytkownika. Host oficjalny dla
 * KTÓREGOKOLWIEK wpisu nie jest podejrzany.
 */
export function lookalike(host, entries) {
  const ascii = String(host ?? '').toLowerCase();
  if (!ascii || entries.some((entry) => isOfficial(entry, ascii))) return null;
  const unicode = unicodeHost(ascii);
  const name = domainName(registrableDomain(unicode));
  const tokens = unicode.split(/[.-]/);
  for (const entry of entries) {
    // Oficjalna domena wklejona na początek obcej (firma.pl.helpdesk.top, paypal.com.secure-check.xyz).
    if (entry.domains.some((domain) => ascii.startsWith(`${domain}.`) || ascii.includes(`.${domain}.`))) {
      return { severity: 'high', target: entry.label, embedded: true };
    }
    const key = entry.key;
    // Ta sama nazwa w innej końcówce (paypal.ws, allegro.co, firma.eu przy firma.pl): średni - bywa drugą domeną tej samej firmy,
    // ale to też najtańsze podszycie (oszustwo „na prezesa”).
    // Pospolite słowa z list domen (windows.pl producenta okien, live.pl) pomijamy.
    if (name.replace(/\./g, '') === key || (!COMMON_WORDS.has(name) && entry.domains.some((domain) => domainName(domain) === name))) {
      return { severity: 'medium', target: entry.label, sameName: true };
    }
    // Jedna litera różnicy: dla marek od 7 znaków (krótkie słowa jak „bank” to zwykłe domeny), dla domeny firmy od 4 (jedna domena,
    // podszycie pod własną firmę jest groźniejsze niż rzadki fałszywy alarm).
    const distanceFrom = entry.own ? 4 : 7;
    if (key.length >= 4 && (skeleton(name) === skeleton(key) || (key.length >= distanceFrom && editDistance(name, key) === 1))) {
      return { severity: 'high', target: entry.label };
    }
    // Nazwa marki jako człon albo fragment członu (microsoft-support.com, login-microsoft365.web.app) - tylko marki: nazwa firmy
    // w adresie usług SaaS (firma.sharepoint.com, firma.my.salesforce.com) jest normalna.
    if (!entry.own && ((key.length >= 5 && tokens.includes(key)) || (key.length >= 6 && tokens.some((token) => token.includes(key))))) {
      return { severity: 'medium', target: entry.label };
    }
  }
  return null;
}

function protectedEntriesFor(userAddress) {
  const entries = [...BRANDS];
  const own = registrableDomain(hostOfAddress(userAddress));
  if (own && !FREE_MAIL.has(own)) entries.push({ label: `domena Twojej firmy (${own})`, key: domainName(own).replace(/\./g, ''), domains: [own], own: true });
  return entries;
}

function hostSignals(host, entries, where, add) {
  const unicode = unicodeHost(host);
  if (FOREIGN_SCRIPT.test(unicode)) {
    add('high', `${where} (${unicode}) zawiera litery z innego alfabetu (np. cyrylicy), które udają łacińskie.`);
  }
  const look = lookalike(host, entries);
  if (!look) return null;
  const registrable = unicodeHost(registrableDomain(host));
  if (look.embedded) add('high', `${where} zaczyna się jak ${look.target}, ale naprawdę należy do ${registrable}.`);
  else if (look.sameName) add('medium', `${where} (${registrable}) ma tę samą nazwę co ${look.target}, ale inną końcówkę - upewnij się, że to naprawdę ta firma.`);
  else if (look.severity === 'high') add('high', `${where} (${registrable}) łudząco przypomina: ${look.target}.`);
  else add('medium', `${where} (${unicode}) zawiera nazwę „${look.target}”, ale nie należy do niej.`);
  return look;
}

// --- nagłówki ---------------------------------------------------------------------------------------------------------------

/** Nagłówki jako lista [nazwa małymi literami, wartość] w kolejności (z rozwiniętymi liniami kontynuacji). */
export function parseHeaders(raw) {
  const unfolded = String(raw ?? '').replace(/\r?\n[ \t]+/g, ' ');
  const result = [];
  for (const line of unfolded.split(/\r?\n/)) {
    const colon = line.indexOf(':');
    if (colon > 0 && colon < 80) result.push([line.slice(0, colon).trim().toLowerCase(), line.slice(colon + 1).trim()]);
  }
  return result;
}

function addressesIn(value) {
  return [...String(value).slice(0, 2000).matchAll(/[A-Za-z0-9._%+'-]{1,64}@[A-Za-z0-9.-]{1,253}\.[A-Za-z]{2,24}/g)].map((match) => match[0]);
}

/**
 * Ta sama firma: ta sama domena albo ta sama nazwa w innej ZWYKŁEJ końcówce (firma.com i firma.pl). Nie dla nazwy firmy użytkownika
 * (firma.eu przy firma.pl to możliwe podszycie) i nie dla egzotycznych końcówek (firma.co, firma.ws).
 */
function sameCompany(hostA, hostB, ownKey) {
  const a = registrableDomain(hostA);
  const b = registrableDomain(hostB);
  if (a === b) return true;
  const partsA = splitDomain(a);
  const partsB = splitDomain(b);
  if (partsA.name !== partsB.name || (ownKey && partsA.name.replace(/\./g, '') === ownKey)) return false;
  const usual = (suffix) => REGIONAL_SUFFIXES.has(suffix) || ['com', 'net', 'org'].includes(suffix);
  return usual(partsA.suffix) && usual(partsB.suffix);
}

function headerSignals(headers, fromHost, ownKey, ownDomain, add) {
  // Tylko PIERWSZY nagłówek Authentication-Results: dopisuje go serwer odbiorcy (Microsoft) na górze; niższe mógł wpisać nadawca.
  // Komentarze w nawiasach usuwamy (mogą zawierać „dmarc=pass” wpisane przez nadawcę), potem każdy wpis po „;” osobno.
  const auth = (headers.find(([name]) => name === 'authentication-results')?.[1] ?? '').slice(0, 5000).toLowerCase().replace(/\([^()]*\)/g, ' ');
  const entriesOf = auth.split(';').map((part) => part.trim());
  const result = (method) => {
    for (const entry of entriesOf) {
      const match = new RegExp(`^(?:[^\\s=]+\\s+)?${method}=([a-z]+)`).exec(entry);
      if (match) return match[1];
    }
    return null;
  };
  const compauth = result('compauth');
  const dmarc = result('dmarc');
  const enforced = /(?:^|\s)action=(quarantine|reject|oreject)(?:\s|$)/.test(auth);
  // compauth to łączny werdykt Microsoftu; samo dmarc=fail przy p=none (domena bez wymuszania) bywa w zwykłej poczcie firm.
  if (compauth === 'fail' || (dmarc === 'fail' && compauth === null && enforced)) {
    add('high', 'Wiadomość nie przeszła kontroli autentyczności nadawcy. Adres nadawcy mógł zostać podrobiony.');
  } else if (compauth === 'softfail') {
    add('medium', 'Microsoft ocenił autentyczność nadawcy jako wątpliwą.');
  } else if (dmarc === 'fail') {
    add(
      'medium',
      enforced
        ? 'Wiadomość nie przeszła kontroli DMARC domeny nadawcy, choć Microsoft ją przepuścił - zachowaj ostrożność.'
        : 'Wiadomość nie przeszła kontroli DMARC domeny nadawcy (domena nie wymusza jej, więc to może być błąd konfiguracji).',
    );
  } else if (['fail', 'softfail'].includes(result('spf') ?? '') || result('dkim') === 'fail') {
    add('medium', 'Serwer, z którego przyszła wiadomość, nie przeszedł kontroli nadawcy (SPF/DKIM).');
  }

  const replyTo = headers.find(([name]) => name === 'reply-to')?.[1];
  if (replyTo && fromHost) {
    // Odpowiedź do dokładnie domeny firmy użytkownika trafia do jego firmy - to nie ryzyko.
    const other = addressesIn(replyTo).find(
      (address) => registrableDomain(hostOfAddress(address)) !== ownDomain && !sameCompany(hostOfAddress(address), fromHost, ownKey),
    );
    if (other) add('medium', `Odpowiedź trafi na inny adres (${other}) niż adres nadawcy.`);
  }
}

// --- nadawca ----------------------------------------------------------------------------------------------------------------

function senderSignals(fromName, fromHost, entries, ownKey, add) {
  if (!fromHost) return;
  const look = hostSignals(fromHost, entries, 'Domena nadawcy', add);

  // Znaki niewidoczne („Pay​pal”) usuwamy, a litery z cyrylicy/greki udające łacińskie („Microsоft”) zamieniamy na łacińskie.
  const name = [...plainText(String(fromName ?? '').slice(0, 300))].map((char) => CONFUSABLE[char.toLowerCase()] ?? char).join('');
  const shown = addressesIn(name).find((address) => !sameCompany(hostOfAddress(address), fromHost, ownKey));
  if (shown) {
    add('high', `Nazwa nadawcy pokazuje adres ${shown}, a wiadomość przyszła z ${unicodeHost(fromHost)}.`);
    return;
  }
  const brand = BRANDS.find(
    (entry) => new RegExp(`(?:^|[^\\p{L}])${entry.label.replace(/\s+/g, '\\s*')}(?:[^\\p{L}]|$)`, 'iu').test(name) && !isOfficial(entry, fromHost, { sender: true }),
  );
  if (brand && !look) add('medium', `Nadawca przedstawia się jako ${brand.label}, ale pisze z domeny ${unicodeHost(registrableDomain(fromHost))}.`);
}

// --- linki ------------------------------------------------------------------------------------------------------------------

/** Microsoft Defender przepisuje linki na safelinks.protection.outlook.com - oceniamy adres docelowy. */
function unwrap(url) {
  if (/\.safelinks\.protection\.outlook\.com$/i.test(url.hostname)) {
    const inner = url.searchParams.get('url');
    if (inner) {
      try {
        return new URL(inner);
      } catch {
        return url;
      }
    }
  }
  return url;
}

/** Host pokazany w tekście linku, jeśli tekst wygląda na adres (https://..., www..., albo sama domena ze znaną końcówką). */
function hostShownInText(text) {
  const value = text.trim().slice(0, 300);
  const prefixed = /(?:https?:\/\/|www\.)((?:[a-z0-9-]{1,63}\.){1,10}[a-z]{2,24})/i.exec(value);
  if (prefixed) return (/^www\./i.test(prefixed[0]) ? `www.${prefixed[1]}` : prefixed[1]).toLowerCase();
  const bare = /^((?:[a-z0-9-]{1,63}\.){1,10}([a-z]{2,24}))(?:[/:?#]\S*)?$/i.exec(value);
  return bare && COMMON_TLDS.has(bare[2].toLowerCase()) ? bare[1].toLowerCase() : null;
}

/**
 * Linki z treści HTML (<a> i <area>; adres bazowy z <base href> - inaczej względne linki omijałyby ocenę). Dokument z DOMParser
 * jest bezczynny; NIGDY nie przenoś jego węzłów do `document` strony (wtedy ożyłyby handlery i obrazki z maila).
 */
export function extractLinks(html) {
  if (!html || typeof DOMParser === 'undefined') return [];
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const base = doc.querySelector('base[href]')?.getAttribute('href') ?? null;
  return [...doc.querySelectorAll('a[href], area[href]')]
    .slice(0, 500)
    .map((anchor) => ({ href: (anchor.getAttribute('href') ?? '').slice(0, 8000), text: (anchor.textContent ?? '').slice(0, 512), base }));
}

/**
 * Linki do oceny AI (D-288, przycisk „Oceń dokładniej”): adres docelowy (po <base href> i rozpakowaniu Safe Links) i tekst linku,
 * bez powtórzeń, najwyżej `max` (limit API). Linki uruchamiające kod idą jako surowy adres - to też sygnał dla oceny.
 */
export function linksForAnalysis(html, max = 30) {
  const result = [];
  const seen = new Set();
  for (const link of extractLinks(String(html ?? '').slice(0, 1000000))) {
    if (result.length >= max) break;
    const raw = link.href.trim();
    let href = null;
    if (/^(javascript|data|vbscript):/i.test(raw)) {
      href = raw;
    } else {
      try {
        let baseUrl;
        try {
          baseUrl = link.base ? new URL(link.base).href : undefined;
        } catch {
          baseUrl = undefined;
        }
        const url = unwrap(new URL(raw, baseUrl));
        if (url.protocol === 'http:' || url.protocol === 'https:') href = url.href;
      } catch {
        href = null;
      }
    }
    if (!href) continue;
    href = href.slice(0, 1000);
    const text = link.text.replace(/\s+/g, ' ').trim().slice(0, 200);
    const key = `${href}\n${text}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({ href, text });
  }
  return result;
}

function isPrivateIp(host) {
  const parts = host.split('.').map(Number);
  if (parts.length !== 4) return false;
  return parts[0] === 10 || parts[0] === 127 || (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) || (parts[0] === 192 && parts[1] === 168);
}

function linkSignals(links, entries, add) {
  const seen = new Set();
  const once = (key, run) => {
    if (seen.has(key)) return;
    seen.add(key);
    run();
  };
  for (const link of links) {
    const raw = link.href.trim();
    if (/^(javascript|data|vbscript):/i.test(raw)) {
      once('script', () => add('high', 'Wiadomość zawiera link, który uruchamia kod zamiast otwierać stronę.'));
      continue;
    }
    let url;
    try {
      let baseUrl;
      try {
        baseUrl = link.base ? new URL(link.base).href : undefined;
      } catch {
        baseUrl = undefined;
      }
      url = unwrap(new URL(raw, baseUrl));
    } catch {
      continue; // adres względny, mailto: bez schematu http itp.
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') continue;
    const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (REWRITERS.has(registrableDomain(host))) continue;
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(':')) {
      // Adres w sieci firmowej (drukarka, intranet) to nic podejrzanego.
      if (!isPrivateIp(host)) once('ip', () => add('high', `Link prowadzi na adres IP (${host}) zamiast na nazwę strony.`));
      continue;
    }
    once(`host:${host}`, () => hostSignals(host, entries, 'Link prowadzi na domenę, która', add));
    if (SHORTENERS.has(registrableDomain(host)) || SHORTENERS.has(host)) {
      once('short', () => add('medium', `Link jest skrócony (${host}) - nie widać, dokąd naprawdę prowadzi.`));
    }
    // Niski, nie wyższy: newslettery też tak robią (adres w tekście, link przez serwer śledzący). Jeden powód na wiadomość.
    const shown = hostShownInText(link.text);
    if (shown && !sameCompany(shown, host)) {
      once('text', () => add('low', `Tekst linku pokazuje ${shown}, a link prowadzi do ${unicodeHost(host)}.`));
    }
  }
}

// --- załączniki -------------------------------------------------------------------------------------------------------------

function attachmentSignals(attachments, add) {
  for (const attachment of attachments.slice(0, 50)) {
    const original = String(attachment?.name ?? '').slice(0, 255);
    if (/[‪-‮⁦-⁩]/.test(original)) {
      add('high', `Nazwa załącznika zawiera znak odwracający kierunek tekstu - ukrywa prawdziwe rozszerzenie pliku.`);
      continue;
    }
    // Kropki i spacje na końcu Windows obcina („plik.exe.” to plik.exe).
    const name = original.trim().replace(/[.\s]+$/, '');
    const parts = name.toLowerCase().split('.');
    if (parts.length < 2) continue;
    const ext = parts[parts.length - 1];
    // Obraz w treści (logo, stopka) pomijamy; plik wykonywalny albo HTML oznaczony jako „w treści” - nie.
    if (attachment?.isInline && IMAGES.has(ext)) continue;
    const previous = parts.length > 2 ? parts[parts.length - 2] : '';
    const dangerous = EXECUTABLE.has(ext) || HTML_LIKE.has(ext);
    if (dangerous && /^(pdf|docx?|xlsx?|pptx?|jpe?g|png|txt|csv)$/.test(previous)) {
      add('high', `Załącznik „${original}” ma podwójne rozszerzenie - udaje dokument, a jest plikiem .${ext}.`);
    } else if (EXECUTABLE.has(ext)) {
      add('high', `Załącznik „${original}” to plik, który może uruchomić program (.${ext}).`);
    } else if (HTML_LIKE.has(ext)) {
      add('high', `Załącznik „${original}” to strona internetowa (.${ext}) - tak często podrabia się okno logowania.`);
    } else if (MACRO.has(ext)) {
      add('medium', `Załącznik „${original}” może zawierać makra (.${ext}). Nie włączaj ich.`);
    } else if (ARCHIVE.has(ext)) {
      add('low', `Załącznik „${original}” to archiwum - może ukrywać niebezpieczny plik.`);
    }
  }
}

// --- treść ------------------------------------------------------------------------------------------------------------------

// Granice słowa bez lookbehind: z lewej początek albo znak niebędący literą/cyfrą, z prawej lookahead.
const L = '(?:^|[^\\p{L}\\p{N}])';
const R = '(?![\\p{L}\\p{N}])';
const BANK =
  '(numer\\p{L}*\\s+(konta|rachunku)|rachun\\p{L}*\\s+bankow\\p{L}*|kont\\p{L}*\\s+bankow\\p{L}*|dan\\p{L}*\\s+(bankow\\p{L}*|do\\s+przelewu)' +
  '|rachun\\p{L}*\\s+do\\s+(przelew|wpłat)\\p{L}*)';
const CONTENT_RULES = [
  {
    severity: 'medium',
    text: 'Wiadomość informuje o zmianie numeru konta do przelewów - to typowe oszustwo „na fakturę”. Potwierdź telefonicznie na znany Ci numer.',
    // Zawsze z kontekstem bankowym: „nowy rachunek” za prąd i „rachunkowość” to nie zmiana konta do przelewów.
    pattern: new RegExp(
      `${L}(zmian\\p{L}*\\s+(nasz\\p{L}*\\s+)?${BANK}|now(y|ego|ym|e|ą|ych)\\s+${BANK}` +
        `|(zmienił\\p{L}*\\s+się|uleg\\p{L}*\\s+zmianie)(\\s+\\p{L}+){0,2}\\s+${BANK}` +
        // „przelew/wpłata/płatność … na nowy rachunek/nowe konto” - kontekst płatności rozstrzyga „nowy rachunek” za prąd.
        `|(przelew\\p{L}*|wpłat\\p{L}*|płatno\\p{L}*)(\\s+\\p{L}+){0,3}\\s+na\\s+now\\p{L}*\\s+(rachun\\p{L}*|kont\\p{L}*)` +
        `|update\\s+(our|the)\\s+bank(ing)?\\s+details|new\\s+(bank\\s+|banking\\s+)?account\\s+details|remit(\\s+\\w+){0,3}\\s+to\\s+(our\\s+)?new\\s+account` +
        `|banking\\s+details(\\s+\\w+){0,2}\\s+(have|has)\\s+(been\\s+)?changed` +
        `|${BANK}(\\s+\\p{L}+){0,3}\\s+(uleg\\p{L}*\\s+zmianie|został\\p{L}*\\s+zmienion\\p{L}*|zmienił\\p{L}*|się\\s+zmienił\\p{L}*)` +
        `|new\\s+bank\\s+(account|details)|bank\\s+(details|account)(\\s+\\w+){0,2}\\s+(have|has)\\s+(been\\s+)?changed|changed\\s+(our\\s+)?bank\\s+(details|account))`,
      'iu',
    ),
  },
  {
    severity: 'low',
    content: true,
    text: 'Wiadomość pogania („pilne”, „natychmiast”, termin w godzinach).',
    pattern: new RegExp(
      `${L}(pilne|pilnie|natychmiast|w\\s+ciągu\\s+\\d{1,2}\\s+godzin|ostatnie\\s+(ostrzeżenie|wezwanie)|urgent|within\\s+\\d{1,2}\\s+hours|final\\s+notice|action\\s+required)${R}`,
      'iu',
    ),
  },
  {
    severity: 'low',
    content: true,
    text: 'Wiadomość straszy blokadą lub utratą konta, skrzynki albo hasła.',
    pattern: new RegExp(
      `${L}((konto|kont[ao]|skrzynk\\p{L}*|hasł\\p{L}*|dostęp)(\\s+\\p{L}+){0,2}\\s+(zablokowan|zawieszon|wyłączon|usunięt|wygas|wygaś|zostanie\\s+zablokowan)` +
        `|account(\\s+\\w+){0,2}\\s+(suspended|locked|disabled|terminated)|password\\s+(will\\s+)?expires?)`,
      'iu',
    ),
  },
  {
    severity: 'low',
    content: true,
    text: 'Wiadomość prosi o zalogowanie, hasło albo potwierdzenie danych.',
    pattern: new RegExp(
      `${L}(zaloguj|zweryfikuj|potwierdź\\s+(swoje\\s+)?(dane|konto|tożsamość|hasło)|podaj\\s+(swoje\\s+)?(hasło|dane|kod)|kod\\s+(sms|weryfikacyjny)|verify\\s+your|confirm\\s+your|update\\s+your\\s+(password|account|payment))${R}`,
      'iu',
    ),
  },
  {
    severity: 'low',
    content: true,
    text: 'Wiadomość dotyczy pieniędzy (dopłata, przelew, zaległa płatność, karty podarunkowe).',
    pattern: new RegExp(
      `${L}(dopłat\\p{L}*|przelew|przelewu|przelewem|zaległ\\p{L}*\\s+(płatno\\p{L}*|faktur\\p{L}*|należno\\p{L}*)|kart\\p{L}*\\s+podarunkow\\p{L}*|gift\\s+cards?|wire\\s+transfer|payment\\s+overdue)${R}`,
      'iu',
    ),
  },
];

function contentSignals(subject, text, add) {
  // Limit długości: reguły działają na początku wiadomości (wystarczy do oceny, chroni przed bardzo długą treścią).
  const value = plainText(`${subject ?? ''}\n${text ?? ''}`.slice(0, 20000));
  for (const rule of CONTENT_RULES) if (rule.pattern.test(value)) add(rule.severity, rule.text, rule.content === true);
}

// --- wynik ------------------------------------------------------------------------------------------------------------------

/**
 * Poziom: wysoki przy sygnale wysokim albo dwóch średnich; średni przy jednym średnim albo dwóch „punktach” niskich. Niskie sygnały
 * treści (pośpiech, logowanie, pieniądze) liczą się razem jako jeden punkt, a dopiero trzy różne jako dwa - pojedyncze słowa są
 * częste w zwykłej poczcie (stopki, newslettery, faktury).
 */
export function levelFor(reasons) {
  const count = (predicate) => reasons.filter(predicate).length;
  if (count((reason) => reason.severity === 'high') > 0 || count((reason) => reason.severity === 'medium') >= 2) return 'high';
  if (count((reason) => reason.severity === 'medium') === 1) return 'medium';
  const contentLows = count((reason) => reason.severity === 'low' && reason.content);
  const otherLows = count((reason) => reason.severity === 'low' && !reason.content);
  return otherLows + (contentLows >= 3 ? 2 : contentLows > 0 ? 1 : 0) >= 2 ? 'medium' : 'low';
}

const ORDER = { high: 0, medium: 1, low: 2 };

export function analyzeMail(mail) {
  const reasons = [];
  const add = (severity, text, content = false) => {
    if (!reasons.some((reason) => reason.text === text)) reasons.push({ severity, text, content });
  };
  const fromHost = hostOfAddress(mail.fromAddress);
  const entries = protectedEntriesFor(mail.userAddress);
  const headers = parseHeaders(String(mail.headers ?? '').slice(0, 200000));

  const own = entries.find((entry) => entry.own);
  const ownKey = own?.key ?? null;
  headerSignals(headers, fromHost, ownKey, own?.domains[0] ?? null, add);
  senderSignals(mail.fromName, fromHost, entries, ownKey, add);
  linkSignals(extractLinks(String(mail.html ?? '').slice(0, 1000000)), entries, add);
  attachmentSignals(Array.isArray(mail.attachments) ? mail.attachments : [], add);
  contentSignals(mail.subject, mail.text, add);

  reasons.sort((a, b) => ORDER[a.severity] - ORDER[b.severity]);
  return { level: levelFor(reasons), reasons: reasons.map(({ severity, text }) => ({ severity, text })), headersChecked: headers.length > 0 };
}
