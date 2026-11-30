import { NextRequest, NextResponse } from 'next/server';
import { proxyAuthenticated } from '@/lib/bff';
import { pickFields } from '@/lib/pick-fields';
import { isSafeId } from '@/lib/safe-id';

// Przypisanie ścieżki szkoleń (D-235): odbiorcy z allowlisty pól, identyfikator po isSafeId, same-origin w proxyAuthenticated.
export async function POST(request: NextRequest, { params }: { params: { id: string } }) {
  if (!isSafeId(params.id)) return NextResponse.json({ message: 'Nieprawidłowy identyfikator.' }, { status: 400 });
  const body = pickFields(await request.json().catch(() => null), ['audience', 'departmentIds', 'userIds']);
  if (!body) return NextResponse.json({ message: 'Nieprawidłowe żądanie.' }, { status: 400 });
  return proxyAuthenticated('POST', `/learning-paths/${params.id}/assign`, body);
}
