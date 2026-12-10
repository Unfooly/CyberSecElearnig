import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Role } from '@cyberszkolo/shared';
import { AuthenticatedUser } from '../../auth/interfaces/jwt-payload.interface';
import { KeyedMutex } from '../../common/keyed-mutex';
import { TenantPrismaService } from '../../prisma/tenant-prisma.service';
import { JUSTIFICATION_MIN_LENGTH, PeopleFilter, SetPersonalResultsDto } from '../dto/results.dto';
import { isUncertainFailureCode } from '../transport/phishing-mail-transport';
import {
  departmentRowsFromGroups,
  factsAsOf,
  Group,
  groupByDepartment,
  isReportedAfterClick,
  MIN_GROUP_SIZE,
  NO_DEPARTMENT_LABEL,
  ResultRow,
  summaryRowFromStats,
  totalStats,
} from './results-aggregation';
import { toCsv } from './results-csv';
import { ResultsSnapshot, ResultsSnapshotCache } from './results-snapshot-cache';

const err = (code: string, message: string) => ({ code, message });
export const PERSONAL_RESULTS_DISABLED = err('PERSONAL_RESULTS_DISABLED', 'Wyniki osobowe są wyłączone. Włącz je w ustawieniach (wymaga uzasadnienia).');
export const JUSTIFICATION_REQUIRED = err('JUSTIFICATION_REQUIRED', `Uzasadnienie włączenia wyników osobowych jest wymagane (min. ${JUSTIFICATION_MIN_LENGTH} znaków).`);
export const PERSONAL_RESULTS_UNCHANGED = err('PERSONAL_RESULTS_UNCHANGED', 'Ustawienie ma już taką wartość.');

/** Okno (dni) wyników w przeglądzie i KPI dashboardu. */
export const RESULTS_WINDOW_DAYS = 90;
/** Bezpiecznik zapytań o odbiorców (5000 x kilka kampanii). */
const MAX_RECIPIENT_ROWS = 100_000;
const MAX_PEOPLE_ROWS = 5000;

export interface ResultsView {
  scope: 'ORGANIZATION' | 'DEPARTMENT';
  minGroupSize: number;
  campaign: { id: string; name: string; status: string; windowStart: Date; windowEnd: Date } | null;
  /** Liczba kampanii organizacji z okna przeglądu; null dla DEPARTMENT_MANAGER (metadane całej organizacji). */
  campaignsCount: number | null;
  /** Chwila policzenia migawki agregatów (odświeżana nie częściej niż raz na godzinę); UI pokazuje "dane z godz.". */
  dataAsOf: Date;
  /** Cała organizacja (tylko ORG_ADMIN; null, gdy za mało danych zwraca wiersz z insufficientData). */
  total: ResultRow | null;
  departments: ResultRow[];
}

/** Wynik kampanii na liście kampanii: sumy całej kampanii, null poniżej progu (`insufficientData`). */
export interface CampaignListResult {
  minGroupSize: number;
  dataAsOf: Date;
  insufficientData: boolean;
  delivered: number | null;
  clicked: number | null;
  submitted: number | null;
  reported: number | null;
  clickRate: number | null;
  reportRate: number | null;
}

/** Brak migawki dla kampanii (jeszcze nic nie dostarczono albo kampania nowsza niż migawka) - jak wynik poniżej progu. */
export function emptyCampaignListResult(dataAsOf: Date): CampaignListResult {
  return toCampaignListResult(summaryRowFromStats('ALL', null, '', { delivered: 0, clicked: 0, submitted: 0, reported: 0, reportedAfterClick: 0, reportedAfterAnalysis: 0 }), dataAsOf);
}

function toCampaignListResult(row: ResultRow, dataAsOf: Date): CampaignListResult {
  return {
    minGroupSize: MIN_GROUP_SIZE,
    dataAsOf,
    insufficientData: row.insufficientData,
    delivered: row.delivered,
    clicked: row.clicked,
    submitted: row.submitted,
    reported: row.reported,
    clickRate: row.clickRate,
    reportRate: row.reportRate,
  };
}

export type DeliveryStatus = 'SENT' | 'FAILED' | 'UNCERTAIN' | 'PENDING';

