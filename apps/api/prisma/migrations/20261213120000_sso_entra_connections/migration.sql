-- Logowanie przez Microsoft Entra ID (D-322, B-017). Admin organizacji podłącza dzierżawę (tenant) Microsoft swojej firmy; logowanie
-- kontem Microsoft przyjmujemy wyłącznie z podłączonej dzierżawy i wyłącznie dla istniejących kont (bez zakładania nowych).
-- Odczyt połączenia po identyfikatorze dzierżawy (`tid` z tokenu Microsoft), zanim znamy organizację, idzie WYŁĄCZNIE przez
-- TenantPrismaService.runSsoConnectionLookup z WŁASNYM sentinelem `app.bypass_sso_connection_lookup`, honorowanym tylko w polityce
-- SELECT tej tabeli (nie w INSERT/UPDATE/DELETE; generyczny app.bypass_tenant_rls tej tabeli NIE otwiera). Wyjątek 12 w CLAUDE.md.

-- CreateTable
CREATE TABLE "organization_sso_connections" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "entraTenantId" UUID NOT NULL,
    "requireSso" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "organization_sso_connections_pkey" PRIMARY KEY ("id")
);

-- CreateIndex: jedno połączenie na organizację.
CREATE UNIQUE INDEX "organization_sso_connections_organizationId_key" ON "organization_sso_connections"("organizationId");

-- CreateIndex: jedna dzierżawa Microsoft = jedna organizacja (unikalność sprawdza Postgres niezależnie od RLS).
CREATE UNIQUE INDEX "organization_sso_connections_entraTenantId_key" ON "organization_sso_connections"("entraTenantId");

-- AddForeignKey
ALTER TABLE "organization_sso_connections" ADD CONSTRAINT "organization_sso_connections_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Wspólna dzierżawa kont PRYWATNYCH Microsoft (MSA, outlook.com/hotmail): jeden `tid` dla wszystkich kont prywatnych na świecie, a konto
-- prywatne można założyć na dowolny (także firmowy) adres. Podłączenie jej otworzyłoby logowanie każdemu - nigdy jej nie przyjmujemy.
ALTER TABLE "organization_sso_connections" ADD CONSTRAINT "organization_sso_connections_not_consumer_tenant_check" CHECK ("entraTenantId" <> '9188040d-6c67-4c5b-b112-36a304b66dad'::uuid);

-- AlterTable: stały identyfikator osoby w dzierżawie Microsoft (`oid`). Zapisywany przy pierwszym logowaniu kontem Microsoft; dalej
-- konto wiążemy po nim, a nie po e-mailu (adres w Entra może się zmienić albo trafić do innej osoby).
ALTER TABLE "users" ADD COLUMN "entraObjectId" UUID;

-- CreateIndex: w obrębie organizacji jedno konto na osobę Microsoft (indeks w organizacji - unikalność nie mówi nic o innych firmach).
CREATE UNIQUE INDEX "users_organizationId_entraObjectId_key" ON "users"("organizationId", "entraObjectId");

-- RLS (Zasada nr 1), FORCE, fail-closed. SELECT dodatkowo dla wąskiego odczytu po dzierżawie (wyjątek 12); zapisy wyłącznie we własnej
-- organizacji.
ALTER TABLE "organization_sso_connections" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "organization_sso_connections" FORCE ROW LEVEL SECURITY;
CREATE POLICY "organization_sso_connections_select" ON "organization_sso_connections" FOR SELECT
  USING ("organizationId" = current_setting('app.current_org_id', true) OR current_setting('app.bypass_sso_connection_lookup', true) = 'on');
CREATE POLICY "organization_sso_connections_insert" ON "organization_sso_connections" FOR INSERT
  WITH CHECK ("organizationId" = current_setting('app.current_org_id', true));
CREATE POLICY "organization_sso_connections_update" ON "organization_sso_connections" FOR UPDATE
  USING ("organizationId" = current_setting('app.current_org_id', true))
  WITH CHECK ("organizationId" = current_setting('app.current_org_id', true));
CREATE POLICY "organization_sso_connections_delete" ON "organization_sso_connections" FOR DELETE
  USING ("organizationId" = current_setting('app.current_org_id', true));

-- TRUNCATE omija RLS - rola aplikacji go nie potrzebuje.
REVOKE TRUNCATE ON TABLE "organization_sso_connections" FROM "cyberszkolo_app";

-- Dziennik ustawień: podłączenie/odłączenie dzierżawy i „Wymagaj SSO” (lista musi się zgadzać z SETTINGS_AUDIT_KINDS w apps/api;
-- ten blok musi zostać NA KOŃCU pliku - test porównuje wszystko od ADD CONSTRAINT do końca).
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
  'SSO_ENTRA'
));
