-- Certyfikat za ukończenie CAŁEJ ścieżki szkoleń zamiast certyfikatu za pojedynczy kurs (D-236, decyzja właściciela 2026-12-01).
--
-- 1. `learning_path_enrollments`: zapis „osoba X dostała ścieżkę P” (do dziś przypisanie ścieżki zostawiało tylko zwykłe przypisania
--    kursów). Lista kursów to migawka z chwili (ostatniego) przypisania ścieżki; `pathId` celowo BEZ klucza obcego - ścieżka jest
--    szablonem, jej usunięcie nie kasuje zapisów osób ani wydanych certyfikatów (nazwa ścieżki jest skopiowana do `pathName`).
-- 2. `certificates`: przebudowa na certyfikat ścieżki. Certyfikaty za pojedyncze kursy USUWAMY (decyzja właściciela: „jak coś usuwamy, to
--    sprzątnij też bazę”) - ich linki weryfikacji przestają działać. Funkcja działała kilka godzin (D-234, wdrożenie 2026-12-01).
--    Wyjątek 9 od Zasady nr 1 bez zmian zakresu: polityki RLS tej tabeli zostają, jak były.

-- CreateTable
CREATE TABLE "learning_path_enrollments" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "pathId" TEXT NOT NULL,
    "pathName" VARCHAR(120) NOT NULL,
    "courseIds" TEXT[],
    "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "learning_path_enrollments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "learning_path_enrollments_organizationId_idx" ON "learning_path_enrollments"("organizationId");

-- CreateIndex
CREATE INDEX "learning_path_enrollments_userId_idx" ON "learning_path_enrollments"("userId");

-- CreateIndex
CREATE INDEX "learning_path_enrollments_organizationId_pathId_idx" ON "learning_path_enrollments"("organizationId", "pathId");

-- CreateIndex
CREATE UNIQUE INDEX "learning_path_enrollments_organizationId_userId_pathId_key" ON "learning_path_enrollments"("organizationId", "userId", "pathId");

-- CreateIndex
CREATE UNIQUE INDEX "learning_path_enrollments_organizationId_id_key" ON "learning_path_enrollments"("organizationId", "id");

-- AddForeignKey
ALTER TABLE "learning_path_enrollments" ADD CONSTRAINT "learning_path_enrollments_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey: osoba z tej samej organizacji (FK omijają RLS).
ALTER TABLE "learning_path_enrollments" ADD CONSTRAINT "learning_path_enrollments_organizationId_userId_fkey" FOREIGN KEY ("organizationId", "userId") REFERENCES "users"("organizationId", "id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- Lista kursów: najwyżej 20 (jak ścieżka), bez NULL.
ALTER TABLE "learning_path_enrollments" ADD CONSTRAINT "learning_path_enrollments_courses_check" CHECK (
  "courseIds" IS NOT NULL AND cardinality("courseIds") <= 20 AND array_position("courseIds", NULL) IS NULL
);

-- RLS (Zasada nr 1), FORCE, fail-closed; bez bypassu.
ALTER TABLE "learning_path_enrollments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "learning_path_enrollments" FORCE ROW LEVEL SECURITY;
CREATE POLICY "learning_path_enrollments_select" ON "learning_path_enrollments" FOR SELECT
  USING ("organizationId" = current_setting('app.current_org_id', true));
CREATE POLICY "learning_path_enrollments_insert" ON "learning_path_enrollments" FOR INSERT
  WITH CHECK ("organizationId" = current_setting('app.current_org_id', true));
CREATE POLICY "learning_path_enrollments_update" ON "learning_path_enrollments" FOR UPDATE
  USING ("organizationId" = current_setting('app.current_org_id', true))
  WITH CHECK ("organizationId" = current_setting('app.current_org_id', true));
CREATE POLICY "learning_path_enrollments_delete" ON "learning_path_enrollments" FOR DELETE
  USING ("organizationId" = current_setting('app.current_org_id', true));

-- Certyfikaty za pojedyncze kursy: usunięcie danych i kolumn. TRUNCATE (właściciel tabeli), bo DELETE podlega FORCE RLS i bez kontekstu
-- organizacji nie widziałby żadnego wiersza; TRUNCATE nie podlega politykom RLS. Na `certificates` nie wskazuje żaden klucz obcy.
TRUNCATE TABLE "certificates";

-- DropForeignKey
ALTER TABLE "certificates" DROP CONSTRAINT "certificates_organizationId_assignmentId_fkey";

-- DropIndex
DROP INDEX "certificates_assignmentId_key";

-- DropIndex
DROP INDEX "certificates_organizationId_assignmentId_key";

-- AlterTable
ALTER TABLE "certificates" DROP COLUMN "assignmentId",
DROP COLUMN "courseDurationMinutes",
DROP COLUMN "courseTitle",
ADD COLUMN "enrollmentId" TEXT NOT NULL,
ADD COLUMN "pathName" VARCHAR(120) NOT NULL,
ADD COLUMN "courses" JSONB NOT NULL,
ADD COLUMN "totalDurationMinutes" INTEGER NOT NULL,
ADD COLUMN "invalidatedAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "certificates_organizationId_enrollmentId_idx" ON "certificates"("organizationId", "enrollmentId");

-- Najwyżej jeden WAŻNY certyfikat na zapis ścieżki (unieważnione zostają jako historia). Prisma nie wyraża WHERE w @@unique - reguła tylko tutaj.
CREATE UNIQUE INDEX "certificates_enrollment_valid_key" ON "certificates"("enrollmentId") WHERE "invalidatedAt" IS NULL;

-- AddForeignKey: zapis ścieżki z tej samej organizacji.
ALTER TABLE "certificates" ADD CONSTRAINT "certificates_organizationId_enrollmentId_fkey" FOREIGN KEY ("organizationId", "enrollmentId") REFERENCES "learning_path_enrollments"("organizationId", "id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- Lista kursów na certyfikacie: tablica JSON z 1-20 pozycjami.
-- CASE: Postgres nie gwarantuje kolejności warunków AND, a jsonb_array_length na skalarze rzuca błąd zamiast naruszenia CHECK.
ALTER TABLE "certificates" ADD CONSTRAINT "certificates_courses_check" CHECK (
  CASE WHEN jsonb_typeof("courses") = 'array' THEN jsonb_array_length("courses") BETWEEN 1 AND 20 ELSE false END
);
