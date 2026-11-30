-- Ścieżki szkoleń organizacji (D-235): szablon „kursy w kolejności + termin N dni od przypisania”. Przypisanie ścieżki tworzy zwykłe
-- przypisania kursów w kontekście organizacji (runInOrgContext). Obie tabele z RLS, bez furtek.

-- CreateTable
CREATE TABLE "learning_paths" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "description" VARCHAR(500),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "learning_paths_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "learning_path_courses" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "pathId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "dueInDays" INTEGER NOT NULL,

    CONSTRAINT "learning_path_courses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "learning_paths_organizationId_idx" ON "learning_paths"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "learning_paths_organizationId_id_key" ON "learning_paths"("organizationId", "id");

-- CreateIndex
CREATE INDEX "learning_path_courses_organizationId_idx" ON "learning_path_courses"("organizationId");

-- CreateIndex
CREATE INDEX "learning_path_courses_courseId_idx" ON "learning_path_courses"("courseId");

-- CreateIndex
CREATE UNIQUE INDEX "learning_path_courses_pathId_courseId_key" ON "learning_path_courses"("pathId", "courseId");

-- AddForeignKey
ALTER TABLE "learning_paths" ADD CONSTRAINT "learning_paths_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "learning_path_courses" ADD CONSTRAINT "learning_path_courses_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey: pozycja i ścieżka w tej samej organizacji (FK omijają RLS).
ALTER TABLE "learning_path_courses" ADD CONSTRAINT "learning_path_courses_organizationId_pathId_fkey" FOREIGN KEY ("organizationId", "pathId") REFERENCES "learning_paths"("organizationId", "id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "learning_path_courses" ADD CONSTRAINT "learning_path_courses_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Zakresy: termin 1-365 dni, pozycja nieujemna.
ALTER TABLE "learning_path_courses" ADD CONSTRAINT "learning_path_courses_due_check" CHECK ("dueInDays" BETWEEN 1 AND 365 AND "position" >= 0);

-- RLS (Zasada nr 1), FORCE, fail-closed; bez bypassu.
ALTER TABLE "learning_paths" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "learning_paths" FORCE ROW LEVEL SECURITY;
CREATE POLICY "learning_paths_select" ON "learning_paths" FOR SELECT
  USING ("organizationId" = current_setting('app.current_org_id', true));
CREATE POLICY "learning_paths_insert" ON "learning_paths" FOR INSERT
  WITH CHECK ("organizationId" = current_setting('app.current_org_id', true));
CREATE POLICY "learning_paths_update" ON "learning_paths" FOR UPDATE
  USING ("organizationId" = current_setting('app.current_org_id', true))
  WITH CHECK ("organizationId" = current_setting('app.current_org_id', true));
CREATE POLICY "learning_paths_delete" ON "learning_paths" FOR DELETE
  USING ("organizationId" = current_setting('app.current_org_id', true));

ALTER TABLE "learning_path_courses" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "learning_path_courses" FORCE ROW LEVEL SECURITY;
CREATE POLICY "learning_path_courses_select" ON "learning_path_courses" FOR SELECT
  USING ("organizationId" = current_setting('app.current_org_id', true));
CREATE POLICY "learning_path_courses_insert" ON "learning_path_courses" FOR INSERT
  WITH CHECK ("organizationId" = current_setting('app.current_org_id', true));
CREATE POLICY "learning_path_courses_update" ON "learning_path_courses" FOR UPDATE
  USING ("organizationId" = current_setting('app.current_org_id', true))
  WITH CHECK ("organizationId" = current_setting('app.current_org_id', true));
CREATE POLICY "learning_path_courses_delete" ON "learning_path_courses" FOR DELETE
  USING ("organizationId" = current_setting('app.current_org_id', true));
