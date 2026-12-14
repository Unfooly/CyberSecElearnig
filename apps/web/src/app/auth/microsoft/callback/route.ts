import { NextRequest, NextResponse } from 'next/server';
import { API_URL, ACCESS_TOKEN_COOKIE } from '@/lib/config';
import { apiFetch } from '@/lib/api-fetch';
import { setAuthCookies } from '@/lib/auth-cookies';
import { decodeJwtPayload } from '@/lib/jwt';
import { homePathForRole } from '@/lib/home-path';
import { clearEntraFlowCookie, ENTRA_FLOW_COOKIE, parseEntraFlowCookie } from '@/lib/entra-flow-cookie';
import { SSO_SETTINGS_PATH, type SsoOutcome } from '@/lib/sso-outcome';

// Powrót od Microsoftu (Redirect URI aplikacji w Azure: <FRONTEND_URL>/auth/microsoft/callback, D-322). Nawigacja GET z innej witryny,
// więc bez kontroli Origin: przed login CSRF chroni bilet z ciasteczka httpOnly (ustawia go wyłącznie nasza trasa startu), z którym API
// porównuje `state`, a bilet podłączenia API wiąże z organizacją i administratorem, który je rozpoczął. Ciasteczko kasujemy przy każdym
// powrocie (sukces i porażka). Wynik przekazujemy stałym kodem w adresie (?sso=...) - nigdy treścią komunikatu z API ani z Microsoftu.

// Przekierowanie WZGLĘDNE (`Location: /ścieżka`): w obrazie standalone za reverse proxy `request.url` trasy to wewnętrzny adres nasłuchu
// (`https://0.0.0.0:3000/...`), nie adres z paska przeglądarki - bezwzględny adres z niego wysłałby osobę donikąd. Przeglądarka rozwiązuje
// ścieżkę względem adresu, na którym jest (RFC 9110). `path` to zawsze stała ścieżka zaczynająca się od jednego `/` (bez `//`).
function redirectTo(path: string): NextResponse {
  const response = new NextResponse(null, { status: 303, headers: { Location: path } });
  clearEntraFlowCookie(response.cookies);
  // Adres powrotu zawiera kod Microsoftu - bez Referera do kolejnej strony.
  response.headers.set('Referrer-Policy', 'no-referrer');
  response.headers.set('Cache-Control', 'no-store');
  return response;
}

const loginResult = (outcome: SsoOutcome) => redirectTo(`/login?sso=${outcome}`);
const connectResult = (outcome: SsoOutcome) => redirectTo(`${SSO_SETTINGS_PATH}&sso=${outcome}`);

const failure = (status: number, code: unknown): SsoOutcome => (status === 503 || code === 'SSO_UNAVAILABLE' ? 'niedostepne' : 'blad');

export async function GET(request: NextRequest) {
  const flow = parseEntraFlowCookie(request.cookies.get(ENTRA_FLOW_COOKIE)?.value);
  // Brak albo wygasłe ciasteczko (np. ponad 10 minut u Microsoftu, inna przeglądarka): zaczynamy od ekranu logowania.
  if (!flow) {
    return loginResult('blad');
  }
  const result = flow.mode === 'connect' ? connectResult : loginResult;

  const params = request.nextUrl.searchParams;
  // Microsoft zwraca `error` np. gdy osoba zamknie wybór konta albo odmówi zgody.
  if (params.get('error')) {
    return result('anulowano');
  }
  const code = params.get('code');
  const state = params.get('state');
  if (!code || !state) {
    return result('blad');
  }
  const body = JSON.stringify({ code, state, ticket: flow.ticket });

  if (flow.mode === 'connect') {
    const accessToken = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;
    if (!accessToken) {
      return loginResult('blad');
    }
    try {
      const response = await apiFetch(`${API_URL}/organization/sso/connect/callback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
        body,
        cache: 'no-store',
      });
      if (response.ok) {
        return connectResult('podlaczono');
      }
      // 401 = wygasła sesja administratora (access token 15 min, ta trasa go nie odświeża), nie błąd dzierżawy.
      if (response.status === 401) {
        return connectResult('sesja');
      }
      const data = await response.json().catch(() => null);
      return connectResult(failure(response.status, data?.code));
    } catch (error) {
      console.error('Nie udało się połączyć z apps/api (POST /organization/sso/connect/callback):', (error as Error).message);
      return connectResult('niedostepne');
    }
  }

  let response: Response;
  try {
    response = await apiFetch(`${API_URL}/auth/entra/callback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      cache: 'no-store',
    });
  } catch (error) {
    console.error('Nie udało się połączyć z apps/api (POST /auth/entra/callback):', (error as Error).message);
    return loginResult('niedostepne');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    return loginResult(failure(response.status, data?.code));
  }
  if (typeof data?.accessToken !== 'string' || typeof data?.refreshToken !== 'string') {
    console.error('Odpowiedź /auth/entra/callback z apps/api ma nieoczekiwany kształt.');
    return loginResult('niedostepne');
  }
  // Organizacja PENDING nie loguje się przez Microsoft (API), więc bez ekranu weryfikacji domeny - strona startowa roli.
  const success = redirectTo(homePathForRole(decodeJwtPayload(data.accessToken)?.role));
  setAuthCookies(success.cookies, { accessToken: data.accessToken, refreshToken: data.refreshToken });
  return success;
}
