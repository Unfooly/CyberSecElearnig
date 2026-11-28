import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { localizeContent, missingTranslations, toClientBlock } from './index';
import { moduleWarnings, parseModule } from './node';

// Moduł 5 „Bezpieczeństwo sieci” (slug `najlatwiejsze-drzwi` bez zmian - klucz importu) - treść zgodna ze scenariuszem zatwierdzonym przez
// właściciela 2026-11-16 (docs/modules/modul-5-najlatwiejsze-drzwi.md), uwagami z 2026-11-17 (D-167) i nowym filmem z 2026-11-28 (D-213):
// ekran startu modułu (opis = podtytuł, okładki z grafik startu) → od razu wideo → 4 pytania wielokrotnego wyboru (D-158) → podsumowanie z
// samymi zasadami (cztery zasady z końca filmu). Lektor `lektor-siec` czyta każde pytanie i podsumowanie po polsku i po angielsku; wideo z
// potoku zasobów (D-159) bez narracji; klucz nie idzie do klienta. Pierwszy moduł dwujęzyczny: `locales: ['pl', 'en']` od D-214 (układ
// tekstów EN sprawdzony layout-checkiem z `?locale=en`, B-146 pkt 2).
const MODULE_5 = join(__dirname, '..', 'modules', 'najlatwiejsze-drzwi', 'module.json');
const raw = JSON.parse(readFileSync(MODULE_5, 'utf8'));
const parsed = parseModule(raw);
const pl = localizeContent(parsed, 'pl');
const en = localizeContent(parsed, 'en');
const blockOf = (module: typeof pl, id: string) => module.blocks.find((b) => b.id === id)! as unknown as Record<string, unknown>;
const block = (id: string) => blockOf(pl, id);
const context = { shuffleSeed: () => [1, 2, 3, 4] as [number, number, number, number], opaqueId: (blockId: string, itemId: string) => `x${blockId}-${itemId}` };
const QUIZZES = ['ktos-za-toba', 'cos-podpiete', 'gosc-prosi', 'strefy'];
type Option = { text: string; correct: boolean; feedback: string };

