import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { ACCESS_TOKEN_COOKIE, API_URL } from '@/lib/config';
import { apiFetch } from '@/lib/api-fetch';
import { isSafeId } from '@/lib/safe-id';

// PDF certyfikatu ukończenia ścieżki szkoleń (D-234, D-236): stała ścieżka po stronie serwera (identyfikator zapisu ścieżki tylko po
// isSafeId), token z httpOnly cookie. Sukces - same bajty PDF z typem i nazwą pliku z API; błąd - JSON z API (komunikat dla przycisku).
// Uprawnienia egzekwuje apps/api.
const NO_STORE = { 'Cache-Control': 'private, no-store' };

export async function GET(_request: Request, { params }: { params: { enrollmentId: string } }) {
  if (!isSafeId(params.enrollmentId)) {
    return NextResponse.json({ message: 'Nieprawidłowy identyfikator.' }, { status: 400, headers: NO_STORE });
  }
  const accessToken = cookies().get(ACCESS_TOKEN_COOKIE)?.value;
  if (!accessToken) {
    return NextResponse.json({ message: 'Wymagane zalogowanie.' }, { status: 401, headers: NO_STORE });
  }

  let backendResponse: Response;
  try {
    backendResponse = await apiFetch(`${API_URL}/certificates/enrollments/${params.enrollmentId}/pdf`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: 'no-store',
    });
  } catch (error) {
    console.error('Nie udało się połączyć z apps/api przy pobieraniu certyfikatu:', (error as Error).message);
    return NextResponse.json({ message: 'Nie udało się połączyć z serwerem. Spróbuj ponownie później.' }, { status: 502, headers: NO_STORE });
  }

  if (!backendResponse.ok || !(backendResponse.headers.get('content-type') ?? '').startsWith('application/pdf')) {
    const data = await backendResponse.json().catch(() => null);
    return NextResponse.json(data ?? { message: 'Nie udało się pobrać certyfikatu.' }, { status: backendResponse.ok ? 502 : backendResponse.status, headers: NO_STORE });
  }

  // Nazwa pliku tylko w znanym formacie (numer certyfikatu) - nie przepisujemy dowolnego nagłówka z odpowiedzi.
  const disposition = backendResponse.headers.get('content-disposition') ?? '';
  const filename = /filename="(certyfikat-UNF-\d{4}-[A-Z0-9]{8}\.pdf)"/.exec(disposition)?.[1] ?? 'certyfikat.pdf';
  return new NextResponse(await backendResponse.arrayBuffer(), {
    status: 200,
    headers: { ...NO_STORE, 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${filename}"`, 'X-Content-Type-Options': 'nosniff' },
  });
}
