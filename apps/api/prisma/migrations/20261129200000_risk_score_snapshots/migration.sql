-- Dzienny zapis wskaźnika ryzyka ludzkiego organizacji (D-229): źródło wykresu trendu na dashboardzie. Same liczby całej
-- organizacji (bez działów i osób), jeden wiersz na organizację i dzień (UTC). Zapisuje job `risk-score-snapshot` w kontekście
-- danej organizacji (runInOrgContext) - bez żadnej furtki omijającej RLS.

-- CreateTable
CREATE TABLE "risk_score_snapshots" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "score" INTEGER,
    "trainingScore" INTEGER,
    "phishingScore" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "risk_score_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "risk_score_snapshots_organizationId_day_key" ON "risk_score_snapshots"("organizationId", "day");

-- AddForeignKey
ALTER TABLE "risk_score_snapshots" ADD CONSTRAINT "risk_score_snapshots_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Wartości 0-100 (albo brak danych) - baza nie przyjmie wyniku spoza skali.
ALTER TABLE "risk_score_snapshots" ADD CONSTRAINT "risk_score_snapshots_range_check" CHECK (
  ("score" IS NULL OR "score" BETWEEN 0 AND 100)
  AND ("trainingScore" IS NULL OR "trainingScore" BETWEEN 0 AND 100)
  AND ("phishingScore" IS NULL OR "phishingScore" BETWEEN 0 AND 100)
);

-- RLS (Zasada nr 1), FORCE, fail-closed; bez bypassu - czytane i zapisywane wyłącznie w kontekście własnej organizacji.
ALTER TABLE "risk_score_snapshots" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "risk_score_snapshots" FORCE ROW LEVEL SECURITY;
CREATE POLICY "risk_score_snapshots_select" ON "risk_score_snapshots" FOR SELECT
  USING ("organizationId" = current_setting('app.current_org_id', true));
CREATE POLICY "risk_score_snapshots_insert" ON "risk_score_snapshots" FOR INSERT
  WITH CHECK ("organizationId" = current_setting('app.current_org_id', true));
CREATE POLICY "risk_score_snapshots_update" ON "risk_score_snapshots" FOR UPDATE
  USING ("organizationId" = current_setting('app.current_org_id', true))
  WITH CHECK ("organizationId" = current_setting('app.current_org_id', true));
CREATE POLICY "risk_score_snapshots_delete" ON "risk_score_snapshots" FOR DELETE
  USING ("organizationId" = current_setting('app.current_org_id', true));