export interface PersonResult {
  userId: string | null;
  name: string | null;
  email: string | null;
  departmentName: string | null;
  delivery: DeliveryStatus;
  failureCode: string | null;
  sentAt: Date | null;
  clickedAt: Date | null;
  submittedAt: Date | null;
  /** Zgłosił(a) wiadomość jako podejrzaną (moduł zgłoszeń) - to wynik osobowy: ta sama flaga, ten sam audyt. */
  reportedAt: Date | null;
  /** Kliknął(ęła), a potem zgłosił(a). */
  reportedAfterClick: boolean;
  /** Zgłosił(a) z okienka „Sprawdź maila”, po ocenie wiadomości (D-288). */
  reportedAfterAnalysis: boolean;
}

export interface PersonalResultsSettingsView {
  personalResultsEnabled: boolean;
  justification: string | null;
  changedByEmail: string | null;
  updatedAt: Date | null;
}

export interface VisibilityAuditView {
  id: string;
  action: string;
  justification: string | null;
  campaignId: string | null;
  filter: string | null;
  rowCount: number | null;
  actorEmail: string;
  createdAt: Date;
}

/** Użytkownik wywołujący odczytany z bazy (rola, dział - nie z tokenu). */
interface Actor {
  email: string;
  role: Role | string;
  status: string;
  departmentId: string | null;
  department: { name: string } | null;
}

const FACT_SELECT = {
  departmentId: true,
  departmentName: true,
  sentAt: true,
  clickedAt: true,
  submittedAt: true,
  reportedAt: true,
  reportedAfterAnalysis: true,
} as const;

/**
 * Wyniki symulacji. Trzy poziomy dostępu, egzekwowane W SERWISIE (nie tylko w kontrolerze/UI):
 *  1. AGREGATY per dział z progiem minimalnej liczebności (ORG_ADMIN: cała organizacja; DEPARTMENT_MANAGER: WYŁĄCZNIE
 *     własny dział, jako jeden wiersz z tym samym progiem) - wejście agregatora to fakty BEZ identyfikatorów osób.
 *  2. WYNIKI OSOBOWE (kto kliknął): tylko ORG_ADMIN i tylko przy włączonej fladze `personalResultsEnabled`, czytanej z
 *     bazy w tej samej transakcji co dane (nigdy z JWT/cache). Każdy wgląd i eksport zapisuje wiersz audytu W TEJ SAMEJ
 *     transakcji - nie da się odczytać danych bez śladu. DEPARTMENT_MANAGER nigdy nie dostaje wyników osobowych.
 *  3. Ustawienie flagi: tylko ORG_ADMIN, włączenie wymaga uzasadnienia; zmiana i audyt w jednej transakcji.
 * Każde zapytanie ma jawny warunek organizationId i idzie przez runInOrgContext (RLS jako druga linia obrony).
 */
@Injectable()
export class PhishingResultsService {
  private readonly toggleLock = new KeyedMutex();

  constructor(
    private readonly tenantPrisma: TenantPrismaService,
    private readonly snapshots: ResultsSnapshotCache,
  ) {}

  // ---- agregaty ----------------------------------------------------------------------------------------------------
  //
  // Agregaty (widok per dział, CSV agregatów, KPI) czytamy z MIGAWKI odświeżanej nie częściej niż raz na godzinę
  // (ResultsSnapshotCache): to jedno tanie ograniczenie kanału różnicowania w czasie. Autoryzacja (rola, status, dział,
  // istnienie kampanii) idzie ZAWSZE świeżo z bazy i PRZED odczytem migawki; w migawce są tylko liczby per dział.
  // Wyniki osobowe (people) migawki nie używają - są audytowane i czytane bez opóźnienia.

  /** Przegląd z ostatnich RESULTS_WINDOW_DAYS dni (wszystkie kampanie organizacji), z zakresem wynikającym z roli. */
  async overview(user: AuthenticatedUser, now: Date = new Date()): Promise<ResultsView> {
    const since = new Date(now.getTime() - RESULTS_WINDOW_DAYS * 24 * 3_600_000);
    const { actor, campaignsCount } = await this.tenantPrisma.runInOrgContext(user.organizationId, async (tx) => {
      const actor = await this.loadActor(tx, user);
      this.assertCanViewAggregates(actor);
      const campaignsCount = await tx.phishingCampaign.count({ where: { organizationId: user.organizationId, createdAt: { gte: since } } });
      return { actor, campaignsCount };
    });
    const snapshot = await this.overviewSnapshot(user.organizationId, now);
    return this.buildView(actor, snapshot, null, campaignsCount);
  }

