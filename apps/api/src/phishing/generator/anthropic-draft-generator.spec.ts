import Anthropic from '@anthropic-ai/sdk';
import { ConfigService } from '@nestjs/config';
import { AnthropicDraftGenerator, DEFAULT_GENERATOR_MODEL } from './anthropic-draft-generator';
import { DRAFT_SYSTEM_PROMPT } from './draft-prompt';
import { DraftGeneratorUnavailableError } from './phishing-draft-generator';

const IMAGE = { base64: 'aGVsbG8=', mimeType: 'image/png' as const };

function generatorWith(env: Record<string, string | undefined>) {
  const generator = new AnthropicDraftGenerator({ get: (key: string) => env[key] } as unknown as ConfigService);
  const create = jest.fn();
  const client = (generator as unknown as { client: { beta: { messages: { create: jest.Mock } } } | null }).client;
  if (client) client.beta.messages.create = create;
  return { generator, create };
}

const message = (overrides: Record<string, unknown>) => ({ content: [], stop_reason: 'end_turn', ...overrides });

describe('AnthropicDraftGenerator (D-284)', () => {
  it('bez ANTHROPIC_API_KEY (także pustego) generator jest wyłączony i nie woła dostawcy', async () => {
    for (const key of [undefined, '', '   ']) {
      const { generator } = generatorWith({ ANTHROPIC_API_KEY: key });

      expect(generator.isConfigured()).toBe(false);
      await expect(generator.generate(IMAGE)).rejects.toBeInstanceOf(DraftGeneratorUnavailableError);
    }
  });

  it('wysyła obraz, instrukcję systemową, schemat odpowiedzi i model domyślny albo z PHISHING_GENERATOR_MODEL', async () => {
    const { generator, create } = generatorWith({ ANTHROPIC_API_KEY: 'test-key' });
    create.mockResolvedValue(message({ content: [{ type: 'text', text: '{"isEmail":true}' }] }));

    await expect(generator.generate(IMAGE)).resolves.toEqual({ kind: 'ok', json: '{"isEmail":true}' });

    const params = create.mock.calls[0][0];
    expect(params.model).toBe(DEFAULT_GENERATOR_MODEL);
    expect(params.betas).toEqual(['server-side-fallback-2026-07-01']);
    expect(params.fallbacks).toBe('default');
    expect(params.system).toBe(DRAFT_SYSTEM_PROMPT);
    expect(params.output_config.format.type).toBe('json_schema');
    expect(params.messages[0].content[0]).toEqual({ type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'aGVsbG8=' } });

    const other = generatorWith({ ANTHROPIC_API_KEY: 'test-key', PHISHING_GENERATOR_MODEL: 'claude-opus-5-5' });
    other.create.mockResolvedValue(message({ content: [{ type: 'text', text: '{}' }] }));
    await other.generator.generate(IMAGE);
    expect(other.create.mock.calls[0][0].model).toBe('claude-opus-5-5');
  });

  it('po przejściu na model zapasowy liczy się tylko tekst za ostatnim blokiem fallback (nie urwany tekst modelu, który odmówił)', async () => {
    const { generator, create } = generatorWith({ ANTHROPIC_API_KEY: 'test-key' });
    create.mockResolvedValue(
      message({
        content: [
          { type: 'text', text: '{"isEmail": tr' },
          { type: 'fallback', from: { model: 'claude-sonnet-5-5' }, to: { model: 'claude-sonnet-5' } },
          { type: 'text', text: '{"isEmail":true}' },
        ],
      }),
    );

    await expect(generator.generate(IMAGE)).resolves.toEqual({ kind: 'ok', json: '{"isEmail":true}' });
  });

  it('odmowa modelu -> refused; ucięta albo pusta odpowiedź -> incomplete', async () => {
    const { generator, create } = generatorWith({ ANTHROPIC_API_KEY: 'test-key' });

    create.mockResolvedValueOnce(message({ stop_reason: 'refusal' }));
    await expect(generator.generate(IMAGE)).resolves.toEqual({ kind: 'refused' });
    create.mockResolvedValueOnce(message({ stop_reason: 'max_tokens', content: [{ type: 'text', text: '{"isEm' }] }));
    await expect(generator.generate(IMAGE)).resolves.toEqual({ kind: 'incomplete' });
    create.mockResolvedValueOnce(message({ content: [{ type: 'thinking', thinking: '' }] }));
    await expect(generator.generate(IMAGE)).resolves.toEqual({ kind: 'incomplete' });
  });

  it('odpowiedź z błędem dostawcy (5xx, 429) albo nieznany błąd -> DraftGeneratorUnavailableError (limit zwolniony)', async () => {
    const { generator, create } = generatorWith({ ANTHROPIC_API_KEY: 'test-key' });

    create.mockRejectedValueOnce(new Anthropic.InternalServerError(500, undefined, 'błąd', new Headers()));
    await expect(generator.generate(IMAGE)).rejects.toThrow(new DraftGeneratorUnavailableError());
    create.mockRejectedValueOnce(new Error('coś innego'));
    await expect(generator.generate(IMAGE)).rejects.toThrow(new DraftGeneratorUnavailableError());
  });

  it('przekroczony czas albo zerwane połączenie -> incomplete (limit ZUŻYTY: dostawca mógł już naliczyć tokeny)', async () => {
    const { generator, create } = generatorWith({ ANTHROPIC_API_KEY: 'test-key' });

    create.mockRejectedValueOnce(new Anthropic.APIConnectionTimeoutError());
    await expect(generator.generate(IMAGE)).resolves.toEqual({ kind: 'incomplete' });
    create.mockRejectedValueOnce(new Anthropic.APIConnectionError({ message: 'socket hang up' }));
    await expect(generator.generate(IMAGE)).resolves.toEqual({ kind: 'incomplete' });
  });
});
