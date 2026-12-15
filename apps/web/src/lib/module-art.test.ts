import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { MODULE_ART, moduleArt } from './module-art';

const WEB = path.resolve(__dirname, '../..');

describe('moduleArt (D-348)', () => {
  it('rozpoznaje moduł po ścieżce miniatury z API; nieznana, pusta i pułapka z prototypu - null', () => {
    expect(moduleArt('assets/glos-z-helpdesku/images/miniatura.52329b24.webp')).toBe(MODULE_ART['glos-z-helpdesku']);
    expect(moduleArt('assets/inny-modul/images/miniatura.1a2b3c4d.webp')).toBeNull();
    expect(moduleArt('assets/constructor/images/miniatura.1a2b3c4d.webp')).toBeNull();
    expect(moduleArt(null)).toBeNull();
    expect(moduleArt(undefined)).toBeNull();
  });

  it('każdy wpis to istniejący moduł, a jego pliki są w public/', () => {
    const modules = readdirSync(path.join(WEB, '../../packages/content/modules'));
    for (const [slug, art] of Object.entries(MODULE_ART)) {
      expect(modules).toContain(slug);
      for (const file of [art.image, art.banner].filter((value): value is string => Boolean(value))) {
        expect(existsSync(path.join(WEB, 'public', file)), file).toBe(true);
      }
    }
  });

  it('opisy krótkie (dwie linie kafelka)', () => {
    for (const art of Object.values(MODULE_ART)) expect(art.summary.length).toBeLessThanOrEqual(85);
  });
});
