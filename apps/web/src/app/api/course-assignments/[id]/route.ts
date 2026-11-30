import { NextRequest, NextResponse } from 'next/server';
import { proxyAuthenticated } from '@/lib/bff';
import { pickFields } from '@/lib/pick-fields';
import { isSafeId } from '@/lib/safe-id';

// Zmiana terminu/obowiązku i cofnięcie jednego przypisania (D-232). Identyfikator tylko po isSafeId, ciało PATCH z allowlisty pól;
// proxyAuthenticated wymaga żądania z naszej własnej strony (CSRF). Uprawnienia i filtr po organizacji - apps/api.
const badId = () => NextResponse.json({ message: 'Nieprawidłowy identyfikator.' }, { status: 400 });

export async function PATCH(request: NextRequest, { params }: { params: { id: string } }) {
  if (!isSafeId(params.id)) return badId();
  const body = pickFields(await request.json().catch(() => null), ['dueDate', 'mandatory']);
  if (!body) {
    return NextResponse.json({ message: 'Nieprawidłowe żądanie.' }, { status: 400 });
  }
  return proxyAuthenticated('PATCH', `/course-assignments/${params.id}`, body);
}

export async function DELETE(_request: NextRequest, { params }: { params: { id: string } }) {
  if (!isSafeId(params.id)) return badId();
  return proxyAuthenticated('DELETE', `/course-assignments/${params.id}`);
}
