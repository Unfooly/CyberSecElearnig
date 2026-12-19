import { isSafeId } from '@/lib/safe-id';

const AUDIENCE_TYPES = ['ALL', 'DEPARTMENTS', 'USERS'];

/**
 * Ciało zapisu szkicu kampanii (D-357) z jawnej allowlisty pól; każde pole opcjonalne, `null` czyści szablon i okno. Walidację
 * biznesową (identyfikatory z tej organizacji) robi apps/api. null = nieprawidłowy kształt.
 */
export function buildDraftBody(input: unknown): Record<string, unknown> | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return null;
  }
  const body = input as { name?: unknown; templateId?: unknown; audience?: unknown; windowStart?: unknown; windowEnd?: unknown };
  const result: Record<string, unknown> = {};
  if (body.name !== undefined) {
    if (typeof body.name !== 'string') return null;
    result.name = body.name;
  }
  if (body.templateId !== undefined) {
    if (body.templateId !== null && !isSafeId(body.templateId)) return null;
    result.templateId = body.templateId;
  }
  if (body.audience !== undefined) {
    const audience = buildAudience(body.audience);
    if (!audience) return null;
    result.audience = audience;
  }
  for (const key of ['windowStart', 'windowEnd'] as const) {
    const value = body[key];
    if (value === undefined) continue;
    if (value !== null && typeof value !== 'string') return null;
    result[key] = value;
  }
  return result;
}

// Grono odbiorców budowane z jawnej allowlisty pól (nic więcej nie przechodzi do API); walidację biznesową
// (przynależność do organizacji, spójność typu i list) robi apps/api. null = nieprawidłowy kształt.
export function buildAudience(input: unknown): Record<string, unknown> | null {
  const audience = input as { type?: unknown; departmentIds?: unknown; userIds?: unknown } | null;
  if (!audience || typeof audience.type !== 'string' || !AUDIENCE_TYPES.includes(audience.type)) {
    return null;
  }
  const ids = (value: unknown) => (Array.isArray(value) && value.every(isSafeId) ? (value as string[]) : null);
  const departmentIds = audience.departmentIds === undefined ? undefined : ids(audience.departmentIds);
  const userIds = audience.userIds === undefined ? undefined : ids(audience.userIds);
  if (departmentIds === null || userIds === null) {
    return null;
  }
  return {
    type: audience.type,
    ...(departmentIds ? { departmentIds } : {}),
    ...(userIds ? { userIds } : {}),
  };
}
