-- Dashboard etap C1 (D-241): oznaczenie kierownictwa i ścieżka NIS2 dla zarządu.
--
-- 1. `users.isManagement`: osoba z kierownictwa / organu zarządzającego (szkolenia kierownictwa z art. 20 ust. 2 NIS2). Ustawia ją
--    wyłącznie ORG_ADMIN tej organizacji. Istniejące konta - false (bez zmiany zachowania).
-- 2. `learning_paths.isBoardPath`: ścieżka, której ukończenie liczymy jako szkolenie kierownictwa. Najwyżej jedna w organizacji -
--    częściowy indeks unikalny (Prisma nie wyraża WHERE w @@unique, więc reguła jest tylko tutaj). Istniejące ścieżki - false.
--
-- Obie tabele mają już RLS z FORCE (polityki po app.current_org_id) - nowe kolumny są nimi objęte bez zmian; bez nowych tabel i bez
-- wyjątków od Zasady nr 1.

-- AlterTable
ALTER TABLE "users" ADD COLUMN "isManagement" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "learning_paths" ADD COLUMN "isBoardPath" BOOLEAN NOT NULL DEFAULT false;

-- Jedna ścieżka NIS2 dla zarządu na organizację.
CREATE UNIQUE INDEX "learning_paths_one_board_path_key" ON "learning_paths"("organizationId") WHERE "isBoardPath";
