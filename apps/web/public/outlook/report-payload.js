// Czysta logika dodatku „Zgłoś phishing” w Outlooku (D-285), bez DOM i Office.js - testowana w Vitest
// (src/lib/outlook-addin.test.ts). Limity = limity DTO w apps/api (create-threat-report.dto.ts): treść i nagłówki prawdziwych
// maili bywają dłuższe, więc przycinamy je tutaj i mówimy o tym w podglądzie, zamiast dostać 400.

/** Klucz tokenu w localStorage okienka dodatku (w przeglądarce partycjonowany przez stronę Outlooka). */
export const TOKEN_STORAGE_KEY = 'unfooly.reportToken';

/** Kształt tokenu dodatku (32 bajty base64url) - to samo sprawdza BFF i API. */
export const TOKEN_FORMAT = /^[A-Za-z0-9_-]{43}$/;

/** Typ wiadomości z okienka logowania (Office.context.ui.messageParent). */
export const CONNECT_MESSAGE_TYPE = 'unfooly-report-token';

export const LIMITS = Object.freeze({ sender: 320, subject: 300, body: 20000, headers: 20000, comment: 1000 });

/** Nadawca tak, jak pokazuje go Outlook: „Nazwa <adres>” albo sam adres. */
export function formatSender(from) {
  const address = typeof from?.emailAddress === 'string' ? from.emailAddress.trim() : '';
  const name = typeof from?.displayName === 'string' ? from.displayName.trim() : '';
  if (!address) return name;
  return name && name.toLowerCase() !== address.toLowerCase() ? `${name} <${address}>` : address;
}

function clip(value, max) {
  const text = typeof value === 'string' ? value.trim() : '';
  return text.length > max ? { text: text.slice(0, max), clipped: true } : { text, clipped: false };
}

/**
 * Ciało POST /api/outlook/report z danych wiadomości. Pola puste pomija, za długie przycina do limitów API.
 * Zwraca też listę przyciętych pól (podgląd mówi o tym przed wysłaniem).
 */
export function buildReportPayload({ sender, subject, body, headers, comment }) {
  const clippedFields = [];
  const payload = {};
  for (const [field, value] of Object.entries({ sender, subject, body, headers, comment })) {
    const { text, clipped } = clip(value, LIMITS[field]);
    if (clipped) clippedFields.push(field);
    if (text) payload[field] = text;
  }
  // API wymaga nadawcy i tematu (wiadomość bez tematu też trzeba móc zgłosić).
  if (!payload.sender) payload.sender = '(nieznany nadawca)';
  if (!payload.subject) payload.subject = '(bez tematu)';
  return { payload, clippedFields };
}

/**
 * Budżet ciała POST /api/outlook/analyze w bajtach JSON (UTF-8). API przyjmuje do 100 kB (common/body-parsing w apps/api), a limity
 * pól liczą znaki: 20k znaków treści z polskimi literami albo cudzysłowami (\" w JSON) łatwo przekracza ten limit. Zapas na resztę.
 */
export const ANALYSIS_BYTE_BUDGET = 90000;

const jsonBytes = (value) => new TextEncoder().encode(JSON.stringify(value)).length;

/**
 * Nagłówki do oceny AI - TA SAMA lista co `pickAnalysisHeaders` w apps/api (mail-analysis.service.ts; test zgodności w
 * outlook-addin.test.ts). Wybieramy je już w okienku: z Outlooka nie wychodzą adresaci ani trasy (To, Cc, Received), a długie nagłówki
 * Exchange nie wypychają z budżetu Reply-To i From.
 */
export const ANALYSIS_HEADER_NAMES = ['from', 'sender', 'reply-to', 'return-path', 'authentication-results', 'received-spf', 'dkim-signature', 'date', 'x-mailer', 'message-id'];
const FIRST_ONLY = new Set(['authentication-results', 'received-spf', 'dkim-signature']);

export function pickAnalysisHeaders(raw) {
  const names = new Set(ANALYSIS_HEADER_NAMES);
  const unfolded = String(raw ?? '').slice(0, 200000).replace(/\r?\n[ \t]+/g, ' ');
  const seen = new Set();
  const lines = [];
  for (const line of unfolded.split(/\r?\n/)) {
    const colon = line.indexOf(':');
    if (colon <= 0 || colon > 80) continue;
    const name = line.slice(0, colon).trim().toLowerCase();
    if (!names.has(name) || (FIRST_ONLY.has(name) && seen.has(name))) continue;
    seen.add(name);
    lines.push(line.slice(0, 1000));
  }
  return lines.join('\n').slice(0, 5000);
}

/**
 * Ciało POST /api/outlook/analyze (ocena AI, D-288): nadawca, temat, treść, wybrane nagłówki i linki z treści HTML. Puste nadawca/temat
 * zostają puste (zastępczy tekst ze zgłoszenia byłby dla AI fałszywym sygnałem). Najpierw limity pól API, potem - jeśli całość w bajtach
 * przekracza budżet - proporcjonalne skracanie treści. `clipped` = coś skrócono; null = nie da się zmieścić (nie wysyłamy).
 */
export function buildAnalysisPayload({ sender, subject, body, headers, links }) {
  const { payload, clippedFields } = buildReportPayload({ sender, subject, body, headers: pickAnalysisHeaders(headers) });
  if (!String(sender ?? '').trim()) payload.sender = '';
  if (!String(subject ?? '').trim()) payload.subject = '';
  let clipped = clippedFields.length > 0;
  if (Array.isArray(links) && links.length) payload.links = links.slice(0, 30);
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const size = jsonBytes(payload);
    if (size <= ANALYSIS_BYTE_BUDGET) return { payload, clipped };
    clipped = true;
    const ratio = (ANALYSIS_BYTE_BUDGET / size) * 0.9;
    if (payload.body) payload.body = payload.body.slice(0, Math.floor(payload.body.length * ratio));
    if (attempt >= 6 && payload.links) payload.links = payload.links.slice(0, Math.floor(payload.links.length / 2));
  }
  return null;
}

/** Wynik oceny AI z API albo null (nieoczekiwany kształt - nie pokazujemy czegoś, czego nie rozumiemy). */
export function parseAnalysisResult(data) {
  if (!data || !['low', 'medium', 'high'].includes(data.level) || !Array.isArray(data.reasons)) return null;
  const reasons = data.reasons.filter((reason) => typeof reason === 'string' && reason.trim()).slice(0, 4);
  return { level: data.level, reasons };
}

const LEVEL_RANK = { low: 0, medium: 1, high: 2 };

/** Poziom końcowy po ocenie AI: wyższy z reguł i AI (AI nigdy nie obniża oceny reguł). */
export function combinedLevel(rulesLevel, aiLevel) {
  return LEVEL_RANK[aiLevel] > LEVEL_RANK[rulesLevel] ? aiLevel : rulesLevel;
}

/** Zgłoszenie z okienka „Sprawdź maila” (po zobaczeniu oceny) - parametr adresu okienka zgłoszenia. */
export const AFTER_ANALYSIS_PARAM = 'po-sprawdzeniu';

/** Token z wiadomości okienka logowania albo null (inny typ, zły kształt, nie-JSON). */
export function parseConnectMessage(raw) {
  try {
    const data = JSON.parse(raw);
    return data?.type === CONNECT_MESSAGE_TYPE && typeof data.token === 'string' && TOKEN_FORMAT.test(data.token) ? data.token : null;
  } catch {
    return null;
  }
}
