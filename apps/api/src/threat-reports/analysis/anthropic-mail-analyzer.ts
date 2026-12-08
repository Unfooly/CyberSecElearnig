import Anthropic from '@anthropic-ai/sdk';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ANALYSIS_JSON_SCHEMA, ANALYSIS_SYSTEM_PROMPT, buildAnalysisUserMessage } from './analysis-prompt';
import { MailAnalysisOutcome, MailAnalyzer, MailAnalyzerUnavailableError, MailForAnalysis } from './mail-analyzer';

/** Model domyślny (plan D-288: szybki i tani - pracownik czeka w okienku Outlooka); zmiana bez wdrożenia kodu: MAIL_ANALYSIS_MODEL. */
export const DEFAULT_MAIL_ANALYSIS_MODEL = 'claude-haiku-5-5';

/**
 * Ocena maila przez Claude API (D-288). Klucz wyłącznie z ANTHROPIC_API_KEY (ten sam co generator szablonów, D-284); bez klucza
 * funkcja jest wyłączona. Treść maila i odpowiedź nie są zapisywane ani logowane - w logu tylko wynik i status błędu.
 */
@Injectable()
export class AnthropicMailAnalyzer extends MailAnalyzer {
  private readonly logger = new Logger(AnthropicMailAnalyzer.name);
  private readonly client: Anthropic | null;
  private readonly model: string;

  constructor(config: ConfigService) {
    super();
    const apiKey = config.get<string>('ANTHROPIC_API_KEY')?.trim();
    this.model = config.get<string>('MAIL_ANALYSIS_MODEL')?.trim() || DEFAULT_MAIL_ANALYSIS_MODEL;
    // Bez ponowień SDK (ponowienie po przekroczeniu czasu = drugie płatne wywołanie) i krótki limit czasu: pracownik czeka w okienku.
    this.client = apiKey ? new Anthropic({ apiKey, timeout: 45_000, maxRetries: 0 }) : null;
  }

  isConfigured(): boolean {
    return this.client !== null;
  }

  async analyze(mail: MailForAnalysis): Promise<MailAnalysisOutcome> {
    if (!this.client) {
      throw new MailAnalyzerUnavailableError('Brak ANTHROPIC_API_KEY.');
    }

    let response: Anthropic.Message;
    try {
      response = await this.client.messages.create({
        model: this.model,
        // Odpowiedź to poziom i najwyżej 4 krótkie zdania; zapas na myślenie modelu, bez furtki na długie wywołania.
        max_tokens: 4_000,
        output_config: { effort: 'low', format: { type: 'json_schema', schema: ANALYSIS_JSON_SCHEMA } },
        system: ANALYSIS_SYSTEM_PROMPT,
        messages: [{ role: 'user', content: buildAnalysisUserMessage(mail) }],
      });
    } catch (error) {
      // Zerwane połączenie albo przekroczony czas: dostawca mógł już naliczyć tokeny, więc wywołanie ZUŻYWA limit (jak w D-284).
      if (error instanceof Anthropic.APIConnectionError) {
        this.logger.warn('Ocena maila AI: zerwane połączenie albo przekroczony czas odpowiedzi dostawcy.');
        return { kind: 'incomplete' };
      }
      // Status bez treści błędu (treść może cytować fragmenty żądania, czyli maila).
      const status = error instanceof Anthropic.APIError ? (error.status ?? 'brak') : 'nieznany';
      this.logger.warn(`Ocena maila AI: błąd dostawcy (status ${status}).`);
      throw new MailAnalyzerUnavailableError();
    }

    if (response.stop_reason === 'refusal') {
      return { kind: 'refused' };
    }
    if (response.stop_reason !== 'end_turn') {
      return { kind: 'incomplete' };
    }
    const text = response.content
      .filter((block): block is Anthropic.TextBlock => block.type === 'text')
      .map((block) => block.text)
      .join('');
    return text ? { kind: 'ok', json: text } : { kind: 'incomplete' };
  }
}
