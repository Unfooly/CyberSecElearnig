/** Wynik oceny AI dla okienka (D-288). Okienko łączy go z regułami: poziom końcowy = wyższy z dwóch. */
export interface MailAnalysisResult {
  level: 'low' | 'medium' | 'high';
  reasons: string[];
}

const LEVELS = new Set(['low', 'medium', 'high']);
export const MAX_REASONS = 4;
export const MAX_REASON_LENGTH = 300;

/**
 * Odpowiedź modelu jest NIEZAUFANA (model czytał treść od atakującego): stały zbiór poziomów, najwyżej 4 powody, każdy przycięty,
 * bez znaków sterujących i formatujących. Tekst trafia do okienka wyłącznie przez textContent. Zła odpowiedź = null (błąd 422).
 */
export function parseMailAnalysis(json: string): MailAnalysisResult | null {
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    return null;
  }
  if (!value || typeof value !== 'object') return null;
  const { level, reasons } = value as { level?: unknown; reasons?: unknown };
  if (typeof level !== 'string' || !LEVELS.has(level) || !Array.isArray(reasons)) return null;
  const cleaned = reasons
    .filter((reason): reason is string => typeof reason === 'string')
    // Przycięcie PRZED czyszczeniem: wzorce mają koszt rosnący z długością tekstu, a powód i tak ma najwyżej 300 znaków.
    .map((reason) => scrubReason(reason.slice(0, 1000).replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu, ' ')).replace(/\s+/g, ' ').trim())
    // Przy „low” zdanie uspokajające („nadawca potwierdzony”) mogło zostać podsunięte przez treść maila - nie pokazujemy go.
    .filter((reason) => reason.length > 0 && !(level === 'low' && REASSURING.test(reason)))
    .slice(0, MAX_REASONS)
    .map((reason) => (reason.length > MAX_REASON_LENGTH ? `${reason.slice(0, MAX_REASON_LENGTH - 1)}…` : reason));
  if (cleaned.length === 0) {
    // Fail-closed: bez powodów poziom wysoki/średni to błąd odpowiedzi; przy „low” stały tekst.
    return level === 'low' ? { level: 'low', reasons: [LOW_FALLBACK_REASON] } : null;
  }
  return { level: level as MailAnalysisResult['level'], reasons: cleaned };
}

export const LOW_FALLBACK_REASON = 'Nie znalazłem w tej wiadomości typowych oznak phishingu.';
const REASSURING = /bezpieczn|zweryfikowan|potwierdzon|zaufan|oficjaln|autentyczn|legaln|wiarygodn|safe|verified|legitimate|trusted/iu;

/**
 * Powody wyświetla zaufany interfejs Unfooly, a model czytał treść od atakującego: z powodów wycinamy adresy stron, domeny, e-maile,
 * numery telefonów i rachunków (atakujący mógłby przez model podsunąć „zadzwoń pod …” albo „oficjalna strona …”).
 */
export function scrubReason(text: string): string {
  return text
    .replace(/\b(?:https?:\/\/|hxxps?:\/\/|www\.)\S+/giu, '[adres]')
    .replace(/[\p{L}\p{N}._%+'-]+@[\p{L}\p{N}.-]+\.\p{L}{2,}/gu, '[adres e-mail]')
    // Dowolna domena (człony od 2 znaków, więc „m.in.” zostaje), także zapisy „evil[.]com” i „evil (kropka) com”.
    .replace(/(?:[\p{L}\p{N}-]{2,}(?:\.|\[\.\]|\s?\(kropka\)\s?))+\p{L}{2,}(?![\p{L}\p{N}])\S*/giu, '[adres]')
    .replace(/\b[A-Z]{2}\d{2}(?:[ ]?[0-9A-Z]{4}){3,7}(?:[ ]?[0-9A-Z]{1,4})?\b/g, '[numer rachunku]')
    // Daty (2026-12-08, 08.12.2026) zostają - to nie numery telefonów.
    .replace(/(?:\+|\b)(?!\d{4}-\d{2}-\d{2}\b)\d[\d ()-]{5,}\d\b/g, '[numer]');
}
