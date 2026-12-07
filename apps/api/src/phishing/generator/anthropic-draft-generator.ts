import Anthropic from '@anthropic-ai/sdk';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DraftImage } from './draft-image';
import { DRAFT_JSON_SCHEMA, DRAFT_SYSTEM_PROMPT, DRAFT_USER_INSTRUCTION } from './draft-prompt';
import { DraftGenerationOutcome, DraftGeneratorUnavailableError, PhishingDraftGenerator } from './phishing-draft-generator';

/** Model domyślny (decyzja właściciela przy planie D-284); zmiana bez wdrożenia kodu: PHISHING_GENERATOR_MODEL. */
export const DEFAULT_GENERATOR_MODEL = 'claude-sonnet-5-5';

/**
 * Generator szkicu przez Claude API (D-284). Klucz wyłącznie z ANTHROPIC_API_KEY (nigdy w kodzie ani logach);
 * bez klucza funkcja jest wyłączona. Obraz i odpowiedź nie są zapisywane ani logowane - w logu tylko wynik i status.
 */
@Injectable()
export class AnthropicDraftGenerator extends PhishingDraftGenerator {
  private readonly logger = new Logger(AnthropicDraftGenerator.name);
  private readonly client: Anthropic | null;
  private readonly model: string;

  constructor(config: ConfigService) {
    super();
    const apiKey = config.get<string>('ANTHROPIC_API_KEY')?.trim();
    this.model = config.get<string>('PHISHING_GENERATOR_MODEL')?.trim() || DEFAULT_GENERATOR_MODEL;
    // Bez ponowień SDK i twardy limit czasu: admin czeka w oknie przeglądarki, a ponowienie po przekroczeniu czasu
    // to drugie płatne wywołanie (security review D-284, W1).
    // 80 s: poniżej 100 s, po których Cloudflare Tunnel zrywa żądanie (524) - inaczej odpowiedź nikomu nie dotrze.
    this.client = apiKey ? new Anthropic({ apiKey, timeout: 80_000, maxRetries: 0 }) : null;
  }

  isConfigured(): boolean {
    return this.client !== null;
  }

  async generate(image: DraftImage): Promise<DraftGenerationOutcome> {
    if (!this.client) {
      throw new DraftGeneratorUnavailableError('Brak ANTHROPIC_API_KEY.');
    }

    let response: Anthropic.Beta.BetaMessage;
    try {
      response = await this.client.beta.messages.create({
        model: this.model,
        // Szablon to najwyżej ok. 30 tys. znaków (treść + lekcja); zapas na myślenie modelu, bez furtki na długie wywołania.
        max_tokens: 12_000,
        // Odmowa filtra bezpieczeństwa (treść phishingu bywa na granicy) - dostawca sam ponawia na modelu zapasowym.
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        output_config: { effort: 'medium', format: { type: 'json_schema', schema: DRAFT_JSON_SCHEMA } },
        system: DRAFT_SYSTEM_PROMPT,
        messages: [
          {
            role: 'user',
            content: [
              { type: 'image', source: { type: 'base64', media_type: image.mimeType, data: image.base64 } },
              { type: 'text', text: DRAFT_USER_INSTRUCTION },
            ],
          },
        ],
      });
    } catch (error) {
      // Zerwane połączenie albo przekroczony czas: dostawca mógł już naliczyć wygenerowane tokeny, więc wywołanie
      // ZUŻYWA limit (inaczej długie odpowiedzi obchodziłyby dzienny limit - security review D-284, W1).
      if (error instanceof Anthropic.APIConnectionError) {
        this.logger.warn('Generator szkicu: zerwane połączenie albo przekroczony czas odpowiedzi dostawcy.');
        return { kind: 'incomplete' };
      }
      // Odpowiedź z błędem (4xx/5xx, 429, przeciążenie): nic nie zostało wygenerowane - wywołanie nie zużywa limitu.
      // Status bez treści błędu (treść może cytować fragmenty żądania).
      const status = error instanceof Anthropic.APIError ? (error.status ?? 'brak') : 'nieznany';
      this.logger.warn(`Generator szkicu: błąd dostawcy (status ${status}).`);
      throw new DraftGeneratorUnavailableError();
    }

    if (response.stop_reason === 'refusal') {
      return { kind: 'refused' };
    }
    if (response.stop_reason !== 'end_turn') {
      return { kind: 'incomplete' };
    }
    // Po przejściu na model zapasowy `content` ma najpierw (urwane) wyjście modelu, który odmówił, potem blok `fallback`,
    // a dopiero za nim odpowiedź modelu zapasowego - liczy się wyłącznie tekst za ostatnim blokiem `fallback`.
    const lastFallback = response.content.map((block) => block.type).lastIndexOf('fallback');
    const text = response.content
      .slice(lastFallback + 1)
      .filter((block): block is Anthropic.Beta.BetaTextBlock => block.type === 'text')
      .map((block) => block.text)
      .join('');
    return text ? { kind: 'ok', json: text } : { kind: 'incomplete' };
  }
}
