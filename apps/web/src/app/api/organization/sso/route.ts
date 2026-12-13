import { NextRequest, NextResponse } from 'next/server';
import { proxyAuthenticated } from '@/lib/bff';

// Ustawienia logowania kontem Microsoft (ORG_ADMIN, D-322): „Wymagaj logowania Microsoft” i odłączenie dzierżawy. Rola i organizacja - API.

export async function PATCH(request: NextRequest) {
  const body = await request.json().catch(() => null);
  if (typeof body?.requireSso !== 'boolean') {
    return NextResponse.json({ message: 'Nieprawidłowe dane.' }, { status: 400 });
  }
  return proxyAuthenticated('PATCH', '/organization/sso', { requireSso: body.requireSso });
}

export async function DELETE() {
  return proxyAuthenticated('DELETE', '/organization/sso');
}
