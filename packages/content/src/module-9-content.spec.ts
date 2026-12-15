import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { localizeContent, toClientBlock } from './index';
import { moduleWarnings, parseModule } from './node';

// Moduł 9 „Deepfake” (slug `pilny-przelew` - od odcinka filmu) - treść wg D-343 (docs/modules/modul-9-pilny-przelew.md):
// czwarty film z serii YourCompany → 5 pytań (drugie wielokrotnego wyboru, trzecie: który adres nadawcy należy do firmy) →
// podsumowanie z 5 zasadami. Pytania i podsumowanie czyta Paweł z IT (rola `pawel-it`, D-315); wideo z potoku zasobów bez narracji;
// tylko PL.
const raw = JSON.parse(readFileSync(join(__dirname, '..', 'modules', 'pilny-przelew', 'module.json'), 'utf8'));
const parsed = parseModule(raw);
const pl = localizeContent(parsed, 'pl');
const block = (id: string) => pl.blocks.find((b) => b.id === id)! as unknown as Record<string, unknown>;
const context = { shuffleSeed: () => [1, 2, 3, 4] as [number, number, number, number], opaqueId: (blockId: string, itemId: string) => `x${blockId}-${itemId}` };
const QUIZZES = ['rozmowa', 'sygnaly', 'nadawca', 'zatwierdzenie', 'po-przelewie'];
const SINGLE = ['rozmowa', 'nadawca', 'zatwierdzenie', 'po-przelewie'];
type Option = { text: string; correct: boolean; feedback: string };
const correct = (id: string) => (block(id).options as Option[]).flatMap((o, i) => (o.correct ? [i] : []));

describe('moduł 9 „Deepfake” - treść', () => {
  it('waliduje się w trybie prostym, tylko po polsku, kategoria PHISHING_SOCIAL_ENGINEERING, bez ostrzeżeń', () => {
    expect(parsed.simpleMode).toBe(true);
    expect(parsed.locales).toEqual(['pl']);
    expect(parsed.category).toBe('PHISHING_SOCIAL_ENGINEERING');
    expect(moduleWarnings(parsed)).toEqual([]);
  });

  it('kolejność bloków: film, 5 pytań, podsumowanie - quiz na końcu jak w modułach 6-8', () => {
    expect(parsed.blocks.map((b) => `${b.id}:${b.type}`)).toEqual(['film:VIDEO', ...QUIZZES.map((id) => `${id}:QUIZ`), 'podsumowanie:SUMMARY']);
  });

  it('nazwa „Deepfake”, numer sprawy 9, okładki i miniatura opublikowane', () => {
    expect(parsed.slug).toBe('pilny-przelew');
    expect(pl.title).toBe('Deepfake');
    expect(parsed.caseNumber).toBe(9);
    const image = (name: string) => new RegExp(`^assets/pilny-przelew/images/${name}\\.[0-9a-f]{8}\\.webp$`);
    expect(pl.cover?.start).toMatch(image('start'));
    expect(pl.cover?.end).toMatch(image('koniec'));
    expect(pl.cover?.startPortrait).toMatch(image('start-pion'));
    expect(pl.cover?.endPortrait).toMatch(image('koniec-pion'));
    expect(pl.thumbnail).toMatch(image('miniatura'));
  });

  it('wideo z potoku zasobów (opublikowany klucz), bez zewnętrznego adresu i bez narracji (film ma własnego lektora)', () => {
    const film = block('film');
    expect(film.src).toMatch(/^assets\/pilny-przelew\/video\/film\.[0-9a-f]{8}\.mp4$/);
    expect(film.url).toBeUndefined();
    expect(film.narration).toBeUndefined();
  });

  it('Paweł z IT (`pawel-it`, D-315) czyta każde pytanie i podsumowanie; wszystkie nagrania opublikowane i różne', () => {
    const narrations = [...QUIZZES, 'podsumowanie'].map((id) => block(id).narration as { voice: string; audioUrl: string });
    for (const narration of narrations) {
      expect(narration.voice).toBe('pawel-it');
      expect(narration.audioUrl).toMatch(/^audio\/pilny-przelew\/v1\//);
    }
    expect(new Set(narrations.map((n) => n.audioUrl)).size).toBe(narrations.length);
  });

  it('pytanie o nadawcę: 3 adresy, poprawny to adres w domenie firmy, a wszystkie w zarezerwowanej domenie .example (D-108)', () => {
    const options = block('nadawca').options as Option[];
    expect(options).toHaveLength(3);
    expect(correct('nadawca')).toEqual([1]);
    expect(options[1].text).toBe('krystyna.lis@yourcompany.example');
    for (const option of options) expect(option.text).toMatch(/\.example$/);
  });

  it('drugie pytanie wielokrotnego wyboru (4 poprawne), pozostałe jednokrotnego (3 odpowiedzi); każde z podpowiedzią', () => {
    expect(block('sygnaly').multiple).toBe(true);
    expect(correct('sygnaly')).toEqual([0, 1, 2, 3]);
    for (const id of SINGLE) {
      expect(block(id).multiple).toBeUndefined();
      expect(correct(id)).toHaveLength(1);
      expect(block(id).options).toHaveLength(3);
    }
    for (const id of QUIZZES) expect(typeof block(id).hint).toBe('string');
    expect(correct('rozmowa')).toEqual([1]);
    expect(correct('zatwierdzenie')).toEqual([2]);
    expect(correct('po-przelewie')).toEqual([0]);
  });

  it('każde pytanie ma ilustrację (opublikowany WebP z kadru filmu) z opisem', () => {
    for (const id of QUIZZES) {
      const illustration = block(id).illustration as { image: string; alt: string } | undefined;
      expect({ id, image: illustration?.image }).toEqual({ id, image: expect.stringMatching(/^assets\/pilny-przelew\/images\/quiz-[a-z-]+\.[0-9a-f]{8}\.webp$/) });
      expect({ id, altLong: (illustration?.alt.trim().length ?? 0) > 20 }).toEqual({ id, altLong: true });
    }
  });

  it('podsumowanie: 5 zasad, w tym oddzwanianie na znany numer, dwie osoby przy przelewach i zgłaszanie do IT', () => {
    const text = block('podsumowanie').text as string;
    expect(text.split('\n').filter((line) => /^\d\. /.test(line))).toHaveLength(5);
    expect(text).toContain('oddzwoń na numer, który znasz');
    expect(text).toContain('dwie osoby');
    expect(text).toContain('Zgłoś do IT');
  });

  it('polecenia i odpowiedzi bez form rodzajowych gracza (-łeś/-łaś); bez prawdziwych domen w treści modułu', () => {
    const texts = QUIZZES.flatMap((id) => [block(id).prompt as string, ...(block(id).options as Option[]).map((o) => o.text)]);
    for (const text of texts) expect(text).not.toMatch(/\p{L}+(łeś|łaś)\b/u);
    const domains = [...JSON.stringify(raw).matchAll(/\b([a-z0-9-]+(?:\.[a-z0-9-]+)*\.(pl|com|net|org|eu|io|app|info))\b/gi)].map((m) => m[1]);
    expect(domains).toEqual([]);
  });

  it('klient nie dostaje klucza odpowiedzi, zdań po wyborze ani podpowiedzi', () => {
    for (const id of QUIZZES) {
      const client = JSON.stringify(toClientBlock(block(id) as never, context));
      expect(client).not.toMatch(/"correct"|"feedback"|"hint"/);
    }
  });
});
