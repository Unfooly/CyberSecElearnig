import { NextRequest, NextResponse } from 'next/server';
import { proxyAuthenticated } from '@/lib/bff';
import { pickFields } from '@/lib/pick-fields';
import { isSafeId } from '@/lib/safe-id';

// Edycja i usunięcie ścieżki szkoleń (D-235). Identyfikator po isSafeId, ciało z allowlisty; same-origin w proxyAuthenticated.
const badId = () => NextResponse.json({ message: 'Nieprawidłowy identyfikator.' }, { status: 400 });

export async function PUT(request: NextRequest, { params }: { params: { id: string } }) {
  if (!isSafeId(params.id)) return badId();
  const body = pickFields(await request.json().catch(() => null), ['name', 'description', 'courses', 'isBoardPath']);
  if (!body) return NextResponse.json({ message: 'Nieprawidłowe żądanie.' }, { status: 400 });
  return proxyAuthenticated('PUT', `/learning-paths/${params.id}`, body);
}

export async function DELETE(_request: NextRequest, { params }: { params: { id: string } }) {
  if (!isSafeId(params.id)) return badId();
  return proxyAuthenticated('DELETE', `/learning-paths/${params.id}`);
}
