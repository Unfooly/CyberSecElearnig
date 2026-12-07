import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { apiFetch } from '@/lib/api-fetch';
import { isSameOriginRequest } from '@/lib/bff';
import { ACCESS_TOKEN_COOKIE, API_URL } from '@/lib/config';

// Ten sam limit co w apps/api (D-284) - za duży plik odrzucamy, zanim pójdzie dalej.
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

/**
 * Szkic szablonu ze zrzutu maila (D-284). Proxy multipart: czytamy FormData przeglądarki i budujemy NOWY FormData do
 * apps/api, wyłącznie z polem `file` (API nie przyjmuje pól tekstowych). Ścieżka API stała. Uprawnienia (ORG_ADMIN,
 * aktywna organizacja), dzienny limit i sprawdzenie obrazu egzekwuje apps/api. Odpowiedź może trwać do ok. 80 s (model).
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  // Trasa zmieniająca stan (zużywa limit) - tylko z naszej własnej strony (CSRF), jak w proxyAuthenticated.
  if (!isSameOriginRequest()) {
    return NextResponse.json({ message: 'Niedozwolone żądanie.' }, { status: 403 });
  }
  const accessToken = cookies().get(ACCESS_TOKEN_COOKIE)?.value;
  if (!accessToken) {
    return NextResponse.json({ message: 'Wymagane zalogowanie.' }, { status: 401 });
  }
  const incoming = await request.formData().catch(() => null);
  const file = incoming?.get('file');
  if (!file || typeof file === 'string') {
    return NextResponse.json({ message: 'Nie przesłano pliku.' }, { status: 400 });
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return NextResponse.json({ message: 'Plik jest za duży (maksymalnie 5 MB).' }, { status: 400 });
  }
  const outgoing = new FormData();
  // Stała nazwa: nazwa pliku z przeglądarki bywa daną osobową („mail od Jana Kowalskiego.png”), a API jej nie potrzebuje.
  outgoing.append('file', file, 'zrzut');

  let backendResponse: Response;
  try {
    backendResponse = await apiFetch(`${API_URL}/phishing/templates/generate`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
      body: outgoing,
      cache: 'no-store',
    });
  } catch (error) {
    console.error('Nie udało się połączyć z apps/api przy generowaniu szkicu szablonu:', (error as Error).message);
    return NextResponse.json({ message: 'Nie udało się połączyć z serwerem. Spróbuj ponownie później.' }, { status: 502 });
  }
  const data = await backendResponse.json().catch(() => null);
  return NextResponse.json(data, { status: backendResponse.status });
}
