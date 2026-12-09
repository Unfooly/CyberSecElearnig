import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Strażnik po review D-271: zamiana `bg-accent ` → `bg-accent-solid ` zgubiła spację i skleiła klasy (`bg-accent-solidpx-3`) - element tracił
// tło, a biały tekst lądował na tle bloku. Tailwind nie zgłasza nieznanej klasy, testy klas jej nie widzą - pilnujemy tu kolorów `-fill`.
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

describe('klasy kolorów -fill w odtwarzaczu', () => {
  it('żadna klasa `*-fill` ani `*-console` nie jest sklejona z następną (dozwolone tylko `-fill-hover`)', () => {
    const glued = sources(__dirname).flatMap((file) =>
      [...readFileSync(file, 'utf8').matchAll(/\b(?:bg|text|border|ring)-(?:console|(?:accent|success|danger)-fill(?!-hover))[a-z0-9][^\s"'`]*/g)].map(
        (match) => `${file}: ${match[0]}`,
      ),
    );
    expect(glued).toEqual([]);
  });
});
