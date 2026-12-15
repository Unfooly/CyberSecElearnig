import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AchievementRank, AssignmentStatus, Course, CourseAssignment, Prisma } from '@prisma/client';
import { ContentLocale, choosePlayerLocale, parseAcceptLanguage } from '@cyberszkolo/content';
import { TenantPrismaService } from '../prisma/tenant-prisma.service';
import { GamificationService } from '../gamification/gamification.service';
import { module2Facts } from '../gamification/achievements';
import { COURSE_COMPLETION_XP, MODULE_2_SLUG } from '../gamification/gamification.constants';
import { SubmitBlockProgressDto } from './dto/submit-block-progress.dto';
import { CourseAssignmentSummaryDto } from './dto/course-assignment-summary.dto';
import { CourseCatalogItemDto } from './dto/course-catalog-item.dto';
import { CourseDetailDto } from './dto/course-detail.dto';
import { CourseProgressResponseDto } from './dto/course-progress-response.dto';
import {
  EvidenceSummary,
  clientProgress,
  evidenceSummary,
  noteKeyForRef,
  projectBlockForStart,
  resolveNote,
  revealedBlockAt,
  shuffleContext,
  toClientNote,
} from './client-view';
import { resolveVersion, upgradeUnstartedPin } from './course-versions';
import { moduleMetaFor, warmModuleMeta } from './module-meta';
import { ProgressV2, computeScore, entryOf, readProgress, toJson } from './progress';
import { QuizResult, finalQuizIndexes, quizResultOf, quizScore, quizViewOf } from './quiz';
import {
  AttemptResponse,
  ChallengeResponse,
  CheckResponse,
  evaluateAttempt,
  evaluateChallenge,
  evaluateCheck,
  evaluateExploration,
  evaluateSubmit,
  pickReaction,
} from './scoring/evaluate';
import { CheckBlockDto } from './dto/check-block.dto';
import { localizedBadgeTexts, localizedIcon } from '../gamification/achievement-texts';

// `user` dołącza findOwnAssignment (język szkoleń z konta); opcjonalne w typie - brak relacji (np. przypisanie z innego źródła) = „wg przeglądarki”.
type AssignmentWithCourse = CourseAssignment & { course: Course; user?: { contentLocale: string | null } };

/**
 * Język gracza dla tego żądania (D-133): ustawienie konta („Język szkoleń”), potem język przeglądarki (Accept-Language przekazany przez
 * BFF), potem EN. Liczony przy każdym żądaniu kursu - zmiana ustawienia działa od następnego widoku; w obrębie żądania jeden język.
 */
function playerLocaleOf(assignment: AssignmentWithCourse, acceptLanguage: string | undefined): ContentLocale {
  return choosePlayerLocale(assignment.user?.contentLocale ?? null, parseAcceptLanguage(acceptLanguage));
}

/** Ekran startu i końca modułu (D-163): kolumny katalogu + okładki, numer sprawy i podtytuł w języku treści z module.json (module-meta.ts). */
function moduleInfoOf(course: Course, locale: ContentLocale): CourseDetailDto['moduleInfo'] {
  // Kurs utworzony wprost (bez importu) nie ma slug - bez okładek i numeru.
  const meta = course.slug ? moduleMetaFor(course.slug, locale) : { cover: null, caseNumber: null, subtitle: null, notice: null };
  return {
    category: course.category,
    durationMinutes: course.durationMinutes,
    subtitle: meta.subtitle ?? course.subtitle ?? null,
    caseNumber: meta.caseNumber,
    notice: meta.notice,
    cover: meta.cover,
  };
}

/**
 * Fakty modułu 2 do osiągnięć (D-124) przy ukończeniu kursu - obronnie: nietypowa treść wersji nie może zablokować ukończenia (500 przy
 * ostatnim bloku); wtedy bez osiągnięć zależnych od treści, jak w przyznaniu wstecznym (GamificationService.syncAchievements).
 */
function safeModule2Facts(progress: ProgressV2, blocks: Parameters<typeof module2Facts>[1]) {
  try {
    return module2Facts(progress, blocks);
  } catch {
    return undefined;
  }
}

/** Osiągnięcie przyznane zapisem stanu sceny (easter egg, D-199) - nazwa i grafika w języku gracza, jak w nagrodzie za ukończenie. */
export interface ExploreUnlockedBadge {
  code: string;
  title: string;
  icon: string;
  rank: AchievementRank | null;
}

@Injectable()
export class CoursesService implements OnModuleInit {
  private readonly shuffleSecret: string;

  // Metadane ekranu startu (D-163) wczytane raz przy starcie API - pierwsze /start nie czyta plików synchronicznie w żądaniu.
  onModuleInit(): void {
    warmModuleMeta();
  }

  constructor(
    private readonly tenantPrisma: TenantPrismaService,
    private readonly gamificationService: GamificationService,
    configService: ConfigService,
  ) {
    // Ten sam sekret co JWT (etykieta w HMAC oddziela zastosowania) - patrz shuffleContext.
    this.shuffleSecret = configService.getOrThrow<string>('JWT_SECRET');
  }

