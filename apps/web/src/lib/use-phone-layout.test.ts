import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PHONE_LAYOUT_QUERIES } from './use-phone-layout';

// Próg telefonu w JS (usePhoneLayout, D-117) musi być tym samym co tryby telefonowe odtwarzacza w globals.css (bloki @media z
// `.player-outer`/`.player-frame`) - inaczej okienka easter egga przełączałyby się na „po jednym” przy innym ekranie niż odtwarzacz na
// układ telefonu.
// Układ komputera odtwarzacza (D-273) też zaczyna się od `.player-outer`, ale to nie tryb telefonu - jego warunek to wariant `stage`
// z tailwind.config.ts (wtyczka), powtórzony wprost w globals.css.
const STAGE_QUERY = '(min-width: 1024px) and (min-height: 600px)';

describe('PHONE_LAYOUT_QUERIES', () => {
  it('te same zapytania co tryby telefonowe odtwarzacza (@media z .player-outer/.player-frame) w globals.css', () => {
    const css = readFileSync(join(__dirname, '..', 'app', 'globals.css'), 'utf8');
    const playerFrameQueries = [...css.matchAll(/@media ([^{]+)\{\s*\.player-outer/g)]
      .map((match) => match[1].trim())
      .filter((query) => query !== STAGE_QUERY);
    expect([...playerFrameQueries].sort()).toEqual([...PHONE_LAYOUT_QUERIES].sort());
  });
});

describe('wariant `stage` (D-273)', () => {
  it('warunek wtyczki w tailwind.config.ts i oba @media układu komputera w globals.css są identyczne', () => {
    const config = readFileSync(join(__dirname, '..', '..', 'tailwind.config.ts'), 'utf8');
    expect(config).toContain(`addVariant('stage', '@media ${STAGE_QUERY} { :root & }')`);
    const css = readFileSync(join(__dirname, '..', 'app', 'globals.css'), 'utf8');
    // Ramka (blok z .player-outer) i puls kółka „Dalej” (blok z .pbar-pulse).
    expect(css).toMatch(new RegExp(`@media ${STAGE_QUERY.replace(/[()]/g, '\\$&')} \\{\\s*\\.player-outer`));
    expect(css).toMatch(new RegExp(`@media ${STAGE_QUERY.replace(/[()]/g, '\\$&')} \\{\\s*\\.pbar-pulse`));
  });
});
