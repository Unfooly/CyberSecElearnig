/**
 * Ekran telefonu na grafice biurka (D-255): SVG sceny z kompozytora (przezroczyste wszędzie poza ekranem telefonu - tło `wall: 'none'`)
 * nałożone na gotową grafikę tła (np. biurko z telefonem z modułu 1, `wyludzone-haslo/assets/images/telefon.webp`), opcjonalnie na
 * jej wycinek `crop` (wariant pionowy: większy telefon na ekranie 390 px). Wynik - WebP obok SVG. SVG zostaje źródłem prawdy dla układu,
 * tekstu (krzywe, `minTextPx`, pseudo-lokalizacja) i hotspotów (procenty sceny = procenty WebP, bo scena ma rozmiar tła/wycinka).
 *
 * Przepis: `scenes/screen-fill/<cel>/<scena>.json` (ścieżki względem scripts/content) - SVG, tło, wycinek, wynik i skróty SHA-256 wejść
 * i wyniku, które ten skrypt dopisuje (screen-fill.test.ts wykrywa nieaktualny WebP: zmiana SVG, tła albo pliku wynikowego bez
 * ponownego uruchomienia). Uruchom z katalogu scripts/content, po buildzie SVG (`tsx scenes/cli.ts build`):
 *   npx tsx scenes/screen-fill.ts scenes/screen-fill/<cel>/<scena>.json
 * Potem publikacja `--assets`. Przy wersji językowej (EN) przepis i WebP per język - dziś tylko `pl`. Tekst sceny nie ma już kontroli m9
 * w layout-check (ten czyta tylko SVG), więc scena ma `minTextPx` (test w screen-fill.test.ts).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CONTENT_ROOT, sha256 } from './photo-fill.js';

/** Przepis sceny na grafice tła (scenes/screen-fill/<cel>/<scena>.json). */
export interface ScreenRecipe {
  /** Scena kompozytora (źródło SVG) - tylko do opisu i testu rozmiaru. */
  scene: string;
  svg: string;
  background: string;
  /** Wycinek tła w px grafiki; bez niego całe tło. Rozmiar wycinka (albo tła) = rozmiar sceny. */
  crop?: { x: number; y: number; w: number; h: number };
  out: string;
  /** Skróty SHA-256 (hex) z ostatniego uruchomienia: svg, tło i wynik. */
  sha256?: { svg: string; background: string; out: string };
}

type SharpChain = {
  extract: (o: { left: number; top: number; width: number; height: number }) => SharpChain;
  resize: (w: number, h: number) => SharpChain;
  composite: (layers: object[]) => SharpChain;
  png: () => SharpChain;
  webp: (o: object) => SharpChain;
  toBuffer: () => Promise<Buffer>;
  toFile: (f: string) => Promise<{ width: number; height: number; size: number }>;
  metadata: () => Promise<{ width?: number; height?: number }>;
};

async function main() {
  const recipeFile = process.argv[2];
  if (!recipeFile) {
    console.error('Użycie (z katalogu scripts/content): npx tsx scenes/screen-fill.ts scenes/screen-fill/<cel>/<scena>.json');
    process.exit(2);
  }
  const recipe = JSON.parse(readFileSync(recipeFile, 'utf8')) as ScreenRecipe;
  const at = (file: string) => join(CONTENT_ROOT, file);
  const spec = JSON.parse(readFileSync(at(recipe.scene), 'utf8')) as { width?: number; height?: number };
  const sharp = createRequire(join(CONTENT_ROOT, '..', '..', 'package.json'))('sharp') as (input: Buffer | string, o?: object) => SharpChain;

  const meta = await sharp(at(recipe.background)).metadata();
  if (!meta.width || !meta.height) throw new Error(`screen-fill: nie da się odczytać rozmiaru tła ${recipe.background}`);
  const crop = recipe.crop ?? { x: 0, y: 0, w: meta.width, h: meta.height };
  const whole = [crop.x, crop.y, crop.w, crop.h].every(Number.isInteger);
  if (!whole || crop.x < 0 || crop.y < 0 || crop.w <= 0 || crop.h <= 0 || crop.x + crop.w > meta.width || crop.y + crop.h > meta.height) {
    throw new Error(`screen-fill: wycinek ${JSON.stringify(crop)} poza tłem ${meta.width}×${meta.height} albo niecałkowity`);
  }
  if (spec.width !== crop.w || spec.height !== crop.h) {
    throw new Error(`screen-fill: scena ${spec.width}×${spec.height}, a tło (wycinek) ${crop.w}×${crop.h} - hotspoty nie trafią w WebP`);
  }
  const base = await sharp(at(recipe.background)).extract({ left: crop.x, top: crop.y, width: crop.w, height: crop.h }).png().toBuffer();
  const overlay = await sharp(readFileSync(at(recipe.svg)), { density: 72 }).resize(crop.w, crop.h).png().toBuffer();
  const info = await sharp(base).composite([{ input: overlay, left: 0, top: 0 }]).webp({ quality: 86 }).toFile(at(recipe.out));
  recipe.sha256 = { svg: sha256(recipe.svg), background: sha256(recipe.background), out: sha256(recipe.out) };
  writeFileSync(recipeFile, JSON.stringify(recipe, null, 2) + '\n');
  console.log(`OK: ${recipe.out} (${info.width}×${info.height}, ${Math.round(info.size / 1024)} kB); przepis zaktualizowany`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
