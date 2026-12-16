import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { ACCESS_TOKEN_COOKIE, API_URL } from '@/lib/config';
import { apiFetch } from '@/lib/api-fetch';

// Proxy server-side do GET /dashboard/calendar?month=YYYY-MM (D-350, strzałki miesięcy w kalendarzu symulacji). Przekazujemy tylko
// `month`; format i zakres sprawdza backend. Dane organizacji - każda odpowiedź z `Cache-Control: no-store`.
const NO_STORE = { 'Cache-Control': 'no-store' };

export async function GET(request: NextRequest) {
  const accessToken = cookies().get(ACCESS_TOKEN_COOKIE)?.value;
  if (!accessToken) {
    return NextResponse.json({ message: 'Wymagane zalogowanie.' }, { status: 401, headers: NO_STORE });
  }

  const params = new URLSearchParams({ month: request.nextUrl.searchParams.get('month') ?? '' });
  let backendResponse: Response;
  try {
    backendResponse = await apiFetch(`${API_URL}/dashboard/calendar?${params.toString()}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: 'no-store',
    });
  } catch (error) {
    console.error('Nie udało się połączyć z apps/api przy pobieraniu kalendarza symulacji:', (error as Error).message);
    return NextResponse.json(
      { message: 'Nie udało się połączyć z serwerem. Spróbuj ponownie później.' },
      { status: 502, headers: NO_STORE },
    );
  }

  const data = await backendResponse.json().catch(() => null);
  return NextResponse.json(data, { status: backendResponse.status, headers: NO_STORE });
}
