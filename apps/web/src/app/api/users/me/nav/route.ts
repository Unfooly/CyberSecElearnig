import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { ACCESS_TOKEN_COOKIE, API_URL } from '@/lib/config';
import { apiFetch } from '@/lib/api-fetch';
import { sanitizeNavSummary } from '@/lib/nav-summary';

// Proxy do apps/api dla menu bocznego (D-298): imię, inicjał nazwiska, poziom WŁASNEGO konta i licznik nowych zgłoszeń (tylko admin).
// Komponent kliencki nie czyta httpOnly cookie ani nie zna API_URL. Tylko GET, bez parametrów: backend bierze użytkownika z tokena.
export async function GET() {
  const accessToken = cookies().get(ACCESS_TOKEN_COOKIE)?.value;
  if (!accessToken) {
    return NextResponse.json({ message: 'Wymagane zalogowanie.' }, { status: 401 });
  }
  try {
    const backendResponse = await apiFetch(`${API_URL}/users/me/nav`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: 'no-store',
    });
    const data = await backendResponse.json().catch(() => null);
    if (!backendResponse.ok) {
      // Błąd też przez białą listę: tylko komunikat i kod (np. ORGANIZATION_PENDING_DOMAIN_VERIFICATION).
      const source = (data ?? {}) as Record<string, unknown>;
      const pick = (value: unknown) => (typeof value === 'string' ? value : undefined);
      return NextResponse.json({ message: pick(source.message), code: pick(source.code) }, { status: backendResponse.status });
    }
    // Do przeglądarki wyłącznie znane pola (biała lista), no-store - dane osobowe nie zostają w cache.
    return NextResponse.json(sanitizeNavSummary(data), { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('Nie udało się połączyć z apps/api przy pobieraniu menu:', (error as Error).message);
    return NextResponse.json({ message: 'Nie udało się połączyć z serwerem.' }, { status: 502 });
  }
}
