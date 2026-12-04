/**
 * Klocki modułu 3 (tryb prosty, D-132), wersja D-203 („Komunikatory i SMS-y”): `strangerChatPhone` (rozmowa z „Martą”),
 * `smsDossierScreen` (smishing - sam ekran w stylu czatu z modułu 1, D-255; zastąpił `smsPhone`) i `chatPhoneIcon` (miniatura).
 * Klocki poprzedniej wersji (`chatPhone`, `loginScreen`) usunięte w B-184.
 * Klocki rysują tylko kształty i wystawiają sloty `slot-*` - napisy wpala scena klockami `textBox` ze `strings` (D-135), więc
 * dopasowanie i minimum 16 px na ekranie telefonu (390 px) sprawdza kompozytor. Komunikator generyczny: bez logo, bez nazwy aplikacji.
 *
 * Telefon ma stały rozmiar lokalny 700×1300; cele dotykowe mają co najmniej 230 jednostek wysokości - przy skali 0,76 w scenie poziomej
 * 1600×1000 to ≥ 44 px na scenie odniesienia 480×270 (D-132).
 *
 * UWAGA: pozycje klocków `textBox` w scenach `examples/lancuszek/{komunikator,komunikator-pion}.json` (D-203) są przeliczone
 * ręcznie ze slotów poniżej (x sceny = x elementu + slot.x × skala; telefon poziomo: x 534, y 6, skala 0,76; pionowo: x 47,5, y 52,
 * skala 1,15) - zmiana slotu wymaga poprawki tych scen. Sceny `sms`/`sms-pion` (D-255) tak samo ze slotów `smsDossierScreen`
 * we współrzędnych wycinka tła (poziomo: x 479, y 57, skala 0,486 - wycinek od (311, 60), ekran na pełnej grafice 1920×864 od
 * (790, 117); pionowo: x 98, y 145, skala 0,863 - wycinek od (140, 160)); pilnuje tego screen-fill.test.ts.
 */
import { P } from './palette.js';
import type { PropFn, PropOutput } from './types.js';

type Rect = { x: number; y: number; w: number; h: number };

const W = 700, H = 1300;
const SCREEN = { x: 36, y: 90, w: 628, h: 1120 };

/** Rama telefonu (front) z ekranem i paskiem stanu bez tekstu (godzina/bateria jako kształty). */
const shell = (screenFill: string) =>
  `<rect x="14" y="18" width="${W}" height="${H}" rx="86" fill="${P.ink}" opacity="0.2"/>` +
  `<rect width="${W}" height="${H}" rx="86" fill="${P.ink}"/>` +
  `<rect x="${SCREEN.x}" y="${SCREEN.y}" width="${SCREEN.w}" height="${SCREEN.h}" rx="44" fill="${screenFill}"/>` +
  `<rect x="${W / 2 - 80}" y="36" width="160" height="26" rx="13" fill="#1B1730"/>` +
  `<rect x="${W / 2 - 110}" y="${H - 52}" width="220" height="10" rx="5" fill="${P.white}" opacity="0.55"/>`;

/** Telefon leżący ekranem do góry z dymkami bez słów - do miniatury modułu (bez tekstu, jedna grafika na wszystkie języki). */
export const chatPhoneIcon: PropFn<Record<string, never>> = () => ({
  w: W, h: H,
  svg:
    shell('#EEF0F8') +
    `<rect x="${SCREEN.x}" y="${SCREEN.y}" width="${SCREEN.w}" height="140" rx="44" fill="${P.purpleDark}"/><rect x="${SCREEN.x}" y="${SCREEN.y + 100}" width="${SCREEN.w}" height="40" fill="${P.purpleDark}"/>` +
    `<circle cx="150" cy="160" r="44" fill="#F3C9A8"/>` +
    `<rect x="70" y="270" width="420" height="130" rx="40" fill="${P.white}"/>` +
    `<rect x="210" y="440" width="420" height="110" rx="40" fill="${P.purple}"/>` +
    `<rect x="70" y="590" width="560" height="300" rx="36" fill="${P.white}"/><rect x="88" y="608" width="524" height="180" rx="22" fill="#3B2F8F"/>` +
    `<circle cx="350" cy="698" r="46" fill="${P.white}" opacity="0.92"/><path d="M336 674 l40 24 l-40 24 z" fill="#3B2F8F"/>` +
    `<rect x="70" y="930" width="380" height="120" rx="40" fill="${P.white}"/>` +
    `<g class="a-bounce"><circle cx="640" cy="96" r="40" fill="${P.red}"/></g>`,
});

