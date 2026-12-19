import { describe, it, expect } from 'vitest';
import { describeSettingsChange, type SettingsHistoryEntry } from './settings-history';

const entry = (overrides: Partial<SettingsHistoryEntry>): SettingsHistoryEntry => ({
  id: 'e1',
  createdAt: '2026-12-14T10:00:00.000Z',
  actorEmail: 'admin@firma.example',
  kind: 'SSO_ENTRA',
  objectId: null,
  objectLabel: null,
  oldValue: null,
  newValue: null,
  ...overrides,
});

describe('describeSettingsChange: nazwa i logo organizacji (D-358)', () => {
  it('nazwa wyświetlana: stara → nowa w cudzysłowach; brak wartości nie wywraca opisu', () => {
    expect(describeSettingsChange(entry({ kind: 'ORGANIZATION_NAME', oldValue: { name: 'Acme' }, newValue: { name: 'Acme Polska' } }))).toEqual({
      subject: 'Nazwa wyświetlana',
      change: '„Acme” → „Acme Polska”',
    });
    expect(describeSettingsChange(entry({ kind: 'ORGANIZATION_NAME', oldValue: null, newValue: { name: 5 } })).subject).toBe('Nazwa wyświetlana');
  });

  it('logo: wgrano, zmieniono, usunięto - po obecności skrótu przed i po', () => {
    const logo = (oldValue: SettingsHistoryEntry['oldValue'], newValue: SettingsHistoryEntry['newValue']) => describeSettingsChange(entry({ kind: 'ORGANIZATION_LOGO', oldValue, newValue }));
    expect(logo({ logo: null }, { logo: 'aaaaaaaaaaaaaaaa' })).toEqual({ subject: 'Logo organizacji', change: 'wgrano' });
    expect(logo({ logo: 'aaaaaaaaaaaaaaaa' }, { logo: 'bbbbbbbbbbbbbbbb' }).change).toBe('zmieniono');
    expect(logo({ logo: 'aaaaaaaaaaaaaaaa' }, { logo: null }).change).toBe('usunięto');
  });
});

describe('describeSettingsChange: logowanie kontem Microsoft (SSO_ENTRA, D-322)', () => {
  it('podłączenie i odłączenie', () => {
    expect(describeSettingsChange(entry({ oldValue: { connected: false }, newValue: { connected: true } }))).toEqual({
      subject: 'Logowanie kontem Microsoft',
      change: 'podłączono',
    });
    expect(describeSettingsChange(entry({ oldValue: { connected: true }, newValue: { connected: false } })).change).toBe('odłączono');
  });

  it('przełącznik „Wymagaj”', () => {
    expect(describeSettingsChange(entry({ oldValue: { requireSso: false }, newValue: { requireSso: true } }))).toEqual({
      subject: 'Wymagaj logowania kontem Microsoft',
      change: 'włączono',
    });
    expect(describeSettingsChange(entry({ newValue: { requireSso: false } })).change).toBe('wyłączono');
  });
});
