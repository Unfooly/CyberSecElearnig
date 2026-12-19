-- B-242 (D-358): własne logo organizacji i zmiana nazwy wyświetlanej z wpisem w „Historii zmian”.
--
-- 1) `organization_logos`: jeden obraz na organizację. Trzymamy WYŁĄCZNIE obraz ponownie zakodowany przez API (PNG, najwyżej 512 px,
--    bez metadanych), nigdy pliku przysłanego przez klienta ani SVG. Osobna tabela pod RLS - `organizations` jest globalna (bez RLS),
--    więc danych klienta do niej nie dokładamy.

-- CreateTable
CREATE TABLE "organization_logos" (
    "organizationId" TEXT NOT NULL,
    "mimeType" VARCHAR(32) NOT NULL,
    "bytes" BYTEA NOT NULL,
    "hash" VARCHAR(16) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "organization_logos_pkey" PRIMARY KEY ("organizationId")
);

-- AddForeignKey
ALTER TABLE "organization_logos" ADD CONSTRAINT "organization_logos_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- RLS (Zasada nr 1), FORCE, fail-closed; bez żadnego bypassu - logo czyta się wyłącznie w kontekście własnej organizacji.
ALTER TABLE "organization_logos" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "organization_logos" FORCE ROW LEVEL SECURITY;
CREATE POLICY "organization_logos_select" ON "organization_logos" FOR SELECT
  USING ("organizationId" = current_setting('app.current_org_id', true));
CREATE POLICY "organization_logos_insert" ON "organization_logos" FOR INSERT
  WITH CHECK ("organizationId" = current_setting('app.current_org_id', true));
CREATE POLICY "organization_logos_update" ON "organization_logos" FOR UPDATE
  USING ("organizationId" = current_setting('app.current_org_id', true))
  WITH CHECK ("organizationId" = current_setting('app.current_org_id', true));
CREATE POLICY "organization_logos_delete" ON "organization_logos" FOR DELETE
  USING ("organizationId" = current_setting('app.current_org_id', true));

-- TRUNCATE omija RLS - rola aplikacji go nie potrzebuje.
REVOKE TRUNCATE ON "organization_logos" FROM "cyberszkolo_app";

-- 2) Dziennik zmian ustawień (`organization_settings_audit`, D-246): dwa nowe rodzaje wpisów. Bez zmian w schema.prisma (`kind` to
--    VARCHAR, zbiór pilnuje CHECK), w politykach RLS ani w uprawnieniach.
--   ORGANIZATION_NAME - organizations.name (nazwa wyświetlana); wartość: { name }
--   ORGANIZATION_LOGO - organization_logos; wartość: { logo: skrót treści albo null } (bez pliku)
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
  'MAIL_ANALYSIS_AI',
  'SSO_ENTRA',
  'ORGANIZATION_NAME',
  'ORGANIZATION_LOGO'
));
