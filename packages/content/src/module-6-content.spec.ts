import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { localizeContent, toClientBlock } from './index';
import { moduleWarnings, parseModule } from './node';

// Moduł 6 „Ransomware” (slug `faktura-na-piatek` - od odcinka filmu, klucz importu) - treść wg D-315
// (docs/modules/modul-6-faktura-na-piatek.md): film z serii YourCompany → 5 pytań (pierwsze wielokrotnego wyboru) → podsumowanie z 5
// zasadami. Pytania i podsumowanie czyta Paweł z IT (rola `pawel-it`, ten sam głos co w filmie); wideo z potoku zasobów bez narracji;
// tylko PL; klucz odpowiedzi nie idzie do klienta.
const raw = JSON.parse(readFileSync(join(__dirname, '..', 'modules', 'faktura-na-piatek', 'module.json'), 'utf8'));
const parsed = parseModule(raw);
const pl = localizeContent(parsed, 'pl');
const block = (id: string) => pl.blocks.find((b) => b.id === id)! as unknown as Record<string, unknown>;
const context = { shuffleSeed: () => [1, 2, 3, 4] as [number, number, number, number], opaqueId: (blockId: string, itemId: string) => `x${blockId}-${itemId}` };
const QUIZZES = ['flagi', 'okup', 'kopia', 'zaplata', 'pendrive'];
const SINGLE = QUIZZES.filter((id) => id !== 'flagi');
type Option = { text: string; correct: boolean; feedback: string };
const correct = (id: string) => (block(id).options as Option[]).flatMap((o, i) => (o.correct ? [i] : []));

describe('moduł 6 „Ransomware” - treść', () => {
  it('waliduje się w trybie prostym, tylko po polsku, kategoria MALWARE, bez ostrzeżeń', () => {
    expect(parsed.simpleMode).toBe(true);
    expect(parsed.locales).toEqual(['pl']);
    expect(parsed.category).toBe('MALWARE');
    expect(moduleWarnings(parsed)).toEqual([]);
  });

  it('kolejność bloków (D-315): film, 5 pytań, podsumowanie - quiz na końcu jak w module 5', () => {
    expect(parsed.blocks.map((b) => `${b.id}:${b.type}`)).toEqual(['film:VIDEO', ...QUIZZES.map((id) => `${id}:QUIZ`), 'podsumowanie:SUMMARY']);
  });

  it('nazwa „Ransomware”, numer sprawy 6, okładki i miniatura opublikowane', () => {
    expect(parsed.slug).toBe('faktura-na-piatek');
    expect(pl.title).toBe('Ransomware');
    expect(parsed.caseNumber).toBe(6);
    const image = (name: string) => new RegExp(`^assets/faktura-na-piatek/images/${name}\\.[0-9a-f]{8}\\.webp$`);
    expect(pl.cover?.start).toMatch(image('start'));
    expect(pl.cover?.end).toMatch(image('koniec'));
    expect(pl.cover?.startPortrait).toMatch(image('start-pion'));
    expect(pl.cover?.endPortrait).toMatch(image('koniec-pion'));
    expect(pl.thumbnail).toMatch(image('miniatura'));
  });

  it('wideo z potoku zasobów (opublikowany klucz), bez zewnętrznego adresu i bez narracji (film ma własnego lektora)', () => {
    const film = block('film');
    expect(film.src).toMatch(/^assets\/faktura-na-piatek\/video\/film\.[0-9a-f]{8}\.mp4$/);
    expect(film.url).toBeUndefined();
    expect(film.narration).toBeUndefined();
  });

  it('Paweł z IT (`pawel-it`, D-315) czyta każde pytanie i podsumowanie; wszystkie nagrania opublikowane i różne', () => {
    const narrations = [...QUIZZES, 'podsumowanie'].map((id) => block(id).narration as { voice: string; audioUrl: string });
    for (const narration of narrations) {
      expect(narration.voice).toBe('pawel-it');
      expect(narration.audioUrl).toMatch(/^audio\/faktura-na-piatek\/v1\//);
    }
    expect(new Set(narrations.map((n) => n.audioUrl)).size).toBe(narrations.length);
  });

  it('pytania: pierwsze wielokrotnego wyboru, pozostałe jednokrotnego (3 odpowiedzi); każde z podpowiedzią; wskazane poprawne', () => {
    expect(block('flagi').multiple).toBe(true);
    expect(correct('flagi')).toEqual([0, 1, 2, 3]);
    for (const id of SINGLE) {
      expect(block(id).multiple).toBeUndefined();
      expect(block(id).options).toHaveLength(3);
      expect(correct(id)).toHaveLength(1);
    }
    for (const id of QUIZZES) expect(typeof block(id).hint).toBe('string');
    expect(correct('okup')).toEqual([0]);
    expect(correct('kopia')).toEqual([0]);
    expect(correct('zaplata')).toEqual([1]);
    expect(correct('pendrive')).toEqual([0]);
  });

  it('każde pytanie ma ilustrację (opublikowany WebP z kadru filmu) z opisem', () => {
    for (const id of QUIZZES) {
      const illustration = block(id).illustration as { image: string; alt: string } | undefined;
      expect({ id, image: illustration?.image }).toEqual({ id, image: expect.stringMatching(/^assets\/faktura-na-piatek\/images\/quiz-[a-z]+\.[0-9a-f]{8}\.webp$/) });
      expect({ id, altLong: (illustration?.alt.trim().length ?? 0) > 20 }).toEqual({ id, altLong: true });
    }
  });

  it('podsumowanie: 5 zasad, w tym kopia w chmurze firmowej, aktualizacje i obce pendrive’y', () => {
    const text = block('podsumowanie').text as string;
    expect(text.split('\n').filter((line) => /^\d\. /.test(line))).toHaveLength(5);
    expect(text).toContain('OneDrive / Google Drive');
    expect(text).toContain('Aktualizuj od razu');
    expect(text).toContain("Obcych pendrive'ów nie podłączaj");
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
