import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { ACCESS_TOKEN_COOKIE, API_URL } from '@/lib/config';
import { apiFetch } from '@/lib/api-fetch';
import { isSameOriginRequest } from '@/lib/bff';
import { entraStartResponse } from '@/lib/entra-flow-cookie';

// Podłączenie dzierżawy Microsoft (ORG_ADMIN, D-322): jak proxyAuthenticated (same-origin, token z ciasteczka), ale bilet przepływu
// trafia do ciasteczka httpOnly, a przeglądarka dostaje tylko adres Microsoftu. Bilet API wiąże z tą organizacją i tym administratorem.
export async function POST() {
  if (!isSameOriginRequest()) {
    return NextResponse.json({ message: 'Niedozwolone żądanie.' }, { status: 403 });
  }
  const accessToken = cookies().get(ACCESS_TOKEN_COOKIE)?.value;
  if (!accessToken) {
    return NextResponse.json({ message: 'Wymagane zalogowanie.' }, { status: 401 });
  }
  let backendResponse: Response;
  try {
    backendResponse = await apiFetch(`${API_URL}/organization/sso/connect/start`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: 'no-store',
    });
  } catch (error) {
    console.error('Nie udało się połączyć z apps/api (POST /organization/sso/connect/start):', (error as Error).message);
    return NextResponse.json({ message: 'Nie udało się połączyć z serwerem. Spróbuj ponownie później.' }, { status: 502 });
  }
  return entraStartResponse('connect', backendResponse);
}