  /** Wyniki jednej kampanii per dział. */
  async campaignDepartments(user: AuthenticatedUser, campaignId: string, now: Date = new Date()): Promise<ResultsView> {
    const { actor, campaign } = await this.tenantPrisma.runInOrgContext(user.organizationId, async (tx) => {
      const actor = await this.loadActor(tx, user);
      this.assertCanViewAggregates(actor);
      const campaign = await tx.phishingCampaign.findFirst({
        where: { id: campaignId, organizationId: user.organizationId },
        select: { id: true, name: true, status: true, windowStart: true, windowEnd: true },
      });
      if (!campaign) {
        throw new NotFoundException('Nie znaleziono kampanii.');
      }
      return { actor, campaign };
    });
    // Klucz z organizationId z JWT i identyfikatorem kampanii POTWIERDZONEJ powyżej jako należącej do tej organizacji.
    const snapshot = await this.snapshots.get(`${user.organizationId}:campaign:${campaignId}`, (asOf) => this.computeGroups(user.organizationId, { campaignId }, asOf), now);
    return this.buildView(actor, snapshot, campaign, 1);
  }

  /** KPI "podatność na phishing" dla dashboardu (cała organizacja; wartości tylko przy liczebności >= próg). Z tej samej migawki co przegląd. */
  async susceptibilityKpi(organizationId: string, now: Date = new Date()): Promise<{ clickRate: number | null; submitRate: number | null; reportRate: number | null }> {
    const snapshot = await this.overviewSnapshot(organizationId, now);
    const row = summaryRowFromStats('ALL', null, 'Cała organizacja', totalStats(snapshot.groups));
    return { clickRate: row.clickRate, submitRate: row.submitRate, reportRate: row.reportRate };
  }

  /**
   * Wiersze wyników symulacji (organizacja + działy, ostatnie RESULTS_WINDOW_DAYS dni) dla wskaźnika ryzyka (D-228) - to samo, co
   * ORG_ADMIN widzi w przeglądzie wyników: już PO progu minimalnej liczebności, bez osób. Rola i status czytane z bazy (jak
   * overview), nie z tokenu: zdegradowany albo usunięty admin dostaje 403 od razu, a nie po wygaśnięciu tokenu.
   */
  async organizationRowsForRisk(user: AuthenticatedUser, now: Date = new Date()): Promise<{ total: ResultRow; departments: ResultRow[] }> {
    await this.tenantPrisma.runInOrgContext(user.organizationId, async (tx) => {
      const actor = await this.loadActor(tx, user);
      if (actor.role !== Role.ORG_ADMIN) throw new ForbiddenException('Brak uprawnień do tego zasobu');
    });
    const { groups } = await this.overviewSnapshot(user.organizationId, now);
    return { total: summaryRowFromStats('ALL', null, 'Cała organizacja', totalStats(groups)), departments: departmentRowsFromGroups(groups) };
  }

