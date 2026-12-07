import { HttpException, HttpStatus, Injectable, Logger, ServiceUnavailableException, UnprocessableEntityException } from '@nestjs/common';
import { AuthenticatedUser } from '../../auth/interfaces/jwt-payload.interface';
import { TenantPrismaService } from '../../prisma/tenant-prisma.service';
import { processDraftImage } from './draft-image';
import { parseDraft, TemplateDraft } from './draft-parser';
import { DraftGeneratorUnavailableError, PhishingDraftGenerator } from './phishing-draft-generator';

/** Dzienny limit generowań organizacji (decyzja właściciela 2026-12-07, D-284): okno kroczące 24 h. */
export const DAILY_GENERATION_LIMIT = 20;
const WINDOW_MS = 24 * 60 * 60 * 1000;

export const GENERATOR_DISABLED = {
  code: 'GENERATOR_DISABLED',
  message: 'Generator szablonów ze zrzutu nie jest włączony na tym serwerze.',
};
export const GENERATOR_UNAVAILABLE = {
  code: 'GENERATOR_UNAVAILABLE',
  message: 'Generator jest chwilowo niedostępny. Spróbuj ponownie za kilka minut - ta próba nie wlicza się do limitu.',
};
export const GENERATION_FAILED = {
  code: 'GENERATION_FAILED',
  message: 'Nie udało się przygotować szkicu z tego zrzutu. Spróbuj ponownie albo wgraj wyraźniejszy zrzut całego maila.',
};
export const NOT_AN_EMAIL = {
  code: 'NOT_AN_EMAIL',
  message: 'Na obrazie nie rozpoznano maila. Wgraj zrzut ekranu wiadomości (z tematem, nadawcą i treścią).',
};

export interface GeneratorStatus {
  enabled: boolean;
  limit: number;
  remaining: number;
  /** Kiedy zwolni się najbliższe miejsce w limicie (null, gdy limit niewyczerpany). */
  resetsAt: Date | null;
}

export interface GeneratedDraft {
  draft: TemplateDraft;
  remaining: number;
}

/**
 * Szkic szablonu phishingu ze zrzutu prawdziwego maila (D-284), wyłącznie ORG_ADMIN aktywnej organizacji.
 * Kolejność: (1) obraz sprawdzony i przekodowany - zły plik nie zużywa limitu; (2) rezerwacja miejsca w dziennym
 * limicie atomowo (blokada doradcza organizacji + licznik + wstawienie w jednej transakcji pod RLS); (3) wywołanie
 * dostawcy; awaria dostawcy zwalnia rezerwację; (4) odpowiedź parsowana i sanityzowana (`parseDraft`).
 * Nic nie jest zapisywane poza wierszem limitu - obraz i szkic żyją do końca żądania.
 */
@Injectable()
export class PhishingTemplateGeneratorService {
  private readonly logger = new Logger(PhishingTemplateGeneratorService.name);

  constructor(
    private readonly tenantPrisma: TenantPrismaService,
    private readonly generator: PhishingDraftGenerator,
  ) {}

  async status(organizationId: string, now = new Date()): Promise<GeneratorStatus> {
    const since = new Date(now.getTime() - WINDOW_MS);
    const recent = await this.tenantPrisma.runInOrgContext(organizationId, (tx) =>
      tx.phishingTemplateGeneration.findMany({
        where: { organizationId, createdAt: { gt: since } },
        select: { createdAt: true },
        orderBy: { createdAt: 'asc' },
        take: DAILY_GENERATION_LIMIT,
      }),
    );
    const remaining = Math.max(0, DAILY_GENERATION_LIMIT - recent.length);
    return {
      enabled: this.generator.isConfigured(),
      limit: DAILY_GENERATION_LIMIT,
      remaining,
      resetsAt: remaining === 0 ? new Date(recent[0].createdAt.getTime() + WINDOW_MS) : null,
    };
  }

  async generate(
    organizationId: string,
    actor: AuthenticatedUser,
    file: { buffer: Buffer; size: number } | undefined,
    now = new Date(),
  ): Promise<GeneratedDraft> {
    if (!this.generator.isConfigured()) {
      throw new ServiceUnavailableException(GENERATOR_DISABLED);
    }
    const image = await processDraftImage(file);
    const { reservationId, remaining } = await this.reserve(organizationId, actor, now);

    let outcome;
    try {
      outcome = await this.generator.generate(image);
    } catch (error) {
      if (error instanceof DraftGeneratorUnavailableError) {
        await this.release(organizationId, reservationId);
        throw new ServiceUnavailableException(GENERATOR_UNAVAILABLE);
      }
      throw error;
    }

    if (outcome.kind !== 'ok') {
      this.logger.log(`Generator szkicu: ${outcome.kind === 'refused' ? 'odmowa modelu' : 'odpowiedź niepełna'} (organizacja ${organizationId}).`);
      throw new UnprocessableEntityException(GENERATION_FAILED);
    }
    const parsed = parseDraft(outcome.json);
    if (parsed.kind === 'not-an-email') {
      throw new UnprocessableEntityException(NOT_AN_EMAIL);
    }
    if (parsed.kind === 'invalid') {
      this.logger.log(`Generator szkicu: odpowiedź odrzucona przez walidację (organizacja ${organizationId}).`);
      throw new UnprocessableEntityException(GENERATION_FAILED);
    }
    return { draft: parsed.draft, remaining };
  }

  private async reserve(organizationId: string, actor: AuthenticatedUser, now: Date): Promise<{ reservationId: string; remaining: number }> {
    const since = new Date(now.getTime() - WINDOW_MS);
    return this.tenantPrisma.runInOrgContext(organizationId, async (tx) => {
      // Równoległe żądania jednej organizacji ustawiają się w kolejce - licznik i wstawienie są atomowe.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`phishing-generator:${organizationId}`}))`;
      const recent = await tx.phishingTemplateGeneration.findMany({
        where: { organizationId, createdAt: { gt: since } },
        select: { createdAt: true },
        orderBy: { createdAt: 'asc' },
        take: DAILY_GENERATION_LIMIT,
      });
      if (recent.length >= DAILY_GENERATION_LIMIT) {
        throw new HttpException(
          {
            code: 'GENERATION_LIMIT_REACHED',
            message: `Wykorzystano dzienny limit ${DAILY_GENERATION_LIMIT} generowań. Kolejne będzie możliwe po upływie 24 godzin od najstarszego.`,
            resetsAt: new Date(recent[0].createdAt.getTime() + WINDOW_MS),
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      const reservation = await tx.phishingTemplateGeneration.create({
        data: { organizationId, actorUserId: actor.userId, createdAt: now },
        select: { id: true },
      });
      return { reservationId: reservation.id, remaining: DAILY_GENERATION_LIMIT - recent.length - 1 };
    });
  }

  private async release(organizationId: string, reservationId: string): Promise<void> {
    try {
      await this.tenantPrisma.runInOrgContext(organizationId, (tx) =>
        tx.phishingTemplateGeneration.deleteMany({ where: { id: reservationId, organizationId } }),
      );
    } catch {
      // Klient i tak dostaje 503 dostawcy; niezwolnione miejsce wygasa samo po 24 h.
      this.logger.warn(`Generator szkicu: nie udało się zwolnić rezerwacji limitu (organizacja ${organizationId}).`);
    }
  }
}
