import { NextRequest, NextResponse } from 'next/server';
import { proxyAuthenticated } from '@/lib/bff';

// „Pokaż starsze” na osi czasu osiągnięć (D-307): następna strona WŁASNEJ osi. Do API idzie wyłącznie kursor z poprzedniej odpowiedzi;
// jego format sprawdza API (400), BFF odcina tylko wyraźnie złe żądania. Użytkownik i organizacja tylko z tokena.
export async function GET(request: NextRequest) {
  const before = request.nextUrl.searchParams.get('before');
  if (before !== null && (before.length === 0 || before.length > 120)) {
    return NextResponse.json({ message: 'Nieprawidłowe dane.' }, { status: 400 });
  }
  return proxyAuthenticated('GET', before === null ? '/gamification/activity' : `/gamification/activity?before=${encodeURIComponent(before)}`);
}