  /**
   * Wynik każdej kampanii organizacji do listy kampanii (D-293): sumy per kampania (dostarczono, kliknęło, podało dane, zgłosiło),
   * BEZ działów i osób. Te same ochrony co wynik kampanii na jej stronie: rola ORG_ADMIN i status z bazy przed odczytem, próg
   * minimalnej liczebności (poniżej - same null), migawka odświeżana nie częściej niż raz na godzinę (jedna na całą listę).
   * Cztery zapytania agregujące (GROUP BY kampania: dostarczono, kliknęło, formularz, zgłosiło - każde z warunkiem czasu migawki)
   * dla wszystkich kampanii organizacji naraz - bez N+1, raz na okno migawki.
   */
  async campaignListResults(user: AuthenticatedUser, now: Date = new Date()): Promise<{ dataAsOf: Date; results: Map<string, CampaignListResult> }> {
    await this.tenantPrisma.runInOrgContext(user.organizationId, async (tx) => {
      const actor = await this.loadActor(tx, user);
      if (actor.role !== Role.ORG_ADMIN) throw new ForbiddenException('Brak uprawnień do tego zasobu');
    });
    const organizationId = user.organizationId;
    // W migawce grupa = kampania (key = id kampanii, bez działu i nazwy) - wyłącznie liczby, jak w migawkach per dział.
    const snapshot = await this.snapshots.get(
      `${organizationId}:campaign-list`,
      async (asOf) => {
        // Zdarzenie "zaszło" = znacznik czasu ustawiony i (przy włączonym cache) nie późniejszy niż początek okna (B-222).
        const happened = asOf ? { lte: asOf } : { not: null };
        // Dostarczona = dostawca przyjął albo odbiorca kliknął lub zgłosił (isDelivered w results-aggregation).
        const delivered: Prisma.PhishingCampaignRecipientWhereInput = { OR: [{ sentAt: happened }, { clickedAt: happened }, { reportedAt: happened }] };
        const count = (tx: Prisma.TransactionClient, where: Prisma.PhishingCampaignRecipientWhereInput) =>
          tx.phishingCampaignRecipient.groupBy({ by: ['campaignId'], where: { organizationId, AND: [delivered, where] }, _count: { _all: true } });
        const [deliveredRows, clickedRows, submittedRows, reportedRows] = await this.tenantPrisma.runInOrgContext(organizationId, async (tx) => [
          await count(tx, {}),
          await count(tx, { clickedAt: happened }),
          await count(tx, { submittedAt: happened }),
          await count(tx, { reportedAt: happened }),
        ]);
        const byCampaign = (rows: { campaignId: string; _count: { _all: number } }[]) => new Map(rows.map((row) => [row.campaignId, row._count._all]));
        const [clicked, submitted, reported] = [byCampaign(clickedRows), byCampaign(submittedRows), byCampaign(reportedRows)];
        return deliveredRows.map((row) => ({
          key: row.campaignId,
          departmentId: null,
          name: '',
          stats: {
            delivered: row._count._all,
            clicked: clicked.get(row.campaignId) ?? 0,
            submitted: submitted.get(row.campaignId) ?? 0,
            reported: reported.get(row.campaignId) ?? 0,
            reportedAfterClick: 0,
            reportedAfterAnalysis: 0,
          },
        }));
      },
      now,
    );
    const dataAsOf = new Date(snapshot.computedAt);
    const results = new Map<string, CampaignListResult>();
    for (const group of snapshot.groups) {
      results.set(group.key, toCampaignListResult(summaryRowFromStats('ALL', null, '', group.stats), dataAsOf));
    }
    return { dataAsOf, results };
  }

  private overviewSnapshot(organizationId: string, now: Date): Promise<ResultsSnapshot> {
    return this.snapshots.get(
      `${organizationId}:overview`,
      (asOf) => {
        // Okno RESULTS_WINDOW_DAYS liczone od stanu migawki, żeby wynik nie zależał od chwili pierwszego żądania w oknie (B-222).
        const since = new Date((asOf ?? now).getTime() - RESULTS_WINDOW_DAYS * 24 * 3_600_000);
        return this.computeGroups(organizationId, { campaign: { organizationId, createdAt: { gte: since } } }, asOf);
      },
      now,
    );
  }

  /**
   * Przelicza statystyki per dział z odbiorców (jedno zapytanie w kontekście organizacji); wynik nie zawiera identyfikatorów osób.
   * `asOf` (początek okna migawki): zdarzenia późniejsze są pomijane (B-222); `null` = bez filtra czasu.
   */
  private async computeGroups(organizationId: string, recipientFilter: Prisma.PhishingCampaignRecipientWhereInput, asOf: Date | null): Promise<Group[]> {
    const facts = await this.tenantPrisma.runInOrgContext(organizationId, (tx) =>
      tx.phishingCampaignRecipient.findMany({
        // Odbiorcy dodani po asOf nie istnieli w stanie migawki: bez tego przy limicie wierszy wynik zależałby od chwili liczenia.
        where: { organizationId, ...recipientFilter, ...(asOf ? { createdAt: { lte: asOf } } : {}) },
        select: FACT_SELECT,
        orderBy: { id: 'asc' }, // deterministyczny wybór, gdyby limit został przekroczony
        take: MAX_RECIPIENT_ROWS,
      }),
    );
    return groupByDepartment(facts.map((fact) => factsAsOf(fact, asOf)));
  }

  /** CSV agregatów per dział (ten sam zakres i progi co widok; bez danych osobowych). */
  departmentsCsv(view: ResultsView): string {
    const rows = view.departments.map((row) => [
      row.name,
      row.delivered,
      row.clicked,
      row.submitted,
      row.reported,
      row.reportedAfterClick,
      row.reportedAfterAnalysis,
      row.clickRate,
      row.submitRate,
      row.reportRate,
      row.insufficientData ? `Za mało danych (mniej niż ${view.minGroupSize} osoby)` : '',
    ]);
    return toCsv(
      ['Dział', 'Dostarczono', 'Kliknęło', 'Wysłało formularz', 'Zgłosiło', 'W tym zgłosiło po kliknięciu', 'W tym zgłosiło po sprawdzeniu maila', '% kliknęło', '% wysłało formularz', '% zgłosiło', 'Uwagi'],
      rows,
    );
  }