  /**
   * organizationId i userId pochodzą WYŁĄCZNIE z tokena JWT wywołującego
   * (zob. CoursesController) — endpointy świadomie nie przyjmują ich od
   * klienta.
   */
  async listMyCourses(organizationId: string, userId: string): Promise<CourseAssignmentSummaryDto[]> {
    const assignments = await this.tenantPrisma.runInOrgContext(organizationId, (tx) =>
      tx.courseAssignment.findMany({
        // Tylko AKTYWNE (D-069): przypisanie zarchiwizowane restartem to historia, nie pozycja "moich kursów".
        where: { organizationId, userId, archivedAt: null },
        include: {
          course: {
            select: {
              id: true,
              title: true,
              subtitle: true,
              thumbnail: true,
              category: true,
              durationMinutes: true,
              contentBlocks: true,
            },
          },
          courseVersion: { select: { blockCount: true } },
        },
        orderBy: { createdAt: 'asc' },
      }),
    );

    return assignments.map((assignment) => ({
      assignmentId: assignment.id,
      courseId: assignment.course.id,
      title: assignment.course.title,
      // D-340: krótki opis na karcie modułu - ta sama kolumna co w katalogu (katalog pomija przypisane, więc stamtąd go nie weźmiemy).
      subtitle: assignment.course.subtitle ?? null,
      thumbnail: assignment.course.thumbnail,
      category: assignment.course.category,
      durationMinutes: assignment.course.durationMinutes,
      // PER PRZYPISANIE (D-065), nie course.mandatory: ten sam kurs bywa jednocześnie samoobsługowy (zawsze false) i
      // ręcznie przypisany (mandatory admina) dla różnych pracowników.
      mandatory: assignment.mandatory,
      status: assignment.status,
      score: assignment.score,
      dueDate: assignment.dueDate,
      completedAt: assignment.completedAt,
      currentBlockIndex: assignment.currentBlockIndex,
      // Liczba bloków przypiętej wersji (na której pracuje pracownik); dla nieprzypiętych - treść kursu.
      totalBlocks: assignment.courseVersion?.blockCount ?? this.countBlocks(assignment.course.contentBlocks),
      // D-340: nagroda za ukończenie (stała dla każdego modułu; premia za wynik 100% osobno, nie wliczona) - „+X XP” na karcie.
      completionXp: COURSE_COMPLETION_XP,
    }));
  }

