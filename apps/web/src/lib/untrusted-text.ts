/**
 * Tekst od użytkownika albo z cudzego maila do wyświetlenia (temat zgłoszenia, nazwa kampanii, nazwa szablonu): bez znaków sterujących
 * i znaków wymuszających kierunek (RTL nie rozbije układu), białe znaki zwinięte. React i tak escapuje HTML - to tylko porządek tekstu.
 */
export function untrustedText(value: string): string {
  return value.replace(/[\u0000-\u001f\u007f-\u009f‎‏‪-‮⁦-⁩]/g, ' ').replace(/\s+/g, ' ').trim();
}
