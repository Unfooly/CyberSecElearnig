import { NextResponse } from 'next/server';
import { API_URL } from '@/lib/config';
import { apiFetch } from '@/lib/api-fetch';
import { isSameOriginRequest } from '@/lib/bff';
import { entraStartResponse } from '@/lib/entra-flow-cookie';

// „Zaloguj kontem Microsoft” (D-322): start przepływu w apps/api, bilet do ciasteczka httpOnly, przeglądarka dostaje adres Microsoftu.
// Bez sesji, ale tylko z naszej strony (obca strona nie nadpisze ciasteczka przepływu ani nie zużyje limitu). apiFetch przekazuje adres
// klienta - limit 10/min liczony per osoba, nie wspólnie dla wszystkich (D-324 pkt 7).
export async function POST() {
  if (!isSameOriginRequest()) {
    return NextResponse.json({ message: 'Niedozwolone żądanie.' }, { status: 403 });
  }
  let backendResponse: Response;
  try {
    backendResponse = await apiFetch(`${API_URL}/auth/entra/start`, { method: 'POST', cache: 'no-store' });
  } catch (error) {
    console.error('Nie udało się połączyć z apps/api (POST /auth/entra/start):', (error as Error).message);
    return NextResponse.json({ message: 'Nie udało się połączyć z serwerem. Spróbuj ponownie później.' }, { status: 502 });
  }
  return entraStartResponse('login', backendResponse);
}