/** Nagłówek rozmowy: fioletowy pasek ze strzałką wstecz i awatarem-sylwetką (miejsce na nazwę: x 222, y 120, 400×80). */
const chatHeader = (fill: string) =>
  `<rect x="${SCREEN.x}" y="${SCREEN.y}" width="${SCREEN.w}" height="140" rx="44" fill="${fill}"/><rect x="${SCREEN.x}" y="${SCREEN.y + 100}" width="${SCREEN.w}" height="40" fill="${fill}"/>` +
  `<path d="M84 160 l-26 -24 l26 -24" fill="none" stroke="${P.white}" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>` +
  `<circle cx="158" cy="160" r="44" fill="#F3C9A8"/><circle cx="158" cy="148" r="17" fill="${P.ink}" opacity="0.75"/>` +
  `<path d="M128 192 c0 -26 60 -26 60 0 z" fill="${P.ink}" opacity="0.75"/>`;

/** Pasek pisania na dole ekranu (bez tekstu). */
const composer = () =>
  `<rect x="${SCREEN.x + 24}" y="${SCREEN.y + SCREEN.h - 74}" width="${SCREEN.w - 130}" height="56" rx="28" fill="${P.white}"/>` +
  `<circle cx="${SCREEN.x + SCREEN.w - 54}" cy="${SCREEN.y + SCREEN.h - 46}" r="30" fill="${P.purple}"/>` +
  `<path d="M${SCREEN.x + SCREEN.w - 66} ${SCREEN.y + SCREEN.h - 58} l26 12 l-26 12 z" fill="${P.white}"/>`;

/**
 * Moduł 3 według nagrania „Usługi przesyłania wiadomości” (D-203): rozmowa Oli z „Martą” w nowym komunikatorze. Cztery cele sceny
 * (każdy ≥ 230 jednostek wysokości): `profil` (nagłówek z nazwą + pasek „numeru nie ma w kontaktach”), `pytania`
 * (wiadomość od „Marty” z pytaniami o pracę), `odpowiedz` (wysłana odpowiedź Oli z prywatną informacją), `plik` (karta pliku).
 * Sloty: `slot-kontakt`, `slot-baner`, `slot-pytania`, `slot-czas-1`, `slot-odpowiedz`, `slot-czas-2`, `slot-plik-nazwa`,
 * `slot-plik-opis`, `slot-czas-3`.
 */
