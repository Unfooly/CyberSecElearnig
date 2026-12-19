import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { apiFetch } from '@/lib/api-fetch';
import { isSameOriginRequest } from '@/lib/bff';
import { ACCESS_TOKEN_COOKIE, API_URL } from '@/lib/config';
import { MAX_LOGO_UPLOAD_BYTES } from '@/lib/organization-logo';

/**
 * Własne logo organizacji (B-242, D-358) - jak avatar (D-067): obraz MUSI iść przez nasz origin (CSP `img-src 'self'`), a o tym, czyje
 * logo wolno pobrać albo zmienić, decyduje WYŁĄCZNIE apps/api (organizacja z tokenu - w adresie nie ma identyfikatora organizacji).
 */

const unauthorized = () => NextResponse.json({ message: 'Wymagane zalogowanie.' }, { status: 401 });
const forbidden = () => NextResponse.json({ message: 'Niedozwolone żądanie.' }, { status: 403 });
const unreachable = () => NextResponse.json({ message: 'Nie udało się połączyć z serwerem. Spróbuj ponownie później.' }, { status: 502 });

export async function uploadOrganizationLogo(request: NextRequest): Promise<NextResponse> {
  // Trasa zmieniająca stan: tylko żądania z naszej własnej strony (CSRF), jak w proxyAuthenticated.
  if (!isSameOriginRequest()) return forbidden();
  const accessToken = cookies().get(ACCESS_TOKEN_COOKIE)?.value;
  if (!accessToken) return unauthorized();

  // Zadeklarowany rozmiar ponad limit (plik + narzut multipart) odrzucamy, zanim wczytamy treść żądania do pamięci.
  const declared = Number(request.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > MAX_LOGO_UPLOAD_BYTES + 64 * 1024) {
    return NextResponse.json({ message: 'Plik jest za duży (maksymalnie 2 MB).' }, { status: 400 });
  }

  const incoming = await request.formData().catch(() => null);
  const file = incoming?.get('file');
  if (!file || typeof file === 'string') {
    return NextResponse.json({ message: 'Brak pliku w żądaniu.' }, { status: 400 });
  }
  if (file.size > MAX_LOGO_UPLOAD_BYTES) {
    return NextResponse.json({ message: 'Plik jest za duży (maksymalnie 2 MB).' }, { status: 400 });
  }

  // Do API idzie wyłącznie plik - żadne inne pole formularza.
  const outgoing = new FormData();
  outgoing.append('file', file, 'logo');

  let backendResponse: Response;
  try {
    backendResponse = await apiFetch(`${API_URL}/organization/logo`, { method: 'POST', headers: { Authorization: `Bearer ${accessToken}` }, body: outgoing });
  } catch (error) {
    console.error('Nie udało się połączyć z apps/api przy wgrywaniu logo:', (error as Error).message);
    return unreachable();
  }
  const data = await backendResponse.json().catch(() => null);
  return NextResponse.json(data, { status: backendResponse.status });
}

export async function deleteOrganizationLogo(): Promise<NextResponse> {
  if (!isSameOriginRequest()) return forbidden();
  const accessToken = cookies().get(ACCESS_TOKEN_COOKIE)?.value;
  if (!accessToken) return unauthorized();

  let backendResponse: Response;
  try {
    backendResponse = await apiFetch(`${API_URL}/organization/logo`, { method: 'DELETE', headers: { Authorization: `Bearer ${accessToken}` }, cache: 'no-store' });
  } catch (error) {
    console.error('Nie udało się połączyć z apps/api przy usuwaniu logo:', (error as Error).message);
    return unreachable();
  }
  if (backendResponse.status === 204) return new NextResponse(null, { status: 204 });
  const data = await backendResponse.json().catch(() => null);
  return NextResponse.json(data, { status: backendResponse.status });
}

export async function getOrganizationLogo(): Promise<NextResponse> {
  const accessToken = cookies().get(ACCESS_TOKEN_COOKIE)?.value;
  if (!accessToken) return unauthorized();

  let backendResponse: Response;
  try {
    backendResponse = await apiFetch(`${API_URL}/organization/logo`, { headers: { Authorization: `Bearer ${accessToken}` }, cache: 'no-store' });
  } catch (error) {
    console.error('Nie udało się połączyć z apps/api przy pobieraniu logo:', (error as Error).message);
    return unreachable();
  }
  if (!backendResponse.ok) {
    // Błąd przechodzi jako JSON, nigdy jako obraz (strona pokazuje wtedy inicjały).
    const data = await backendResponse.json().catch(() => null);
    return NextResponse.json(data ?? { message: 'Nie udało się pobrać logo.' }, { status: backendResponse.status });
  }
  return new NextResponse(await backendResponse.arrayBuffer(), {
    status: 200,
    headers: {
      // Typ ustalamy sami: API zapisuje wyłącznie PNG zakodowany od nowa - nagłówek z odpowiedzi nie decyduje o tym, co poda przeglądarka.
      'Content-Type': 'image/png',
      // Adres ma skrót treści, więc krótki cache w przeglądarce nie pokaże starego logo po zmianie; nigdy w cache współdzielonym.
      'Cache-Control': 'private, max-age=300',
      'X-Content-Type-Options': 'nosniff',
      'Content-Disposition': 'inline',
    },
  });
}
