import { z } from 'zod';
import { LOCAL_PART_REGEX, TEMPLATE_LIMITS } from '../dto/template.dto';
import { hasTrackingLink, sanitizeLessonHtml, sanitizeTemplateBody } from '../template-sanitizer';

/**
 * Odpowiedź modelu -> szkic szablonu (D-284). Odpowiedź jest NIEZAUFANA (zrzut maila mógł zawierać wstrzyknięte
 * polecenia), więc tutaj, niezależnie od promptu:
 * - kształt sprawdza schemat, długości obcinamy do limitów szablonu;
 * - pola nagłówków (temat, nadawca, nazwa) tracą znaki sterujące, a nazwa nadawcy także < > " (trafia do nagłówka From);
 * - część lokalna adresu musi spełnić LOCAL_PART_REGEX, inaczej zastępuje ją "powiadomienia";
 * - treść i lekcja przechodzą przez ten sam sanitizer co edycja (jedyny link = link śledzący, bez obrazów i skryptów);
 * - z tekstu znikają adresy stron, domeny, adresy e-mail i numery kont: klient poczty odbiorcy potrafi zamienić goły
 *   adres w tekście na klikalny link, a w symulacji nie może być żadnego prawdziwego adresu poza linkiem śledzącym.
 * Szkic NIE jest zapisywany - admin go poprawia i zapisuje zwykłym POST /phishing/templates (ta sama walidacja).
 */

export interface TemplateDraft {
  name: string;
  subject: string;
  senderName: string;
  senderLocalPart: string;
  bodyHtml: string;
  lessonHtml: string;
}

export type ParsedDraft = { kind: 'draft'; draft: TemplateDraft } | { kind: 'not-an-email' } | { kind: 'invalid' };

// Surowe pola: treść po sanityzacji ma limit 20 tys. znaków, a surowy HTML bywa dłuższy (atrybuty, tagi do wycięcia).
const RAW_LIMIT = 30_000;
const RawDraftSchema = z.object({
  isEmail: z.boolean(),
  name: z.string().max(RAW_LIMIT),
  subject: z.string().max(RAW_LIMIT),
  senderName: z.string().max(RAW_LIMIT),
  senderLocalPart: z.string().max(RAW_LIMIT),
  bodyHtml: z.string().max(RAW_LIMIT),
  lessonHtml: z.string().max(RAW_LIMIT),
});

export const DEFAULT_DRAFT_NAME = 'Szablon ze zrzutu maila';
export const DEFAULT_SENDER_NAME = 'Powiadomienia';
export const DEFAULT_LOCAL_PART = 'powiadomienia';

export const REDACTED_URL = '[adres strony]';
export const REDACTED_EMAIL = '[adres e-mail]';
export const REDACTED_ACCOUNT = '[numer konta]';
export const REDACTED_PHONE = '[numer telefonu]';

