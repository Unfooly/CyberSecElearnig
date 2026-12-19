// Wspólny dziennik zmian ustawień organizacji (B-199, D-246): `organization_settings_audit` - RLS z FORCE, rola aplikacji ma tylko SELECT i
// INSERT (wpisu nie da się zmienić ani usunąć). Wpis powstaje W TEJ SAMEJ transakcji co zmiana (wycofana zmiana = brak wpisu), tylko gdy
// wartość naprawdę się zmienia. Wartości bez danych osobowych: przełączniki, strefa, poziom trudności, nazwa ścieżki/działu; osobę
// (kierownictwo) wskazuje wyłącznie `objectId`, a jej imię i nazwisko panel dostaje przy odczycie z bieżących danych (usunięte konto = brak).
// Przechowywanie: do usunięcia organizacji (decyzja właściciela 2026-12-02).

import { Prisma } from '@prisma/client';

/** Zamknięty zbiór rodzajów - musi się zgadzać z CHECK `organization_settings_audit_kind_check` (najnowsza migracja, która go ustawia). */
export const SETTINGS_AUDIT_KINDS = [
  'RISK_GROUP_REACTION',
  'MANAGEMENT_FLAG',
  'BOARD_PATH',
  'SELF_JOIN',
  'LEADERBOARD',
  'TRAINING_REMINDERS',
  'TIMEZONE',
  'DEPARTMENT_DIFFICULTY',
  // Ocena maila przez AI w dodatku Outlooka (D-288).
  'MAIL_ANALYSIS_AI',
  // Logowanie kontem Microsoft (D-322): podłączenie/odłączenie dzierżawy (bez identyfikatora dzierżawy w wartości) i „Wymagaj SSO”.
  'SSO_ENTRA',
  // Nazwa wyświetlana organizacji i własne logo (B-242, D-358); logo we wpisie to tylko skrót treści (albo null), nigdy plik.
  'ORGANIZATION_NAME',
  'ORGANIZATION_LOGO',
] as const;
export type SettingsAuditKind = (typeof SETTINGS_AUDIT_KINDS)[number];

/** Kto zmienia - wyłącznie z JWT. E-mail kopiujemy, bo wpis zostaje po usunięciu konta (FK zeruje tylko actorUserId). */
export interface SettingsAuditActor {
  userId: string;
  email: string;
}

export type SettingsAuditValue = Record<string, string | boolean | null> | null;

export interface SettingsChange {
  kind: SettingsAuditKind;
  objectId?: string | null;
  oldValue: SettingsAuditValue;
  newValue: SettingsAuditValue;
}

/** Porównanie wartości niezależne od kolejności kluczy. */
export function sameAuditValue(a: SettingsAuditValue, b: SettingsAuditValue): boolean {
  if (a === null || b === null) return a === b;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const key of keys) {
    if ((a[key] ?? null) !== (b[key] ?? null)) return false;
  }
  return true;
}

/** Dopisuje zmianę do dziennika (w transakcji wołającego, pod RLS organizacji). Brak zmiany = brak wpisu; zwraca, czy wpis powstał. */
export async function recordSettingChange(
  tx: Prisma.TransactionClient,
  organizationId: string,
  actor: SettingsAuditActor,
  change: SettingsChange,
): Promise<boolean> {
  if (sameAuditValue(change.oldValue, change.newValue)) return false;
  await tx.organizationSettingsAudit.create({
    data: {
      organizationId,
      actorUserId: actor.userId,
      actorEmail: actor.email,
      kind: change.kind,
      objectId: change.objectId ?? null,
      oldValue: change.oldValue ?? Prisma.DbNull,
      newValue: change.newValue ?? Prisma.DbNull,
    },
  });
  return true;
}
