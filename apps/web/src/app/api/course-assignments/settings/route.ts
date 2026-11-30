import { NextRequest, NextResponse } from 'next/server';
import { proxyAuthenticated } from '@/lib/bff';
import { pickFields } from '@/lib/pick-fields';

// Przełącznik przypomnień o terminach szkoleń (D-233): stała ścieżka, PUT z allowlisty pól (proxyAuthenticated pilnuje same-origin).
export async function GET() {
  return proxyAuthenticated('GET', '/course-assignments/settings');
}

export async function PUT(request: NextRequest) {
  const body = pickFields(await request.json().catch(() => null), ['remindersEnabled']);
  if (!body) {
    return NextResponse.json({ message: 'Nieprawidłowe żądanie.' }, { status: 400 });
  }
  return proxyAuthenticated('PUT', '/course-assignments/settings', body);
}
