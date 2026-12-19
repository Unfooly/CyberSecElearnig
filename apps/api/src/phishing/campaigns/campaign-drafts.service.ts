import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PhishingAudienceType, PhishingCampaignDraft, Prisma } from '@prisma/client';
import { TenantPrismaService } from '../../prisma/tenant-prisma.service';
import { AudienceDto, SaveCampaignDraftDto } from '../dto/campaign.dto';

const err = (code: string, message: string) => ({ code, message });
export const DRAFT_NOT_FOUND = err('DRAFT_NOT_FOUND', 'Nie znaleziono szkicu kampanii.');
export const INVALID_DRAFT = err('INVALID_DRAFT', 'Nieprawidłowe dane szkicu kampanii.');
/** Szkice to notatki robocze, nie archiwum - limit chroni też listę (bez stronicowania). */
export const MAX_CAMPAIGN_DRAFTS = 20;
export const TOO_MANY_DRAFTS = err('TOO_MANY_DRAFTS', `Można mieć najwyżej ${MAX_CAMPAIGN_DRAFTS} szkiców kampanii. Usuń niepotrzebny szkic.`);

/** Pola szkicu ustawiane z żądania (zwykłe wartości - te same dla create i updateMany). */
interface DraftData {
  name?: string;
  templateId?: string | null;
  audienceType?: PhishingAudienceType;
  departmentIds?: string[];
  userIds?: string[];
  windowStart?: Date | null;
  windowEnd?: Date | null;
}

/** Szkic na liście: bez identyfikatorów osób - same liczby. */
export interface CampaignDraftListView {
  id: string;
  name: string;
  templateId: string | null;
  templateName: string | null;
  audienceType: PhishingAudienceType;
  departmentCount: number;
  userCount: number;
  windowStart: string | null;
  windowEnd: string | null;
  updatedAt: string;
}

/** Szkic do wczytania w kreatorze: wybory administratora; osoby z danymi potrzebnymi do pokazania wyboru (jak wyszukiwarka kreatora). */
export interface CampaignDraftView {
  id: string;
  name: string;
  templateId: string | null;
  audienceType: PhishingAudienceType;
  departmentIds: string[];
  users: { id: string; email: string; firstName: string | null; lastName: string | null; department: { id: string; name: string } | null }[];
  windowStart: string | null;
  windowEnd: string | null;
  updatedAt: string;
}

/**
 * Szkice kampanii (D-357). Wszystko pod RLS organizacji z JWT (`runInOrgContext`), bez wyjątków od Zasady nr 1. Szkic nie ma
 * odbiorców i niczego nie wysyła; identyfikatory w gronie są sprawdzane przy zapisie (muszą być z tej organizacji), a przy odczycie
 * odpadają te, które przestały istnieć (usunięty szablon, dział, konto nieaktywne).
 */
@Injectable()
export class CampaignDraftsService {
  constructor(private readonly tenantPrisma: TenantPrismaService) {}

