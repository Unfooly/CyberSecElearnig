-- Przycisk „Zgłoś phishing” w Outlooku (D-285). Dodatek pocztowy loguje pracownika raz i dostaje token, który pozwala WYŁĄCZNIE
-- zgłosić wiadomość (POST /threat-reports/addin), sprawdzić e-mail właściciela połączenia i odłączyć się - nie czyta danych
-- organizacji. Ważny 90 dni, odwoływalny; w bazie tylko SHA-256 tokenu.
-- Odczyt tokenu po hashu, zanim znamy organizację, idzie WYŁĄCZNIE przez TenantPrismaService.runReportTokenLookup z WŁASNYM
-- sentinelem `app.bypass_report_token_lookup`, honorowanym tylko w polityce SELECT tej tabeli (nie w INSERT/UPDATE/DELETE;
-- generyczny app.bypass_tenant_rls tej tabeli NIE otwiera). Wyjątek 11 w CLAUDE.md.

-- CreateEnum
CREATE TYPE "ThreatReportSource" AS ENUM ('WEB', 'OUTLOOK_ADDIN');

-- AlterTable: skąd przyszło zgłoszenie (formularz w panelu albo dodatek pocztowy). Istniejące zgłoszenia: WEB.
ALTER TABLE "threat_reports" ADD COLUMN "source" "ThreatReportSource" NOT NULL DEFAULT 'WEB';

-- CreateTable
CREATE TABLE "report_addin_tokens" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHash" CHAR(64) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "lastUsedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "report_addin_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "report_addin_tokens_tokenHash_key" ON "report_addin_tokens"("tokenHash");

-- CreateIndex
CREATE INDEX "report_addin_tokens_organizationId_userId_idx" ON "report_addin_tokens"("organizationId", "userId");

-- AddForeignKey
ALTER TABLE "report_addin_tokens" ADD CONSTRAINT "report_addin_tokens_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey: osoba z tej samej organizacji (FK omijają RLS).
ALTER TABLE "report_addin_tokens" ADD CONSTRAINT "report_addin_tokens_organizationId_userId_fkey" FOREIGN KEY ("organizationId", "userId") REFERENCES "users"("organizationId", "id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- Hash: dokładnie 64 znaki hex (SHA-256).
ALTER TABLE "report_addin_tokens" ADD CONSTRAINT "report_addin_tokens_hash_format_check" CHECK ("tokenHash" ~ '^[0-9a-f]{64}$');

-- RLS (Zasada nr 1), FORCE, fail-closed. SELECT dodatkowo dla wąskiego odczytu po hashu (wyjątek 11); zapisy wyłącznie we własnej organizacji.
ALTER TABLE "report_addin_tokens" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "report_addin_tokens" FORCE ROW LEVEL SECURITY;
CREATE POLICY "report_addin_tokens_select" ON "report_addin_tokens" FOR SELECT
  USING ("organizationId" = current_setting('app.current_org_id', true) OR current_setting('app.bypass_report_token_lookup', true) = 'on');
CREATE POLICY "report_addin_tokens_insert" ON "report_addin_tokens" FOR INSERT
  WITH CHECK ("organizationId" = current_setting('app.current_org_id', true));
CREATE POLICY "report_addin_tokens_update" ON "report_addin_tokens" FOR UPDATE
  USING ("organizationId" = current_setting('app.current_org_id', true))
  WITH CHECK ("organizationId" = current_setting('app.current_org_id', true));
CREATE POLICY "report_addin_tokens_delete" ON "report_addin_tokens" FOR DELETE
  USING ("organizationId" = current_setting('app.current_org_id', true));

-- TRUNCATE omija RLS - rola aplikacji go nie potrzebuje (tabela trzyma poświadczenia).
REVOKE TRUNCATE ON TABLE "report_addin_tokens" FROM "cyberszkolo_app";
