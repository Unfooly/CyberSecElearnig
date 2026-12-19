-- Zgłoszenia: dziennik eksportów listy (B-241, D-359) - kto, kiedy, z jakimi filtrami i ile wierszy. Eksport oddaje do 5000 tematów
-- i nadawców naraz, więc zostawia ślad widoczny dla administratorów organizacji. Szukana fraza NIE jest zapisywana (tylko to, że była).
--
-- (SQL-only złożone FK autora dopisane ręcznie - Prisma go nie potrafi wyrazić; wzorzec: 20260920180000_threat_report_views.)

-- CreateTable
CREATE TABLE "threat_report_exports" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "actorUserId" TEXT,
    "actorEmail" VARCHAR(254) NOT NULL,
    "status" VARCHAR(16),
    "source" VARCHAR(16),
    "period" VARCHAR(8) NOT NULL,
    "searchUsed" BOOLEAN NOT NULL DEFAULT false,
    "rowCount" INTEGER NOT NULL,
    "truncated" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "threat_report_exports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "threat_report_exports_organizationId_createdAt_idx" ON "threat_report_exports"("organizationId", "createdAt");

-- AddForeignKey
ALTER TABLE "threat_report_exports" ADD CONSTRAINT "threat_report_exports_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- SQL-only złożone FK: autor eksportu musi należeć do TEJ SAMEJ organizacji (FK omijają RLS); usunięcie konta zeruje wyłącznie
-- actorUserId (PG15+), wpis i kopia e-maila zostają.
ALTER TABLE "threat_report_exports" ADD CONSTRAINT "threat_report_exports_organizationId_actorUserId_fkey"
  FOREIGN KEY ("organizationId", "actorUserId") REFERENCES "users"("organizationId", "id") ON DELETE SET NULL ("actorUserId") ON UPDATE NO ACTION;

-- RLS (Zasada nr 1), FORCE, fail-closed; bez bypassu. Dziennik: tylko odczyt i dopisywanie - rola aplikacji nie może zmienić ani usunąć wpisu.
ALTER TABLE "threat_report_exports" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "threat_report_exports" FORCE ROW LEVEL SECURITY;
CREATE POLICY "threat_report_exports_select" ON "threat_report_exports" FOR SELECT
  USING ("organizationId" = current_setting('app.current_org_id', true));
CREATE POLICY "threat_report_exports_insert" ON "threat_report_exports" FOR INSERT
  WITH CHECK ("organizationId" = current_setting('app.current_org_id', true));
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE "threat_report_exports" FROM "cyberszkolo_app";