export const strangerChatPhone: PropFn<Record<string, never>> = () => {
  const banner: Rect = { x: 90, y: 248, w: 520, h: 70 };
  const ask: Rect = { x: 70, y: 350, w: 540, h: 170 };
  const reply: Rect = { x: 90, y: 600, w: 540, h: 170 };
  const file: Rect = { x: 70, y: 850, w: 560, h: 196 };
  const time = (r: Rect): Rect => ({ x: r.x + r.w - 160, y: r.y + r.h + 4, w: 160, h: 54 });
  const target = (r: Rect, extra = 60): Rect => ({ x: r.x, y: r.y, w: r.w, h: r.h + extra });
  const icon = { x: file.x + 26, y: file.y + 30 };
  return {
    w: W, h: H,
    svg:
      shell('#EEF0F8') +
      chatHeader(P.purpleDark) +
      // Pasek systemowy: „Nieznany numer” (żółtawe tło ostrzeżenia, bez ikony z tekstem).
      `<rect x="${banner.x}" y="${banner.y}" width="${banner.w}" height="${banner.h}" rx="35" fill="#FFF4D6"/>` +
      // Wiadomość od „Marty” (przychodząca, z ogonkiem z lewej).
      `<rect x="${ask.x}" y="${ask.y}" width="${ask.w}" height="${ask.h}" rx="40" fill="${P.white}"/>` +
      `<path d="M${ask.x + 6} ${ask.y + ask.h - 30} l-26 30 l56 -10 z" fill="${P.white}"/>` +
      // Odpowiedź Oli (wysłana, fioletowa, z ogonkiem z prawej).
      `<rect x="${reply.x}" y="${reply.y}" width="${reply.w}" height="${reply.h}" rx="40" fill="#DCD6FF"/>` +
      `<path d="M${reply.x + reply.w - 6} ${reply.y + reply.h - 30} l26 30 l-56 -10 z" fill="#DCD6FF"/>` +
      // Karta pliku: ikona dokumentu z zagiętym rogiem (niebieska, bez litery) i miejsce na nazwę i opis.
      `<rect x="${file.x}" y="${file.y}" width="${file.w}" height="${file.h}" rx="36" fill="${P.white}"/>` +
      `<path d="M${icon.x} ${icon.y} h86 l40 40 v96 h-126 z" fill="#2F6FD6"/><path d="M${icon.x + 86} ${icon.y} v40 h40 z" fill="#9DBDF2"/>` +
      `<rect x="${icon.x + 22}" y="${icon.y + 70}" width="82" height="10" rx="5" fill="${P.white}" opacity="0.85"/>` +
      `<rect x="${icon.x + 22}" y="${icon.y + 94}" width="62" height="10" rx="5" fill="${P.white}" opacity="0.85"/>` +
      composer(),
    parts: {
      // Nagłówek z paskiem: od góry ekranu do dołu paska (+12) - 240 jednostek.
      profil: { x: SCREEN.x, y: SCREEN.y, w: SCREEN.w, h: banner.y + banner.h + 12 - SCREEN.y },
      pytania: target(ask),
      odpowiedz: target(reply),
      plik: target(file, 64),
      'slot-kontakt': { x: 222, y: 120, w: 400, h: 80 },
      'slot-baner': { x: banner.x + 24, y: banner.y + 8, w: banner.w - 48, h: banner.h - 16 },
      'slot-pytania': { x: ask.x + 30, y: ask.y + 16, w: ask.w - 60, h: ask.h - 32 },
      'slot-czas-1': time(ask),
      'slot-odpowiedz': { x: reply.x + 30, y: reply.y + 16, w: reply.w - 60, h: reply.h - 32 },
      'slot-czas-2': time(reply),
      'slot-plik-nazwa': { x: icon.x + 150, y: file.y + 40, w: file.w - 210, h: 60 },
      'slot-plik-opis': { x: icon.x + 150, y: file.y + 108, w: file.w - 210, h: 52 },
      'slot-czas-3': time(file),
    },
  };
};

/**
 * Kolory czatu na telefonie z modułu 1 „Zabawa w phishing” (DOSSIER `layout: 'chat'` na ekranie telefonu, D-178/D-181:
 * `ChatSheet` w DossierBlock.tsx) - SMS modułu 3 wygląda tak samo (uwaga właściciela 2026-12-04).
 */
export const DOSSIER_CHAT = { header: '#6C5CE7', screen: '#F4F2FB', link: '#1D4ED8', muted: '#6E6A85' } as const;

/**
 * Ekran SMS-a w stylu czatu z modułu 1 (`smsDossierScreen`): rozmiar lokalny, nagłówek, trzy dymki i granice celów (jednostki klocka).
 * Cele `presja`/`link`/`stop` to pasy ekranu (`cuts`) po co najmniej 245 jednostek: w scenie poziomej (skala 340/700 na tle 1298×730)
 * to 16,3% wysokości = 44 px na scenie odniesienia 480×270 trybu prostego (semantics.ts). Każdy dymek leży w całości w swoim pasie.
 */
export const SMS_SCREEN = {
  w: 700,
  h: 1284,
  header: 170,
  cuts: [490, 738],
  bubbles: [
    { x: 22, y: 196, w: 596, h: 274 },
    { x: 22, y: 536, w: 596, h: 148 },
    { x: 22, y: 750, w: 596, h: 260 },
  ],
} as const;

