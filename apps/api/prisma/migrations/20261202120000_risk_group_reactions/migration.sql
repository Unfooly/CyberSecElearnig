-- Dashboard etap C3 (D-244): automatyczne reakcje na grupy ryzyka i dziennik zmian ustawień organizacji (B-199).
--
-- `risk_group_reaction_settings`: ustawienie reakcji grupy (ORG_ADMIN). Brak wiersza = wyłączona. Kurs tylko dla grup kliknięć, ścieżka
--   tylko dla nowych pracowników (CHECK). „Włączona wymaga celu” sprawdza API, nie baza: usunięcie kursu albo ścieżki zeruje cel (SET NULL)
--   i nie może się wywrócić na CHECK-u - reakcja wtedy nic nie robi, a panel prosi o ponowny wybór.
-- `risk_group_reaction_runs`: wykonane reakcje; UNIQUE (organizacja, osoba, grupa, zdarzenie) to atomowe zajęcie przez job
--   `risk-group-reactions` (w kontekście danej organizacji, runInOrgContext). Bez danych osobowych.
-- `organization_settings_audit`: dziennik zmian ustawień organizacji - tylko odczyt i dopisywanie (jak phishing_result_visibility_audit).
-- Wszystkie tabele z RLS (FORCE, fail-closed), bez furtek omijających RLS.

-- CreateEnum
CREATE TYPE "RiskGroupReactionGroup" AS ENUM ('FIRST_CLICK', 'REPEAT_CLICK', 'OVERDUE_TRAINING', 'NEW_EMPLOYEES');

-- CreateTable
CREATE TABLE "risk_group_reaction_settings" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "group" "RiskGroupReactionGroup" NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "courseId" TEXT,
    "pathId" TEXT,
    "changedByEmail" VARCHAR(254) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "risk_group_reaction_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "risk_group_reaction_runs" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "group" "RiskGroupReactionGroup" NOT NULL,
    "eventKey" VARCHAR(200) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "risk_group_reaction_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "organization_settings_audit" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "actorUserId" TEXT,
    "actorEmail" VARCHAR(254) NOT NULL,
    "kind" VARCHAR(40) NOT NULL,
    "objectId" VARCHAR(64),
    "oldValue" JSONB,
    "newValue" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "organization_settings_audit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "risk_group_reaction_settings_organizationId_idx" ON "risk_group_reaction_settings"("organizationId");

-- CreateIndex
CREATE INDEX "risk_group_reaction_settings_courseId_idx" ON "risk_group_reaction_settings"("courseId");

-- CreateIndex
CREATE UNIQUE INDEX "risk_group_reaction_settings_organizationId_group_key" ON "risk_group_reaction_settings"("organizationId", "group");

-- CreateIndex: usunięcie ścieżki szuka ustawień po złożonym FK (SET NULL) - bez indeksu pełny skan.
CREATE INDEX "risk_group_reaction_settings_organizationId_pathId_idx" ON "risk_group_reaction_settings"("organizationId", "pathId");

-- CreateIndex
CREATE INDEX "risk_group_reaction_runs_organizationId_idx" ON "risk_group_reaction_runs"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "risk_group_reaction_runs_organizationId_userId_group_eventK_key" ON "risk_group_reaction_runs"("organizationId", "userId", "group", "eventKey");

-- CreateIndex
CREATE INDEX "organization_settings_audit_organizationId_createdAt_idx" ON "organization_settings_audit"("organizationId", "createdAt");

-- AddForeignKey
ALTER TABLE "risk_group_reaction_settings" ADD CONSTRAINT "risk_group_reaction_settings_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "risk_group_reaction_settings" ADD CONSTRAINT "risk_group_reaction_settings_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- SQL-only złożony FK: ścieżka z TEJ SAMEJ organizacji (FK omijają RLS); usunięcie ścieżki zeruje wyłącznie pathId (PG15+), ustawienie
-- zostaje (panel pokaże „wybierz ponownie”). Prisma nie wyraża SET NULL jednej kolumny - NIE usuwaj przy kolejnych migracjach.
ALTER TABLE "risk_group_reaction_settings" ADD CONSTRAINT "risk_group_reaction_settings_organizationId_pathId_fkey"
  FOREIGN KEY ("organizationId", "pathId") REFERENCES "learning_paths"("organizationId", "id") ON DELETE SET NULL ("pathId") ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "risk_group_reaction_runs" ADD CONSTRAINT "risk_group_reaction_runs_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey: osoba z tej samej organizacji (FK omijają RLS); usunięcie konta kasuje jej wpisy.
