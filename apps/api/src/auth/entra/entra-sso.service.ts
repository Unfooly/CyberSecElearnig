import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { Role, UserStatus } from '@cyberszkolo/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { TenantPrismaService } from '../../prisma/tenant-prisma.service';
import { emailDomain } from '../../organizations/domain.util';
import { recordSettingChange } from '../../organizations/settings-audit/settings-audit';
import { AuthenticatedUser } from '../interfaces/jwt-payload.interface';
import { SessionsService, TokenPair } from '../sessions.service';
import { EntraFlowError, EntraIdentity, EntraOidcService } from './entra-oidc.service';
import { deriveFlowKey, EntraFlow, EntraFlowMode, newEntraFlow, openEntraFlow, sameSecret, sealEntraFlow } from './entra-flow';

/** Jedna odpowiedź dla KAŻDEJ porażki logowania (brak konta, obca/niepodłączona dzierżawa, PENDING, zły token, sieć) - bez enumeracji. */
export const SSO_LOGIN_FAILED = {
  code: 'SSO_FAILED',
  message: 'Nie udało się zalogować kontem Microsoft. Jeśli Twoja firma korzysta z tego logowania, a problem się powtarza, skontaktuj się z administratorem.',
};
/** Jedna odpowiedź dla każdej porażki podłączania dzierżawy (także „dzierżawa podłączona w innej organizacji”). */
export const SSO_CONNECT_FAILED = {
  code: 'SSO_CONNECT_FAILED',
  message:
    'Nie udało się podłączyć logowania Microsoft. Zaloguj się kontem Microsoft 365 swojej firmy z adresem w zweryfikowanej domenie organizacji.',
};
export const SSO_UNAVAILABLE = { code: 'SSO_UNAVAILABLE', message: 'Logowanie kontem Microsoft jest chwilowo niedostępne.' };

export interface EntraStart {
  authorizationUrl: string;
  /** Zaszyfrowany stan przepływu - panel trzyma go w ciasteczku httpOnly i odsyła przy powrocie. */
  ticket: string;
}

export interface EntraCallback {
  code: string;
  state: string;
  ticket: string;
}

export interface SsoStatus {
  /** Czy logowanie Microsoft jest skonfigurowane na tej instalacji. */
  available: boolean;
  connected: boolean;
  requireSso: boolean;
  connectedAt: string | null;
}

const SSO_USER_SELECT = { id: true, email: true, role: true, status: true, emailVerifiedAt: true, entraObjectId: true } as const;

/**
 * Logowanie kontem Microsoft Entra ID (D-322, B-017): podłączenie dzierżawy przez ORG_ADMIN, logowanie istniejących kont, „Wymagaj SSO”.
 * Odczyt połączenia po dzierżawie, zanim znamy organizację - wyłącznie wyjątek 12 (`runSsoConnectionLookup`); wszystko dalej pod
 * `runInOrgContext`. Warunki bezpieczeństwa (CLAUDE.md, wyjątek 12): e-mail tylko z domeną zweryfikowaną W DZIERŻAWIE Microsoft i w
 * zweryfikowanej domenie organizacji, bez gości, bez dzierżawy kont prywatnych, organizacja ACTIVE, nowych kont nie zakładamy.
 */
@Injectable()
export class EntraSsoService {
  private readonly logger = new Logger(EntraSsoService.name);
  private readonly flowKey: Buffer;

  constructor(
    private readonly oidc: EntraOidcService,
    private readonly tenantPrisma: TenantPrismaService,
    private readonly prisma: PrismaService,
    private readonly sessions: SessionsService,
    configService: ConfigService,
  ) {
    this.flowKey = deriveFlowKey(configService.getOrThrow<string>('JWT_SECRET'));
  }

  private start(mode: EntraFlowMode, actor?: AuthenticatedUser): EntraStart {
    if (!this.oidc.enabled) {
      throw new ServiceUnavailableException(SSO_UNAVAILABLE);
    }
    const flow = newEntraFlow(mode, Date.now(), actor ? { organizationId: actor.organizationId, userId: actor.userId } : undefined);
    return { authorizationUrl: this.oidc.authorizationUrl(flow), ticket: sealEntraFlow(flow, this.flowKey) };
  }

