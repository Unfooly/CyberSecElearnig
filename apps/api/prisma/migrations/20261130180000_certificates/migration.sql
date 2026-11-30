-- Certyfikaty ukończenia kursów (D-234, B-069). Wiersz wystawiany raz na ukończone przypisanie, z niemutowalnym zapisem danych z chwili
-- wystawienia. Publiczna weryfikacja po kodzie (`/certyfikat/<kod>`) czyta wiersz bez kontekstu organizacji WYŁĄCZNIE przez
-- TenantPrismaService.runCertificateLookup z WŁASNYM sentinelem `app.bypass_certificate_lookup`, honorowanym tylko w polityce SELECT
-- tej tabeli (nie w INSERT/UPDATE/DELETE; generyczny app.bypass_tenant_rls tej tabeli NIE otwiera). Wyjątek 9 w CLAUDE.md.

-- CreateTable
CREATE TABLE "certificates" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "assignmentId" TEXT NOT NULL,
    "number" VARCHAR(32) NOT NULL,
    "verificationCode" VARCHAR(32) NOT NULL,
    "holderName" VARCHAR(201) NOT NULL,
    "courseTitle" VARCHAR(300) NOT NULL,
    "courseDurationMinutes" INTEGER NOT NULL,
    "organizationName" VARCHAR(200) NOT NULL,
    "completedAt" TIMESTAMP(3) NOT NULL,
    "timeZone" VARCHAR(64) NOT NULL,
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "certificates_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "certificates_assignmentId_key" ON "certificates"("assignmentId");

-- CreateIndex
CREATE UNIQUE INDEX "certificates_number_key" ON "certificates"("number");

-- CreateIndex
CREATE UNIQUE INDEX "certificates_verificationCode_key" ON "certificates"("verificationCode");

-- CreateIndex
CREATE INDEX "certificates_organizationId_idx" ON "certificates"("organizationId");

-- CreateIndex
CREATE INDEX "certificates_userId_idx" ON "certificates"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "certificates_organizationId_assignmentId_key" ON "certificates"("organizationId", "assignmentId");

-- AddForeignKey
ALTER TABLE "certificates" ADD CONSTRAINT "certificates_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey: osoba z tej samej organizacji (FK omijają RLS).
ALTER TABLE "certificates" ADD CONSTRAINT "certificates_organizationId_userId_fkey" FOREIGN KEY ("organizationId", "userId") REFERENCES "users"("organizationId", "id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey: przypisanie z tej samej organizacji.
ALTER TABLE "certificates" ADD CONSTRAINT "certificates_organizationId_assignmentId_fkey" FOREIGN KEY ("organizationId", "assignmentId") REFERENCES "course_assignments"("organizationId", "id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- Kod weryfikacji: dokładnie 22 znaki base64url (128 bitów); numer: UNF-RRRR-XXXXXXXX.
ALTER TABLE "certificates" ADD CONSTRAINT "certificates_code_format_check" CHECK ("verificationCode" ~ '^[A-Za-z0-9_-]{22}$');
ALTER TABLE "certificates" ADD CONSTRAINT "certificates_number_format_check" CHECK ("number" ~ '^UNF-[0-9]{4}-[A-Z0-9]{8}$');

-- RLS (Zasada nr 1), FORCE, fail-closed. SELECT dodatkowo dla wąskiego odczytu weryfikacji (wyjątek 9); zapisy wyłącznie we własnej organizacji.
ALTER TABLE "certificates" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "certificates" FORCE ROW LEVEL SECURITY;
CREATE POLICY "certificates_select" ON "certificates" FOR SELECT
  USING ("organizationId" = current_setting('app.current_org_id', true) OR current_setting('app.bypass_certificate_lookup', true) = 'on');
CREATE POLICY "certificates_insert" ON "certificates" FOR INSERT
  WITH CHECK ("organizationId" = current_setting('app.current_org_id', true));
CREATE POLICY "certificates_update" ON "certificates" FOR UPDATE
  USING ("organizationId" = current_setting('app.current_org_id', true))
  WITH CHECK ("organizationId" = current_setting('app.current_org_id', true));
CREATE POLICY "certificates_delete" ON "certificates" FOR DELETE
  USING ("organizationId" = current_setting('app.current_org_id', true));
