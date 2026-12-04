import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { sha256 } from './photo-fill.js';
import { CHAT_SCREEN, SMS_SCREEN, chatDossierScreen, smsDossierScreen } from './props-lancuszek.js';
import type { ScreenRecipe } from './screen-fill.js';
import type { SceneSpec } from './types.js';

// SMS modułu 3 na telefonie z biurka modułu 1 (D-255): ekran z kompozytora, tło z grafiki - screen-fill.ts składa WebP.
const here = dirname(fileURLToPath(import.meta.url));
const contentRoot = join(here, '..');
type Rect = { x: number; y: number; w: number; h: number };
const inside = (inner: Rect, outer: Rect) =>
  inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.w <= outer.x + outer.w && inner.y + inner.h <= outer.y + outer.h;

describe('smsDossierScreen i screen-fill (D-255)', () => {
  it('klocek: cele presja/link/stop po min. 245 jednostek, każdy dymek i jego teksty w swoim celu', () => {
    const parts = smsDossierScreen({}).parts!;
    for (const id of ['presja', 'link', 'stop']) expect({ id, h: parts[id].h >= 245 }).toEqual({ id, h: true });
    const [b1, b2, b3] = SMS_SCREEN.bubbles;
    const slots: [Rect, string[], string][] = [
      [b1, ['slot-autor', 'slot-presja'], 'presja'],
      [b2, ['slot-link-opis', 'slot-link'], 'link'],
      [b3, ['slot-stop', 'slot-czas'], 'stop'],
    ];
    for (const [bubble, ids, target] of slots) {
      expect({ target, bubble: inside(bubble, parts[target]) }).toEqual({ target, bubble: true });
      for (const id of ids) expect({ id, inBubble: inside(parts[id], bubble) }).toEqual({ id, inBubble: true });
    }
  });

  it('cel nadawcy sięga ponad ekran o `headerReach` (górna ramka telefonu w scenie poziomej)', () => {
    expect(smsDossierScreen({ headerReach: 117 }).parts!.nadawca).toEqual({ x: 0, y: -117, w: SMS_SCREEN.w, h: SMS_SCREEN.header + 117 });
  });

  it('klocek rozmowy (D-256): cele profil/pytania/odpowiedz/plik po min. 245 jednostek, dymki i teksty w swoich celach', () => {
    const parts = chatDossierScreen({}).parts!;
    for (const id of ['profil', 'pytania', 'odpowiedz', 'plik']) expect({ id, h: parts[id].h >= 245 }).toEqual({ id, h: true });
    const { pill, ask, reply, file } = CHAT_SCREEN;
    const slots: [Rect, string[], string][] = [
      [pill, ['slot-baner'], 'profil'],
      [ask, ['slot-autor-1', 'slot-pytania', 'slot-czas-1'], 'pytania'],
      [reply, ['slot-odpowiedz', 'slot-czas-2'], 'odpowiedz'],
      [file, ['slot-autor-2', 'slot-plik-nazwa', 'slot-plik-opis', 'slot-czas-3'], 'plik'],
    ];
    for (const [bubble, ids, target] of slots) {
      expect({ target, bubble: inside(bubble, parts[target]) }).toEqual({ target, bubble: true });
      for (const id of ids) expect({ id, inBubble: inside(parts[id], bubble) }).toEqual({ id, inBubble: true });
    }
    expect(chatDossierScreen({ headerReach: 117 }).parts!.profil).toEqual({ x: 0, y: -117, w: CHAT_SCREEN.w, h: CHAT_SCREEN.cuts[0] + 117 });
  });

  // Pozycje napisów są przeliczone ręcznie ze slotów klocka (x = ekran.x + slot.x × skala) - zmiana slotu bez poprawki sceny przesunęłaby tekst.
  const screens = { sms: [smsDossierScreen, 9], komunikator: [chatDossierScreen, 13] } as const;
  it.each(['sms', 'sms-pion', 'komunikator', 'komunikator-pion'])('%s: każdy napis `tekst-*` leży w swoim slocie ekranu', (name) => {
    const scene = JSON.parse(readFileSync(join(here, 'examples', 'lancuszek', `${name}.json`), 'utf8')) as SceneSpec;
    const screen = scene.items.find((item) => item.id === 'ekran')!;
    const s = screen.scale ?? 1;
    const [prop, count] = screens[name.replace('-pion', '') as keyof typeof screens];
    const parts = prop(screen.params ?? {}).parts!;
    const texts = scene.items.filter((item) => item.id.startsWith('tekst-'));
    expect(texts).toHaveLength(count);
    for (const item of texts) {
      const slot = parts[`slot-${item.id.slice('tekst-'.length)}`];
      expect(slot, item.id).toBeDefined();
      expect(item.scale, item.id).toBe(s);
      expect(item.x, item.id).toBeCloseTo(screen.x + slot.x * s, 0);
      expect(item.y, item.id).toBeCloseTo(screen.y + slot.y * s, 0);
      expect(item.params, item.id).toMatchObject({ w: slot.w, h: slot.h });
    }
  });

  // Wykrywanie nieaktualnego WebP (jak photo-fill, D-208): przepis zapisuje skróty SVG, tła i wyniku z ostatniego uruchomienia.
  it.each(['sms', 'sms-pion', 'komunikator', 'komunikator-pion'])('%s: scena ma rozmiar tła (wycinka), przepis aktualny, gotowy WebP', (name) => {
    const recipe = JSON.parse(readFileSync(join(here, 'screen-fill', 'lancuszek', `${name}.json`), 'utf8')) as ScreenRecipe;
    const hint = `uruchom: npx tsx scenes/screen-fill.ts scenes/screen-fill/lancuszek/${name}.json (z scripts/content), potem --assets`;
    expect(recipe.scene).toBe(`scenes/examples/lancuszek/${name}.json`);
    const scene = JSON.parse(readFileSync(join(contentRoot, recipe.scene), 'utf8')) as SceneSpec;
    expect(scene.background).toEqual({ flat: true, wall: 'none' });
    // Scena trafia do odtwarzacza jako WebP - layout-check m9 jej nie zmierzy, więc minimum tekstu pilnuje kompozytor (tryb prosty: 16 px).
    expect(scene.minTextPx).toBe(16);
    expect(recipe.crop, 'wycinek tła = rozmiar sceny').toMatchObject({ w: scene.width, h: scene.height });
    expect(existsSync(join(contentRoot, recipe.out)), `${name}.webp - ${hint}`).toBe(true);
    expect(recipe.sha256, hint).toBeDefined();
    expect(sha256(recipe.svg), `SVG zmienione - ${hint}`).toBe(recipe.sha256!.svg);
    expect(sha256(recipe.background), `tło zmienione - ${hint}`).toBe(recipe.sha256!.background);
    expect(sha256(recipe.out), `WebP nie z tego przepisu - ${hint}`).toBe(recipe.sha256!.out);
  });
});