  /**
   * Bilet + `state` z adresu powrotu → zweryfikowana tożsamość Microsoft albo null (każda porażka). `accept` sprawdza bilet (np. kto
   * rozpoczął podłączanie) PRZED wymianą kodu u Microsoftu.
   */
  private async identify(
    mode: EntraFlowMode,
    callback: EntraCallback,
    accept: (flow: EntraFlow) => boolean = () => true,
  ): Promise<{ flow: EntraFlow; identity: EntraIdentity } | null> {
    if (!this.oidc.enabled) {
      return null;
    }
    const flow = openEntraFlow(callback.ticket, this.flowKey, Date.now());
    if (!flow || flow.mode !== mode || !sameSecret(callback.state, flow.state) || !accept(flow)) {
      return null;
    }
    try {
      return { flow, identity: await this.oidc.identify(callback.code, flow) };
    } catch (error) {
      if (!(error instanceof EntraFlowError)) {
        throw error;
      }
      // Bez danych osobowych i tokenów - sam powód techniczny.
      this.logger.warn(`Przepływ Microsoft (${mode}) odrzucony: ${error.message}`);
      return null;
    }
  }

  // ---------- logowanie ----------

  startLogin(): EntraStart {
    return this.start('login');
  }

  async completeLogin(callback: EntraCallback): Promise<TokenPair> {
    const fail = () => new UnauthorizedException(SSO_LOGIN_FAILED);
    const verified = await this.identify('login', callback);
    if (!verified) {
      throw fail();
    }
    const { identity } = verified;

    const connection = await this.tenantPrisma.runSsoConnectionLookup(identity.tenantId);
    if (!connection) {
      throw fail();
    }
    const { organizationId } = connection;
    // `organizations` nie ma RLS - filtr po id organizacji z połączenia. Logowanie SSO nie ma Bearer, więc ActiveOrganizationGuard go
    // nie obejmuje: organizacja PENDING = ta sama porażka.
    const organization = await this.prisma.organization.findUnique({ where: { id: organizationId }, select: { status: true } });
    if (organization?.status !== 'ACTIVE') {
      throw fail();
    }

    const user = await this.tenantPrisma
      .runInOrgContext(organizationId, async (tx) => {
        // Ponownie w TEJ transakcji: dzierżawa wciąż podłączona do tej organizacji (wyścig z odłączeniem - po nim żadna sesja ani nowe
        // powiązanie ze starą dzierżawą).
        const current = await tx.organizationSsoConnection.findUnique({ where: { organizationId }, select: { entraTenantId: true } });
        if (current?.entraTenantId !== identity.tenantId) {
          return null;
        }
        const linked = await tx.user.findUnique({
          where: { organizationId_entraObjectId: { organizationId, entraObjectId: identity.objectId } },
          select: SSO_USER_SELECT,
        });
        if (linked) {
          return linked;
        }
        // Pierwsze logowanie: wiązanie po e-mailu tylko, gdy domenę zweryfikował Microsoft w tej dzierżawie ORAZ jest to zweryfikowana
        // domena organizacji. Konto już powiązane z inną osobą Microsoft nie zostaje przepięte.
        if (!identity.email || !identity.emailDomainVerified || !(await this.isVerifiedOrganizationDomain(tx, organizationId, identity.email))) {
          return null;
        }
        const byEmail = await tx.user.findFirst({ where: { organizationId, email: identity.email }, select: SSO_USER_SELECT });
        if (!byEmail || byEmail.entraObjectId !== null) {
          return null;
        }
        const now = new Date();
        const claimed = await tx.user.updateMany({
          where: { id: byEmail.id, organizationId, entraObjectId: null },
          data: {
            entraObjectId: identity.objectId,
            // Microsoft potwierdził skrzynkę w zweryfikowanej domenie - zaproszenie jest przyjęte (hasło zostaje losowe; ustawi je, kto chce).
            ...(byEmail.status === UserStatus.INVITED ? { status: UserStatus.ACTIVE } : {}),
            ...(byEmail.emailVerifiedAt ? {} : { emailVerifiedAt: now }),
          },
        });
        return claimed.count === 1 ? { ...byEmail, entraObjectId: identity.objectId } : null;
      })
      .catch((error: unknown) => {
        // Wyścig dwóch pierwszych logowań tej samej osoby (unikalny oid w organizacji) - zwykła porażka, nie 500.
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          return null;
        }
        throw error;
      });