  /** Agregaty widzą tylko ORG_ADMIN i DEPARTMENT_MANAGER (rola z bazy). */
  private assertCanViewAggregates(actor: Actor): void {
    if (actor.role !== Role.ORG_ADMIN && actor.role !== Role.DEPARTMENT_MANAGER) {
      throw new ForbiddenException('Brak uprawnień do tego zasobu');
    }
  }

  /** Widok z migawki statystyk per dział (bez odbiorców); `actor` (rola, status, dział) pochodzi ze świeżego odczytu z bazy. */
  private buildView(actor: Actor, snapshot: ResultsSnapshot, campaign: ResultsView['campaign'], campaignsCount: number): ResultsView {
    const dataAsOf = new Date(snapshot.computedAt);
    if (actor.role === Role.ORG_ADMIN) {
      return {
        scope: 'ORGANIZATION',
        minGroupSize: MIN_GROUP_SIZE,
        campaign,
        campaignsCount,
        dataAsOf,
        total: summaryRowFromStats('ALL', null, 'Cała organizacja', totalStats(snapshot.groups)),
        departments: departmentRowsFromGroups(snapshot.groups),
      };
    }
    if (actor.role !== Role.DEPARTMENT_MANAGER) {
      throw new ForbiddenException('Brak uprawnień do tego zasobu');
    }
    // Kierownik działu: tylko jego odbiorcy, jeden wiersz z progiem. Reszta organizacji i podział na inne działy nie
    // opuszczają serwisu - także metadane: liczba kampanii organizacji (null) i istnienie kampanii, w której jego dział
    // nie uczestniczył (404 jak dla nieistniejącej).
    if (!actor.departmentId) {
      if (campaign) throw new NotFoundException('Nie znaleziono kampanii.');
      return { scope: 'DEPARTMENT', minGroupSize: MIN_GROUP_SIZE, campaign, campaignsCount: null, dataAsOf, total: null, departments: [] };
    }
    const own = snapshot.groups.find((group) => group.departmentId === actor.departmentId);
    if (campaign && !own) {
      throw new NotFoundException('Nie znaleziono kampanii.');
    }
    const row = summaryRowFromStats('DEPARTMENT', actor.departmentId, actor.department?.name ?? NO_DEPARTMENT_LABEL, own?.stats ?? totalStats([]));
    return { scope: 'DEPARTMENT', minGroupSize: MIN_GROUP_SIZE, campaign, campaignsCount: null, dataAsOf, total: null, departments: [row] };
  }

  /** Użytkownik wywołujący z BAZY: musi istnieć w organizacji i być ACTIVE; rola i dział pochodzą stąd, nie z tokenu. */
  private async loadActor(tx: Prisma.TransactionClient, user: AuthenticatedUser): Promise<Actor> {
    const record = await tx.user.findFirst({
      where: { id: user.userId, organizationId: user.organizationId },
      select: { email: true, role: true, status: true, departmentId: true, department: { select: { name: true } } },
    });
    if (!record || record.status !== 'ACTIVE') {
      throw new ForbiddenException('Brak uprawnień do tego zasobu');
    }
    return record;
  }

  // ---- wyniki osobowe (guard + audyt) ------------------------------------------------------------------------------

