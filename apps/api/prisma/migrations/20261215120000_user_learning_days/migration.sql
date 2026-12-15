-- Dni nauki pracownika (D-345): jeden wiersz na osobę i dzień kalendarzowy (w strefie organizacji), w którym pracownik zapisał postęp
-- bloku modułu. Źródło licznika „dni nauki z rzędu” (GET /gamification/streak) - widzi go wyłącznie sam pracownik. Wiersze powstają w
-- tej samej transakcji co zapis postępu (CoursesService.submitBlockProgress); aplikacja ich nie zmienia ani nie kasuje - znikają
-- kaskadowo z kontem albo organizacją.

-- CreateTable
CREATE TABLE "user_learning_days" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    -- Sama data: godziny nauki celowo nie zapisujemy (minimalizacja danych) - bez kolumny createdAt.
    "day" DATE NOT NULL,

    CONSTRAINT "user_learning_days_pkey" PRIMARY KEY ("id")
);

-- CreateIndex: jeden wiersz na osobę i dzień (idempotentny zapis: ON CONFLICT DO NOTHING).
CREATE UNIQUE INDEX "user_learning_days_userId_day_key" ON "user_learning_days"("userId", "day");

-- CreateIndex
CREATE INDEX "user_learning_days_organizationId_idx" ON "user_learning_days"("organizationId");

-- AddForeignKey
ALTER TABLE "user_learning_days" ADD CONSTRAINT "user_learning_days_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey: złożony - użytkownik musi należeć do TEJ SAMEJ organizacji (klucze obce omijają RLS).
ALTER TABLE "user_learning_days" ADD CONSTRAINT "user_learning_days_organizationId_userId_fkey" FOREIGN KEY ("organizationId", "userId") REFERENCES "users"("organizationId", "id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- RLS (Zasada nr 1), FORCE, fail-closed, bez bypassu. Tylko SELECT i INSERT we własnej organizacji: aplikacja nie zmienia ani nie kasuje
-- dni nauki, więc polityk UPDATE/DELETE nie ma (usuwanie wyłącznie kaskadą z kontem albo organizacją).
ALTER TABLE "user_learning_days" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "user_learning_days" FORCE ROW LEVEL SECURITY;
CREATE POLICY "user_learning_days_select" ON "user_learning_days" FOR SELECT
  USING ("organizationId" = current_setting('app.current_org_id', true));
CREATE POLICY "user_learning_days_insert" ON "user_learning_days" FOR INSERT
  WITH CHECK ("organizationId" = current_setting('app.current_org_id', true));

-- Tabela tylko do dopisywania: obok braku polityk UPDATE/DELETE odbieramy też same uprawnienia (wzorzec organization_settings_audit);
-- kaskady kluczy obcych działają dalej (wykonuje je właściciel tabeli). TRUNCATE omija RLS - rola aplikacji go nie potrzebuje.
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE "user_learning_days" FROM "cyberszkolo_app";