/** Biały dymek przychodzący z ChatSheet (rounded-2xl, mały róg z lewej u dołu - rounded-bl-md) z delikatnym cieniem. */
const incomingBubble = (b: Rect) => {
  const r = 35, rs = 13;
  const d =
    `M${b.x + r} ${b.y} H${b.x + b.w - r} Q${b.x + b.w} ${b.y} ${b.x + b.w} ${b.y + r} V${b.y + b.h - r} Q${b.x + b.w} ${b.y + b.h} ${b.x + b.w - r} ${b.y + b.h}` +
    ` H${b.x + rs} Q${b.x} ${b.y + b.h} ${b.x} ${b.y + b.h - rs} V${b.y + r} Q${b.x} ${b.y} ${b.x + r} ${b.y} Z`;
  return `<path d="${d}" transform="translate(0 3)" fill="${P.ink}" opacity="0.06"/><path d="${d}" fill="${P.white}"/>`;
};

/**
 * SMS z fałszywym ostrzeżeniem o koncie (smishing, D-203) jako SAM ekran telefonu w stylu czatu z modułu 1 (D-255): fioletowy nagłówek
 * z kółkiem-inicjałem, jasne tło i trzy kolejne białe dymki od nadawcy (nazwa w pierwszym, godzina w ostatnim - jak grupowane wiadomości).
 * Bez ramy telefonu - ekran kładzie scena na telefon z grafiki biurka modułu 1 (`screen-fill.ts`). `rx` - promień rogów ekranu tej
 * grafiki w jednostkach klocka; `headerReach` - o ile cel `nadawca` sięga ponad ekran (górna ramka telefonu, cel dotykowy w poziomie).
 * Cele: `nadawca`, `presja`, `link`, `stop`. Sloty: `slot-inicjal`, `slot-nadawca`, `slot-meta`, `slot-autor`, `slot-presja`,
 * `slot-link-opis`, `slot-link`, `slot-stop`, `slot-czas`.
 */
export const smsDossierScreen: PropFn<{ rx?: number; headerReach?: number }> = ({ rx = 34, headerReach = 0 }) => {
  const { w, h, header, cuts, bubbles } = SMS_SCREEN;
  const [b1, b2, b3] = bubbles;
  const inner = (b: Rect) => ({ x: b.x + 27, w: b.w - 54 });
  // Wysokości tekstu z zapasem na tekst o 35% dłuższy (pseudo-lokalizacja, D-143).
  const autor: Rect = { ...inner(b1), y: b1.y + 20, h: 44 };
  const presja: Rect = { ...inner(b1), y: autor.y + autor.h + 4, h: 190 };
  const linkOpis: Rect = { ...inner(b2), y: b2.y + 16, h: 58 };
  const link: Rect = { ...inner(b2), y: linkOpis.y + linkOpis.h, h: 58 };
  const stop: Rect = { ...inner(b3), y: b3.y + 16, h: 190 };
  const czas: Rect = { ...inner(b3), y: stop.y + stop.h, h: 42 };
  return {
    w, h,
    svg:
      `<rect width="${w}" height="${h}" rx="${rx}" fill="${DOSSIER_CHAT.screen}"/>` +
      `<path d="M0 ${rx} Q0 0 ${rx} 0 H${w - rx} Q${w} 0 ${w} ${rx} V${header} H0 Z" fill="${DOSSIER_CHAT.header}"/>` +
      `<circle cx="61" cy="${header / 2}" r="36" fill="${P.white}" opacity="0.2"/>` +
      bubbles.map(incomingBubble).join(''),
    parts: {
      nadawca: { x: 0, y: -headerReach, w, h: header + headerReach },
      presja: { x: 0, y: header, w, h: cuts[0] - header },
      link: { x: 0, y: cuts[0], w, h: cuts[1] - cuts[0] },
      stop: { x: 0, y: cuts[1], w, h: h - cuts[1] },
      'slot-inicjal': { x: 25, y: header / 2 - 36, w: 72, h: 72 },
      'slot-nadawca': { x: 118, y: 36, w: 560, h: 54 },
      'slot-meta': { x: 118, y: 92, w: 560, h: 42 },
      'slot-autor': autor,
      'slot-presja': presja,
      'slot-link-opis': linkOpis,
      'slot-link': link,
      'slot-stop': stop,
      'slot-czas': czas,
    },
  };
};

