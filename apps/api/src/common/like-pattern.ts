/**
 * Tekst do Prisma `contains`/`startsWith`/`endsWith` z wejścia użytkownika (B-221).
 *
 * Prisma przekazuje te filtry do (I)LIKE bez escapowania, więc `%` i `_` z wpisanego tekstu działałyby jak wzorzec
 * („100%” trafiałoby w „100 zł”, `jan_k` w `janxk`). Postgres używa `\` jako domyślnego znaku ucieczki w LIKE (Prisma nie
 * dodaje klauzuli ESCAPE, a wartość idzie jako parametr) - escapujemy go razem z wildcardami.
 */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}
