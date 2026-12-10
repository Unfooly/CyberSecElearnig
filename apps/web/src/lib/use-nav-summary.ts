'use client';

import { useEffect, useState } from 'react';
import { EMPTY_NAV_SUMMARY, sanitizeNavSummary, type NavSummary } from './nav-summary';

// Ostatnie dane menu w tej karcie, kluczowane e-mailem sesji: AppShell montuje się na każdej stronie, więc bez pamięci wiersz
// użytkownika i licznik migałyby przy każdym przejściu (najpierw e-mail, potem imię). Odświeżane w tle przy każdym montażu.
let cache: { email: string; summary: NavSummary } | null = null;

/** Tylko dla testów. */
export function resetNavSummaryCache() {
  cache = null;
}

/** Dane wiersza użytkownika i licznika menu; błąd albo brak sesji = puste pola (wiersz pokazuje inicjały z e-maila). */
export function useNavSummary(userEmail: string | null): NavSummary {
  const [summary, setSummary] = useState<NavSummary>(() => (userEmail && cache?.email === userEmail ? cache.summary : EMPTY_NAV_SUMMARY));
  useEffect(() => {
    if (!userEmail) return;
    let cancelled = false;
    (async () => {
      try {
        const response = await fetch('/api/users/me/nav');
        const data = response?.ok ? await response.json() : null;
        // Odpowiedź po zmianie sesji (wylogowanie/logowanie w tej karcie) nie trafia ani do widoku, ani do pamięci pod starym e-mailem.
        if (!data || cancelled) return;
        const next = sanitizeNavSummary(data);
        cache = { email: userEmail, summary: next };
        setSummary(next);
      } catch {
        // Bez danych - wiersz zostaje z inicjałami z e-maila (albo z ostatnimi znanymi danymi).
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userEmail]);
  return summary;
}