const CONTROL_CHARS = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu;
// Wszystkie wzorce mają ograniczone kwantyfikatory i start tylko na granicy "słowa" (lookbehind) - wejście to wynik modelu,
// więc nieograniczone powtórzenia dawałyby czas kwadratowy (ReDoS) na spreparowanym tekście (code review D-284).
const EMAIL = /(?<![\p{L}\p{N}._%+-])[\p{L}\p{N}._%+-]{1,64}@(?:[\p{L}\p{N}-]{1,63}\.){1,10}\p{L}{2,24}(?![\p{L}\p{N}])/gu;
const URL = /(?<![\p{L}\p{N}])(?:https?:\/\/|ftp:\/\/|www\.)[^\s<>"]{1,2000}/giu;
// Adres IPv4 (z opcjonalną ścieżką), np. "192.0.2.10/login".
const IPV4 = /(?<![\p{N}.])(?:\d{1,3}\.){3}\d{1,3}(?::\d{1,5})?(?:\/[^\s<>"]{0,2000})?/gu;
// Goła domena z DOWOLNĄ końcówką z co najmniej 2 liter (np. "bit.ly/abc", "bank-weryfikacja.com"), z opcjonalną ścieżką:
// klienci poczty linkują i takie. Fałszywe trafienia (np. "itd.Zespół" bez spacji) w fikcyjnym mailu nie szkodzą.
const BARE_DOMAIN =
  /(?<![\p{L}\p{N}.-])(?:[\p{L}\p{N}](?:[\p{L}\p{N}-]{0,61}[\p{L}\p{N}])?\.){1,10}\p{L}{2,24}(?![\p{L}\p{N}])(?:\/[^\s<>"]{0,2000})?/gu;
// Numer konta: IBAN (2 litery + cyfry z odstępami) albo 26 cyfr polskiego NRB, z odstępami lub bez.
const ACCOUNT = /\b(?:[A-Z]{2}\d{2}(?:[ ]?[\dA-Z]{4}){3,7}(?:[ ]?[\dA-Z]{1,4})?|\d{2}(?:[ ]?\d{4}){6})\b/g;
// Kandydat na numer telefonu: cyfry z odstępami, myślnikami, nawiasami i opcjonalnym "+"; numerem jest dopiero ciąg
// 9-15 cyfr (daty "12.12.2026", kwoty i numery przesyłek "PL48211937" zostają). Klienci mobilni robią z niego link tel:.
const PHONE_CANDIDATE = /(?<![\p{L}\p{N}])(?:\+|\()?\d[\d ()-]{7,30}\d(?![\p{L}\p{N}])/gu;

function redactPhone(match: string): string {
  const digits = match.replace(/\D/g, '').length;
  return digits >= 9 && digits <= 15 ? REDACTED_PHONE : match;
}

/** Wycina z tekstu (także HTML po sanityzacji - atrybut linku śledzącego nie pasuje do żadnego wzorca) prawdziwe adresy i numery. */
export function redactAddresses(text: string): string {
  return text
    .replace(EMAIL, REDACTED_EMAIL)
    .replace(URL, REDACTED_URL)
    .replace(IPV4, REDACTED_URL)
    .replace(BARE_DOMAIN, REDACTED_URL)
    .replace(ACCOUNT, REDACTED_ACCOUNT)
    .replace(PHONE_CANDIDATE, redactPhone);
}

function headerField(value: string, max: number, extra?: RegExp): string {
  // Przycięcie PRZED redakcją (z zapasem na znaki sterujące i odstępy): regexy nie widzą dłuższego tekstu niż potrzeba.
  let cleaned = redactAddresses(value.slice(0, max * 2).replace(CONTROL_CHARS, ' '));
  if (extra) cleaned = cleaned.replace(extra, '');
  return cleaned.replace(/\s+/g, ' ').trim().slice(0, max).trim();
}

/** Część lokalna z dowolnego tekstu: bez polskich znaków, małe litery, tylko [a-z0-9._-], bez ".." i końcowej interpunkcji. */
export function normalizeLocalPart(value: string): string {
  const candidate = value
    .split('@')[0]
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/ł/g, 'l')
    .replace(/Ł/g, 'l')
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/\.{2,}/g, '.')
    .replace(/^[._-]+|[._-]+$/g, '')
    .slice(0, TEMPLATE_LIMITS.localPart)
    .replace(/[._-]+$/g, '');
  return LOCAL_PART_REGEX.test(candidate) ? candidate : DEFAULT_LOCAL_PART;
}

export function parseDraft(json: string): ParsedDraft {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return { kind: 'invalid' };
  }
  const parsed = RawDraftSchema.safeParse(raw);
  if (!parsed.success) {
    return { kind: 'invalid' };
  }
  const value = parsed.data;
  if (!value.isEmail) {
    return { kind: 'not-an-email' };
  }

  const subject = headerField(value.subject, TEMPLATE_LIMITS.subject);
  const sanitizedBody = sanitizeTemplateBody(value.bodyHtml);
  const sanitizedLesson = sanitizeLessonHtml(value.lessonHtml);
  // Długość sprawdzana PRZED redakcją (regexy widzą najwyżej limit szablonu) i jeszcze raz po niej (znacznik bywa
  // dłuższy niż wycięty adres).
  if (sanitizedBody.length > TEMPLATE_LIMITS.body || sanitizedLesson.length > TEMPLATE_LIMITS.lesson) {
    return { kind: 'invalid' };
  }
  const bodyHtml = redactAddresses(sanitizedBody);
  const lessonHtml = redactAddresses(sanitizedLesson);
  // Bez tematu, linku śledzącego albo lekcji szkic nie nadaje się do zapisu - zamiast pół-szablonu: błąd generowania.
  if (
    subject.length < 2 ||
    !hasTrackingLink(bodyHtml) ||
    bodyHtml.length > TEMPLATE_LIMITS.body ||
    lessonHtml.length < 10 ||
    lessonHtml.length > TEMPLATE_LIMITS.lesson
  ) {
    return { kind: 'invalid' };
  }

  const name = headerField(value.name, TEMPLATE_LIMITS.name);
  const senderName = headerField(value.senderName, TEMPLATE_LIMITS.senderName, /[<>"]/g);
  return {
    kind: 'draft',
    draft: {
      name: name.length >= 2 ? name : DEFAULT_DRAFT_NAME,
      subject,
      senderName: senderName.length >= 2 ? senderName : DEFAULT_SENDER_NAME,
      senderLocalPart: normalizeLocalPart(value.senderLocalPart),
      bodyHtml,
      lessonHtml,
    },
  };
}
