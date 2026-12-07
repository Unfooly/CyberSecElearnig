import { DraftImage } from './draft-image';

/**
 * Port generatora szkicu szablonu (D-284). W aplikacji: Claude API (`AnthropicDraftGenerator`); w testach atrapa.
 * Wynik `ok` to surowy tekst JSON od modelu - NIEZAUFANY: parsuje, normalizuje i sanityzuje go `parseDraft`.
 */
export type DraftGenerationOutcome =
  | { kind: 'ok'; json: string }
  /** Model odmówił (filtr bezpieczeństwa dostawcy). */
  | { kind: 'refused' }
  /** Odpowiedź urwana albo bez treści. */
  | { kind: 'incomplete' };

/** Dostawca niedostępny albo źle skonfigurowany (nie z winy klienta) - wywołanie nie zużywa dziennego limitu. */
export class DraftGeneratorUnavailableError extends Error {
  constructor(message = 'Generator szkicu niedostępny.') {
    super(message);
    this.name = 'DraftGeneratorUnavailableError';
  }
}

export abstract class PhishingDraftGenerator {
  /** Czy generator ma konfigurację (klucz dostawcy). Bez niej funkcja jest wyłączona w UI i API (503). */
  abstract isConfigured(): boolean;

  /** Rzuca `DraftGeneratorUnavailableError` przy błędzie dostawcy (sieć, 5xx, 429, klucz). */
  abstract generate(image: DraftImage): Promise<DraftGenerationOutcome>;
}
