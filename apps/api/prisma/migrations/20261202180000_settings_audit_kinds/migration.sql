-- B-199 (D-246): wspólny dziennik zmian ustawień organizacji. Tabela `organization_settings_audit` istnieje od D-244 (RLS z FORCE, tylko
-- SELECT/INSERT dla roli aplikacji); tu wyłącznie poszerzamy zamknięty zbiór rodzajów wpisów. Bez zmian w schema.prisma (`kind` to VARCHAR,
-- zbiór pilnuje CHECK) i bez zmian w politykach RLS ani uprawnieniach.
--   MANAGEMENT_FLAG       - oznaczenie kierownictwa osoby (users.isManagement, D-241); objectId = id osoby
--   BOARD_PATH            - ścieżka NIS2 dla zarządu (learning_paths.isBoardPath, D-241); objectId = id ścieżki
--   SELF_JOIN             - organizations.selfJoinEnabled
--   LEADERBOARD           - organizations.leaderboardEnabled (D-112)
--   TRAINING_REMINDERS    - training_reminder_settings.remindersEnabled (D-233)
--   TIMEZONE              - organizations.timezone
--   DEPARTMENT_DIFFICULTY - departments.simulationDifficulty (D-242); objectId = id działu
ALTER TABLE "organization_settings_audit" DROP CONSTRAINT "organization_settings_audit_kind_check";
ALTER TABLE "organization_settings_audit" ADD CONSTRAINT "organization_settings_audit_kind_check" CHECK ("kind" IN (
  'RISK_GROUP_REACTION',
  'MANAGEMENT_FLAG',
  'BOARD_PATH',
  'SELF_JOIN',
  'LEADERBOARD',
  'TRAINING_REMINDERS',
  'TIMEZONE',
  'DEPARTMENT_DIFFICULTY'
));