    // Konto operatora platformy nie loguje się przez dzierżawę klienta.
    if (!user || user.role === Role.SUPER_ADMIN) {
      throw fail();
    }
    return this.sessions.startSession({ sub: user.id, organizationId, role: user.role as Role, email: user.email });
  }

  // ---------- ustawienia organizacji (ORG_ADMIN) ----------

  async status(organizationId: string): Promise<SsoStatus> {
    const connection = await this.tenantPrisma.runInOrgContext(organizationId, (tx) =>
      tx.organizationSsoConnection.findUnique({ where: { organizationId }, select: { requireSso: true, createdAt: true } }),
    );
    return {
      available: this.oidc.enabled,
      connected: connection !== null,
      requireSso: connection?.requireSso ?? false,
      connectedAt: connection?.createdAt.toISOString() ?? null,
    };
  }

  async startConnect(actor: AuthenticatedUser): Promise<EntraStart> {
    const current = await this.status(actor.organizationId);
    if (current.connected) {
      throw new ConflictException({ code: 'SSO_ALREADY_CONNECTED', message: 'Logowanie Microsoft jest już podłączone. Najpierw je odłącz.' });
    }
    return this.start('connect', actor);
  }

  async completeConnect(actor: AuthenticatedUser, callback: EntraCallback): Promise<SsoStatus> {
    const fail = () => new BadRequestException(SSO_CONNECT_FAILED);
    // Przepływ musiał rozpocząć TEN SAM administrator tej samej organizacji (sprawdzane z biletu, przed wymianą kodu).
    const verified = await this.identify(
      'connect',
      callback,
      (flow) => flow.organizationId === actor.organizationId && flow.userId === actor.userId,
    );
    if (!verified) {
      throw fail();
    }
    const { identity } = verified;
    const { organizationId } = actor;

    const created = await this.tenantPrisma
      .runInOrgContext(organizationId, async (tx) => {
        if (!identity.email || !identity.emailDomainVerified || !(await this.isVerifiedOrganizationDomain(tx, organizationId, identity.email))) {
          return false;
        }
        await tx.organizationSsoConnection.create({ data: { organizationId, entraTenantId: identity.tenantId } });
        await recordSettingChange(tx, organizationId, actor, { kind: 'SSO_ENTRA', oldValue: { connected: false }, newValue: { connected: true } });
        return true;
      })
      .catch((error: unknown) => {
        // Dzierżawa podłączona w INNEJ organizacji albo równoległe podłączenie - ta sama ogólna odpowiedź (bez „dzierżawa zajęta”).
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          return false;
        }
        throw error;
      });
    if (!created) {
      throw fail();
    }
    return this.status(organizationId);
  }

  async setRequireSso(actor: AuthenticatedUser, requireSso: boolean): Promise<SsoStatus> {
    const { organizationId } = actor;
    const updated = await this.tenantPrisma.runInOrgContext(organizationId, async (tx) => {
      const current = await tx.organizationSsoConnection.findUnique({ where: { organizationId }, select: { requireSso: true } });
      if (!current) {
        return false;
      }
      await tx.organizationSsoConnection.update({ where: { organizationId }, data: { requireSso } });
      await recordSettingChange(tx, organizationId, actor, {
        kind: 'SSO_ENTRA',
        oldValue: { requireSso: current.requireSso },
        newValue: { requireSso },
      });
      return true;
    });
    if (!updated) {
      throw new NotFoundException({ code: 'SSO_NOT_CONNECTED', message: 'Logowanie Microsoft nie jest podłączone.' });
    }
    return this.status(organizationId);
  }

  /** Odłączenie: usuwa połączenie i powiązania kont z osobami Microsoft (nic nie zostaje związane ze starą dzierżawą). Idempotentne. */
  async disconnect(actor: AuthenticatedUser): Promise<SsoStatus> {
    const { organizationId } = actor;
    await this.tenantPrisma.runInOrgContext(organizationId, async (tx) => {
      const removed = await tx.organizationSsoConnection.deleteMany({ where: { organizationId } });
      if (removed.count === 0) {
        return;
      }
      await tx.user.updateMany({ where: { organizationId, entraObjectId: { not: null } }, data: { entraObjectId: null } });
      await recordSettingChange(tx, organizationId, actor, { kind: 'SSO_ENTRA', oldValue: { connected: true }, newValue: { connected: false } });
    });
    return this.status(organizationId);
  }

  private async isVerifiedOrganizationDomain(tx: Prisma.TransactionClient, organizationId: string, email: string): Promise<boolean> {
    const domain = emailDomain(email);
    if (!domain) {
      return false;
    }
    const match = await tx.organizationDomain.findFirst({
      where: { organizationId, domain, verifiedAt: { not: null } },
      select: { id: true },
    });
    return match !== null;
  }
}
