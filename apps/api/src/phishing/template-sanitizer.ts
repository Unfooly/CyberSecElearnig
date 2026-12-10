import sanitizeHtml, { IOptions, Tag } from 'sanitize-html';

/** Jedyny dozwolony link w treści maila; w chwili wysyłki podmieniany na jednorazowy link odbiorcy. */
export const TRACKING_LINK_PLACEHOLDER = '{{trackingLink}}';

// Tagi formatujące tekst; bez obrazów (brak zdalnych zasobów i pikseli śledzących), skryptów, formularzy,
// iframe, styli i atrybutów zdarzeń. Treść tagów niebezpiecznych (script/style) jest usuwana w całości.
const BODY_TAGS = ['p', 'br', 'strong', 'b', 'em', 'i', 'u', 'ul', 'ol', 'li', 'a', 'h2', 'h3', 'blockquote', 'span', 'div', 'hr'];
const LESSON_TAGS = BODY_TAGS.filter((tag) => tag !== 'a');

const COMMON: Pick<IOptions, 'allowedAttributes' | 'disallowedTagsMode' | 'nonTextTags' | 'allowProtocolRelative'> = {
  allowedAttributes: {},
  disallowedTagsMode: 'discard',
  nonTextTags: ['script', 'style', 'textarea', 'option', 'noscript', 'iframe', 'object', 'embed', 'template'],
  allowProtocolRelative: false,
};

const BODY_OPTIONS: IOptions = {
  ...COMMON,
  allowedTags: BODY_TAGS,
  // <a> zostaje WYŁĄCZNIE z href równym dokładnie placeholderowi; każdy inny link staje się zwykłym tekstem
  // (span), więc nie da się wstawić własnego adresu (phishing "na prawdę") ani javascript:.
  allowedAttributes: { a: ['href'] },
  allowedSchemes: [],
  transformTags: {
    a: (_tag, attribs): Tag =>
      attribs.href === TRACKING_LINK_PLACEHOLDER
        ? { tagName: 'a', attribs: { href: TRACKING_LINK_PLACEHOLDER } }
        : { tagName: 'span', attribs: {} },
  },
};

const LESSON_OPTIONS: IOptions = {
  ...COMMON,
  allowedTags: LESSON_TAGS,
  // W lekcji nie ma linków wcale - <a> jest usuwane, tekst zostaje.
  transformTags: { a: () => ({ tagName: 'span', attribs: {} }) },
};

/** Sanityzuje treść maila (allow-lista tagów, jedyny link = placeholder). */
export function sanitizeTemplateBody(html: string): string {
  return sanitizeHtml(html, BODY_OPTIONS).trim();
}

/** Sanityzuje treść lekcji ("To była symulacja") - bez linków. */
export function sanitizeLessonHtml(html: string): string {
  return sanitizeHtml(html, LESSON_OPTIONS).trim();
}

// Prawdziwy znacznik <a> z jedynym dozwolonym href (po sanityzacji ma dokładnie taką postać). Szukamy ZNACZNIKA,
// nie samego tekstu href="...": sanitize-html nie escapuje cudzysłowów w tekście, więc zwykły tekst
// `href="{{trackingLink}}"` nie może udawać linku (znak < w tekście jest escapowany do &lt;).
const TRACKING_ANCHOR = /<a href="\{\{trackingLink\}\}">/;

/** Czy (już sanityzowana) treść zawiera link do śledzenia - bez niego kampania nie ma sensu. */
export function hasTrackingLink(sanitizedBody: string): boolean {
  return TRACKING_ANCHOR.test(sanitizedBody);
}

/** Maksymalna długość tekstu miniatury szablonu w galerii (znaki). */
export const TEMPLATE_PREVIEW_MAX_LENGTH = 200;

// Najpierw sanityzacja z samymi znacznikami bloków (bez atrybutów, ta sama lista pomijanej treści co w treści maila), potem każdy
// pozostały znacznik -> spacja: "<p>a</p><p>b</p>" daje "a b", a nie "ab". Regex działa na wyjściu sanitize-html (każdy `<` w tekście
// jest już `&lt;`), więc `[^<>]*` jest liniowy - surowy HTML nigdy nie trafia do wyrażenia regularnego.
const PREVIEW_BLOCK_TAGS = ['p', 'div', 'br', 'li', 'ul', 'ol', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'tr', 'td', 'th', 'table', 'blockquote', 'section', 'article', 'header', 'footer', 'hr'];
const PREVIEW_OPTIONS: IOptions = { ...COMMON, allowedTags: PREVIEW_BLOCK_TAGS, allowedAttributes: {} };
const ANY_TAG = /<[^<>]*>/g;
const TEXT_ENTITIES: Record<string, string> = { '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&amp;': '&' };
// Znaki sterujące (nowe linie, tabulatory, BEL...) -> spacja; formatujące (nadpisania kierunku tekstu, znaki zerowej szerokości) są
// usuwane - z wyjątkiem łącznika ZWJ (U+200D), który skleja emoji złożone (np. rodzina) i bez niego rozpadłyby się na kilka znaków.
const CONTROL = /\p{Cc}/gu;
const FORMAT = /\p{Cf}/gu;
const ZWJ = String.fromCharCode(0x200d);

/**
 * Tekst miniatury szablonu w galerii (D-295): sam tekst treści maila, bez HTML, obrazów, linków (adresów) i placeholdera
 * linku śledzącego, z białymi znakami zwiniętymi do spacji i obcięty do `max` znaków. Liczony na SERWERZE, żeby karta galerii
 * nigdy nie renderowała HTML szablonu (pełny podgląd zostaje w izolowanym sandboksie). Wynik to zwykły tekst - klient wstawia
 * go jako tekst (React escapuje), nie jako HTML.
 */
export function templateBodyPreview(html: string, max: number = TEMPLATE_PREVIEW_MAX_LENGTH): string {
  const text = sanitizeHtml(html, PREVIEW_OPTIONS)
    .replace(ANY_TAG, ' ')
    .replace(/&(?:lt|gt|quot|#39|amp);/g, (entity) => TEXT_ENTITIES[entity] ?? entity)
    .split(TRACKING_LINK_PLACEHOLDER)
    .join(' ')
    .replace(CONTROL, ' ')
    .replace(FORMAT, (char) => (char === ZWJ ? char : ''))
    .replace(/\s+/g, ' ')
    .trim();
  const chars = Array.from(text);
  if (chars.length <= max) return text;
  const cut = chars.slice(0, max).join('');
  const lastSpace = cut.lastIndexOf(' ');
  // Obcinamy na granicy słowa, chyba że jedno słowo zajmuje prawie cały limit.
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}
