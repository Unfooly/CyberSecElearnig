-- Generator szkicu szablonu phishingu ze zrzutu maila (D-284).
--
-- `PhishingTemplateAction.CREATED`: nowy szablon organizacji zapisany ze szkicu (POST /phishing/templates) - wpis w dzienniku zmian.
-- `phishing_template_generations`: jedno wywołanie generatora = jeden wiersz; dzienny limit organizacji (20 w ciągu 24 h) liczy
--   wiersze z ostatnich 24 godzin. Wiersz jest rezerwowany PRZED wywołaniem dostawcy AI (licznik i wstawienie w jednej transakcji
--   z blokadą doradczą organizacji) i usuwany, gdy dostawca jest niedostępny (nie z winy klienta). Bez obrazu, treści i danych
--   osobowych poza identyfikatorem wywołującego. Stare wiersze (ponad 24 h) nic nie liczą; sprzątanie razem z organizacją (kaskada).
-- RLS (FORCE, fail-closed), bez furtek omijających RLS; bez polityki UPDATE (wiersz się nie zmienia).

-- AlterEnum
ALTER TYPE "PhishingTemplateAction" ADD VALUE 'CREATED';

-- CreateTable
CREATE TABLE "phishing_template_generations" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "actorUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "phishing_template_generations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "phishing_template_generations_organizationId_createdAt_idx" ON "phishing_template_generations"("organizationId", "createdAt");

-- AddForeignKey
ALTER TABLE "phishing_template_generations" ADD CONSTRAINT "phishing_template_generations_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "phishing_template_generations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "phishing_template_generations" FORCE ROW LEVEL SECURITY;
CREATE POLICY "phishing_template_generations_select" ON "phishing_template_generations" FOR SELECT
  USING ("organizationId" = current_setting('app.current_org_id', true));
CREATE POLICY "phishing_template_generations_insert" ON "phishing_template_generations" FOR INSERT
  WITH CHECK ("organizationId" = current_setting('app.current_org_id', true));
CREATE POLICY "phishing_template_generations_delete" ON "phishing_template_generations" FOR DELETE
  USING ("organizationId" = current_setting('app.current_org_id', true));
REVOKE UPDATE, TRUNCATE ON TABLE "phishing_template_generations" FROM "cyberszkolo_app";
