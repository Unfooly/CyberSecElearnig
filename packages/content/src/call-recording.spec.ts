import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { ContentValidationError, recordingTimeline, segmentAt } from './index';
import { fullModule, fullModuleV6 } from './fixtures';
import { parseModule } from './node';

// Bloki modułu 2 (D-115): CALL_RECORDING (odsłuch z czerwonymi flagami) i ANNOTATED_REPLAY (omówienie ze znacznikami).

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyModule = Record<string, any>;

const errorsOf = (module: unknown): string => {
  try {
    parseModule(module);
  } catch (e) {
    return (e as ContentValidationError).issues.join('\n');
  }
  return '';
};

const mutate = (change: (m: AnyModule) => void): AnyModule => {
  const m = fullModuleV6() as AnyModule;
  change(m);
  return m;
};
const recording = (m: AnyModule) => m.blocks.find((b: AnyModule) => b.type === 'CALL_RECORDING');
const replay = (m: AnyModule) => m.blocks.find((b: AnyModule) => b.type === 'ANNOTATED_REPLAY');

describe('recordingTimeline', () => {
  it('początek segmentu = suma (durationMs + gapAfterMs) poprzednich; koniec bez ciszy', () => {
    const timeline = recordingTimeline(recording(fullModuleV6()).segments)!;
    expect(timeline.segments.map((s) => [s.id, s.startMs, s.endMs])).toEqual([
      ['s1', 0, 1200],
      ['s2', 1600, 2800],
      ['s3', 2800, 4000],
    ]);
    expect(timeline.totalMs).toBe(4000);
  });

  it('segment bez nagrania (przed potokiem TTS) = brak osi czasu (tylko tryb transkrypcji)', () => {
    expect(recordingTimeline([{ id: 'a', narration: { durationMs: 10 } }, { id: 'b', narration: {} }])).toBeNull();
  });

  it('segmentAt: segment grający w danej chwili (w ciszy po segmencie - ten segment), poza nagraniem null', () => {
    const timeline = recordingTimeline(recording(fullModuleV6()).segments)!;
    expect(segmentAt(timeline, 0)?.id).toBe('s1');
    expect(segmentAt(timeline, 1400)?.id).toBe('s1');
    expect(segmentAt(timeline, 1600)?.id).toBe('s2');
    expect(segmentAt(timeline, 4000)?.id).toBe('s3');
    expect(segmentAt(timeline, 4001)).toBeNull();
    expect(segmentAt(timeline, -1)).toBeNull();
  });
});

describe('CALL_RECORDING: walidacja', () => {
  it('fixtura v6 przechodzi', () => {
    expect(errorsOf(fullModuleV6())).toBe('');
  });

  it('blok wymaga schemaVersion 6', () => {
    const m = fullModule() as AnyModule;
    m.blocks.splice(m.blocks.length - 1, 0, recording(fullModuleV6()));
    for (const segment of m.blocks[m.blocks.length - 2].segments) delete segment.narration.voice;
    expect(errorsOf(m)).toContain('blok CALL_RECORDING wymaga schemaVersion 6');
  });

  it('flaga na nieznanym segmencie, dwie flagi na jednym segmencie, powtórzone id segmentu', () => {
    expect(errorsOf(mutate((m) => recording(m).flags.push({ segmentId: 'nie-ma', category: 'fear' })))).toContain('flags: nieznany identyfikator "nie-ma"');
    expect(errorsOf(mutate((m) => recording(m).flags.push({ segmentId: 's1', category: 'urgency' })))).toContain('segment "s1" ma więcej niż jedną flagę');
    expect(errorsOf(mutate((m) => (recording(m).segments[1].id = 's1')))).toContain('segments: powtórzony identyfikator "s1"');
  });

  it('dowód tylko na segmencie z flagą i z rodzajem notatki; kategoria flagi z zamkniętej listy', () => {
    expect(errorsOf(mutate((m) => (recording(m).evidence[0].segmentId = 's2')))).toContain('"s2" nie jest segmentem z flagą');
    expect(errorsOf(mutate((m) => delete recording(m).evidence[0].note.kind))).toContain('dowód wymaga rodzaju notatki');
    expect(errorsOf(mutate((m) => (recording(m).flags[0].category = 'greed')))).toContain('flags.0.category');
  });

  it('kwestia nagrania wymaga roli głosu; cyfry w tekście czytanym przez lektora to błąd (D-109) także w segmentach', () => {
    expect(errorsOf(mutate((m) => delete recording(m).segments[0].narration.voice))).toContain('kwestia nagrania wymaga roli głosu');
    expect(errorsOf(mutate((m) => (recording(m).segments[1].narration.text = 'Wpisz 47.')))).toContain('segments[1].narration: cyfry');
  });
});

describe('moduły podglądu (packages/content/dev-modules - tylko harness i layout-check, poza importem)', () => {
  const root = join(__dirname, '..', 'dev-modules');
  const slugs = readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);

  it('każdy ma slug dev-* równy nazwie katalogu i przechodzi pełną walidację modułu', () => {
    expect(slugs.length).toBeGreaterThan(0);
    for (const slug of slugs) {
      const module = JSON.parse(readFileSync(join(root, slug, 'module.json'), 'utf8'));
      expect(slug).toMatch(/^dev-/);
      expect(module.slug).toBe(slug);
      expect(errorsOf(module)).toBe('');
    }
  });
});