describe('moduł 5 „Bezpieczeństwo sieci” - treść', () => {
  it('waliduje się w trybie prostym, po polsku i po angielsku (locales, D-214), kategoria IT_HYGIENE, bez ostrzeżeń', () => {
    expect(parsed.simpleMode).toBe(true);
    expect(parsed.locales).toEqual(['pl', 'en']);
    expect(parsed.category).toBe('IT_HYGIENE');
    expect(moduleWarnings(parsed)).toEqual([]);
  });

  it('kolejność bloków (D-167): od razu wideo, 4 pytania, podsumowanie - bez sceny startowej (ekran startu modułu ją zastępuje)', () => {
    expect(parsed.blocks.map((b) => `${b.id}:${b.type}`)).toEqual(['film:VIDEO', ...QUIZZES.map((id) => `${id}:QUIZ`), 'podsumowanie:SUMMARY']);
  });

  it('ekran startu i końca (D-167, D-173): nazwa „Bezpieczeństwo sieci”, opis dawnej sceny startowej w podtytule, okładki startu i końca', () => {
    expect(parsed.slug).toBe('najlatwiejsze-drzwi');
    expect(pl.title).toBe('Bezpieczeństwo sieci');
    expect(en.title).toBe('Network security');
    expect(pl.subtitle).toMatch(/^Przestępca nie musi łamać zabezpieczeń/);
    expect(parsed.caseNumber).toBe(5);
    // Start: grafiki z ElevenLabs (D-161); koniec: własna scena z Dreaminy (D-173). WebP, poziomo i pionowo; miniatura w katalogu.
    const image = (name: string) => new RegExp(`^assets/najlatwiejsze-drzwi/images/${name}\\.[0-9a-f]{8}\\.webp$`);
    expect(pl.cover?.start).toMatch(image('start'));
    expect(pl.cover?.end).toMatch(image('koniec'));
    expect(pl.cover?.startPortrait).toMatch(image('start-pion'));
    expect(pl.cover?.endPortrait).toMatch(image('koniec-pion'));
    expect(pl.thumbnail).toMatch(/^assets\/najlatwiejsze-drzwi\/images\/miniatura\.[0-9a-f]{8}\.webp$/);
  });

  it('wideo: osobny plik PL i EN z potoku zasobów (opublikowane klucze), bez zewnętrznego adresu i bez narracji', () => {
    const film = block('film');
    // Lektor i napisy wpalone w obraz - osobny plik na język (D-159).
    expect(film.src).toMatch(/^assets\/najlatwiejsze-drzwi\/video\/film\.[0-9a-f]{8}\.mp4$/);
    expect(blockOf(en, 'film').src).toMatch(/^assets\/najlatwiejsze-drzwi\/video\/film-en\.[0-9a-f]{8}\.mp4$/);
    expect(film.url).toBeUndefined();
    expect(film.narration).toBeUndefined();
  });

  it('lektor `lektor-siec` czyta każde pytanie (tekstem pytania) i podsumowanie w obu językach; wszystkie nagrania opublikowane i różne', () => {
    for (const module of [pl, en]) {
      const narrations = [...QUIZZES, 'podsumowanie'].map((id) => blockOf(module, id).narration as Record<string, unknown>);
      for (const narration of narrations) {
        expect(narration.voice).toBe('lektor-siec');
        expect(narration.audioUrl).toMatch(/^audio\/najlatwiejsze-drzwi\/v1\//);
      }
      for (const id of QUIZZES) expect((blockOf(module, id).narration as { text: string }).text).toBe(blockOf(module, id).prompt);
    }
    for (const id of [...QUIZZES, 'podsumowanie']) {
      expect((blockOf(en, id).narration as { audioUrl: string }).audioUrl).not.toBe((block(id).narration as { audioUrl: string }).audioUrl);
    }
  });

  it('pytania: wielokrotny wybór, 4 odpowiedzi, co najmniej jedna poprawna i jedna błędna, podpowiedź; wskazane poprawne', () => {
    const correct = (id: string) => (block(id).options as Option[]).flatMap((o, i) => (o.correct ? [i] : []));
    for (const id of QUIZZES) {
      expect(block(id).multiple).toBe(true);
      expect(block(id).options).toHaveLength(4);
      expect(typeof block(id).hint).toBe('string');
    }
    expect(correct('ktos-za-toba')).toEqual([0, 2]);
    expect(correct('cos-podpiete')).toEqual([0, 1, 3]);
    expect(correct('gosc-prosi')).toEqual([1, 3]);
    expect(correct('strefy')).toEqual([0, 1]);
  });

  it('treść zgodna z filmem (D-213): bez VPN i kawiarni, pendrive z kuchni, haker nie wszedł za Anną (PL i EN)', () => {
    // Same teksty (bez ścieżek plików - skróty hex mogłyby zawierać np. „cafe”).
    const texts = (module: typeof pl) => JSON.stringify(module, (key, value) => (['audioUrl', 'image', 'src', 'thumbnail', 'cover'].includes(key) ? undefined : value));
    for (const module of [pl, en]) expect(texts(module)).not.toMatch(/\bVPN\b|kawiar|\bcaf[eé]\b/i);
    expect(JSON.stringify(block('cos-podpiete'))).toContain('kuchni');
    expect(JSON.stringify(blockOf(en, 'cos-podpiete'))).toContain('kitchen');
    expect(JSON.stringify(block('ktos-za-toba'))).not.toMatch(/wszedł za Anną/);
  });

  it('każde pytanie ma ilustrację (opublikowany WebP) z opisem - standard quizu (decyzja właściciela 2026-11-22, jak moduły 3 i 4)', () => {
    for (const id of QUIZZES) {
      const illustration = block(id).illustration as { image: string; alt: string } | undefined;
      expect({ id, image: illustration?.image }).toEqual({ id, image: expect.stringMatching(/^assets\/najlatwiejsze-drzwi\/images\/quiz-[a-z]+\.[0-9a-f]{8}\.webp$/) });
      expect({ id, altLong: (illustration?.alt.trim().length ?? 0) > 20 }).toEqual({ id, altLong: true });
    }
  });

  it('podsumowanie: same zasady - cztery zasady z końca filmu dosłownie (PL i EN), bez pieczęci i raportu w teczce', () => {
    const summary = block('podsumowanie');
    expect(summary.closing).toBeUndefined();
    for (const rule of [
      'Klucze i karta zawsze przy tobie – nikogo nie wpuszczasz za sobą.',
      'Obcego pytasz, dokąd idzie.',
      "Znalezionego pendrive'a ani nieznanego urządzenia nie podłączasz – oddajesz je IT.",
      'Gościom dajesz tylko Wi-Fi dla gości.',
    ]) {
      expect(summary.text).toContain(rule);
    }
    expect(blockOf(en, 'podsumowanie').text).toContain('Give guests guest Wi-Fi only.');
  });

  it('tłumaczenie EN kompletne: każde pole wielojęzyczne ma `en` (wymóg `locales: ["pl", "en"]`)', () => {
    expect(missingTranslations(raw, 'en')).toEqual([]);
  });

  it('polecenia i odpowiedzi bez form rodzajowych gracza (-łeś/-łaś); bez prawdziwych domen', () => {
    const texts = QUIZZES.flatMap((id) => [block(id).prompt as string, ...(block(id).options as Option[]).map((o) => o.text)]);
    for (const text of texts) expect(text).not.toMatch(/\p{L}+(łeś|łaś)\b/u);
    const domains = [...JSON.stringify(raw).matchAll(/\b([a-z0-9-]+(?:\.[a-z0-9-]+)*\.(pl|com|net|org|eu|io|app|info))\b/gi)].map((m) => m[1]);
    expect(domains).toEqual([]);
  });

  it('klient nie dostaje klucza odpowiedzi, zdań po wyborze ani podpowiedzi', () => {
    for (const module of [pl, en]) {
      for (const id of QUIZZES) {
        const client = JSON.stringify(toClientBlock(blockOf(module, id) as never, context));
        expect(client).not.toMatch(/"correct"|"feedback"|"hint"/);
        expect(client).toContain('"multiple":true');
      }
    }
  });
});
