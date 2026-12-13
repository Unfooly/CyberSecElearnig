import { NextResponse } from 'next/server';
import type { CookieJar } from './auth-cookies';

// Logowanie kontem Microsoft (D-322, wymagania dla panelu: D-324 pkt 7). Bilet przepływu (zaszyfrowany stan z apps/api) trzymamy
// WYŁĄCZNIE w tym ciasteczku: httpOnly, SameSite=Lax (powrót od Microsoftu to nawigacja GET najwyższego poziomu z innej witryny),
// 10 minut, kasowane przy powrocie. Nigdy w adresie, w body z przeglądarki ani w localStorage - inaczej login CSRF (cudzy code/state
// z cudzym biletem). Prefiks __Host- (tylko HTTPS, bez Domain, Path=/) blokuje podrzucenie ciasteczka z sąsiedniej subdomeny; w lokalnym
// dev (http://localhost) przeglądarka odrzuciłaby __Host- bez Secure, więc tam zwykła nazwa (jak `secure` w auth-cookies.ts - wartość
// NODE_ENV jest zamrażana przy `next build`).

const PRODUCTION = process.env.NODE_ENV === 'production';

export const ENTRA_FLOW_COOKIE = PRODUCTION ? '__Host-entra_flow' : 'entra_flow';
export const ENTRA_FLOW_MAX_AGE_SECONDS = 10 * 60;

/** Logowanie (ekran logowania) albo podłączenie dzierżawy (Ustawienia, ORG_ADMIN). Tryb rozstrzyga i tak bilet po stronie API. */
export type EntraFlowMode = 'login' | 'connect';

const MICROSOFT_LOGIN_HOST = 'login.microsoftonline.com';

const TICKET_FORMAT = /^[A-Za-z0-9_-]{1,2048}$/;

const cookieOptions = { httpOnly: true, secure: PRODUCTION, sameSite: 'lax' as const, path: '/' };

export function setEntraFlowCookie(jar: CookieJar, mode: EntraFlowMode, ticket: string): void {
  jar.set(ENTRA_FLOW_COOKIE, `${mode}.${ticket}`, { ...cookieOptions, maxAge: ENTRA_FLOW_MAX_AGE_SECONDS });
}

export function clearEntraFlowCookie(jar: CookieJar): void {
  jar.set(ENTRA_FLOW_COOKIE, '', { ...cookieOptions, maxAge: 0 });
}

/** Wartość ciasteczka → tryb i bilet; zły kształt = null. */
export function parseEntraFlowCookie(value: string | undefined): { mode: EntraFlowMode; ticket: string } | null {
  if (!value) return null;
  const separator = value.indexOf('.');
  const mode = value.slice(0, separator);
  const ticket = value.slice(separator + 1);
  if (separator < 0 || (mode !== 'login' && mode !== 'connect') || !TICKET_FORMAT.test(ticket)) return null;
  return { mode, ticket };
}

/** Odpowiedź startu przepływu z apps/api → adres Microsoftu i bilet; zły kształt = null. */
export function parseEntraStart(data: unknown): { authorizationUrl: string; ticket: string } | null {
  const candidate = data as { authorizationUrl?: unknown; ticket?: unknown } | null;
  if (typeof candidate?.authorizationUrl !== 'string' || typeof candidate.ticket !== 'string' || !TICKET_FORMAT.test(candidate.ticket)) {
    return null;
  }
  try {
    const url = new URL(candidate.authorizationUrl);
    // W produkcji wyłącznie strona logowania Microsoftu (obrona w głąb - adres pochodzi z naszego API); lokalnie także inny serwer
    // (ENTRA_AUTHORITY_URL w testach API), http lub https.
    if (PRODUCTION ? url.protocol !== 'https:' || url.host !== MICROSOFT_LOGIN_HOST : url.protocol !== 'https:' && url.protocol !== 'http:') {
      return null;
    }
  } catch {
    return null;
  }
  return { authorizationUrl: candidate.authorizationUrl, ticket: candidate.ticket };
}

/**
 * Wspólna odpowiedź tras startu: bilet do ciasteczka, przeglądarka dostaje tylko adres Microsoftu (sama tam przechodzi). Błąd API
 * (np. 503 SSO_UNAVAILABLE, 409 SSO_ALREADY_CONNECTED) przechodzi ze statusem i kodem; zły kształt = 502.
 */
export async function entraStartResponse(mode: EntraFlowMode, backendResponse: Response): Promise<NextResponse> {
  const data = await backendResponse.json().catch(() => null);
  if (!backendResponse.ok) {
    return NextResponse.json(
      { message: data?.message ?? 'Logowanie kontem Microsoft jest chwilowo niedostępne.', code: data?.code },
      { status: backendResponse.status, headers: { 'Cache-Control': 'no-store' } },
    );
  }
  const start = parseEntraStart(data);
  if (!start) {
    console.error('Odpowiedź startu logowania Microsoft z apps/api ma nieoczekiwany kształt.');
    return NextResponse.json({ message: 'Logowanie kontem Microsoft jest chwilowo niedostępne.' }, { status: 502 });
  }
  const response = NextResponse.json({ authorizationUrl: start.authorizationUrl }, { headers: { 'Cache-Control': 'no-store' } });
  setEntraFlowCookie(response.cookies, mode, start.ticket);
  return response;
}
