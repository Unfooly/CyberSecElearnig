import { NextRequest, NextResponse } from 'next/server';
import { proxyAuthenticated } from '@/lib/bff';
import { pickFields } from '@/lib/pick-fields';
import { isSafeId } from '@/lib/safe-id';

// Zmiana nazwy i usunięcie (tylko pustego) działu (D-351). CSRF i sesja w proxyAuthenticated; identyfikator tylko po isSafeId.
const badId = () => NextResponse.json({ message: 'Nieprawidłowy identyfikator.' }, { status: 400 });

export async function PATCH(request: NextRequest, { params }: { params: { id: string } }) {
  if (!isSafeId(params.id)) return badId();
  const body = pickFields(await request.json().catch(() => null), ['name']);
  if (!body) return NextResponse.json({ message: 'Nieprawidłowe żądanie.' }, { status: 400 });
  return proxyAuthenticated('PATCH', `/users/departments/${params.id}`, body);
}

export async function DELETE(_request: NextRequest, { params }: { params: { id: string } }) {
  if (!isSafeId(params.id)) return badId();
  return proxyAuthenticated('DELETE', `/users/departments/${params.id}`);
}