ALTER TABLE "risk_group_reaction_runs" ADD CONSTRAINT "risk_group_reaction_runs_organizationId_userId_fkey" FOREIGN KEY ("organizationId", "userId") REFERENCES "users"("organizationId", "id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "organization_settings_audit" ADD CONSTRAINT "organization_settings_audit_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- SQL-only złożony FK: aktor z TEJ SAMEJ organizacji; usunięcie konta zeruje wyłącznie actorUserId (PG15+), wpis i kopia e-maila zostają.
ALTER TABLE "organization_settings_audit" ADD CONSTRAINT "organization_settings_audit_organizationId_actorUserId_fkey"
  FOREIGN KEY ("organizationId", "actorUserId") REFERENCES "users"("organizationId", "id") ON DELETE SET NULL ("actorUserId") ON UPDATE NO ACTION;

-- Cel reakcji pasuje do grupy: kurs tylko w grupach kliknięć, ścieżka tylko u nowych pracowników (zaległe szkolenia - bez celu).
ALTER TABLE "risk_group_reaction_settings" ADD CONSTRAINT "risk_group_reaction_settings_target_check" CHECK (
  ("courseId" IS NULL OR "group" IN ('FIRST_CLICK', 'REPEAT_CLICK'))
  AND ("pathId" IS NULL OR "group" = 'NEW_EMPLOYEES')
);

-- Klucz zdarzenia niepusty.
ALTER TABLE "risk_group_reaction_runs" ADD CONSTRAINT "risk_group_reaction_runs_event_key_check" CHECK (char_length("eventKey") > 0);

-- Rodzaj zmiany - zamknięty zbiór (B-199: kolejne rodzaje dochodzą migracją).
ALTER TABLE "organization_settings_audit" ADD CONSTRAINT "organization_settings_audit_kind_check" CHECK ("kind" IN ('RISK_GROUP_REACTION'));

-- RLS (Zasada nr 1), FORCE, fail-closed; bez bypassu.
ALTER TABLE "risk_group_reaction_settings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "risk_group_reaction_settings" FORCE ROW LEVEL SECURITY;
CREATE POLICY "risk_group_reaction_settings_select" ON "risk_group_reaction_settings" FOR SELECT
  USING ("organizationId" = current_setting('app.current_org_id', true));
CREATE POLICY "risk_group_reaction_settings_insert" ON "risk_group_reaction_settings" FOR INSERT
  WITH CHECK ("organizationId" = current_setting('app.current_org_id', true));
CREATE POLICY "risk_group_reaction_settings_update" ON "risk_group_reaction_settings" FOR UPDATE
  USING ("organizationId" = current_setting('app.current_org_id', true))
  WITH CHECK ("organizationId" = current_setting('app.current_org_id', true));
CREATE POLICY "risk_group_reaction_settings_delete" ON "risk_group_reaction_settings" FOR DELETE
  USING ("organizationId" = current_setting('app.current_org_id', true));

ALTER TABLE "risk_group_reaction_runs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "risk_group_reaction_runs" FORCE ROW LEVEL SECURITY;
CREATE POLICY "risk_group_reaction_runs_select" ON "risk_group_reaction_runs" FOR SELECT
  USING ("organizationId" = current_setting('app.current_org_id', true));
CREATE POLICY "risk_group_reaction_runs_insert" ON "risk_group_reaction_runs" FOR INSERT
  WITH CHECK ("organizationId" = current_setting('app.current_org_id', true));
CREATE POLICY "risk_group_reaction_runs_update" ON "risk_group_reaction_runs" FOR UPDATE
  USING ("organizationId" = current_setting('app.current_org_id', true))
  WITH CHECK ("organizationId" = current_setting('app.current_org_id', true));
CREATE POLICY "risk_group_reaction_runs_delete" ON "risk_group_reaction_runs" FOR DELETE
  USING ("organizationId" = current_setting('app.current_org_id', true));

-- Dziennik: tylko odczyt i dopisywanie - rola aplikacji nie może zmienić ani usunąć wpisu.
ALTER TABLE "organization_settings_audit" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "organization_settings_audit" FORCE ROW LEVEL SECURITY;
CREATE POLICY "organization_settings_audit_select" ON "organization_settings_audit" FOR SELECT
  USING ("organizationId" = current_setting('app.current_org_id', true));
CREATE POLICY "organization_settings_audit_insert" ON "organization_settings_audit" FOR INSERT
  WITH CHECK ("organizationId" = current_setting('app.current_org_id', true));
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE "organization_settings_audit" FROM "cyberszkolo_app";
