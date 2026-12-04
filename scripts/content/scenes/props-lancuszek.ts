/**
 * Klocki modułu 3 (tryb prosty, D-132), wersja D-203 („Komunikatory i SMS-y”), ekrany w stylu czatu z modułu 1 „Zabawa w phishing”:
 * `chatDossierScreen` (rozmowa z „Martą”, D-256; zastąpił `strangerChatPhone`), `smsDossierScreen` (smishing, D-255; zastąpił
 * `smsPhone`), `chatZoom` (zbliżenia) i `chatPhoneIcon` (miniatura). Klocki poprzedniej wersji (`chatPhone`, `loginScreen`) usunięte w B-184.
 * Klocki rysują tylko kształty i wystawiają sloty `slot-*` - napisy wpala scena klockami `textBox` ze `strings` (D-135), więc
 * dopasowanie i minimum 16 px (`"minTextPx": 16` w scenie) sprawdza kompozytor. Komunikator generyczny: bez logo, bez nazwy aplikacji.
 * Ekrany nie mają ramy telefonu - scena kładzie je na telefon z grafiki biurka modułu 1 (`screen-fill.ts`).
 *
 * UWAGA: pozycje klocków `textBox` w scenach `examples/lancuszek/{komunikator,sms}{,-pion}.json` są przeliczone ręcznie ze slotów
 * (x sceny = x ekranu + slot.x × skala) we współrzędnych wycinka tła (poziomo: x 479, y 57, skala 0,486 - wycinek od (311, 60), ekran na
 * pełnej grafice 1920×864 od (790, 117); pionowo: x 98, y 145, skala 0,863 - wycinek od (140, 160)); pilnuje tego screen-fill.test.ts.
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
    { x: 22, y: 188, w: 636, h: 288 },
    { x: 22, y: 536, w: 636, h: 148 },
    { x: 22, y: 750, w: 636, h: 310 },
  ],
} as const;

/**
 * Dymek z ChatSheet (rounded-2xl): przychodzący biały z małym rogiem z lewej u dołu (rounded-bl-md) i delikatnym cieniem, wysłany
 * fioletowy (`DOSSIER_CHAT.header`) z małym rogiem z prawej u dołu (rounded-br-md), bez cienia.
 */
const chatBubble = (b: Rect, side: 'in' | 'out' = 'in') => {
  const r = 35;
  const bl = side === 'in' ? 13 : r, br = side === 'out' ? 13 : r;
  const d =
    `M${b.x + r} ${b.y} H${b.x + b.w - r} Q${b.x + b.w} ${b.y} ${b.x + b.w} ${b.y + r} V${b.y + b.h - br} Q${b.x + b.w} ${b.y + b.h} ${b.x + b.w - br} ${b.y + b.h}` +
    ` H${b.x + bl} Q${b.x} ${b.y + b.h} ${b.x} ${b.y + b.h - bl} V${b.y + r} Q${b.x} ${b.y} ${b.x + r} ${b.y} Z`;
  return side === 'in'
    ? `<path d="${d}" transform="translate(0 3)" fill="${P.ink}" opacity="0.06"/><path d="${d}" fill="${P.white}"/>`
    : `<path d="${d}" fill="${DOSSIER_CHAT.header}"/>`;
};
const incomingBubble = (b: Rect) => chatBubble(b, 'in');

/** Ekran czatu z modułu 1 bez dymków: jasne tło z rogami `rx`, fioletowy nagłówek i kółko na inicjał. */
const dossierScreenBase = (w: number, h: number, header: number, rx: number) =>
  `<rect width="${w}" height="${h}" rx="${rx}" fill="${DOSSIER_CHAT.screen}"/>` +
  `<path d="M0 ${rx} Q0 0 ${rx} 0 H${w - rx} Q${w} 0 ${w} ${rx} V${header} H0 Z" fill="${DOSSIER_CHAT.header}"/>` +
  `<circle cx="61" cy="${header / 2}" r="36" fill="${P.white}" opacity="0.2"/>`;