/**
 * Ciemny, grafitowy blat w stylu grafik modułu (D-231, poprawka właściciela „telefon leży na starym blacie”): płaskie, fasetowane
 * wielokąty w odcieniach grafitu i miękka fioletowa poświata pod telefonem - jak okładki i narracje z kompozytora obrazów, zamiast
 * jasnych słojów drewna (`woodGrain`). `glowX`/`glowY` - środek poświaty (zwykle środek telefonu).
 */
export const graphiteDesk: PropFn<{ w?: number; h?: number; glowX?: number; glowY?: number }> = ({ w = 1600, h = 1000, glowX, glowY }) => {
  const gx = glowX ?? w / 2;
  const gy = glowY ?? h / 2;
  const r = Math.max(w, h) * 0.42;
  // Fasety: trójkąty rozpięte na siatce punktów brzegowych (deterministycznie, bez losowania).
  const facets: [number, number, number, number, number, number, string, number][] = [
    [0, 0, w * 0.42, 0, 0, h * 0.55, '#34333E', 0.9],
    [w * 0.42, 0, w, 0, w * 0.78, h * 0.38, '#302F39', 0.9],
    [w, 0, w, h * 0.62, w * 0.78, h * 0.38, '#2C2B35', 1],
    [0, h * 0.55, w * 0.3, h, 0, h, '#2A2932', 1],
    [w * 0.3, h, w * 0.72, h, w * 0.55, h * 0.7, '#33323C', 0.8],
    [w, h * 0.62, w, h, w * 0.72, h, '#2F2E38', 1],
  ];
  return {
    w, h,
    svg:
      `<defs><radialGradient id="graphite-desk-glow" cx="${gx}" cy="${gy}" r="${r}" gradientUnits="userSpaceOnUse">` +
      `<stop offset="0" stop-color="${P.purple}" stop-opacity="0.42"/><stop offset="1" stop-color="${P.purple}" stop-opacity="0"/></radialGradient></defs>` +
      `<rect width="${w}" height="${h}" fill="#28272F"/>` +
      facets.map(([x1, y1, x2, y2, x3, y3, fill, o]) => `<path d="M${x1} ${y1} L${x2} ${y2} L${x3} ${y3} Z" fill="${fill}" opacity="${o}"/>`).join('') +
      `<rect width="${w}" height="${h}" fill="url(#graphite-desk-glow)"/>`,
  };
};

/**
 * Zbliżenia elementów rozmowy i SMS-a (D-231, poprawka właściciela: po kliknięciu był sam tekst na czarnym pasku). Ten sam kształt co
 * na ekranie telefonu (`strangerChatPhone` / `smsDossierScreen`), wycięty i bez ramy telefonu - tło przezroczyste (D-101). Napisy wpala scena
 * zbliżenia klockami `textBox` w slotach (jak w scenach telefonu, D-135). Rodzaje: `header` (nagłówek z nazwą + pasek „nieznany
 * numer”), `incoming` / `outgoing` (dymek + godzina), `file` (karta pliku), `smsHeader` (nadawca + data), `smsRow` (wiersz SMS-a).
 */
