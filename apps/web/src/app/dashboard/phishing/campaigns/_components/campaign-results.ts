import type { Campaign, CampaignListResult } from '@/lib/phishing-types';

// Wspólne reguły wyniku kampanii na liście i w kartach nad nią (D-293, D-333). JEDNO źródło warunku prywatności: karty sumują wyłącznie
// to, co pokazują wiersze - wynik ukryty progiem minimalnej liczebności nie może trafić do żadnej sumy. Moduł bez 'use client'.

/** Wynik do pokazania - albo null, gdy kampania się nie zaczęła, API go ukryło (próg) lub migawka jeszcze nie zna kampanii. */
export function shownResult({ status, results }: Campaign): CampaignListResult | null {
  if (status === 'SCHEDULED') return null;
  return results && !results.insufficientData && results.delivered !== null ? results : null;
}

/** Nic nie wyszło - ani potwierdzone, ani niepewne (timeout dostawcy mógł jednak dostarczyć część wiadomości). */
export function nothingSent({ counts }: Campaign): boolean {
  return counts.sent === 0 && counts.uncertain === 0;
}

/** Próg minimalnej liczebności wyników (API podaje go w `results.minGroupSize`; ta wartość tylko na wypadek braku pola). */
export const FALLBACK_MIN_GROUP = 3;

/**
 * Kampania testowa (pigułka „Test”, „Ukryj testowe” - D-353): mniej odbiorców niż próg liczebności, więc jej wyników i tak nie pokazujemy.
 * Reguła z liczby odbiorców, nie z nazwy - bez osobnego pola w bazie.
 */
export function isTestCampaign({ counts, results }: Campaign): boolean {
  return counts.total < (results?.minGroupSize ?? FALLBACK_MIN_GROUP);
}

/** Procent zaokrąglony do liczby całkowitej (18); null bez dostarczonych wiadomości. */
export function percentOf(part: number, whole: number | null): number | null {
  return whole && whole > 0 ? Math.round((part / whole) * 100) : null;
}