  /**
   * Wyniki osobowe kampanii. W JEDNEJ transakcji: rola ORG_ADMIN i status ACTIVE z bazy -> flaga z bazy pod blokadą
   * wiersza (FOR SHARE: równoległe wyłączenie flagi poczeka na zakończenie odczytu albo wygra i odczyt dostanie 403) ->
   * kampania istnieje -> odczyt -> WPIS AUDYTU (VIEWED/EXPORTED z zakresem i liczbą wierszy). Brak flagi = 403 bez
   * odczytu i bez wpisu; błąd zapisu audytu cofa całość, a dane opuszczają serwis dopiero po commicie transakcji, więc
   * nie da się ich dostać bez śladu.
   */
  async people(user: AuthenticatedUser, campaignId: string, filter: PeopleFilter = 'ALL', action: 'VIEWED' | 'EXPORTED' = 'VIEWED'): Promise<PersonResult[]> {
    return this.tenantPrisma.runInOrgContext(user.organizationId, async (tx) => {
      const actor = await this.loadActor(tx, user);
      if (actor.role !== Role.ORG_ADMIN) {
        throw new ForbiddenException('Brak uprawnień do tego zasobu');
      }
      const settings = await tx.$queryRaw<{ personalResultsEnabled: boolean }[]>`
        SELECT "personalResultsEnabled" FROM "phishing_result_settings" WHERE "organizationId" = ${user.organizationId} FOR SHARE`;
      if (!settings[0]?.personalResultsEnabled) {
        throw new ForbiddenException(PERSONAL_RESULTS_DISABLED);
      }
      const campaign = await tx.phishingCampaign.findFirst({ where: { id: campaignId, organizationId: user.organizationId }, select: { id: true } });
      if (!campaign) {
        throw new NotFoundException('Nie znaleziono kampanii.');
      }

      const recipients = await tx.phishingCampaignRecipient.findMany({
        where: { organizationId: user.organizationId, campaignId },
        select: {
          userId: true,
          departmentName: true,
          sentAt: true,
          failedAt: true,
          failureCode: true,
          clickedAt: true,
          submittedAt: true,
          reportedAt: true,
          reportedAfterAnalysis: true,
        },
        take: MAX_PEOPLE_ROWS,
      });
      const userIds = recipients.map((recipient) => recipient.userId).filter((id): id is string => id !== null);
      const users = await tx.user.findMany({ where: { organizationId: user.organizationId, id: { in: userIds } }, select: { id: true, email: true, firstName: true, lastName: true } });
      const byId = new Map(users.map((entry) => [entry.id, entry]));

      const results = recipients.map((recipient): PersonResult => {
        const person = recipient.userId ? byId.get(recipient.userId) : undefined;
        const name = [person?.firstName, person?.lastName].filter(Boolean).join(' ');
        return {
          userId: recipient.userId,
          name: name || null,
          email: person?.email ?? null,
          departmentName: recipient.departmentName,
          delivery: this.delivery(recipient),
          failureCode: recipient.failureCode,
          sentAt: recipient.sentAt,
          clickedAt: recipient.clickedAt,
          submittedAt: recipient.submittedAt,
          reportedAt: recipient.reportedAt,
          reportedAfterClick: isReportedAfterClick(recipient),
          reportedAfterAnalysis: recipient.reportedAt !== null && recipient.reportedAfterAnalysis,
        };
      });
      const shown = results
        .filter((result) => this.matches(result, filter))
        .sort((a, b) => (a.name ?? a.email ?? '~').localeCompare(b.name ?? b.email ?? '~', 'pl'));
      // Ślad: kto, kiedy, którą kampanię, jaki zakres i ile osób zwrócono (w tej samej transakcji co odczyt).
      await tx.phishingResultVisibilityAudit.create({
        data: { organizationId: user.organizationId, action, campaignId, filter, rowCount: shown.length, actorUserId: user.userId, actorEmail: actor.email },
      });
      return shown;
    });
  }

  /**
   * Inny odczyt danych osobowych pod TĄ SAMĄ ochroną co people() (D-230 ryzyko osób, D-239 osoby w grupach ryzyka): w jednej transakcji rola
   * ORG_ADMIN i status ACTIVE z bazy -> flaga wyników osobowych z bazy (FOR SHARE) -> `read` -> wpis audytu VIEWED z zakresem
   * `scope` i liczbą zwróconych osób. Brak flagi = 403 bez odczytu i bez wpisu; błąd audytu cofa całość.
   * `read` NIE może mieć efektów ubocznych poza zwróceniem wierszy (żadnego zapisu danych na zewnątrz, kolejek itp.) - dane mogą
   * opuścić serwis dopiero po commicie razem z wpisem w dzienniku. Nowy zakres = nowy literał typu (kolumna `filter` ma 20 znaków).
   */
  async readPersonalAudited<T>(
    user: AuthenticatedUser,
    scope: 'RISK_PEOPLE' | 'RISK_GROUPS',
    read: (tx: Prisma.TransactionClient) => Promise<T[]>,
    // Dłuższy limit transakcji dla odczytów z kilkoma większymi zapytaniami (osoby w grupach ryzyka, D-239).
    txOptions?: { maxWait?: number; timeout?: number },
  ): Promise<T[]> {
    return this.readPersonalAuditedResult(
      user,
      scope,
      'VIEWED',
      async (tx) => {
        const rows = await read(tx);
        return { result: rows, rowCount: rows.length };
      },
      txOptions,
    );
  }