/** Ikona dokumentu z zagiętym rogiem (niebieska, bez litery) - lewy górny róg w (x, y), wysokość 136 × `k`. */
const docIcon = (x: number, y: number, k = 1) =>
  `<g transform="translate(${x} ${y}) scale(${k})"><path d="M0 0 h86 l40 40 v96 h-126 z" fill="#2F6FD6"/><path d="M86 0 v40 h40 z" fill="#9DBDF2"/>` +
  `<rect x="22" y="70" width="82" height="10" rx="5" fill="${P.white}" opacity="0.85"/><rect x="22" y="94" width="62" height="10" rx="5" fill="${P.white}" opacity="0.85"/></g>`;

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
  const autor: Rect = { ...inner(b1), y: b1.y + 18, h: 42 };
  const presja: Rect = { ...inner(b1), y: autor.y + autor.h + 2, h: 210 };
  const linkOpis: Rect = { ...inner(b2), y: b2.y + 16, h: 58 };
  const link: Rect = { ...inner(b2), y: linkOpis.y + linkOpis.h, h: 58 };
  const stop: Rect = { ...inner(b3), y: b3.y + 16, h: 240 };
  const czas: Rect = { ...inner(b3), y: stop.y + stop.h, h: 42 };
  return {
    w, h,
    svg: dossierScreenBase(w, h, header, rx) + bubbles.map(incomingBubble).join(''),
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
 * Ekran rozmowy z „Martą” w stylu czatu z modułu 1 (`chatDossierScreen`, D-256): rozmiar lokalny jak `SMS_SCREEN`, pigułka systemowa
 * „Nieznany numer” pod nagłówkiem (jak wiersz systemowy ChatSheet), dymek „Marty” z pytaniami, wysłana odpowiedź Oli (fioletowa, z prawej)
 * i dymek „Marty” z kartą pliku. Cele to pasy ekranu (`cuts`) po co najmniej 245 jednostek, każdy dymek leży w całości w swoim pasie.
 */
export const CHAT_SCREEN = {
  w: 700,
  h: 1284,
  header: 170,
  cuts: [300, 630, 930],
  pill: { x: 60, y: 196, w: 580, h: 76 },
  ask: { x: 22, y: 322, w: 600, h: 286 },
  reply: { x: 78, y: 650, w: 600, h: 260 },
  file: { x: 22, y: 952, w: 600, h: 300 },
} as const;

/**
 * Cele: `profil` (nagłówek + pigułka; `headerReach` jak w `smsDossierScreen`), `pytania`, `odpowiedz`, `plik`. Sloty: `slot-inicjal`,
 * `slot-kontakt`, `slot-meta`, `slot-baner`, `slot-autor-1`, `slot-pytania`, `slot-czas-1`, `slot-odpowiedz`, `slot-czas-2`,
 * `slot-autor-2`, `slot-plik-nazwa`, `slot-plik-opis`, `slot-czas-3`.
 */
export const chatDossierScreen: PropFn<{ rx?: number; headerReach?: number }> = ({ rx = 34, headerReach = 0 }) => {
  const { w, h, header, cuts, pill, ask, reply, file } = CHAT_SCREEN;
  const inner = (b: Rect) => ({ x: b.x + 27, w: b.w - 54 });
  // Wysokości tekstu z zapasem na tekst o 35% dłuższy (pseudo-lokalizacja, D-143).
  const autor1: Rect = { ...inner(ask), y: ask.y + 18, h: 42 };
  const pytania: Rect = { ...inner(ask), y: autor1.y + autor1.h + 2, h: 178 };
  const czas1: Rect = { ...inner(ask), y: pytania.y + pytania.h, h: 42 };
  const odpowiedz: Rect = { ...inner(reply), y: reply.y + 18, h: 190 };
  const czas2: Rect = { ...inner(reply), y: odpowiedz.y + odpowiedz.h, h: 42 };
  const autor2: Rect = { ...inner(file), y: file.y + 18, h: 42 };
  const card: Rect = { x: file.x + 20, y: autor2.y + autor2.h + 6, w: file.w - 40, h: 150 };
  const czas3: Rect = { ...inner(file), y: card.y + card.h + 8, h: 42 };
  return {
    w, h,
    svg:
      dossierScreenBase(w, h, header, rx) +
      `<rect x="${pill.x}" y="${pill.y}" width="${pill.w}" height="${pill.h}" rx="${pill.h / 2}" fill="#E3DFF5"/>` +
      chatBubble(ask, 'in') +
      chatBubble(reply, 'out') +
      chatBubble(file, 'in') +
      `<rect x="${card.x}" y="${card.y}" width="${card.w}" height="${card.h}" rx="24" fill="${DOSSIER_CHAT.screen}"/>` +
      docIcon(card.x + 22, card.y + 18, 0.84),
    parts: {
      profil: { x: 0, y: -headerReach, w, h: cuts[0] + headerReach },
      pytania: { x: 0, y: cuts[0], w, h: cuts[1] - cuts[0] },
      odpowiedz: { x: 0, y: cuts[1], w, h: cuts[2] - cuts[1] },
      plik: { x: 0, y: cuts[2], w, h: h - cuts[2] },
      'slot-inicjal': { x: 25, y: header / 2 - 36, w: 72, h: 72 },
      'slot-kontakt': { x: 118, y: 36, w: 560, h: 54 },
      'slot-meta': { x: 118, y: 92, w: 560, h: 42 },
      'slot-baner': { x: pill.x + 24, y: pill.y + 8, w: pill.w - 48, h: pill.h - 16 },
      'slot-autor-1': autor1,
      'slot-pytania': pytania,
      'slot-czas-1': czas1,
      'slot-odpowiedz': odpowiedz,
      'slot-czas-2': czas2,
      'slot-autor-2': autor2,
      'slot-plik-nazwa': { x: card.x + 140, y: card.y + 14, w: card.w - 160, h: 62 },
      'slot-plik-opis': { x: card.x + 140, y: card.y + 80, w: card.w - 160, h: 56 },
      'slot-czas-3': czas3,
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
 * na ekranie telefonu (`chatDossierScreen` / `smsDossierScreen`), wycięty i bez ramy telefonu - tło przezroczyste (D-101). Napisy wpala scena
 * zbliżenia klockami `textBox` w slotach (jak w scenach telefonu, D-135). Rodzaje: `header` (nagłówek z nazwą + pasek „nieznany
 * numer”), `incoming` / `outgoing` (dymek + godzina), `file` (karta pliku), `smsHeader` (nadawca + data), `smsRow` (wiersz SMS-a).
 */
export const chatZoom: PropFn<{ kind?: 'header' | 'incoming' | 'outgoing' | 'file' | 'smsHeader' | 'smsRow' }> = ({ kind = 'incoming' }): PropOutput => {
  // Nagłówek czatu z modułu 1 (D-255/D-256): fioletowy pasek z kółkiem na inicjał, nazwa i pod nią druga linia.
  const header = `<rect width="640" height="176" rx="44" fill="${DOSSIER_CHAT.header}"/><circle cx="82" cy="88" r="46" fill="${P.white}" opacity="0.2"/>`;
  const headerSlots = { 'slot-inicjal': { x: 36, y: 42, w: 92, h: 92 }, 'slot-nadawca': { x: 152, y: 30, w: 460, h: 64 }, 'slot-data': { x: 152, y: 96, w: 460, h: 50 } };
  switch (kind) {
    case 'header': {
      // Rozmowa z „Martą” (D-256): nagłówek i pod nim pigułka systemowa „Nieznany numer” jak na ekranie.
      const pill = { x: 30, y: 200, w: 580, h: 76 };
      return {
        w: 640, h: 276,
        svg: header + `<rect x="${pill.x}" y="${pill.y}" width="${pill.w}" height="${pill.h}" rx="${pill.h / 2}" fill="#E3DFF5"/>`,
        parts: { ...headerSlots, 'slot-baner': { x: pill.x + 24, y: pill.y + 8, w: pill.w - 48, h: pill.h - 16 } },
      };
    }
    case 'smsHeader':
      // Nagłówek czatu z modułu 1 (D-255): fioletowy pasek, kółko z inicjałem, nazwa i pod nią „SMS · data”.
      return { w: 640, h: 176, svg: header, parts: headerSlots };
    case 'incoming':
      // Dymek „Marty” w stylu modułu 1 (D-256): imię nad tekstem, godzina pod nim.
      return {
        w: 640, h: 283,
        svg: chatBubble({ x: 20, y: 0, w: 600, h: 280 }, 'in'),
        parts: { 'slot-autor': { x: 52, y: 18, w: 536, h: 46 }, 'slot-tekst': { x: 52, y: 66, w: 536, h: 160 }, 'slot-czas': { x: 52, y: 228, w: 536, h: 40 } },
      };
    case 'outgoing':
      // Wysłana odpowiedź w stylu modułu 1 (D-256): fioletowy dymek, biały tekst.
      return {
        w: 640, h: 260,
        svg: chatBubble({ x: 20, y: 0, w: 600, h: 260 }, 'out'),
        parts: { 'slot-tekst': { x: 52, y: 20, w: 536, h: 180 }, 'slot-czas': { x: 52, y: 204, w: 536, h: 40 } },
      };
    case 'file':
      // Dymek „Marty” z kartą pliku (D-256).
      return {
        w: 640, h: 303,
        svg:
          chatBubble({ x: 20, y: 0, w: 600, h: 300 }, 'in') +
          `<rect x="40" y="68" width="560" height="160" rx="24" fill="${DOSSIER_CHAT.screen}"/>` +
          docIcon(62, 86, 0.9),
        parts: {
          'slot-autor': { x: 52, y: 16, w: 536, h: 46 },
          'slot-nazwa': { x: 200, y: 84, w: 380, h: 66 },
          'slot-opis': { x: 200, y: 154, w: 380, h: 56 },
          'slot-czas': { x: 52, y: 240, w: 536, h: 40 },
        },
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

export const LANCUSZEK_PROPS = { chatPhoneIcon, smsDossierScreen, chatDossierScreen, graphiteDesk, chatZoom };
