/**
 * Klocki modułu 3 (tryb prosty, D-132), wersja D-203 („Komunikatory i SMS-y”): `strangerChatPhone` (rozmowa z „Martą”), `smsPhone`
 * (smishing) i `chatPhoneIcon` (miniatura). Klocki poprzedniej wersji (`chatPhone`, `loginScreen`) usunięte w B-184.
 * Klocki rysują tylko kształty i wystawiają sloty `slot-*` - napisy wpala scena klockami `textBox` ze `strings` (D-135), więc
 * dopasowanie i minimum 16 px na ekranie telefonu (390 px) sprawdza kompozytor. Komunikator generyczny: bez logo, bez nazwy aplikacji.
 *
 * Telefon ma stały rozmiar lokalny 700×1300; cele dotykowe mają co najmniej 230 jednostek wysokości - przy skali 0,76 w scenie poziomej
 * 1600×1000 to ≥ 44 px na scenie odniesienia 480×270 (D-132).
 *
 * UWAGA: pozycje klocków `textBox` w scenach `examples/lancuszek/{komunikator,komunikator-pion,sms,sms-pion}.json` (D-203) są przeliczone
 * ręcznie ze slotów poniżej (x sceny = x elementu + slot.x × skala; telefon poziomo: x 534, y 6, skala 0,76; pionowo: x 47,5, y 52,
 * skala 1,15) - zmiana slotu wymaga poprawki tych scen.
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
 * (każdy ≥ 230 jednostek wysokości, jak w `smsPhone`): `profil` (nagłówek z nazwą + pasek „numeru nie ma w kontaktach”), `pytania`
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
 * SMS z fałszywym ostrzeżeniem o koncie (smishing, D-203). Cele (≥ 230 jednostek): `nadawca` (nagłówek z nazwą nadawcy + data),
 * `presja` (zdanie z groźbą i terminem), `link` (skrócony link), `stop` (prośba o odpisanie na numer specjalny) - trzy wiersze jednej
 * wiadomości. Sloty: `slot-nadawca`, `slot-data`, `slot-presja`, `slot-link`, `slot-stop`.
 */
export const smsPhone: PropFn<Record<string, never>> = () => {
  // Szeroka pigułka daty: miejsce na tekst o 35% dłuższy (pseudo-lokalizacja, D-143).
  const dateRow: Rect = { x: 180, y: 254, w: 340, h: 56 };
  const bubble: Rect = { x: 70, y: 350, w: 560, h: 760 };
  const row = (i: number): Rect => ({ x: bubble.x, y: bubble.y + 10 + i * 250, w: bubble.w, h: 240 });
  const slot = (r: Rect): Rect => ({ x: r.x + 30, y: r.y + 14, w: r.w - 60, h: r.h - 28 });
  return {
    w: W, h: H,
    svg:
      shell('#F4F5FA') +
      chatHeader('#3B4A6B') +
      `<rect x="${dateRow.x}" y="${dateRow.y}" width="${dateRow.w}" height="${dateRow.h}" rx="28" fill="#E1E4EE"/>` +
      `<rect x="${bubble.x}" y="${bubble.y}" width="${bubble.w}" height="${bubble.h}" rx="40" fill="${P.white}"/>` +
      `<path d="M${bubble.x + 6} ${bubble.y + bubble.h - 30} l-26 30 l56 -10 z" fill="${P.white}"/>` +
      // Delikatne linie między częściami wiadomości (pomagają trafić w wiersz, wiadomość nadal jedna).
      `<rect x="${bubble.x + 30}" y="${row(1).y - 6}" width="${bubble.w - 60}" height="2" fill="#E6E8F0"/>` +
      `<rect x="${bubble.x + 30}" y="${row(2).y - 6}" width="${bubble.w - 60}" height="2" fill="#E6E8F0"/>` +
      composer(),
    parts: {
      nadawca: { x: SCREEN.x, y: SCREEN.y, w: SCREEN.w, h: dateRow.y + dateRow.h + 12 - SCREEN.y },
      presja: row(0),
      link: row(1),
      stop: row(2),
      'slot-nadawca': { x: 222, y: 120, w: 400, h: 80 },
      'slot-data': { x: dateRow.x + 16, y: dateRow.y + 6, w: dateRow.w - 32, h: dateRow.h - 12 },
      'slot-presja': slot(row(0)),
      'slot-link': slot(row(1)),
      'slot-stop': slot(row(2)),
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
 * na ekranie telefonu (`strangerChatPhone` / `smsPhone`), wycięty i bez ramy telefonu - tło przezroczyste (D-101). Napisy wpala scena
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
    case 'smsHeader': {
      const pill = { x: 140, y: 180, w: 360, h: 64 };
      return {
        w: 640, h: 244,
        svg: header('#3B4A6B', '#E1E4EE', pill),
        parts: { 'slot-nadawca': { x: 196, y: 35, w: 420, h: 80 }, 'slot-data': { x: pill.x + 16, y: pill.y + 6, w: pill.w - 32, h: pill.h - 12 } },
      };
    }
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
      return {
        w: 640, h: 260,
        svg: `<rect x="20" y="0" width="600" height="260" rx="40" fill="${P.white}"/>`,
        parts: { 'slot-tekst': { x: 56, y: 20, w: 528, h: 220 } },
      };
    default:
      // Parametry sceny nie są walidowane - zły `kind` w JSON-ie ma dać czytelny błąd, nie TypeError w kompozytorze.
      throw new Error(`chatZoom: nieznany rodzaj "${String(kind)}"`);
  }
};

export const LANCUSZEK_PROPS = { chatPhoneIcon, strangerChatPhone, smsPhone, graphiteDesk, chatZoom };
