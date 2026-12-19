import { BadRequestException, ConflictException, ForbiddenException, HttpException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PhishingTemplate } from '@prisma/client';
import { TenantPrismaService } from '../prisma/tenant-prisma.service';
import { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';
import { CloneTemplateDto, CreateTemplateDto, PreviewTemplateDto, UpdateTemplateDto } from './dto/template.dto';
import { PhishingResultsService } from './results/phishing-results.service';
import { NO_TEMPLATE_USAGE, TemplateMeta, TemplateUsage, templateMeta, templateUsage } from './template-catalog';
import { hasTrackingLink, sanitizeLessonHtml, sanitizeTemplateBody, templateBodyPreview } from './template-sanitizer';

/** Maksymalna liczba własnych szablonów organizacji (ochrona przed zaśmiecaniem bazy). */
export const MAX_ORGANIZATION_TEMPLATES = 100;

export const GLOBAL_TEMPLATE_READONLY = {
  code: 'GLOBAL_TEMPLATE_READONLY',
  message: 'Szablonu globalnego nie można edytować ani usuwać - sklonuj go do swojej organizacji.',
};
export const TEMPLATE_MISSING_TRACKING_LINK = {
  code: 'TEMPLATE_MISSING_TRACKING_LINK',
  message: 'Treść maila musi zawierać link {{trackingLink}} (jedyny dozwolony link). Inne linki są usuwane.',
};

export interface TemplateView {
  id: string;
  scope: 'GLOBAL' | 'ORGANIZATION';
  key: string | null;
  name: string;
  subject: string;
  bodyHtml: string;
  /** Tekst miniatury do galerii (D-295): bez HTML, obrazów i linków, obcięty - patrz templateBodyPreview. */
  bodyPreview: string;
  lessonHtml: string;
  senderName: string;
  senderLocalPart: string;
  // Pełny adres nadawcy: część lokalna @ nasza domena (PHISHING_EMAIL_DOMAIN); null, gdy domena nieskonfigurowana.
  senderAddress: string | null;
  sourceTemplateId: string | null;
  updatedAt: Date;
}

/** Wiersz listy szablonów (D-354): szablon z opisem i użyciem w kampaniach organizacji. */
export type TemplateListView = TemplateView & TemplateMeta & TemplateUsage;

/** Bezpiecznik zapytania o kampanie do policzenia użycia (najnowsze). */
const MAX_USAGE_CAMPAIGNS = 5000;

export interface TemplateEditView {
  id: string;
  templateId: string | null;
  templateName: string;
  action: 'CLONED' | 'UPDATED' | 'DELETED' | 'CREATED';
  changedFields: string[];
  actorEmail: string;
  createdAt: Date;
}

const EDITABLE_FIELDS = ['name', 'subject', 'senderName', 'senderLocalPart', 'bodyHtml', 'lessonHtml'] as const;

/**
 * Szablony symulacji: globalne (organizationId NULL, tylko do odczytu) i własne organizacji
 * (klon + edycja). Każde zapytanie ma jawny warunek organizacji, a RLS (polityki per komenda)
 * jest drugą linią obrony - globalnego szablonu nie da się zmienić ani usunąć przez rolę aplikacji.
 * Treść jest sanityzowana ZAWSZE po stronie serwera (allow-lista tagów, jedyny link = placeholder).
 */
@Injectable()
export class PhishingTemplatesService {
  private readonly logger = new Logger(PhishingTemplatesService.name);

  constructor(
    private readonly tenantPrisma: TenantPrismaService,
    private readonly configService: ConfigService,
    private readonly results: PhishingResultsService,
  ) {}

  private senderDomain(): string | null {
    const domain = this.configService.get<string>('PHISHING_EMAIL_DOMAIN')?.trim().toLowerCase();
    return domain ? domain : null;
  }

  private toView(template: PhishingTemplate): TemplateView {
    const domain = this.senderDomain();
    return {
      id: template.id,
      scope: template.organizationId === null ? 'GLOBAL' : 'ORGANIZATION',
      key: template.key,
      name: template.name,
      subject: template.subject,
      bodyHtml: template.bodyHtml,
      bodyPreview: templateBodyPreview(template.bodyHtml),
      lessonHtml: template.lessonHtml,
      senderName: template.senderName,
      senderLocalPart: template.senderLocalPart,
      senderAddress: domain ? `${template.senderLocalPart}@${domain}` : null,
      sourceTemplateId: template.sourceTemplateId,
      updatedAt: template.updatedAt,
    };
  }

  /**
   * Globalne i własne szablony organizacji (globalne pierwsze) z kategorią, trudnością i użyciem w kampaniach TEJ organizacji. Najpierw wyniki (rola
   * z bazy - zdegradowany administrator dostaje 403, zanim cokolwiek przeczytamy); awaria samych wyników (Redis, agregacja) nie zabiera
   * listy - zostaje liczba użyć bez skuteczności. Skuteczność liczona tylko z kampanii z widocznym wynikiem (`templateUsage`).
   */
  async listWithUsage(user: AuthenticatedUser, now: Date = new Date()): Promise<TemplateListView[]> {
    const organizationId = user.organizationId;
    let results: ReadonlyMap<string, { delivered: number | null; clicked: number | null }>;
    try {
      results = (await this.results.campaignListResults(user, now)).results;
    } catch (error) {
      if (error instanceof HttpException) throw error;
      // Sama nazwa błędu - komunikat Prisma niesie fragmenty zapytania z identyfikatorami.
      this.logger.warn(`Nie policzono skuteczności szablonów: ${(error as Error).name}`);
      results = new Map();
    }
    const { templates, campaigns } = await this.tenantPrisma.runInOrgContext(organizationId, async (tx) => ({
      templates: await tx.phishingTemplate.findMany({
        where: { OR: [{ organizationId: null }, { organizationId }] },
        orderBy: [{ organizationId: { sort: 'asc', nulls: 'first' } }, { name: 'asc' }],
      }),
      campaigns: await tx.phishingCampaign.findMany({
        where: { organizationId, templateId: { not: null } },
        select: { id: true, templateId: true },
        orderBy: { createdAt: 'desc' },
        take: MAX_USAGE_CAMPAIGNS,
      }),
    }));
    const visible = new Map(templates.map((template) => [template.id, template]));
    const usage = templateUsage(campaigns, results);
    return templates.map((template) => ({ ...this.toView(template), ...templateMeta(template, visible), ...(usage.get(template.id) ?? NO_TEMPLATE_USAGE) }));
  }

  async get(organizationId: string, id: string): Promise<TemplateView> {
    return this.toView(await this.findVisible(organizationId, id));
  }

  private async findVisible(organizationId: string, id: string): Promise<PhishingTemplate> {
    const template = await this.tenantPrisma.runInOrgContext(organizationId, (tx) =>
      tx.phishingTemplate.findFirst({ where: { id, OR: [{ organizationId: null }, { organizationId }] } }),
    );
    if (!template) {
      throw new NotFoundException('Nie znaleziono szablonu.');
    }
    return template;
  }

  /** Klon szablonu (globalnego albo własnego) do organizacji. */
  async clone(organizationId: string, actor: AuthenticatedUser, id: string, dto: CloneTemplateDto): Promise<TemplateView> {
    const source = await this.findVisible(organizationId, id);
    const name = (dto.name ?? `${source.name} (kopia)`).slice(0, 120);

    return this.tenantPrisma.runInOrgContext(organizationId, async (tx) => {
      const count = await tx.phishingTemplate.count({ where: { organizationId } });
      if (count >= MAX_ORGANIZATION_TEMPLATES) {
        throw new ConflictException({
          code: 'TEMPLATE_LIMIT_REACHED',
          message: `Osiągnięto limit ${MAX_ORGANIZATION_TEMPLATES} własnych szablonów.`,
        });
      }
      const created = await tx.phishingTemplate.create({
        data: {
          organizationId,
          name,
          subject: source.subject,
          // Defense in depth: kopia przechodzi przez sanitizer także przy klonowaniu (szablony globalne z migracji).
          bodyHtml: sanitizeTemplateBody(source.bodyHtml),
          lessonHtml: sanitizeLessonHtml(source.lessonHtml),
          senderName: source.senderName,
          senderLocalPart: source.senderLocalPart,
          sourceTemplateId: source.id,
        },
      });
      await tx.phishingTemplateEdit.create({
        data: {
          organizationId,
          templateId: created.id,
          templateName: created.name,
          action: 'CLONED',
          changedFields: [],
          actorUserId: actor.userId,
          actorEmail: actor.email,
        },
      });
      return this.toView(created);
    });
  }

  /**
   * Nowy szablon organizacji (D-284: zapis szkicu z generatora po poprawkach admina). Ta sama sanityzacja i wymóg
   * linku śledzącego co edycja, ten sam limit własnych szablonów; wpis CREATED w dzienniku zmian.
   */
  async create(organizationId: string, actor: AuthenticatedUser, dto: CreateTemplateDto): Promise<TemplateView> {
    const bodyHtml = sanitizeTemplateBody(dto.bodyHtml);
    if (!hasTrackingLink(bodyHtml)) {
      throw new BadRequestException(TEMPLATE_MISSING_TRACKING_LINK);
    }
    const lessonHtml = sanitizeLessonHtml(dto.lessonHtml);

    return this.tenantPrisma.runInOrgContext(organizationId, async (tx) => {
      const count = await tx.phishingTemplate.count({ where: { organizationId } });
      if (count >= MAX_ORGANIZATION_TEMPLATES) {
        throw new ConflictException({
          code: 'TEMPLATE_LIMIT_REACHED',
          message: `Osiągnięto limit ${MAX_ORGANIZATION_TEMPLATES} własnych szablonów.`,
        });
      }
      const created = await tx.phishingTemplate.create({
        data: {
          organizationId,
          name: dto.name,
          subject: dto.subject,
          bodyHtml,
          lessonHtml,
          senderName: dto.senderName,
          senderLocalPart: dto.senderLocalPart,
        },
      });
      await tx.phishingTemplateEdit.create({
        data: {
          organizationId,
          templateId: created.id,
          templateName: created.name,
          action: 'CREATED',
          changedFields: [],
          actorUserId: actor.userId,
          actorEmail: actor.email,
        },
      });
      return this.toView(created);
    });
  }

  /** Edycja własnego szablonu. Globalny: 403. Treść sanityzowana; zmiana audytowana (kto, kiedy, jakie pola). */
  async update(organizationId: string, actor: AuthenticatedUser, id: string, dto: UpdateTemplateDto): Promise<TemplateView> {
    const existing = await this.findOwn(organizationId, id);

    const next: Partial<Pick<PhishingTemplate, (typeof EDITABLE_FIELDS)[number]>> = {};
    if (dto.name !== undefined) next.name = dto.name;
    if (dto.subject !== undefined) next.subject = dto.subject;
    if (dto.senderName !== undefined) next.senderName = dto.senderName;
    if (dto.senderLocalPart !== undefined) next.senderLocalPart = dto.senderLocalPart;
    if (dto.bodyHtml !== undefined) {
      next.bodyHtml = sanitizeTemplateBody(dto.bodyHtml);
      if (!hasTrackingLink(next.bodyHtml)) {
        throw new BadRequestException(TEMPLATE_MISSING_TRACKING_LINK);
      }
    }
    if (dto.lessonHtml !== undefined) next.lessonHtml = sanitizeLessonHtml(dto.lessonHtml);

    const changedFields = EDITABLE_FIELDS.filter((field) => next[field] !== undefined && next[field] !== existing[field]);
    if (changedFields.length === 0) {
      return this.toView(existing);
    }

    return this.tenantPrisma.runInOrgContext(organizationId, async (tx) => {
      // Jawny warunek organizacji (a RLS UPDATE i tak dopuszcza wyłącznie własne wiersze).
      const result = await tx.phishingTemplate.updateMany({ where: { id, organizationId }, data: next });
      if (result.count === 0) {
        throw new NotFoundException('Nie znaleziono szablonu.');
      }
      const updated = await tx.phishingTemplate.findFirstOrThrow({ where: { id, organizationId } });
      await tx.phishingTemplateEdit.create({
        data: {
          organizationId,
          templateId: id,
          templateName: updated.name,
          action: 'UPDATED',
          changedFields: [...changedFields],
          actorUserId: actor.userId,
          actorEmail: actor.email,
        },
      });
      return this.toView(updated);
    });
  }

  async remove(organizationId: string, actor: AuthenticatedUser, id: string): Promise<void> {
    const existing = await this.findOwn(organizationId, id);

    await this.tenantPrisma.runInOrgContext(organizationId, async (tx) => {
      const result = await tx.phishingTemplate.deleteMany({ where: { id, organizationId } });
      if (result.count === 0) {
        throw new NotFoundException('Nie znaleziono szablonu.');
      }
      // templateId zostaje zerowany przez FK (ON DELETE SET NULL) - nazwa jest kopią z chwili zdarzenia.
      await tx.phishingTemplateEdit.create({
        data: {
          organizationId,
          templateId: null,
          templateName: existing.name,
          action: 'DELETED',
          changedFields: [],
          actorUserId: actor.userId,
          actorEmail: actor.email,
        },
      });
    });
  }

  /** Własny szablon organizacji; szablon globalny to 403 (nie 404 - istnieje, ale jest tylko do odczytu). */
  private async findOwn(organizationId: string, id: string): Promise<PhishingTemplate> {
    const template = await this.findVisible(organizationId, id);
    if (template.organizationId === null) {
      throw new ForbiddenException(GLOBAL_TEMPLATE_READONLY);
    }
    return template;
  }

  /** Podgląd sanityzacji (nic nie zapisuje): co zostanie z treści po zapisie. */
  preview(dto: PreviewTemplateDto): { bodyHtml: string | null; lessonHtml: string | null; hasTrackingLink: boolean } {
    const bodyHtml = dto.bodyHtml === undefined ? null : sanitizeTemplateBody(dto.bodyHtml);
    return {
      bodyHtml,
      lessonHtml: dto.lessonHtml === undefined ? null : sanitizeLessonHtml(dto.lessonHtml),
      hasTrackingLink: bodyHtml === null ? false : hasTrackingLink(bodyHtml),
    };
  }

  /** Historia zmian (audyt) - własne szablony organizacji; opcjonalnie jednego szablonu. */
  async listEdits(organizationId: string, templateId?: string): Promise<TemplateEditView[]> {
    const edits = await this.tenantPrisma.runInOrgContext(organizationId, (tx) =>
      tx.phishingTemplateEdit.findMany({
        where: { organizationId, ...(templateId ? { templateId } : {}) },
        orderBy: { createdAt: 'desc' },
        take: 200,
      }),
    );
    return edits.map((edit) => ({
      id: edit.id,
      templateId: edit.templateId,
      templateName: edit.templateName,
      action: edit.action,
      changedFields: edit.changedFields,
      actorEmail: edit.actorEmail,
      createdAt: edit.createdAt,
    }));
  }
}