export const chatZoom: PropFn<{ kind?: 'header' | 'incoming' | 'outgoing' | 'file' | 'smsHeader' | 'smsRow' }> = ({ kind = 'incoming' }): PropOutput => {
  const header = (fill: string, pillFill: string, pill: Rect) =>
    `<rect width="640" height="150" rx="44" fill="${fill}"/>` +
    `<path d="M58 99 l-26 -24 l26 -24" fill="none" stroke="${P.white}" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>` +
    `<circle cx="132" cy="75" r="44" fill="#F3C9A8"/><circle cx="132" cy="63" r="17" fill="${P.ink}" opacity="0.75"/>` +
    `<path d="M102 107 c0 -26 60 -26 60 0 z" fill="${P.ink}" opacity="0.75"/>` +
    `<rect x="${pill.x}" y="${pill.y}" width="${pill.w}" height="${pill.h}" rx="${pill.h / 2}" fill="${pillFill}"/>`;
  switch (kind) {
    case 'header': {
      const pill = { x: 60, y: 180, w: 520, h: 76 };
      return {
        w: 640, h: 256,
        svg: header(P.purpleDark, '#FFF4D6', pill),
        parts: { 'slot-kontakt': { x: 196, y: 35, w: 420, h: 80 }, 'slot-baner': { x: pill.x + 24, y: pill.y + 8, w: pill.w - 48, h: pill.h - 16 } },
      };
    }
    case 'smsHeader':
      // Nagłówek czatu z modułu 1 (D-255): fioletowy pasek, kółko z inicjałem, nazwa i pod nią „SMS · data”.
      return {
        w: 640, h: 176,
        svg: `<rect width="640" height="176" rx="44" fill="${DOSSIER_CHAT.header}"/><circle cx="82" cy="88" r="46" fill="${P.white}" opacity="0.2"/>`,
        parts: {
          'slot-inicjal': { x: 36, y: 42, w: 92, h: 92 },
          'slot-nadawca': { x: 152, y: 30, w: 460, h: 64 },
          'slot-data': { x: 152, y: 96, w: 460, h: 50 },
        },
      };
    case 'incoming':
    case 'outgoing': {
      const fill = kind === 'incoming' ? P.white : '#DCD6FF';
      const tail = kind === 'incoming' ? `<path d="M36 170 l-26 30 l56 -10 z" fill="${fill}"/>` : `<path d="M604 170 l26 30 l-56 -10 z" fill="${fill}"/>`;
      return {
        w: 640, h: 260,
        svg: `<rect x="30" y="0" width="580" height="200" rx="44" fill="${fill}"/>` + tail,
        parts: { 'slot-tekst': { x: 64, y: 18, w: 512, h: 164 }, 'slot-czas': { x: 430, y: 206, w: 180, h: 54 } },
      };
    }
    case 'file':
      return {
        w: 640, h: 284,
        svg:
          `<rect x="20" y="0" width="600" height="216" rx="40" fill="${P.white}"/>` +
          `<path d="M50 36 h96 l44 44 v104 h-140 z" fill="#2F6FD6"/><path d="M146 36 v44 h44 z" fill="#9DBDF2"/>` +
          `<rect x="74" y="112" width="92" height="11" rx="5.5" fill="${P.white}" opacity="0.85"/>` +
          `<rect x="74" y="138" width="70" height="11" rx="5.5" fill="${P.white}" opacity="0.85"/>`,
        parts: { 'slot-nazwa': { x: 218, y: 44, w: 380, h: 66 }, 'slot-opis': { x: 218, y: 122, w: 380, h: 56 }, 'slot-czas': { x: 440, y: 226, w: 180, h: 54 } },
      };
    case 'smsRow':
      // Fragment białego dymka czatu z modułu 1 (D-255) - z tym samym delikatnym cieniem co na ekranie.
      return {
        w: 640, h: 263,
        svg: `<rect x="20" y="3" width="600" height="260" rx="35" fill="${P.ink}" opacity="0.06"/><rect x="20" y="0" width="600" height="260" rx="35" fill="${P.white}"/>`,
        parts: { 'slot-tekst': { x: 56, y: 20, w: 528, h: 220 } },
      };
    default:
      // Parametry sceny nie są walidowane - zły `kind` w JSON-ie ma dać czytelny błąd, nie TypeError w kompozytorze.
      throw new Error(`chatZoom: nieznany rodzaj "${String(kind)}"`);
  }
};

export const LANCUSZEK_PROPS = { chatPhoneIcon, strangerChatPhone, smsDossierScreen, graphiteDesk, chatZoom };
