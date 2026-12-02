import { Prisma } from '@prisma/client';
import { ReactionGates } from './risk-group-reactions';

/**
 * Bramki organizacji dla reakcji automatycznych (D-244, decyzja właściciela 2026-12-02) - czytane w transakcji wołającego (runInOrgContext,
 * jawny filtr organizationId). Flaga wyników osobowych tak jak w `PhishingResultsService.people` (FOR SHARE: równoległe wyłączenie flagi
 * poczeka na koniec transakcji reakcji albo wygra i reakcja na kliknięcie się nie wykona). Brak wiersza: wyniki osobowe wyłączone
 * (fail-closed), przypomnienia włączone (D-233).
 */
export async function loadReactionGates(tx: Prisma.TransactionClient, organizationId: string, opts: { lock?: boolean } = {}): Promise<ReactionGates> {
  const results = opts.lock
    ? await tx.$queryRaw<{ personalResultsEnabled: boolean }[]>`
        SELECT "personalResultsEnabled" FROM "phishing_result_settings" WHERE "organizationId" = ${organizationId} FOR SHARE`
    : await tx.$queryRaw<{ personalResultsEnabled: boolean }[]>`
        SELECT "personalResultsEnabled" FROM "phishing_result_settings" WHERE "organizationId" = ${organizationId}`;
  const reminders = await tx.trainingReminderSettings.findUnique({ where: { organizationId }, select: { remindersEnabled: true } });
  return { personalResultsEnabled: results[0]?.personalResultsEnabled === true, remindersEnabled: reminders?.remindersEnabled ?? true };
}
