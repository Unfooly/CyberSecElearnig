import { NextRequest, NextResponse } from 'next/server';
import { proxyAuthenticated } from '@/lib/bff';
import { isSafeId } from '@/lib/safe-id';
import { isReactionGroup, REACTION_GROUPS } from '@/lib/risk-group-reactions';

// Reakcje automatyczne grup ryzyka (D-244). Stała ścieżka API; do API idzie wyłącznie `items` przebudowane z czterech pól każdego wpisu
// (grupa z listy, włączona jako boolean, kurs i ścieżka po isSafeId albo null; pominięte pole - bez zmiany) - obce pola (organizationId itp.)
// odpadają. Same-origin pilnuje proxyAuthenticated; rolę (ORG_ADMIN), cel reakcji i przynależność ścieżki do organizacji z tokena sprawdza API.

export async function GET() {
  const response = await proxyAuthenticated('GET', '/dashboard/risk-groups/reactions');
  response.headers.set('Cache-Control', 'no-store');
  return response;
}

const invalid = () => NextResponse.json({ message: 'Nieprawidłowe dane.' }, { status: 400 });

export async function PUT(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const items: unknown = body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>).items : undefined;
  if (!Array.isArray(items) || items.length === 0 || items.length > REACTION_GROUPS.length) return invalid();
  const clean: Record<string, unknown>[] = [];
  for (const item of items) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return invalid();
    const { group, enabled, courseId, pathId } = item as Record<string, unknown>;
    if (!isReactionGroup(group) || typeof enabled !== 'boolean') return invalid();
    const entry: Record<string, unknown> = { group, enabled };
    for (const [key, value] of [
      ['courseId', courseId],
      ['pathId', pathId],
    ] as const) {
      if (value === undefined) continue;
      if (value !== null && !isSafeId(value)) return invalid();
      entry[key] = value;
    }
    clean.push(entry);
  }
  return proxyAuthenticated('PUT', '/dashboard/risk-groups/reactions', { items: clean });
}
