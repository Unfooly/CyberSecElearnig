import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { ACCESS_TOKEN_COOKIE, API_URL } from '@/lib/config';
import { apiFetch } from '@/lib/api-fetch';

// Proxy server-side do GET /dashboard/risk-groups/people (D-239): stała ścieżka, bez parametrów od klienta. Dane osobowe - odpowiedź
// z `Cache-Control: no-store`; status i ciało backendu (także 403 z `code: PERSONAL_RESULTS_DISABLED`) przekazane 1:1.
const NO_STORE = { 'Cache-Control': 'no-store' };

export async function GET() {
  const accessToken = cookies().get(ACCESS_TOKEN_COOKIE)?.value;
  if (!accessToken) {
    return NextResponse.json({ message: 'Wymagane zalogowanie.' }, { status: 401, headers: NO_STORE });
  }

  let backendResponse: Response;
  try {
    backendResponse = await apiFetch(`${API_URL}/dashboard/risk-groups/people`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: 'no-store',
    });
  } catch (error) {
    console.error('Nie udało się połączyć z apps/api przy pobieraniu osób w grupach ryzyka:', (error as Error).message);
    return NextResponse.json({ message: 'Nie udało się połączyć z serwerem. Spróbuj ponownie później.' }, { status: 502, headers: NO_STORE });
  }

  const data = await backendResponse.json().catch(() => null);
  return NextResponse.json(data, { status: backendResponse.status, headers: NO_STORE });
}
