/** Wiadomość do oceny (już przycięta i z wybranymi nagłówkami - MailAnalysisService). */
export interface MailForAnalysis {
  sender: string;
  subject: string;
  body: string;
  /** Tylko nagłówki istotne dla oceny nadawcy (bez adresatów) - `pickAnalysisHeaders`. */
  headers: string;
  links: Array<{ href: string; text: string }>;
}

/**
 * Port oceny maila przez AI (D-288). W aplikacji: Claude API (`AnthropicMailAnalyzer`); w testach atrapa. Wynik `ok` to surowy
 * tekst JSON od modelu - NIEZAUFANY (model czytał treść od atakującego): parsuje go i normalizuje `parseMailAnalysis`.
 */
export type MailAnalysisOutcome =
  | { kind: 'ok'; json: string }
  /** Model odmówił (filtr bezpieczeństwa dostawcy). */
  | { kind: 'refused' }
  /** Odpowiedź urwana albo bez treści. */
  | { kind: 'incomplete' };

/** Dostawca niedostępny albo źle skonfigurowany (nie z winy klienta) - wywołanie nie zużywa limitu. */
export class MailAnalyzerUnavailableError extends Error {
  constructor(message = 'Ocena AI niedostępna.') {
    super(message);
    this.name = 'MailAnalyzerUnavailableError';
  }
}

export abstract class MailAnalyzer {
  /** Czy jest konfiguracja (klucz dostawcy). Bez niej ocena AI jest wyłączona (503), niezależnie od ustawienia organizacji. */
  abstract isConfigured(): boolean;

  /** Rzuca `MailAnalyzerUnavailableError` przy błędzie dostawcy (sieć, 5xx, 429, klucz). */
  abstract analyze(mail: MailForAnalysis): Promise<MailAnalysisOutcome>;
}
