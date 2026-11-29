import { Injectable } from '@nestjs/common';
import { AssignmentStatus } from '@prisma/client';
import { TenantPrismaService } from '../prisma/tenant-prisma.service';
import { PhishingResultsService, RESULTS_WINDOW_DAYS } from '../phishing/results/phishing-results.service';
import { NO_DEPARTMENT_LABEL, OTHER_DEPARTMENTS_LABEL } from '../phishing/results/results-aggregation';
import { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';
import { PhishingFacts, RiskScore, riskScore, TrainingFacts } from './risk-score';
import { RiskHistoryPointDto, RiskOverviewDto, RiskRecommendationDto, RiskRowDto } from './dto/risk-overview.dto';

/**
 * Minimalna liczba pracowników w dziale, żeby dział miał WŁASNY wiersz ryzyka (D-228). Mniejsze działy łączymy w
 * „Pozostałe działy” - wynik 1-2 osobowego działu wskazywałby konkretne osoby. Wyniki symulacji mają dodatkowo własny
 * próg (results-aggregation, MIN_GROUP_SIZE) - dział, którego wiersz phishingu nie przeszedł progu, ma tylko składową
 * szkoleń.
 */
export const MIN_RISK_DEPARTMENT_SIZE = 5;
const MAX_RECOMMENDATIONS = 3;

const NO_DEPARTMENT_KEY = '__none__';
const noPhishing: PhishingFacts = { clickRate: null, submitRate: null, reportRate: null };

interface Bucket {
  departmentId: string | null;
  name: string;
  people: number;
  training: TrainingFacts;
}

const emptyTraining = (): TrainingFacts => ({ mandatoryTotal: 0, mandatoryCompleted: 0, overdue: 0 });

/** Ile dni wstecz pokazujemy trend wskaźnika. */
export const RISK_HISTORY_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Dzień UTC jako „YYYY-MM-DD”. */
export const dayKey = (date: Date) => date.toISOString().slice(0, 10);
/** Północ UTC danego dnia (kolumna DATE). */
export const utcDay = (date: Date) => new Date(`${dayKey(date)}T00:00:00.000Z`);

// Tylko aktywne przypisania obowiązkowe (D-069) - bieżący stan, jak KPI ukończenia.
const mandatoryActive = (organizationId: string) => ({ organizationId, mandatory: true, archivedAt: null });

function countAssignment(training: TrainingFacts, assignment: { status: AssignmentStatus; dueDate: Date | null }, now: Date): void {
  training.mandatoryTotal += 1;
  if (assignment.status === AssignmentStatus.COMPLETED) training.mandatoryCompleted += 1;
  else if (assignment.status === AssignmentStatus.OVERDUE || (assignment.dueDate !== null && assignment.dueDate < now)) training.overdue += 1;
}

function addTraining(target: TrainingFacts, source: TrainingFacts): void {
  target.mandatoryTotal += source.mandatoryTotal;
  target.mandatoryCompleted += source.mandatoryCompleted;
  target.overdue += source.overdue;
}

@Injectable()
export class RiskService {
  constructor(
    private readonly tenantPrisma: TenantPrismaService,
    private readonly phishingResults: PhishingResultsService,
  ) {}

  /**
   * organizationId WYŁĄCZNIE z JWT (DashboardController); rola i status admina sprawdzane w bazie przez serwis wyników symulacji.
   * Wynik nie zawiera danych o osobach - tylko działy i liczby.
   */
  async overview(user: AuthenticatedUser, now: Date = new Date()): Promise<RiskOverviewDto> {
    const organizationId = user.organizationId;
    const phishingRows = await this.phishingResults.organizationRowsForRisk(user, now);
    const historySince = new Date(now.getTime() - RISK_HISTORY_DAYS * DAY_MS);
    const { departments, users, assignments, snapshots } = await this.tenantPrisma.runInOrgContext(organizationId, async (tx) => {
      const [departments, users, assignments, snapshots] = await Promise.all([
        tx.department.findMany({ where: { organizationId }, select: { id: true, name: true } }),
        tx.user.findMany({ where: { organizationId }, select: { departmentId: true } }),
        tx.courseAssignment.findMany({ where: mandatoryActive(organizationId), select: { status: true, dueDate: true, user: { select: { departmentId: true } } } }),
        // Dzienne zapisy wskaźnika (D-229) - trend; dzisiejszy punkt dokłada się z bieżącego wyniku niżej.
        tx.riskScoreSnapshot.findMany({
          // Bez dzisiejszego dnia (dokładany z bieżącego wyniku) i bez dat z przyszłości (zły zegar joba) - kolejność zostaje rosnąca.
          where: { organizationId, day: { gte: utcDay(historySince), lt: utcDay(now) } },
          select: { day: true, score: true, trainingScore: true, phishingScore: true },
          orderBy: { day: 'asc' },
        }),
      ]);
      return { departments, users, assignments, snapshots };
    });

    const buckets = new Map<string, Bucket>();
    const bucketFor = (departmentId: string | null): Bucket => {
      const key = departmentId ?? NO_DEPARTMENT_KEY;
      let bucket = buckets.get(key);
      if (!bucket) {
        const name = departmentId === null ? NO_DEPARTMENT_LABEL : (departments.find((d) => d.id === departmentId)?.name ?? NO_DEPARTMENT_LABEL);
        bucket = { departmentId, name, people: 0, training: emptyTraining() };
        buckets.set(key, bucket);
      }
      return bucket;
    };
    for (const user of users) bucketFor(user.departmentId).people += 1;
    for (const assignment of assignments) countAssignment(bucketFor(assignment.user.departmentId).training, assignment, now);

    // Wiersze phishingu po progu liczebności; tylko wiersze konkretnego działu (OTHER/ALL nie da się przypisać działowi).
    const phishingByDepartment = new Map<string, PhishingFacts>();
    for (const row of phishingRows.departments) {
      if (row.insufficientData || (row.kind !== 'DEPARTMENT' && row.kind !== 'NO_DEPARTMENT')) continue;
      phishingByDepartment.set(row.departmentId ?? NO_DEPARTMENT_KEY, { clickRate: row.clickRate, submitRate: row.submitRate, reportRate: row.reportRate });
    }

    // Działy poniżej progu łączymy w „Pozostałe działy”. Jak w results-aggregation: gdyby wiersz zbiorczy był za mały,
    // dokładamy najmniejszy widoczny dział, aż dojdzie do progu - inaczej wynik małej grupy wyszedłby z różnicy
    // „organizacja minus widoczne działy”. Gdy żaden dział (także po połączeniu) nie ma osobnego wiersza, nie ma wierszy
    // działów - wiersz zbiorczy byłby wtedy równy wierszowi organizacji.
    // Próg chroni wyniki symulacji; szkolenia admin i tak widzi per osoba (status pracowników) - to nie gwarancja prywatności szkoleń.
    const visible = [...buckets.values()].filter((bucket) => bucket.people >= MIN_RISK_DEPARTMENT_SIZE).sort((a, b) => a.people - b.people);
    const small = [...buckets.values()].filter((bucket) => bucket.people > 0 && bucket.people < MIN_RISK_DEPARTMENT_SIZE);
    const peopleIn = (list: Bucket[]) => list.reduce((sum, bucket) => sum + bucket.people, 0);
    while (small.length > 0 && peopleIn(small) < MIN_RISK_DEPARTMENT_SIZE && visible.length > 0) {
      small.push(visible.shift() as Bucket);
    }

    const rows: RiskRowDto[] = visible.map((bucket) => ({
      kind: bucket.departmentId === null ? 'NO_DEPARTMENT' : 'DEPARTMENT',
      departmentId: bucket.departmentId,
      name: bucket.name,
      people: bucket.people,
      ...riskScore(bucket.training, phishingByDepartment.get(bucket.departmentId ?? NO_DEPARTMENT_KEY) ?? noPhishing),
    }));
    // Wiersz zbiorczy bez phishingu: „Pozostałe” w wynikach symulacji obejmuje inny zbiór działów.
    if (rows.length > 0 && peopleIn(small) >= MIN_RISK_DEPARTMENT_SIZE) {
      const training = emptyTraining();
      small.forEach((bucket) => addTraining(training, bucket.training));
      rows.push({ kind: 'OTHER', departmentId: null, name: OTHER_DEPARTMENTS_LABEL, people: peopleIn(small), ...riskScore(training, noPhishing) });
    }
    rows.sort((a, b) => (b.score ?? -1) - (a.score ?? -1));

    const orgTraining = emptyTraining();
    buckets.forEach((bucket) => addTraining(orgTraining, bucket.training));
    const orgPhishingRow = phishingRows.total;
    const organization = {
      people: users.length,
      ...riskScore(orgTraining, { clickRate: orgPhishingRow.clickRate, submitRate: orgPhishingRow.submitRate, reportRate: orgPhishingRow.reportRate }),
    };

    // Trend: zapisane dni + dzisiejszy punkt z bieżącego wyniku (job zapisuje raz na dobę, więc dziś może jeszcze nie być wiersza).
    const today = dayKey(now);
    const history: RiskHistoryPointDto[] = snapshots.map((snapshot) => ({
      day: dayKey(snapshot.day),
      score: snapshot.score,
      trainingScore: snapshot.trainingScore,
      phishingScore: snapshot.phishingScore,
    }));
    history.push({ day: today, score: organization.score, trainingScore: organization.trainingScore, phishingScore: organization.phishingScore });

    return {
      organization,
      departments: rows,
      recommendations: this.recommendations(organization.drivers, rows),
      history,
      minDepartmentSize: MIN_RISK_DEPARTMENT_SIZE,
      phishingWindowDays: RESULTS_WINDOW_DAYS,
    };
  }

  /**
   * Wynik całej organizacji bez kontekstu użytkownika - dla dziennego zapisu (job). Te same dane co wiersz organizacji w overview:
   * szkolenia z przypisań i KPI phishingu po progu liczebności (susceptibilityKpi). Bez działów i osób.
   */
  async organizationScore(organizationId: string, now: Date = new Date()): Promise<RiskScore> {
    const kpi = await this.phishingResults.susceptibilityKpi(organizationId, now);
    const assignments = await this.tenantPrisma.runInOrgContext(organizationId, (tx) =>
      tx.courseAssignment.findMany({ where: mandatoryActive(organizationId), select: { status: true, dueDate: true } }),
    );
    const training = emptyTraining();
    for (const assignment of assignments) countAssignment(training, assignment, now);
    return riskScore(training, kpi);
  }

  /** Najważniejszy czynnik każdego z najbardziej narażonych działów (średnie i wysokie ryzyko); bez działów - czynniki organizacji. */
  private recommendations(orgDrivers: RiskOverviewDto['organization']['drivers'], rows: RiskRowDto[]): RiskRecommendationDto[] {
    const fromDepartments = rows
      .filter((row) => row.kind !== 'OTHER' && (row.level === 'MEDIUM' || row.level === 'HIGH') && row.drivers.length > 0)
      .slice(0, MAX_RECOMMENDATIONS)
      .map((row) => ({ departmentName: row.name, driver: row.drivers[0] }));
    if (fromDepartments.length > 0) return fromDepartments;
    return orgDrivers.slice(0, MAX_RECOMMENDATIONS).map((driver) => ({ departmentName: null, driver }));
  }
}
