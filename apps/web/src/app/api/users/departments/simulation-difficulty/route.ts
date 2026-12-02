import { NextRequest, NextResponse } from 'next/server';
import { proxyAuthenticated } from '@/lib/bff';
import { isSafeId } from '@/lib/safe-id';
import { isSimulationDifficulty } from '@/lib/simulation-difficulty';

// Trudność symulacji działów (D-242). Stała ścieżka API; do API idzie wyłącznie `items` przebudowane z dwóch pól każdego wpisu
// (identyfikator po isSafeId, poziom z listy) - obce pola (organizationId itp.) odpadają. Same-origin pilnuje proxyAuthenticated;
// rolę (ORG_ADMIN), limit, unikalność i przynależność działów do organizacji z tokena sprawdza API.
const MAX_ITEMS = 200;

export async function PUT(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const items: unknown = body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>).items : undefined;
  if (!Array.isArray(items) || items.length === 0 || items.length > MAX_ITEMS) {
    return NextResponse.json({ message: 'Nieprawidłowe dane.' }, { status: 400 });
  }
  const clean: { departmentId: string; difficulty: string }[] = [];
  for (const item of items) {
    const departmentId: unknown = item?.departmentId;
    const difficulty: unknown = item?.difficulty;
    if (!isSafeId(departmentId) || !isSimulationDifficulty(difficulty)) {
      return NextResponse.json({ message: 'Nieprawidłowe dane.' }, { status: 400 });
    }
    clean.push({ departmentId, difficulty });
  }
  return proxyAuthenticated('PUT', '/users/departments/simulation-difficulty', { items: clean });
}