describe('ANNOTATED_REPLAY: walidacja', () => {
  it('źródło musi być blokiem CALL_RECORDING tego modułu, kotwica - jego segmentem', () => {
    expect(errorsOf(mutate((m) => (replay(m).source.fromBlock = 'otwarcie')))).toContain('source.fromBlock "otwarcie" nie jest blokiem CALL_RECORDING');
    expect(errorsOf(mutate((m) => (replay(m).markers[0].anchor.segmentId = 's9')))).toContain('segmentId "s9" nie istnieje w bloku "nagranie"');
  });

  it('omówienie stoi PO nagraniu (znaczniki zdradzają flagi); jeden znacznik na segment', () => {
    const before = fullModuleV6() as AnyModule;
    const replayIndex = before.blocks.findIndex((b: AnyModule) => b.type === 'ANNOTATED_REPLAY');
    const [moved] = before.blocks.splice(replayIndex, 1);
    before.blocks.splice(0, 0, moved);
    expect(errorsOf(before)).toContain('omówienie musi stać PO bloku nagrania "nagranie"');
    expect(errorsOf(mutate((m) => (replay(m).markers[1].anchor.segmentId = 's1')))).toContain('więcej niż jeden znacznik przy segmencie "s1"');
  });

  it('znaczniki numerowane kolejno od 1; kotwica zgodna ze źródłem; waga 0', () => {
    expect(errorsOf(mutate((m) => (replay(m).markers[1].n = 3)))).toContain('markers[1].n: znaczniki numerowane kolejno od 1');
    expect(errorsOf(mutate((m) => Object.assign(replay(m).markers[0].anchor, { x: 10, y: 10 })))).toContain('wyłącznie segmentId');
    expect(
      errorsOf(
        mutate((m) => {
          replay(m).source = { kind: 'image', image: 'scenes/omowienie.svg', alt: 'Omówienie' };
        }),
      ),
    ).toContain('kotwicą jest punkt { x, y }');
    expect(errorsOf(mutate((m) => (replay(m).weight = 1)))).toContain('ANNOTATED_REPLAY jest nieoceniany');
  });

  it('źródło-grafika z kotwicami { x, y } przechodzi', () => {
    const m = mutate((module) => {
      replay(module).source = { kind: 'image', image: 'scenes/omowienie.svg', imagePortrait: 'scenes/omowienie-pion.svg', alt: 'Omówienie' };
      replay(module).markers.forEach((marker: AnyModule, i: number) => (marker.anchor = { x: 20 + i * 30, y: 40 }));
    });
    expect(errorsOf(m)).toBe('');
  });
});

describe('tła odsłuchu i omówienia na transkrypcji (B-138)', () => {
  it('tło z wariantem pionowym przechodzi (bez alt - dekoracja); wariant pionowy bez tła to błąd', () => {
    const withBoth = mutate((m) => {
      Object.assign(recording(m), { background: 'scenes/nagranie-tlo.svg', backgroundPortrait: 'scenes/nagranie-tlo-pion.svg' });
      Object.assign(replay(m).source, { background: 'scenes/omowienie-tlo.svg', backgroundPortrait: 'scenes/omowienie-tlo-pion.svg' });
    });
    expect(errorsOf(withBoth)).toBe('');
    expect(errorsOf(mutate((m) => (recording(m).backgroundPortrait = 'scenes/nagranie-tlo-pion.svg')))).toContain('backgroundPortrait: wariant pionowy wymaga background');
    expect(errorsOf(mutate((m) => (replay(m).source.backgroundPortrait = 'scenes/omowienie-tlo-pion.svg')))).toContain(
      'source.backgroundPortrait: wariant pionowy wymaga background',
    );
  });

  // Że pola trafiają do klienta (klasyfikacja `client`), pilnuje test wycieku w classification.spec.ts (fixtura je wypełnia).
  it('D-252: tło przesłuchania, OSINT i rozmowy na żywo - z wariantem pionowym przechodzi; sam wariant pionowy to błąd', () => {
    const types = ['INTERROGATION', 'OSINT_SPOT', 'LIVE_CALL'];
    const of = (m: AnyModule, type: string) => m.blocks.find((b: AnyModule) => b.type === type);
    const withBoth = mutate((m) => {
      for (const type of types) Object.assign(of(m, type), { background: `scenes/${type}-tlo.svg`, backgroundPortrait: `scenes/${type}-tlo-pion.svg` });
    });
    expect(errorsOf(withBoth)).toBe('');
    for (const type of types) {
      expect(errorsOf(mutate((m) => (of(m, type).backgroundPortrait = 'scenes/tlo-pion.svg')))).toContain('backgroundPortrait: wariant pionowy wymaga background');
    }
  });

  it('tło tylko przy omówieniu na transkrypcji (grafika ma własny obraz)', () => {
    const m = mutate((module) => {
      replay(module).source = { kind: 'image', image: 'scenes/omowienie.svg', alt: 'Omówienie', background: 'scenes/omowienie-tlo.svg' };
      replay(module).markers.forEach((marker: AnyModule, i: number) => (marker.anchor = { x: 20 + i * 30, y: 40 }));
    });
    expect(errorsOf(m)).not.toBe('');
  });
});
