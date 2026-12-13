import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes, timingSafeEqual } from 'crypto';

/** Jak długo przeglądarka może wracać od Microsoftu z tym samym biletem. */
export const ENTRA_FLOW_TTL_MS = 10 * 60 * 1000;

const AAD = Buffer.from('unfooly-entra-flow-v1');
const IV_BYTES = 12;
const TAG_BYTES = 16;

export type EntraFlowMode = 'login' | 'connect';

/**
 * Stan jednego przepływu OIDC (D-322). Nie trzymamy go na serwerze: API szyfruje go (AES-256-GCM, klucz wyprowadzony z JWT_SECRET) i
 * oddaje jako „bilet”, który panel zapisuje w ciasteczku httpOnly i odsyła przy powrocie od Microsoftu. `state` wiąże powrót z tą
 * przeglądarką, `nonce` - token Microsoft z tym przepływem, `verifier` - PKCE. Przy podłączaniu dzierżawy bilet zawiera też
 * administratora, który przepływ rozpoczął (callback sprawdza, że kończy go ta sama osoba).
 */
export interface EntraFlow {
  v: 1;
  mode: EntraFlowMode;
  state: string;
  nonce: string;
  verifier: string;
  /** Wygaśnięcie (ms od epoki). */
  exp: number;
  organizationId?: string;
  userId?: string;
}

const randomToken = () => randomBytes(32).toString('base64url');

export function newEntraFlow(mode: EntraFlowMode, now: number, actor?: { organizationId: string; userId: string }): EntraFlow {
  return {
    v: 1,
    mode,
    state: randomToken(),
    nonce: randomToken(),
    verifier: randomToken(),
    exp: now + ENTRA_FLOW_TTL_MS,
    ...(actor ? { organizationId: actor.organizationId, userId: actor.userId } : {}),
  };
}

/** PKCE S256: base64url(SHA-256(verifier)). */
export function pkceChallenge(verifier: string): string {
  return createHash('sha256').update(verifier).digest('base64url');
}

/** Klucz biletu - osobny od klucza JWT (HKDF z innym `info`), więc bilet nie da się użyć jako tokenu i odwrotnie. */
export function deriveFlowKey(secret: string): Buffer {
  return Buffer.from(hkdfSync('sha256', secret, 'unfooly', 'entra-flow-v1', 32));
}

export function sealEntraFlow(flow: EntraFlow, key: Buffer): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(AAD);
  const body = Buffer.concat([cipher.update(JSON.stringify(flow), 'utf8'), cipher.final()]);
  return Buffer.concat([iv, body, cipher.getAuthTag()]).toString('base64url');
}

/** Odszyfrowany i sprawdzony bilet albo null (podrobiony, uszkodzony, wygasły, nieznana wersja) - bez rozróżniania przyczyny. */
export function openEntraFlow(ticket: string, key: Buffer, now: number): EntraFlow | null {
  try {
    const raw = Buffer.from(ticket, 'base64url');
    if (raw.length < IV_BYTES + TAG_BYTES + 2) {
      return null;
    }
    const decipher = createDecipheriv('aes-256-gcm', key, raw.subarray(0, IV_BYTES));
    decipher.setAAD(AAD);
    decipher.setAuthTag(raw.subarray(raw.length - TAG_BYTES));
    const json = Buffer.concat([decipher.update(raw.subarray(IV_BYTES, raw.length - TAG_BYTES)), decipher.final()]).toString('utf8');
    const flow = JSON.parse(json) as EntraFlow;
    const valid =
      flow?.v === 1 &&
      (flow.mode === 'login' || flow.mode === 'connect') &&
      typeof flow.state === 'string' &&
      typeof flow.nonce === 'string' &&
      typeof flow.verifier === 'string' &&
      typeof flow.exp === 'number' &&
      flow.exp > now;
    return valid ? flow : null;
  } catch {
    return null;
  }
}

/** Porównanie w stałym czasie (state z adresu powrotu vs. state z biletu). */
export function sameSecret(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}
