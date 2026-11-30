import { NextRequest, NextResponse } from 'next/server';
import { proxyAuthenticated } from '@/lib/bff';
import { pickFields } from '@/lib/pick-fields';
import { isSafeId } from '@/lib/safe-id';

// Przypisania kursów (D-232). GET: osoby z przypisanym kursem (dane osobowe - odpowiedź `no-store`), jedyny parametr to courseId po
// isSafeId; POST: przypisanie, ciało z allowlisty pól (proxyAuthenticated pilnuje same-origin). Uprawnienia (ORG_ADMIN) i filtr po
// organizacji egzekwuje apps/api.
export async function GET(request: NextRequest) {
  const courseId = request.nextUrl.searchParams.get('courseId') ?? '';
  if (!isSafeId(courseId)) {
    return NextResponse.json({ message: 'Nieprawidłowy identyfikator.' }, { status: 400 });
  }
  const response = await proxyAuthenticated('GET', `/course-assignments?courseId=${encodeURIComponent(courseId)}`);
  response.headers.set('Cache-Control', 'no-store');
  return response;
}

export async function POST(request: NextRequest) {
  const body = pickFields(await request.json().catch(() => null), ['courseId', 'audience', 'departmentIds', 'userIds', 'dueDate', 'mandatory']);
  if (!body) {
    return NextResponse.json({ message: 'Nieprawidłowe żądanie.' }, { status: 400 });
  }
  return proxyAuthenticated('POST', '/course-assignments', body);
}
