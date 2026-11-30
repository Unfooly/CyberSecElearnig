-- Przypomnienia o terminach szkoleń (D-233). `training_reminder_settings`: przełącznik organizacji (brak wiersza = włączone).
-- `assignment_reminders`: wysłane przypomnienia - unikalne (przypisanie, rodzaj, termin) jako atomowe zajęcie wysyłki przez job
-- `training-reminders` (w kontekście danej organizacji, runInOrgContext). Bez furtki omijającej RLS.

-- CreateTable
CREATE TABLE "training_reminder_settings" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "remindersEnabled" BOOLEAN NOT NULL DEFAULT true,
    "changedByEmail" VARCHAR(254) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "training_reminder_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assignment_reminders" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "assignmentId" TEXT NOT NULL,
    "kind" VARCHAR(16) NOT NULL,
    "dueDate" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "assignment_reminders_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "training_reminder_settings_organizationId_key" ON "training_reminder_settings"("organizationId");

-- CreateIndex
CREATE INDEX "assignment_reminders_organizationId_idx" ON "assignment_reminders"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "assignment_reminders_assignmentId_kind_dueDate_key" ON "assignment_reminders"("assignmentId", "kind", "dueDate");

-- CreateIndex: cel złożonego FK z assignment_reminders (id jest i tak unikalne - indeks niczego nie ogranicza).
CREATE UNIQUE INDEX "course_assignments_organizationId_id_key" ON "course_assignments"("organizationId", "id");

-- AddForeignKey
ALTER TABLE "training_reminder_settings" ADD CONSTRAINT "training_reminder_settings_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignment_reminders" ADD CONSTRAINT "assignment_reminders_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey: przypomnienie i przypisanie w tej samej organizacji (FK omijają RLS).
ALTER TABLE "assignment_reminders" ADD CONSTRAINT "assignment_reminders_organizationId_assignmentId_fkey" FOREIGN KEY ("organizationId", "assignmentId") REFERENCES "course_assignments"("organizationId", "id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- Rodzaj przypomnienia - zamknięty zbiór.
ALTER TABLE "assignment_reminders" ADD CONSTRAINT "assignment_reminders_kind_check" CHECK ("kind" IN ('DUE_SOON', 'DUE_TOMORROW', 'OVERDUE'));

-- RLS (Zasada nr 1), FORCE, fail-closed; bez bypassu - czytane i zapisywane wyłącznie w kontekście własnej organizacji.
ALTER TABLE "training_reminder_settings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "training_reminder_settings" FORCE ROW LEVEL SECURITY;
CREATE POLICY "training_reminder_settings_select" ON "training_reminder_settings" FOR SELECT
  USING ("organizationId" = current_setting('app.current_org_id', true));
CREATE POLICY "training_reminder_settings_insert" ON "training_reminder_settings" FOR INSERT
  WITH CHECK ("organizationId" = current_setting('app.current_org_id', true));
CREATE POLICY "training_reminder_settings_update" ON "training_reminder_settings" FOR UPDATE
  USING ("organizationId" = current_setting('app.current_org_id', true))
  WITH CHECK ("organizationId" = current_setting('app.current_org_id', true));
CREATE POLICY "training_reminder_settings_delete" ON "training_reminder_settings" FOR DELETE
  USING ("organizationId" = current_setting('app.current_org_id', true));

ALTER TABLE "assignment_reminders" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "assignment_reminders" FORCE ROW LEVEL SECURITY;
CREATE POLICY "assignment_reminders_select" ON "assignment_reminders" FOR SELECT
  USING ("organizationId" = current_setting('app.current_org_id', true));
CREATE POLICY "assignment_reminders_insert" ON "assignment_reminders" FOR INSERT
  WITH CHECK ("organizationId" = current_setting('app.current_org_id', true));
CREATE POLICY "assignment_reminders_update" ON "assignment_reminders" FOR UPDATE
  USING ("organizationId" = current_setting('app.current_org_id', true))
  WITH CHECK ("organizationId" = current_setting('app.current_org_id', true));
CREATE POLICY "assignment_reminders_delete" ON "assignment_reminders" FOR DELETE
  USING ("organizationId" = current_setting('app.current_org_id', true));
