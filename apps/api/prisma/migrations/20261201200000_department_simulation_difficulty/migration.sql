-- Dashboard etap C2 (D-242): trudność symulacji phishingowych per dział.
--
-- `departments.simulationDifficulty` (EASY / MEDIUM / HARD / VERY_HARD - w panelu: Łagodna / Średnia / Trudna / Bardzo trudna).
-- Na razie wyłącznie etykieta podpowiadana przy wyborze szablonu w kreatorze kampanii; kampanie (istniejące i nowe) jej nie czytają.
-- Ustawia ją wyłącznie ORG_ADMIN tej organizacji. Istniejące działy - MEDIUM („Średnia”) przez DEFAULT.
--
-- Typ wyliczeniowy Postgresa (jak pozostałe enumy schematu) odrzuca każdą inną wartość na poziomie bazy.
-- Tabela `departments` ma już RLS z FORCE (polityki po app.current_org_id) - nowa kolumna jest nimi objęta bez zmian; bez nowych
-- tabel i bez wyjątków od Zasady nr 1.

-- CreateEnum
CREATE TYPE "SimulationDifficulty" AS ENUM ('EASY', 'MEDIUM', 'HARD', 'VERY_HARD');

-- AlterTable
ALTER TABLE "departments" ADD COLUMN "simulationDifficulty" "SimulationDifficulty" NOT NULL DEFAULT 'MEDIUM';
