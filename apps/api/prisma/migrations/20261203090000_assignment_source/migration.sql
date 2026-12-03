-- B-201 pkt 2 (D-247): źródło przypisania kursu - kto UTWORZYŁ przypisanie. Kolumna addytywna i NULLABLE: istniejące wiersze (sprzed
-- zmiany) zostają z NULL = „brak danych”, bez backfillu (źródła nie da się wiarygodnie odtworzyć). RLS tabeli bez zmian.

-- CreateEnum
CREATE TYPE "AssignmentSource" AS ENUM ('SELF', 'ADMIN', 'PATH', 'AUTO_NEW_EMPLOYEES', 'AUTO_CLICK', 'PHISHING_CLICK');

-- AlterTable
ALTER TABLE "course_assignments" ADD COLUMN "source" "AssignmentSource";
