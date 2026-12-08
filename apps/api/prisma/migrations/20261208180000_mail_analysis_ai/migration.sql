-- Ocena maila przez AI w dodatku Outlooka („Sprawdź maila” → „Oceń dokładniej”, D-288).
--
-- `organizations.mailAnalysisAiEnabled`: przełącznik ORG_ADMIN, domyślnie wyłączony (treść maila trafia do dostawcy AI).
-- `threat_reports.afterAnalysis`, `phishing_campaign_recipients.reportedAfterAnalysis`: zgłoszenie wysłane z okienka sprawdzenia -
--   wyniki kampanii pokazują je osobno.
-- `mail_analysis_requests`: jedno wywołanie AI = jeden wiersz, wyłącznie do limitów (osoba 20 / h, organizacja 200 / dobę). Bez treści
--   maila i wyniku. Wiersze starsze niż doba usuwa kolejna rezerwacja w organizacji. RLS (FORCE, fail-closed), bez furtek omijających RLS,
--   bez polityki UPDATE. Użytkownik: złożone FK do users ON DELETE CASCADE (usunięcie konta usuwa jego wiersze limitu).
-- Rodzaj wpisu dziennika ustawień `MAIL_ANALYSIS_AI`.

-- AlterTable
ALTER TABLE "organizations" ADD COLUMN "mailAnalysisAiEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "threat_reports" ADD COLUMN "afterAnalysis" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "phishing_campaign_recipients" ADD COLUMN "reportedAfterAnalysis" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "mail_analysis_requests" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mail_analysis_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "mail_analysis_requests_organizationId_createdAt_idx" ON "mail_analysis_requests"("organizationId", "createdAt");
CREATE INDEX "mail_analysis_requests_organizationId_userId_createdAt_idx" ON "mail_analysis_requests"("organizationId", "userId", "createdAt");

-- AddForeignKey
ALTER TABLE "mail_analysis_requests" ADD CONSTRAINT "mail_analysis_requests_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "mail_analysis_requests" ADD CONSTRAINT "mail_analysis_requests_organizationId_userId_fkey"
  FOREIGN KEY ("organizationId", "userId") REFERENCES "users"("organizationId", "id") ON DELETE CASCADE ON UPDATE NO ACTION;

ALTER TABLE "mail_analysis_requests" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "mail_analysis_requests" FORCE ROW LEVEL SECURITY;
CREATE POLICY "mail_analysis_requests_select" ON "mail_analysis_requests" FOR SELECT
  USING ("organizationId" = current_setting('app.current_org_id', true));
CREATE POLICY "mail_analysis_requests_insert" ON "mail_analysis_requests" FOR INSERT
  WITH CHECK ("organizationId" = current_setting('app.current_org_id', true));
CREATE POLICY "mail_analysis_requests_delete" ON "mail_analysis_requests" FOR DELETE
  USING ("organizationId" = current_setting('app.current_org_id', true));
REVOKE UPDATE, TRUNCATE ON TABLE "mail_analysis_requests" FROM "cyberszkolo_app";

-- Dziennik ustawień: nowy rodzaj wpisu (lista musi się zgadzać z SETTINGS_AUDIT_KINDS w apps/api).
ALTER TABLE "organization_settings_audit" DROP CONSTRAINT "organization_settings_audit_kind_check";
ALTER TABLE "organization_settings_audit" ADD CONSTRAINT "organization_settings_audit_kind_check" CHECK ("kind" IN (
  'RISK_GROUP_REACTION',
  'MANAGEMENT_FLAG',
  'BOARD_PATH',
  'SELF_JOIN',
  'LEADERBOARD',
  'TRAINING_REMINDERS',
  'TIMEZONE',
  'DEPARTMENT_DIFFICULTY',
  'MAIL_ANALYSIS_AI'
));