  /**
   * Jak readPersonalAudited, ale dla odczytu, który nie jest prostą listą (strona tabeli z sumą, plik CSV): `read` zwraca wynik i liczbę
   * pokazanych osób do dziennika; `action` - VIEWED (wgląd) albo EXPORTED (eksport). Status pracowników i jego CSV (D-279).
   */
  async readPersonalAuditedResult<T>(
    user: AuthenticatedUser,
    scope: 'RISK_PEOPLE' | 'RISK_GROUPS' | 'USERS_STATUS',
    action: 'VIEWED' | 'EXPORTED',
    read: (tx: Prisma.TransactionClient) => Promise<{ result: T; rowCount: number }>,
    txOptions?: { maxWait?: number; timeout?: number },
  ): Promise<T> {
    const run = async (tx: Prisma.TransactionClient) => {
      const actor = await this.loadActor(tx, user);
      if (actor.role !== Role.ORG_ADMIN) {
        throw new ForbiddenException('Brak uprawnień do tego zasobu');
      }
      const settings = await tx.$queryRaw<{ personalResultsEnabled: boolean }[]>`
        SELECT "personalResultsEnabled" FROM "phishing_result_settings" WHERE "organizationId" = ${user.organizationId} FOR SHARE`;
      if (!settings[0]?.personalResultsEnabled) {
        throw new ForbiddenException(PERSONAL_RESULTS_DISABLED);
      }
      const { result, rowCount } = await read(tx);
      await tx.phishingResultVisibilityAudit.create({
        data: { organizationId: user.organizationId, action, campaignId: null, filter: scope, rowCount, actorUserId: user.userId, actorEmail: actor.email },
      });
      return result;
    };
    return txOptions ? this.tenantPrisma.runInOrgContext(user.organizationId, run, txOptions) : this.tenantPrisma.runInOrgContext(user.organizationId, run);
  }

  /** CSV wyników osobowych (audyt EXPORTED, ta sama ochrona co people()). */
  async peopleCsv(user: AuthenticatedUser, campaignId: string, filter: PeopleFilter = 'ALL'): Promise<string> {
    const results = await this.people(user, campaignId, filter, 'EXPORTED');
    return toCsv(
      ['Imię i nazwisko', 'E-mail', 'Dział', 'Dostarczenie', 'Kod', 'Wysłano', 'Kliknięcie', 'Wysłanie formularza', 'Zgłoszenie', 'Zgłoszenie po kliknięciu', 'Zgłoszenie po sprawdzeniu maila'],
      results.map((result) => [
        result.name ?? '',
        result.email ?? '(usunięty pracownik)',
        result.departmentName ?? NO_DEPARTMENT_LABEL,
        result.delivery,
        result.failureCode ?? '',
        result.sentAt?.toISOString() ?? '',
        result.clickedAt?.toISOString() ?? '',
        result.submittedAt?.toISOString() ?? '',
        result.reportedAt?.toISOString() ?? '',
        result.reportedAfterClick ? 'tak' : '',
        result.reportedAfterAnalysis ? 'tak' : '',
      ]),
    );
  }

  private delivery(recipient: { sentAt: Date | null; failedAt: Date | null; failureCode: string | null; clickedAt: Date | null }): DeliveryStatus {
    if (recipient.sentAt) return 'SENT';
    if (recipient.failedAt) return recipient.failureCode && isUncertainFailureCode(recipient.failureCode) ? 'UNCERTAIN' : 'FAILED';
    return 'PENDING';
  }

  private matches(result: PersonResult, filter: PeopleFilter): boolean {
    switch (filter) {
      case 'PROBLEMS':
        return result.delivery === 'FAILED' || result.delivery === 'UNCERTAIN';
      case 'CLICKED':
        return result.clickedAt !== null;
      case 'SUBMITTED':
        return result.submittedAt !== null;
      case 'REPORTED':
        return result.reportedAt !== null;
      default:
        return true;
    }
  }

  // ---- ustawienia i audyt ------------------------------------------------------------------------------------------

