// Wynik powrotu od Microsoftu (D-322): trasa /auth/microsoft/callback przekazuje go stałym kodem w adresie (?sso=...), a ekrany
// zamieniają kod na komunikat stąd - nigdy nie wyświetlamy tekstu z adresu.

export type SsoOutcome = 'podlaczono' | 'blad' | 'niedostepne' | 'anulowano' | 'sesja';

/** Sekcja ustawień z kartą „Logowanie kontem Microsoft”. */
export const SSO_SETTINGS_PATH = '/dashboard/settings?sekcja=bezpieczenstwo';

const LOGIN_MESSAGES: Record<Exclude<SsoOutcome, 'podlaczono' | 'sesja'>, string> = {
  blad: 'Nie udało się zalogować kontem Microsoft. Jeśli Twoja firma korzysta z tego logowania, a problem się powtarza, skontaktuj się z administratorem.',
  niedostepne: 'Logowanie kontem Microsoft jest chwilowo niedostępne. Spróbuj ponownie za chwilę.',
  anulowano: 'Logowanie kontem Microsoft zostało przerwane.',
};

const CONNECT_MESSAGES: Record<SsoOutcome, { ok: boolean; text: string }> = {
  podlaczono: { ok: true, text: 'Logowanie kontem Microsoft jest podłączone.' },
  blad: {
    ok: false,
    text: 'Nie udało się podłączyć logowania Microsoft. Zaloguj się kontem Microsoft 365 swojej firmy z adresem w zweryfikowanej domenie organizacji.',
  },
  niedostepne: { ok: false, text: 'Logowanie kontem Microsoft jest chwilowo niedostępne. Spróbuj ponownie za chwilę.' },
  anulowano: { ok: false, text: 'Podłączanie przerwane - nic nie zmieniono.' },
  sesja: { ok: false, text: 'Twoja sesja wygasła w trakcie podłączania. Zaloguj się ponownie i podłącz jeszcze raz.' },
};

// Object.hasOwn, nie `in`: `?sso=__proto__` albo `toString` nie może trafić w prototyp (wywróciłoby ekran).
const isOutcome = (value: unknown): value is SsoOutcome => typeof value === 'string' && Object.hasOwn(CONNECT_MESSAGES, value);

/** Komunikat na ekranie logowania (`?sso=`); nieznana wartość albo wynik tylko z podłączania = brak komunikatu. */
export function ssoLoginMessage(value: unknown): string | null {
  return isOutcome(value) && Object.hasOwn(LOGIN_MESSAGES, value) ? LOGIN_MESSAGES[value as keyof typeof LOGIN_MESSAGES] : null;
}

/** Komunikat w ustawieniach po powrocie z podłączania (`?sso=`); nieznana wartość = brak komunikatu. */
export function ssoConnectMessage(value: unknown): { ok: boolean; text: string } | null {
  return isOutcome(value) ? CONNECT_MESSAGES[value] : null;
}
