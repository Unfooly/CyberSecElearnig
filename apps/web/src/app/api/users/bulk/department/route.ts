import { NextRequest, NextResponse } from 'next/server';
import { proxyAuthenticated } from '@/lib/bff';
import { pickFields } from '@/lib/pick-fields';

// Dział dla zaznaczonych osób (D-351). Kształt listy, limit i przynależność osób do organizacji sprawdza API.
export async function PATCH(request: NextRequest) {
  const body = pickFields(await request.json().catch(() => null), ['userIds', 'departmentId']);
  if (!body) return NextResponse.json({ message: 'Nieprawidłowe żądanie.' }, { status: 400 });
  return proxyAuthenticated('PATCH', '/users/bulk/department', body);
}