  /**
   * Katalog: kursy globalne (Course - bez organizationId/RLS, jak `badges`), na które TEN pracownik nie ma jeszcze
   * przypisania - do samodzielnego rozpoczęcia (selfAssign). Bez treści bloków (tylko metadane do karty) - D-065.
   */
  async listCatalog(organizationId: string, userId: string): Promise<CourseCatalogItemDto[]> {
    return this.tenantPrisma.runInOrgContext(organizationId, async (tx) => {
      // Tylko AKTYWNE (D-069): kurs, którego jedyne przypisanie jest zarchiwizowane, nie może się zdarzyć (restart
      // tworzy nowe od razu), ale filtr jest tu jawny z tego samego powodu co listMyCourses.
      const assigned = await tx.courseAssignment.findMany({
        where: { organizationId, userId, archivedAt: null },
        select: { courseId: true },
      });
      const assignedIds = assigned.map((a) => a.courseId);
      const courses = await tx.course.findMany({
        where: assignedIds.length > 0 ? { id: { notIn: assignedIds } } : undefined,
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          title: true,
          subtitle: true,
          thumbnail: true,
          level: true,
          objectives: true,
          category: true,
          durationMinutes: true,
          contentBlocks: true,
          versions: { orderBy: { version: 'desc' }, take: 1, select: { blockCount: true } },
        },
      });

      return courses.map((course) => ({
        courseId: course.id,
        title: course.title,
        subtitle: course.subtitle,
        thumbnail: course.thumbnail,
        level: course.level,
        objectives: Array.isArray(course.objectives) ? (course.objectives as string[]) : [],
        category: course.category,
        durationMinutes: course.durationMinutes,
        totalBlocks: course.versions[0]?.blockCount ?? this.countBlocks(course.contentBlocks),
      }));
    });
  }

  /**
   * Samodzielne rozpoczęcie kursu z katalogu: tworzy CourseAssignment TYLKO dla wywołującego, w JEGO organizacji
   * (zwykły zapis pod RLS - żadnego wyjątku od Zasady nr 1). ZAWSZE nieobowiązkowe (mandatory: false), niezależnie od
   * Course.mandatory - to pole jest domyślną wartością wyłącznie dla PRZYSZŁEGO ręcznego przypisania przez ORG_ADMIN
   * (D-065). Idempotentne: powtórne wywołanie zwraca istniejące AKTYWNE przypisanie (częściowy unikalny indeks na
   * (organizationId, userId, courseId) WHERE archivedAt IS NULL - D-069, patrz schema.prisma).
   */
  async selfAssign(organizationId: string, userId: string, courseId: string): Promise<{ assignmentId: string }> {
    return this.tenantPrisma.runInOrgContext(organizationId, async (tx) => {
      const course = await tx.course.findUnique({ where: { id: courseId }, select: { id: true } });
      if (!course) {
        throw new NotFoundException('Kurs nie istnieje.');
      }
      await tx.courseAssignment.createMany({
        data: [{ organizationId, userId, courseId, mandatory: false, source: 'SELF' }],
        skipDuplicates: true,
      });
      const assignment = await tx.courseAssignment.findFirst({
        where: { organizationId, userId, courseId, archivedAt: null },
        select: { id: true },
      });
      if (!assignment) {
        throw new InternalServerErrorException('Nie udało się utworzyć przypisania.');
      }
      return { assignmentId: assignment.id };
    });
  }

  /**
   * "Rozpocznij od nowa" (D-069): tylko dla WŁASNEGO, AKTYWNEGO i UKOŃCZONEGO przypisania wywołującego. Stare
   * przypisanie dostaje `archivedAt` i zostaje w bazie bez zmian (historia/raporty/XP/odznaki - GamificationService w
   * ogóle nie jest tu wołany), powstaje nowe aktywne przypisanie tego samego kursu z `mandatory`/`dueDate`
   * przepisanymi ze starego i przypiętą NAJNOWSZĄ wersją treści (nie tą, na której pracownik skończył poprzednio).
   *
   * Idempotencja/wyścig: `lockOwnAssignment` (FOR UPDATE) serializuje równoległe wywołania na wierszu AKTYWNEGO
   * przypisania. Drugie wywołanie "od razu po pierwszym" (restart bez ponownego ukończenia) widzi już NOWE aktywne
   * przypisanie (status NOT_STARTED, nie COMPLETED) i dostaje ten sam 409 co próba zrestartowania nieukończonego
   * kursu - to jest oczekiwana idempotencja, nie osobna ścieżka kodu.
   */
  async restart(organizationId: string, userId: string, courseId: string): Promise<{ assignmentId: string }> {
    return this.tenantPrisma.runInOrgContext(organizationId, async (tx) => {
      await this.lockOwnAssignment(tx, organizationId, userId, courseId);
      const assignment = await this.findOwnAssignment(tx, organizationId, userId, courseId);

      if (assignment.status !== AssignmentStatus.COMPLETED) {
        throw new ConflictException('Kurs nie jest ukończony - nie można rozpocząć go od nowa.');
      }

      // Warunek archivedAt: null - drugie równoległe wywołanie (gdyby jednak minęło blokadę FOR UPDATE) nie
      // zarchiwizuje tego samego wiersza dwa razy ani nie utworzy dwóch nowych aktywnych przypisań.
      const archived = await tx.courseAssignment.updateMany({
        where: { id: assignment.id, organizationId, archivedAt: null },
        data: { archivedAt: new Date() },
      });
      if (archived.count === 0) {
        throw new ConflictException('Kurs nie jest ukończony - nie można rozpocząć go od nowa.');
      }

      const latestVersion = await tx.courseVersion.findFirst({
        where: { courseId },
        orderBy: { version: 'desc' },
        select: { id: true },
      });

      const created = await tx.courseAssignment.create({
        data: {
          organizationId,
          userId,
          courseId,
          mandatory: assignment.mandatory,
          dueDate: assignment.dueDate,
          courseVersionId: latestVersion?.id ?? null,
          // Restart to powtórka tego samego przypisania - źródło bez zmian (D-247).
          source: assignment.source,
        },
        select: { id: true },
      });
      return { assignmentId: created.id };
    });
  }

  /**
   * „Powtórz quiz” (D-207): tylko WŁASNE, AKTYWNE przypisanie z NIEZALICZONYM ostatnim podejściem do quizu (`progress.quiz.failed`). Czyści
   * odpowiedzi pytań quizu (wpisy w `progress.blocks`), zostawia historię przed quizem i licznik podejść, cofa pozycję na pierwsze pytanie
   * quizu i przelicza wynik. Wyścig: `lockOwnAssignment` (FOR UPDATE) - drugie wywołanie widzi już `failed: false` i dostaje 409.
   */
  async retryQuiz(organizationId: string, userId: string, courseId: string, acceptLanguage?: string): Promise<{ currentBlockIndex: number; score: number | null }> {
    return this.tenantPrisma.runInOrgContext(organizationId, async (tx) => {
      await this.lockOwnAssignment(tx, organizationId, userId, courseId);
      const assignment = await this.findOwnAssignment(tx, organizationId, userId, courseId);
      const progress = readProgress(assignment.progress);
      if (assignment.status === AssignmentStatus.COMPLETED || !progress.quiz?.failed) {
        throw new ConflictException('Quiz nie wymaga powtórki.');
      }
      const version = await resolveVersion(tx, assignment, playerLocaleOf(assignment, acceptLanguage));
      const indexes = finalQuizIndexes(version.blocks, version.simpleMode);
      if (indexes.length === 0) throw new ConflictException('Quiz nie wymaga powtórki.');
      for (const index of indexes) delete progress.blocks[version.blocks[index].id];
      // Nowe podejście bez wyniku (licznik podejść zostaje) - /start nie pokazuje wyniku poprzedniego jako „zaliczony”.
      progress.quiz = { attempts: progress.quiz.attempts, failed: false, correct: 0, total: 0 };
      const currentBlockIndex = indexes[0];
      const score = computeScore(progress);
      // `currentBlockIndex` w warunku to druga linia obrony obok FOR UPDATE (wiersz bez zmian od odczytu), nie sprawdzenie, że to ostatnie
      // pytanie quizu - o tym decyduje `progress.quiz.failed` wyżej.
      const claim = await tx.courseAssignment.updateMany({
        where: { id: assignment.id, organizationId, userId, archivedAt: null, currentBlockIndex: assignment.currentBlockIndex },
        data: { progress: toJson(progress), currentBlockIndex, score },
      });
      if (claim.count === 0) throw new ConflictException('Ten postęp został już zapisany (np. w innej karcie przeglądarki). Odśwież stronę.');
      return { currentBlockIndex, score };
    });
  }

  async startOrContinue(
    organizationId: string,
    userId: string,
    courseId: string,
    acceptLanguage?: string,
  ): Promise<CourseDetailDto> {
    return this.tenantPrisma.runInOrgContext(organizationId, async (tx) => {
      // Przed ukończeniem pierwszego bloku przypisanie przechodzi na najnowszą wersję treści (D-177) - np. moduł otwarty przed importem
      // nowej treści nie zostaje na starej, choć nic w nim jeszcze nie zrobiono.
      const assignment = await upgradeUnstartedPin(tx, await this.findOwnAssignment(tx, organizationId, userId, courseId));
      const version = await resolveVersion(tx, assignment, playerLocaleOf(assignment, acceptLanguage));

      // NOT_STARTED -> IN_PROGRESS tylko warunkowo: równoległy zapis mógł już przesunąć/ukończyć kurs, a bezwarunkowy update
      // nadpisałby COMPLETED z powrotem na IN_PROGRESS (kurs 1-blokowy byłby wtedy zablokowany). Po próbie czytamy wiersz
      // jeszcze raz, więc odpowiedź zawsze odzwierciedla rzeczywisty stan.
      let current = assignment;
      if (assignment.status === AssignmentStatus.NOT_STARTED) {
        await tx.courseAssignment.updateMany({
          where: { id: assignment.id, organizationId, status: AssignmentStatus.NOT_STARTED },
          // startedAt tylko przy PIERWSZYM starcie (ten sam warunek NOT_STARTED) - czas śledztwa na ekranie zamknięcia (D-089).
          data: { status: AssignmentStatus.IN_PROGRESS, startedAt: new Date() },
        });
        const fresh = await tx.courseAssignment.findFirst({ where: { id: assignment.id, organizationId } });
        if (fresh) current = { ...assignment, ...fresh };
      }

      // Jedyna droga treści do klienta: biała lista pól per typ bloku (packages/content, toClientBlock). Klucz odpowiedzi,
      // podpowiedzi i rozwiązania nie wychodzą; kolejność elementów ORDERING/EMAIL_ANALYSIS jest tasowana sekretem serwera.
      const context = shuffleContext(this.shuffleSecret, assignment.id, version.id);
      // Omówienie nagrania (D-115) przed miejscem gracza bez znaczników - byłyby kluczem odpowiedzi nagrania (projectBlockForStart).
      const completed = current.status === AssignmentStatus.COMPLETED;
      const contentBlocks = version.blocks.map((block, index) => projectBlockForStart(block, index, context, current.currentBlockIndex, completed));

      return {
        assignmentId: current.id,
        courseId: assignment.course.id,
        // Tytuł w języku treści (D-133), dla wersji sprzed D-133 - polska kolumna katalogu.
        title: version.title ?? assignment.course.title,
        status: current.status,
        currentBlockIndex: current.currentBlockIndex,
        startedAt: current.startedAt,
        completedAt: current.completedAt,
        contentBlocks: contentBlocks as unknown as Prisma.JsonValue,
        progress: clientProgress(readProgress(current.progress), version.blocks, context.opaqueId) as unknown as Prisma.JsonValue,
        simpleMode: version.simpleMode,
        // Język treści, języki kursu i plakietka „Available in Polish only” (gracz w języku, którego kurs nie ma).
        locale: version.locale,
        locales: version.locales,
        localeFallback: version.localeFallback,
        moduleInfo: moduleInfoOf(assignment.course, version.locale),
        // Quiz modułu (D-207): id pytań quizu (numeracja „Pytanie N z M” tylko w quizie) i wynik ostatniego podejścia (niezaliczony -
        // ekran „Powtórz quiz” także po odświeżeniu strony). Bez quizu (tryb pełny, moduł bez pytań na końcu) - null.
        quiz: quizViewOf(version.blocks, version.simpleMode, readProgress(current.progress)),
      };
    });
  }

  async submitBlockProgress(
    organizationId: string,
    userId: string,
    courseId: string,
    dto: SubmitBlockProgressDto,
    acceptLanguage?: string,
  ): Promise<CourseProgressResponseDto> {
    return this.tenantPrisma.runInOrgContext(organizationId, async (tx) => {
      await this.lockOwnAssignment(tx, organizationId, userId, courseId);
      const assignment = await this.findOwnAssignment(tx, organizationId, userId, courseId);

      if (assignment.status === AssignmentStatus.COMPLETED) {
        throw new BadRequestException('Kurs jest już ukończony');
      }

      const version = await resolveVersion(tx, assignment, playerLocaleOf(assignment, acceptLanguage));
      const blocks = version.blocks;

      if (dto.blockIndex >= blocks.length) {
        throw new BadRequestException('Nieprawidłowy indeks bloku treści');
      }

      // Bloki muszą być ukończone po kolei — inaczej user mógłby przeskoczyć
      // od razu do ostatniego bloku i "ukończyć" obowiązkowe szkolenie z
      // pominięciem ocenianych bloków (patrz code review tego modułu).
      // currentBlockIndex rośnie zawsze o dokładnie jeden, nigdy nie przeskakuje.
      if (dto.blockIndex !== assignment.currentBlockIndex) {
        throw new BadRequestException('Bloki trzeba ukończyć po kolei');
      }

      const block = blocks[dto.blockIndex];
      // Karta otwarta na starszej wersji treści (D-177: inna karta przeszła przy /start na nową) - nie oceniamy odpowiedzi na innym bloku.
      if (dto.blockId !== undefined && dto.blockId !== block.id) {
        throw new ConflictException('Treść kursu się zmieniła - odśwież stronę.');
      }
      const progress = readProgress(assignment.progress);
      // Quiz modułu (D-207): po niezaliczonym podejściu nic za quizem (raport, ukończenie, XP, odznaki) nie przejdzie bez „Powtórz quiz”.
      const quizIndexes = finalQuizIndexes(blocks, version.simpleMode);
      const lastQuizIndex = quizIndexes.length > 0 ? quizIndexes[quizIndexes.length - 1] : -1;
      // Tylko gdy wersja ma quiz (jak retryQuiz) - bez pułapki bez wyjścia przy stanie `failed` bez pytań quizu (security review D-207).
      if (progress.quiz?.failed && quizIndexes.length > 0) {
        throw new ConflictException('Quiz niezaliczony - najpierw powtórz quiz.');
      }
      const context = shuffleContext(this.shuffleSecret, assignment.id, version.id);
      // Rozmowa na żywo (D-124): konto z „Bez limitów czasu” nie ma krawędzi ciszy - serwer bierze ustawienie z konta, nie z `timed`
      // od klienta. Odczyt tylko przy tym typie bloku (ten sam wiersz użytkownika co przypisanie, organizacja z JWT, RLS).
      const noTimeLimits =
        block.type === 'LIVE_CALL'
          ? ((await tx.user.findFirst({ where: { id: userId, organizationId }, select: { noTimeLimits: true } }))?.noTimeLimits ?? false)
          : false;
      const result = evaluateSubmit(block, dto.answer, entryOf(progress, block.id), new Date(), context.opaqueId, {
        noTimeLimits,
        simpleMode: version.simpleMode,
      });
      const reaction = pickReaction(block, result.entry);

      progress.blocks[block.id] = result.entry;
      for (const key of result.notesAdded) {
        if (!progress.notes.includes(key)) progress.notes.push(key);
      }
      // Ostatnie pytanie quizu (D-207): wynik podejścia - poniżej progu blokada dalej (wyżej) do „Powtórz quiz”.
      let quizResult: QuizResult | undefined;
      if (dto.blockIndex === lastQuizIndex) {
        const scored = quizScore(progress, blocks, quizIndexes);
        progress.quiz = { attempts: (progress.quiz?.attempts ?? 0) + 1, failed: !scored.passed, correct: scored.correct, total: scored.total };
        quizResult = quizResultOf(progress.quiz);
      }

      // Niezaliczony quiz (D-207): pozycja zostaje na ostatnim pytaniu (blok zapisany z wynikiem) - kurs się nie kończy, nawet gdy quiz
      // zamyka moduł bez raportu; dalej tylko przez „Powtórz quiz” (retryQuiz).
      const currentBlockIndex = quizResult && !quizResult.passed ? assignment.currentBlockIndex : assignment.currentBlockIndex + 1;
      const isComplete = currentBlockIndex >= blocks.length;
      const score = computeScore(progress);
      const status = isComplete ? AssignmentStatus.COMPLETED : AssignmentStatus.IN_PROGRESS;
      const completedAt = isComplete ? new Date() : null;

      // Optymistyczna blokada: WHERE zawiera currentBlockIndex odczytany na
      // początku tej funkcji (`assignment.currentBlockIndex`, SPRZED
      // inkrementacji) - jeśli dwa równoległe żądania odczytały ten sam stan
      // i oba próbują zapisać ten sam blok (duplikat/retry/dwie karty
      // przeglądarki), drugie z nich trafi na już zmieniony wiersz i
      // dopasuje 0 wierszy, zamiast cicho podwoić przyznane XP w
      // awardCourseCompletion niżej (wykryte w security review tej sesji -
      // ten sam mechanizm ataku/wyścigu co TOCTOU naprawiony wcześniej przy
      // resecie hasła, tylko węższy zakres). Dodatkowo lockOwnAssignment
      // (FOR UPDATE) serializuje zapisy postępu i prób tego przypisania.
      const claim = await tx.courseAssignment.updateMany({
        where: { id: assignment.id, currentBlockIndex: assignment.currentBlockIndex },
        data: { progress: toJson(progress), currentBlockIndex, score, status, completedAt },
      });

      if (claim.count === 0) {
        throw new ConflictException(
          'Ten postęp został już zapisany (np. w innej karcie przeglądarki). Odśwież stronę.',
        );
      }

      // Dzień nauki (D-345): zapisany postęp bloku = dziś jest dniem nauki; w tej samej transakcji, idempotentnie.
      await this.gamificationService.recordLearningDay(tx, organizationId, userId);

      // W TEJ SAMEJ transakcji co powyższy zapis - XP/level/odznaki muszą
      // być spójne z faktem ukończenia kursu, nie osobnym krokiem po fakcie
      // (patrz GamificationService.awardCourseCompletion i plan architektury
      // tego modułu: świadomie bez event emittera, właśnie z tego powodu).
      const evidence = evidenceSummary(progress, blocks);
      const revealed = isComplete ? undefined : revealedBlockAt(blocks, currentBlockIndex, context);
      const courseSlug = assignment.course.slug ?? null;
      // Osiągnięcie za easter egg (D-111) - zwykle przyznane już przy odkryciu (/explore, D-199, tam okienko odznaki); tutaj zapasowo i
      // idempotentnie (gdyby tamten zapis nie doszedł), w tej samej transakcji, bez XP (D-100). Wynik nie wraca w odpowiedzi.
      await this.gamificationService.awardEasterEggAchievements(
        tx,
        organizationId,
        userId,
        courseSlug,
        result.entry.easterEggs,
      );
      // Off the Record (D-120/D-124): ukryte zakończenie webinaru - jak easter egg, przy zapisie bloku, bez XP.
      await this.gamificationService.awardSecretEndingAchievements(tx, organizationId, userId, courseSlug, result.entry.secretEndings);
      const gamification = isComplete
        ? await this.gamificationService.awardCourseCompletion(tx, organizationId, userId, {
            score,
            courseSlug,
            // Moduł 2 (D-124): Dead Air i Perfect Pitch z bloków tego podejścia (Full Transcript to sam wynik, D-174).
            module2: courseSlug === MODULE_2_SLUG ? safeModule2Facts(progress, blocks) : undefined,
            assignmentId: assignment.id,
          })
        : null;

      return {
        assignmentId: assignment.id,
        status,
        currentBlockIndex,
        score,
        completedAt,
        lastResult: {
          blockIndex: dto.blockIndex,
          blockId: block.id,
          type: result.entry.type,
          correct: result.entry.correct,
          ...(result.entry.points !== undefined ? { points: result.entry.points } : {}),
          ...(result.detail ? { detail: result.detail } : {}),
          // Reakcja maskotki na WYNIK (schemaVersion 4, pole secret): dopiero tutaj, po ocenie, nigdy w /start.
          ...(reaction ? { reaction } : {}),
        },
        // Dowody po tym zapisie (liczby liczy serwer; total znany od startu dla wszystkich bloków, D-055 pkt 2).
        evidence,
        // Wynik quizu (D-207) - tylko przy zapisie ostatniego pytania quizu.
        ...(quizResult ? { quiz: quizResult } : {}),
        // Blok wstrzymany w /start (omówienie nagrania, D-115), do którego gracz właśnie dotarł - pełna treść dopiero teraz.
        ...(revealed ? { revealedBlock: revealed } : {}),
        // Notatki dopisane TYM zapisem (treść z modułu; dla kryteriów maila ujawniana dopiero po odpowiedzi), żeby notatnik pokazał je od razu.
        notes: result.notesAdded
          .map((key) => resolveNote(blocks, key))
          .filter((note): note is NonNullable<typeof note> => note !== null)
          .map((note) => toClientNote(note, context.opaqueId)),
        gamification: gamification
          ? {
              xpGained: gamification.xpGained,
              newLevel: gamification.newLevel,
              previousLevel: gamification.previousLevel,
              leveledUp: gamification.leveledUp,
              // Nazwa i grafika osiągnięcia w języku gracza (poprawki m3, pkt c) - ten sam język co treść kursu.
              unlockedBadges: gamification.unlockedBadges.map((badge) => ({
                code: badge.code,
                title: localizedBadgeTexts(badge, playerLocaleOf(assignment, acceptLanguage)).title,
                icon: localizedIcon(badge.icon, playerLocaleOf(assignment, acceptLanguage)) ?? badge.icon,
                xpReward: badge.xpReward,
                rank: badge.rank,
              })),
              levelProgressBeforePercent: gamification.levelProgressBeforePercent,
              levelProgressAfterPercent: gamification.levelProgressAfterPercent,
              levelProgressNewPercent: gamification.levelProgressNewPercent,
              totalXp: gamification.totalXp,
            }
          : null,
      };
    });
  }

  /**
   * Dokument HTML bloku EMBEDDED_HTML (osobno od treści modułu: `html` jest polem sekretnym i nie idzie w /start). Dostęp tylko dla
   * właściciela przypisania (RLS + organizationId + userId), do bloku bieżącego albo wcześniejszego (blok przyszły nie jest osiągalny),
   * wyłącznie dla bloków tego typu. Każdy brak dostępu to ten sam 404 (bez ujawniania, czy blok istnieje). Treść jest niezaufana: BFF
   * serwuje ją jako dokument w sandboxie z restrykcyjnym CSP (apps/web, trasa embed).
   */
  async getEmbeddedHtml(organizationId: string, userId: string, courseId: string, blockId: string, acceptLanguage?: string): Promise<{ html: string }> {
    return this.tenantPrisma.runInOrgContext(organizationId, async (tx) => {
      const assignment = await this.findOwnAssignment(tx, organizationId, userId, courseId);
      const version = await resolveVersion(tx, assignment, playerLocaleOf(assignment, acceptLanguage));
      const index = version.blocks.findIndex((candidate) => candidate.id === blockId);
      const block = index >= 0 ? version.blocks[index] : undefined;
      if (!block || block.type !== 'EMBEDDED_HTML' || typeof block.html !== 'string' || index > assignment.currentBlockIndex) {
        throw new NotFoundException('Nie ma takiego bloku w tym kursie');
      }
      return { html: block.html };
    });
  }

  /**
   * Próba odpowiedzi w bloku TEXT_INPUT_GUIDED. Poprawność, punkty (maleją z liczbą prób), podpowiedzi i rozwiązanie
   * wyznacza WYŁĄCZNIE serwer; podpowiedź wychodzi dopiero po błędnej próbie, rozwiązanie dopiero po wyczerpaniu prób.
   * Blok rozstrzyga się tu (done), ale kurs przesuwa dopiero zwykły zapis postępu ("Dalej").
   */
  async attemptBlock(
    organizationId: string,
    userId: string,
    courseId: string,
    blockId: string,
    answer: string,
    acceptLanguage?: string,
  ): Promise<AttemptResponse> {
    return this.tenantPrisma.runInOrgContext(organizationId, async (tx) => {
      // FOR UPDATE: równoległe próby tego samego przypisania idą po kolei, więc licznik prób i limit maxAttempts nie dają
      // się obejść wysłaniem wielu żądań naraz.
      await this.lockOwnAssignment(tx, organizationId, userId, courseId);
      const assignment = await this.findOwnAssignment(tx, organizationId, userId, courseId);

      if (assignment.status === AssignmentStatus.COMPLETED) {
        throw new BadRequestException('Kurs jest już ukończony');
      }

      const version = await resolveVersion(tx, assignment, playerLocaleOf(assignment, acceptLanguage));
      const index = version.blocks.findIndex((candidate) => candidate.id === blockId);
      if (index < 0) {
        throw new NotFoundException('Nie ma takiego bloku w tym kursie');
      }
      if (index !== assignment.currentBlockIndex) {
        throw new BadRequestException('Bloki trzeba ukończyć po kolei');
      }
      const block = version.blocks[index];
      if (block.type !== 'TEXT_INPUT_GUIDED') {
        throw new BadRequestException('Ten blok nie przyjmuje odpowiedzi tekstowych');
      }

      const progress: ProgressV2 = readProgress(assignment.progress);
      const { entry, response } = evaluateAttempt(block, answer, entryOf(progress, block.id), new Date());
      progress.blocks[block.id] = entry;

      await tx.courseAssignment.update({
        where: { id: assignment.id },
        data: {
          progress: toJson(progress),
          // Jak w startOrContinue: pierwsze przejście w IN_PROGRESS zapisuje moment startu (czas sprawy, D-089).
          ...(assignment.status === AssignmentStatus.NOT_STARTED ? { status: AssignmentStatus.IN_PROGRESS, startedAt: new Date() } : {}),
        },
      });

      // Reakcja maskotki na WYNIK (schemaVersion 4, pole secret): pickReaction czyta entry.correct, ustawione tylko gdy
      // `done` (poprawna odpowiedź albo wyczerpane próby) - żadnej reakcji na próbę z pozostałymi podejściami.
      const reaction = pickReaction(block, entry);
      return { ...response, ...(reaction ? { reaction } : {}) };
    });
  }

  /**
   * Podważenie kwestii przesłuchania (INTERROGATION, D-118). Dowód wskazuje nieprzejrzysty odnośnik notatki (`noteRef`) - serwer szuka go
   * WYŁĄCZNIE wśród notatek tego przypisania, więc nie da się wskazać dowodu, którego gracz nie zebrał. Jedna próba na kwestię; trafienie
   * odsłania kwestię po podważeniu i dopisuje notatkę sprzeczności. Blok się tu nie kończy - kurs przesuwa zwykły zapis postępu.
   */
  async challengeBlock(
    organizationId: string,
    userId: string,
    courseId: string,
    blockId: string,
    lineId: string,
    noteRef: string,
    acceptLanguage?: string,
  ): Promise<ChallengeResponse & { note?: ReturnType<typeof toClientNote>; evidence: EvidenceSummary }> {
    return this.tenantPrisma.runInOrgContext(organizationId, async (tx) => {
      // FOR UPDATE: równoległe podważenia tej samej kwestii idą po kolei - „jedna próba” nie da się obejść wieloma żądaniami naraz.
      await this.lockOwnAssignment(tx, organizationId, userId, courseId);
      const assignment = await this.findOwnAssignment(tx, organizationId, userId, courseId);

      if (assignment.status === AssignmentStatus.COMPLETED) {
        throw new BadRequestException('Kurs jest już ukończony');
      }

      const version = await resolveVersion(tx, assignment, playerLocaleOf(assignment, acceptLanguage));
      const index = version.blocks.findIndex((candidate) => candidate.id === blockId);
      if (index < 0) {
        throw new NotFoundException('Nie ma takiego bloku w tym kursie');
      }
      if (index !== assignment.currentBlockIndex) {
        throw new BadRequestException('Bloki trzeba ukończyć po kolei');
      }
      const block = version.blocks[index];
      if (block.type !== 'INTERROGATION') {
        throw new BadRequestException('Ten blok nie przyjmuje podważeń');
      }

      const progress: ProgressV2 = readProgress(assignment.progress);
      const context = shuffleContext(this.shuffleSecret, assignment.id, version.id);
      const evidenceKey = noteKeyForRef(progress, context.opaqueId, noteRef);
      if (evidenceKey === null) {
        throw new BadRequestException('Brak lub nieprawidłowa odpowiedź dla tego bloku');
      }
      const { entry, response, notesAdded } = evaluateChallenge(block, lineId, evidenceKey, entryOf(progress, block.id), new Date());
      progress.blocks[block.id] = entry;
      for (const key of notesAdded) {
        if (!progress.notes.includes(key)) progress.notes.push(key);
      }

      await tx.courseAssignment.update({
        where: { id: assignment.id },
        data: {
          progress: toJson(progress),
          ...(assignment.status === AssignmentStatus.NOT_STARTED ? { status: AssignmentStatus.IN_PROGRESS, startedAt: new Date() } : {}),
        },
      });

      const added = notesAdded.map((key) => resolveNote(version.blocks, key)).find((note) => note !== null);
      return {
        ...response,
        ...(added ? { note: toClientNote(added, context.opaqueId) } : {}),
        evidence: evidenceSummary(progress, version.blocks),
      };
    });
  }

  /**
   * Ocena jednego kliknięcia (D-132): wybór w trybie prostym albo karta SWIPE_SORT bieżącego bloku. Próba zapisana w postępie (wynik bloku
   * liczy zapis „Dalej” z tych prób). SWIPE_SORT: werdykt, zdanie i podpowiedź po 2 błędach - nigdy klucz (`correct`) innych kart. Pytanie
   * quizu (D-204): jedna próba rozstrzyga, a odpowiedź na nią CELOWO ujawnia klucz tego pytania (poprawne niezaznaczone, `picked: false`) -
   * dopiero po rozstrzygnięciu; blokada przypisania (FOR UPDATE) gwarantuje jedną próbę przy równoległych żądaniach.
   */
  async checkBlock(
    organizationId: string,
    userId: string,
    courseId: string,
    blockId: string,
    dto: CheckBlockDto,
    acceptLanguage?: string,
  ): Promise<CheckResponse> {
    return this.tenantPrisma.runInOrgContext(organizationId, async (tx) => {
      // FOR UPDATE: równoległe kliknięcia tej samej karty idą po kolei - „każda karta raz” nie da się obejść wieloma żądaniami naraz.
      await this.lockOwnAssignment(tx, organizationId, userId, courseId);
      const assignment = await this.findOwnAssignment(tx, organizationId, userId, courseId);

      if (assignment.status === AssignmentStatus.COMPLETED) {
        throw new BadRequestException('Kurs jest już ukończony');
      }

      const version = await resolveVersion(tx, assignment, playerLocaleOf(assignment, acceptLanguage));
      const index = version.blocks.findIndex((candidate) => candidate.id === blockId);
      if (index < 0) {
        throw new NotFoundException('Nie ma takiego bloku w tym kursie');
      }
      if (index !== assignment.currentBlockIndex) {
        throw new BadRequestException('Bloki trzeba ukończyć po kolei');
      }
      const block = version.blocks[index];
      const progress: ProgressV2 = readProgress(assignment.progress);
      const context = shuffleContext(this.shuffleSecret, assignment.id, version.id);
      // Odpowiedź z wypełnionych pól DTO (zod w evaluateCheck sprawdza, że pasują do typu bloku).
      const answer = Object.fromEntries(
        Object.entries({ option: dto.option, options: dto.options, card: dto.card, verdict: dto.verdict }).filter(([, value]) => value !== undefined),
      );
      const { entry, response } = evaluateCheck(block, answer, entryOf(progress, block.id), new Date(), context.opaqueId, version.simpleMode);
      progress.blocks[block.id] = entry;

      await tx.courseAssignment.update({
        where: { id: assignment.id },
        data: {
          progress: toJson(progress),
          ...(assignment.status === AssignmentStatus.NOT_STARTED ? { status: AssignmentStatus.IN_PROGRESS, startedAt: new Date() } : {}),
        },
      });
      return response;
    });
  }

  /**
   * Stan częściowy sceny (SCENE_HOTSPOTS, D-128): obejrzane przedmioty i zabrane dowody bieżącego bloku trafiają do postępu, zanim
   * blok jest ukończony - wyjście z kursu w połowie sceny niczego nie gubi. Kurs się nie przesuwa, punktów ani XP nie ma; notatki
   * zabranych dowodów serwer dopisuje sam (treść z wersji kursu). Tylko własne, aktywne przypisanie (RLS + filtr organizacji).
   */
  async exploreBlock(
    organizationId: string,
    userId: string,
    courseId: string,
    blockId: string,
    answer: { visited: string[]; noted: string[] },
    acceptLanguage?: string,
  ): Promise<{ blockId: string; visited: string[]; noted: string[]; evidence: EvidenceSummary; unlockedBadges: ExploreUnlockedBadge[] }> {
    return this.tenantPrisma.runInOrgContext(organizationId, async (tx) => {
      // FOR UPDATE: równoległe zapisy stanu (szybkie kliknięcia, dwie karty) idą po kolei - suma stanów, żaden nie nadpisuje drugiego.
      await this.lockOwnAssignment(tx, organizationId, userId, courseId);
      const assignment = await this.findOwnAssignment(tx, organizationId, userId, courseId);

      if (assignment.status === AssignmentStatus.COMPLETED) {
        throw new BadRequestException('Kurs jest już ukończony');
      }

      const version = await resolveVersion(tx, assignment, playerLocaleOf(assignment, acceptLanguage));
      const index = version.blocks.findIndex((candidate) => candidate.id === blockId);
      if (index < 0) {
        throw new NotFoundException('Nie ma takiego bloku w tym kursie');
      }
      if (index !== assignment.currentBlockIndex) {
        throw new BadRequestException('Bloki trzeba ukończyć po kolei');
      }
      const block = version.blocks[index];

      const progress: ProgressV2 = readProgress(assignment.progress);
      const { entry, notesAdded, easterEggs } = evaluateExploration(block, answer, entryOf(progress, block.id), new Date());
      progress.blocks[block.id] = entry;
      for (const key of notesAdded) {
        if (!progress.notes.includes(key)) progress.notes.push(key);
      }

      // Warunek w zapisie (obok RLS): własne, aktywne przypisanie tej organizacji, nadal na tym samym bloku - zapis nie trafi w
      // przypisanie, które w międzyczasie przesunął /progress albo zarchiwizował restart (security review D-128).
      const updated = await tx.courseAssignment.updateMany({
        where: { id: assignment.id, organizationId, userId, archivedAt: null, currentBlockIndex: assignment.currentBlockIndex },
        data: {
          progress: toJson(progress),
          ...(assignment.status === AssignmentStatus.NOT_STARTED ? { status: AssignmentStatus.IN_PROGRESS, startedAt: new Date() } : {}),
        },
      });
      if (updated.count === 0) {
        throw new ConflictException('Stan kursu zmienił się w trakcie zapisu');
      }

      // Osiągnięcie za easter egg (D-199) od razu przy odkryciu, nie dopiero przy „Dalej” - odtwarzacz pokazuje wtedy okienko z odznaką.
      // W odpowiedzi WYŁĄCZNIE osiągnięcia przyznane tym żądaniem (createMany skipDuplicates): kto zdobył je wcześniej (np. przy
      // poprzednim przejściu kursu), nie dostaje okienka drugi raz. Ta sama transakcja i blokada co zapis stanu; zapis bloku przyznaje je
      // dalej idempotentnie (gdyby to żądanie nie doszło).
      const awarded = await this.gamificationService.awardEasterEggAchievements(tx, organizationId, userId, assignment.course.slug ?? null, easterEggs);
      const locale = playerLocaleOf(assignment, acceptLanguage);
      const unlockedBadges = awarded.map((badge) => ({
        code: badge.code,
        title: localizedBadgeTexts(badge, locale).title,
        icon: localizedIcon(badge.icon, locale) ?? badge.icon,
        rank: badge.rank,
      }));

      return { blockId: block.id, visited: entry.visited ?? [], noted: entry.noted ?? [], evidence: evidenceSummary(progress, version.blocks), unlockedBadges };
    });
  }

  /**
   * Wersja countBlocks, która nie rzuca — używana przy listowaniu
   * WIELU kursów naraz (listMyCourses), gdzie jeden kurs z uszkodzoną
   * treścią nie powinien wywalać całej listy pozostałych. 0 jest bezpiecznym
   * fallbackiem (frontend i tak nie pokaże paska postępu dla totalBlocks=0).
   */
  private countBlocks(contentBlocks: Prisma.JsonValue): number {
    return Array.isArray(contentBlocks) ? contentBlocks.length : 0;
  }

  // Blokada wiersza AKTYWNEGO przypisania do końca transakcji (RLS obowiązuje: widać tylko własną organizację).
  // Tylko archivedAt IS NULL (D-069) - jak niżej w findOwnAssignment, historia (przypisania zarchiwizowane
  // restartem) nie jest tym, co /start, /progress, /attempt ani restart mają widzieć czy blokować.
  private async lockOwnAssignment(
    tx: Prisma.TransactionClient,
    organizationId: string,
    userId: string,
    courseId: string,
  ): Promise<void> {
    await tx.$queryRaw`SELECT "id" FROM "course_assignments" WHERE "organizationId" = ${organizationId} AND "userId" = ${userId} AND "courseId" = ${courseId} AND "archivedAt" IS NULL FOR UPDATE`;
  }

  private async findOwnAssignment(
    tx: Prisma.TransactionClient,
    organizationId: string,
    userId: string,
    courseId: string,
  ): Promise<AssignmentWithCourse> {
    // Tylko AKTYWNE (D-069): przypisanie zarchiwizowane restartem nie jest dostępne pod /start, /progress, /attempt
    // ani jako cel kolejnego restartu - "swój kurs" zawsze oznacza to jedno, aktualne przypisanie.
    const assignment = await tx.courseAssignment.findFirst({
      where: { organizationId, userId, courseId, archivedAt: null },
      // Język szkoleń z konta (D-133) - ten sam wiersz użytkownika co przypisanie (organizacja z JWT, RLS).
      include: { course: true, user: { select: { contentLocale: true } } },
    });

    if (!assignment) {
      throw new NotFoundException('Kurs nie jest przypisany temu użytkownikowi');
    }

    return assignment;
  }
}
