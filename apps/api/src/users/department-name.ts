export const MAX_DEPARTMENT_LENGTH = 100;

/**
 * Nazwa działu (import CSV i zakładka „Działy”, D-351) trafia do bazy i do raportów CSV: bez znaków sterujących/formatujących i bez znaku
 * formuły na początku (wstrzyknięcie formuły przy otwarciu raportu w Excelu - dodatkowo raport i tak escapuje komórki).
 */
export const DEPARTMENT_NAME_PATTERN = /^(?![=+\-@|])[^\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+$/u;
