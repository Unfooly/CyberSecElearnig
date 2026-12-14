// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
// @ts-expect-error - generator to skrypt .mjs bez typów
import { OUTPUT_PATH, render, slugOf } from '../../../scripts/build-uicons.mjs';
import { Check, ShieldSolid, Volume2 } from './index';

describe('ikony UIcons (D-327)', () => {
  it('uicons.generated.tsx jest aktualny względem uicons-map.json (inaczej: node scripts/build-uicons.mjs w apps/web)', () => {
    const current = readFileSync(OUTPUT_PATH, 'utf8').replace(/\r\n/g, '\n');
    expect(current === render()).toBe(true);
  });

  it('slug klasy jak w dawnych ikonach: Volume2 -> volume-2, FileCheck2 -> file-check-2', () => {
    expect(slugOf('Volume2')).toBe('volume-2');
    expect(slugOf('FileCheck2')).toBe('file-check-2');
    expect(slugOf('ChevronsUpDown')).toBe('chevrons-up-down');
    expect(slugOf('X')).toBe('x');
  });

  it('ikona: rozmiar, kolor z currentColor, dekoracyjna domyślnie, klasa ze slugiem i własnymi klasami', () => {
    const html = renderToStaticMarkup(<Volume2 size={18} className="text-brand" strokeWidth={3} />);
    expect(html).toContain('width="18"');
    expect(html).toContain('fill="currentColor"');
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('class="uicon uicon-volume-2 text-brand"');
    expect(html).not.toContain('stroke-width');
  });

  it('ikona z aria-label nie jest ukrywana przed czytnikiem ekranu', () => {
    const html = renderToStaticMarkup(<Check aria-label="Zaliczone" role="img" />);
    expect(html).toContain('aria-label="Zaliczone"');
    expect(html).not.toContain('aria-hidden');
  });

  it('wariant wypełniony (Solid Rounded) ma własny kształt', () => {
    expect(renderToStaticMarkup(<ShieldSolid />)).toContain('uicon-shield-solid');
  });
});
