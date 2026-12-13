import { createHash } from 'crypto';
import { deriveFlowKey, ENTRA_FLOW_TTL_MS, newEntraFlow, openEntraFlow, pkceChallenge, sameSecret, sealEntraFlow } from './entra-flow';

describe('Bilet przepływu Microsoft (D-322)', () => {
  const key = deriveFlowKey('jwt-secret-testowy');
  const now = 1_800_000_000_000;

  it('zaszyfrowany bilet wraca w całości (z administratorem przy podłączaniu); treść nie jest jawna', () => {
    const flow = newEntraFlow('connect', now, { organizationId: 'org-a', userId: 'user-a' });
    const ticket = sealEntraFlow(flow, key);

    expect(openEntraFlow(ticket, key, now)).toEqual(flow);
    expect(Buffer.from(ticket, 'base64url').toString('latin1')).not.toContain(flow.state);
    expect(flow.state).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(new Set([flow.state, flow.nonce, flow.verifier]).size).toBe(3);
  });

  it('podrobiony, obcięty, z innym kluczem albo wygasły bilet = null', () => {
    const flow = newEntraFlow('login', now);
    const ticket = sealEntraFlow(flow, key);
    const raw = Buffer.from(ticket, 'base64url');
    raw[20] ^= 0x01;

    expect(openEntraFlow(raw.toString('base64url'), key, now)).toBeNull();
    expect(openEntraFlow(ticket.slice(0, 20), key, now)).toBeNull();
    expect(openEntraFlow('nie-bilet', key, now)).toBeNull();
    expect(openEntraFlow(ticket, deriveFlowKey('inny-sekret'), now)).toBeNull();
    expect(openEntraFlow(ticket, key, now + ENTRA_FLOW_TTL_MS + 1)).toBeNull();
    expect(openEntraFlow(ticket, key, now + ENTRA_FLOW_TTL_MS - 1)).toEqual(flow);
  });

  it('PKCE S256 i porównanie sekretów', () => {
    expect(pkceChallenge('abc')).toBe(createHash('sha256').update('abc').digest('base64url'));
    expect(sameSecret('abc', 'abc')).toBe(true);
    expect(sameSecret('abc', 'abd')).toBe(false);
    expect(sameSecret('abc', 'abcd')).toBe(false);
  });
});
