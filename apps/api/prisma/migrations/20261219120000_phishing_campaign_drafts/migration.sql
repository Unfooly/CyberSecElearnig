-- Szkice kampanii symulacji (D-357, B-240): niedokończony kreator zapisany na serwerze. Szkic nic nie wysyła i nie ma odbiorców -
-- trzyma wybory administratora (nazwa, szablon, grono, okno). Identyfikatory szablonu, działów i osób to luźne powiązania bez FK
-- (jak "templateId" kampanii): aplikacja sprawdza je przy zapisie pod RLS organizacji i odfiltrowuje usunięte przy odczycie.

-- CreateTable
CREATE TABLE "phishing_campaign_drafts" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "name" VARCHAR(120) NOT NULL DEFAULT '',
    "templateId" TEXT,
    "audienceType" "PhishingAudienceType" NOT NULL DEFAULT 'ALL',
    "departmentIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "userIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "windowStart" TIMESTAMP(3),
    "windowEnd" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "phishing_campaign_drafts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "phishing_campaign_drafts_organizationId_updatedAt_idx" ON "phishing_campaign_drafts"("organizationId", "updatedAt");

-- AddForeignKey: szkice znikają razem z organizacją (sprzątanie organizacji PENDING).
ALTER TABLE "phishing_campaign_drafts" ADD CONSTRAINT "phishing_campaign_drafts_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- RLS (Zasada nr 1), FORCE, fail-closed: wyłącznie własna organizacja, bez żadnego sentinela bypass (zapytania międzyorganizacyjne
-- tej tabeli nie widzą).
ALTER TABLE "phishing_campaign_drafts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "phishing_campaign_drafts" FORCE ROW LEVEL SECURITY;
CREATE POLICY "phishing_campaign_drafts_select" ON "phishing_campaign_drafts" FOR SELECT
  USING ("organizationId" = current_setting('app.current_org_id', true));
CREATE POLICY "phishing_campaign_drafts_insert" ON "phishing_campaign_drafts" FOR INSERT
  WITH CHECK ("organizationId" = current_setting('app.current_org_id', true));
CREATE POLICY "phishing_campaign_drafts_update" ON "phishing_campaign_drafts" FOR UPDATE
  USING ("organizationId" = current_setting('app.current_org_id', true))
  WITH CHECK ("organizationId" = current_setting('app.current_org_id', true));
CREATE POLICY "phishing_campaign_drafts_delete" ON "phishing_campaign_drafts" FOR DELETE
  USING ("organizationId" = current_setting('app.current_org_id', true));

-- TRUNCATE omija RLS - rola aplikacji go nie potrzebuje.
REVOKE TRUNCATE ON TABLE "phishing_campaign_drafts" FROM "cyberszkolo_app";
