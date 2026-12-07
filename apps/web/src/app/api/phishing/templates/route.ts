import { NextRequest, NextResponse } from 'next/server';
import { proxyAuthenticated } from '@/lib/bff';
import { TEMPLATE_EDITABLE_FIELDS } from '@/lib/phishing-types';

// Lista szablonów (globalne + własne organizacji). Tylko ORG_ADMIN - egzekwuje apps/api.
export async function GET() {
  return proxyAuthenticated('GET', '/phishing/templates');
}

// Nowy szablon organizacji (D-284: zapis szkicu z generatora po poprawkach). ALLOWLISTA pól jak przy edycji; komplet pól
// i ich reguły (sanityzacja, wymagany link śledzący, limit szablonów) sprawdza apps/api.
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const payload: Record<string, string> = {};
  for (const field of TEMPLATE_EDITABLE_FIELDS) {
    if (typeof body?.[field] === 'string') payload[field] = body[field];
  }
  if (Object.keys(payload).length === 0) {
    return NextResponse.json({ message: 'Nieprawidłowe dane.' }, { status: 400 });
  }
  return proxyAuthenticated('POST', '/phishing/templates', payload);
}
