import { NextRequest, NextResponse } from 'next/server';
import { proxyAuthenticated } from '@/lib/bff';
import { isSafeId } from '@/lib/safe-id';

// Osoby, którym przypisano ścieżkę, z postępem i gotowością certyfikatu (D-236). Identyfikator po isSafeId; uprawnienia (ORG_ADMIN) i filtr
// po organizacji egzekwuje apps/api (GET /certificates/paths/:id/people).
export async function GET(_request: NextRequest, { params }: { params: { id: string } }) {
  if (!isSafeId(params.id)) return NextResponse.json({ message: 'Nieprawidłowy identyfikator.' }, { status: 400 });
  const response = await proxyAuthenticated('GET', `/certificates/paths/${params.id}/people`);
  response.headers.set('Cache-Control', 'no-store');
  return response;
}