  async list(organizationId: string): Promise<CampaignDraftListView[]> {
    return this.tenantPrisma.runInOrgContext(organizationId, async (tx) => {
      const drafts = await tx.phishingCampaignDraft.findMany({ where: { organizationId }, orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }], take: MAX_CAMPAIGN_DRAFTS });
      const templateIds = [...new Set(drafts.map((draft) => draft.templateId).filter((id): id is string => id !== null))];
      const templates = templateIds.length
        ? await tx.phishingTemplate.findMany({ where: { id: { in: templateIds }, OR: [{ organizationId }, { organizationId: null }] }, select: { id: true, name: true } })
        : [];
      const names = new Map(templates.map((template) => [template.id, template.name]));
      // Liczniki jak w szczegółach szkicu: bez usuniętych działów i nieaktywnych kont (inaczej lista mówiłaby „3 osoby”, a kreator
      // pokazał dwie). Dwa zapytania na całą listę (najwyżej 20 szkiców).
      const departmentIds = [...new Set(drafts.flatMap((draft) => (draft.audienceType === 'DEPARTMENTS' ? draft.departmentIds : [])))];
      const userIds = [...new Set(drafts.flatMap((draft) => (draft.audienceType === 'USERS' ? draft.userIds : [])))];
      const liveDepartments = new Set(
        departmentIds.length ? (await tx.department.findMany({ where: { organizationId, id: { in: departmentIds } }, select: { id: true } })).map((row) => row.id) : [],
      );
      const liveUsers = new Set(
        userIds.length ? (await tx.user.findMany({ where: { organizationId, status: 'ACTIVE', id: { in: userIds } }, select: { id: true } })).map((row) => row.id) : [],
      );
      return drafts.map((draft) => {
        const templateName = draft.templateId ? (names.get(draft.templateId) ?? null) : null;
        return {
          id: draft.id,
          name: draft.name,
          templateId: templateName === null ? null : draft.templateId,
          templateName,
          audienceType: draft.audienceType,
          departmentCount: draft.audienceType === 'DEPARTMENTS' ? draft.departmentIds.filter((id) => liveDepartments.has(id)).length : 0,
          userCount: draft.audienceType === 'USERS' ? draft.userIds.filter((id) => liveUsers.has(id)).length : 0,
          windowStart: draft.windowStart?.toISOString() ?? null,
          windowEnd: draft.windowEnd?.toISOString() ?? null,
          updatedAt: draft.updatedAt.toISOString(),
        };
      });
    });
  }

  async get(organizationId: string, id: string): Promise<CampaignDraftView> {
    return this.tenantPrisma.runInOrgContext(organizationId, async (tx) => {
      const draft = await tx.phishingCampaignDraft.findFirst({ where: { id, organizationId } });
      if (!draft) {
        throw new NotFoundException(DRAFT_NOT_FOUND);
      }
      return this.toView(tx, organizationId, draft);
    });
  }

  async create(organizationId: string, dto: SaveCampaignDraftDto): Promise<CampaignDraftView> {
    return this.tenantPrisma.runInOrgContext(organizationId, async (tx) => {
      // Limit bez wyścigu między równoległymi zapisami (READ COMMITTED): blokada doradcza do końca transakcji.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`phishing-campaign-draft:${organizationId}`}))`;
      const count = await tx.phishingCampaignDraft.count({ where: { organizationId } });
      if (count >= MAX_CAMPAIGN_DRAFTS) {
        throw new ConflictException(TOO_MANY_DRAFTS);
      }
      const data = await this.toData(tx, organizationId, dto);
      const draft = await tx.phishingCampaignDraft.create({ data: { ...data, organizationId } });
      return this.toView(tx, organizationId, draft);
    });
  }

  async update(organizationId: string, id: string, dto: SaveCampaignDraftDto): Promise<CampaignDraftView> {
    return this.tenantPrisma.runInOrgContext(organizationId, async (tx) => {
      const data = await this.toData(tx, organizationId, dto);
      // Warunek po organizacji także w zapisie (RLS to druga linia obrony).
      const updated = await tx.phishingCampaignDraft.updateMany({ where: { id, organizationId }, data });
      if (updated.count === 0) {
        throw new NotFoundException(DRAFT_NOT_FOUND);
      }
      const draft = await tx.phishingCampaignDraft.findFirstOrThrow({ where: { id, organizationId } });
      return this.toView(tx, organizationId, draft);
    });
  }

  async remove(organizationId: string, id: string): Promise<void> {
    const deleted = await this.tenantPrisma.runInOrgContext(organizationId, (tx) => tx.phishingCampaignDraft.deleteMany({ where: { id, organizationId } }));
    if (deleted.count === 0) {
      throw new NotFoundException(DRAFT_NOT_FOUND);
    }
  }

  /** Pola do zapisu: tylko te, które przyszły w żądaniu (częściowa aktualizacja); identyfikatory sprawdzone w tej organizacji. */
  private async toData(tx: Prisma.TransactionClient, organizationId: string, dto: SaveCampaignDraftDto): Promise<DraftData> {
    const data: DraftData = {};
    if (dto.name !== undefined) {
      data.name = dto.name;
    }
    if (dto.templateId !== undefined) {
      if (dto.templateId !== null) {
        // Szablon własny albo globalny - jak przy tworzeniu kampanii; cudzy wygląda jak nieistniejący.
        const visible = await tx.phishingTemplate.count({ where: { id: dto.templateId, OR: [{ organizationId }, { organizationId: null }] } });
        if (visible === 0) {
          throw new BadRequestException(INVALID_DRAFT);
        }
      }
      data.templateId = dto.templateId;
    }
    if (dto.audience !== undefined) {
      Object.assign(data, await this.audienceData(tx, organizationId, dto.audience));
    }
    if (dto.windowStart !== undefined) {
      data.windowStart = dto.windowStart === null ? null : new Date(dto.windowStart);
    }
    if (dto.windowEnd !== undefined) {
      data.windowEnd = dto.windowEnd === null ? null : new Date(dto.windowEnd);
    }
    return data;
  }

  /**
   * Grono szkicu: listy tylko dla swojego rodzaju (nadmiarowe => 400, jak w kampanii), mogą być puste (wybór w toku). Obce albo
   * nieistniejące identyfikatory => ten sam błąd 400, bez wskazania, który.
   */
  private async audienceData(tx: Prisma.TransactionClient, organizationId: string, audience: AudienceDto): Promise<DraftData> {
    const departmentIds = audience.departmentIds ?? [];
    const userIds = audience.userIds ?? [];
    if ((audience.type !== 'DEPARTMENTS' && departmentIds.length > 0) || (audience.type !== 'USERS' && userIds.length > 0)) {
      throw new BadRequestException(INVALID_DRAFT);
    }
    if (departmentIds.length > 0) {
      const found = await tx.department.count({ where: { organizationId, id: { in: departmentIds } } });
      if (found !== departmentIds.length) {
        throw new BadRequestException(INVALID_DRAFT);
      }
    }
    if (userIds.length > 0) {
      const found = await tx.user.count({ where: { organizationId, status: 'ACTIVE', id: { in: userIds } } });
      if (found !== userIds.length) {
        throw new BadRequestException(INVALID_DRAFT);
      }
    }
    return { audienceType: audience.type, departmentIds, userIds };
  }

  private async toView(tx: Prisma.TransactionClient, organizationId: string, draft: PhishingCampaignDraft): Promise<CampaignDraftView> {
    const [template, departments, users] = await Promise.all([
      draft.templateId
        ? tx.phishingTemplate.count({ where: { id: draft.templateId, OR: [{ organizationId }, { organizationId: null }] } })
        : Promise.resolve(0),
      draft.departmentIds.length
        ? tx.department.findMany({ where: { organizationId, id: { in: draft.departmentIds } }, select: { id: true } })
        : Promise.resolve([]),
      draft.userIds.length
        ? tx.user.findMany({
            where: { organizationId, status: 'ACTIVE', id: { in: draft.userIds } },
            select: { id: true, email: true, firstName: true, lastName: true, department: { select: { id: true, name: true } } },
            orderBy: [{ lastName: { sort: 'asc', nulls: 'last' } }, { email: 'asc' }],
          })
        : Promise.resolve([]),
    ]);
    const existingDepartments = new Set(departments.map((department) => department.id));
    return {
      id: draft.id,
      name: draft.name,
      templateId: template > 0 ? draft.templateId : null,
      audienceType: draft.audienceType,
      departmentIds: draft.departmentIds.filter((id) => existingDepartments.has(id)),
      users,
      windowStart: draft.windowStart?.toISOString() ?? null,
      windowEnd: draft.windowEnd?.toISOString() ?? null,
      updatedAt: draft.updatedAt.toISOString(),
    };
  }
}