  async getSettings(organizationId: string): Promise<PersonalResultsSettingsView> {
    const row = await this.tenantPrisma.runInOrgContext(organizationId, (tx) => tx.phishingResultSettings.findUnique({ where: { organizationId } }));
    return { personalResultsEnabled: row?.personalResultsEnabled ?? false, justification: row?.justification ?? null, changedByEmail: row?.changedByEmail ?? null, updatedAt: row?.updatedAt ?? null };
  }

  /**
   * Włączenie/wyłączenie wyników osobowych. Włączenie wymaga uzasadnienia (>= 20 znaków). Ustawienie i wpis audytu
   * (ENABLED/DISABLED) w JEDNEJ transakcji; ustawienie tej samej wartości = 409 (bez dubli w dzienniku).
   */
  async setPersonalResults(user: AuthenticatedUser, dto: SetPersonalResultsDto): Promise<PersonalResultsSettingsView> {
    const justification = dto.justification?.trim() || null;
    if (dto.enabled && (justification?.length ?? 0) < JUSTIFICATION_MIN_LENGTH) {
      throw new BadRequestException(JUSTIFICATION_REQUIRED);
    }
    // KeyedMutex (w procesie) trzyma oczekujące przełączenia poza pulą połączeń (patrz komentarz w KeyedMutex); blokada
    // doradcza poniżej zostaje jedyną ochroną między instancjami API.
    await this.toggleLock.run(user.organizationId, () => this.tenantPrisma.runInOrgContext(user.organizationId, async (tx) => {
      // Rola i status z bazy (nie z JWT) + blokada doradcza organizacji na czas zmiany: równoległe przełączenia się
      // serializują (jedno wygrywa, drugie dostaje 409 zamiast P2002/500 albo dubla wpisu ENABLED), a odczyty flagi
      // (FOR SHARE) czekają na zatwierdzenie zmiany.
      const actor = await this.loadActor(tx, user);
      if (actor.role !== Role.ORG_ADMIN) {
        throw new ForbiddenException('Brak uprawnień do tego zasobu');
      }
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`phishing-results:${user.organizationId}`}))`;
      const current = await tx.phishingResultSettings.findUnique({ where: { organizationId: user.organizationId } });
      if ((current?.personalResultsEnabled ?? false) === dto.enabled) {
        throw new ConflictException(PERSONAL_RESULTS_UNCHANGED);
      }
      const actorEmail = actor.email;
      await tx.phishingResultSettings.upsert({
        where: { organizationId: user.organizationId },
        create: { organizationId: user.organizationId, personalResultsEnabled: dto.enabled, justification, changedByEmail: actorEmail },
        update: { personalResultsEnabled: dto.enabled, justification, changedByEmail: actorEmail },
      });
      await tx.phishingResultVisibilityAudit.create({
        data: { organizationId: user.organizationId, action: dto.enabled ? 'ENABLED' : 'DISABLED', justification, actorUserId: user.userId, actorEmail },
      });
    }, { maxWait: 15_000, timeout: 30_000 }));
    return this.getSettings(user.organizationId);
  }

  /**
   * Dziennik dla ustawień: ostatnie `limit` wpisów + zmiany flagi (ENABLED/DISABLED z uzasadnieniem, najwyżej `flagLimit`) niezależnie od
   * limitu - wglądy w Status pracowników (każda strona tabeli, D-279) nie mogą wypchnąć z widoku, kto i dlaczego włączył wyniki osobowe
   * (decyzja właściciela 2026-12-07). Bez duplikatów, od najnowszych.
   */
  async audit(organizationId: string, limit = 200, flagLimit = 100): Promise<VisibilityAuditView[]> {
    const select = { id: true, action: true, justification: true, campaignId: true, filter: true, rowCount: true, actorEmail: true, createdAt: true } as const;
    const [latest, flagChanges] = await this.tenantPrisma.runInOrgContext(organizationId, (tx) =>
      Promise.all([
        tx.phishingResultVisibilityAudit.findMany({ where: { organizationId }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: limit, select }),
        tx.phishingResultVisibilityAudit.findMany({
          where: { organizationId, action: { in: ['ENABLED', 'DISABLED'] } },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: flagLimit,
          select,
        }),
      ]),
    );
    const byId = new Map([...latest, ...flagChanges].map((entry) => [entry.id, entry]));
    return [...byId.values()].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || b.id.localeCompare(a.id));
  }
}
