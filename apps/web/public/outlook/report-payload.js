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

/** Token z wiadomości okienka logowania albo null (inny typ, zły kształt, nie-JSON). */
export function parseConnectMessage(raw) {
  try {
    const data = JSON.parse(raw);
    return data?.type === CONNECT_MESSAGE_TYPE && typeof data.token === 'string' && TOKEN_FORMAT.test(data.token) ? data.token : null;
  } catch {
    return null;
  }
}
