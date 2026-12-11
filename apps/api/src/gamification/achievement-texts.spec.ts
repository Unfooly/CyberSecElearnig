import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ContentLocale } from '@cyberszkolo/content';
import { ACHIEVEMENT_TEXTS, SECRET_ICON_FILES, localizedIcon } from './achievement-texts';
import { SECRET_LOCKED_ICON } from './gamification.constants';

const achievements = join(__dirname, '..', '..', '..', 'web', 'public', 'achievements');
const LOCALES: ContentLocale[] = ['pl', 'en'];

// Nazwy grafik z katalogu osiągnięć (źródło na wdrożeniu: migracje 20260928200000_achievements, 20260929200100_module2_achievements,
// 20261122200000_progress_achievements; `-zablokowane` nie mają plików -
// zablokowana jawna to ta sama grafika w szarości, D-174).
const CATALOG_ICONS = [
  'osiagniecie-pierwsza-sprawa',
  'osiagniecie-perfekcyjne-sledztwo',
  'osiagniecie-ciekawski-detektyw',
  'osiagniecie-cisza-na-linii',
  'osiagniecie-czysty-odsluch',
  'osiagniecie-pelny-zapis',
  'osiagniecie-off-the-record',
  'osiagniecie-najpierw-pytam-it',
  'osiagniecie-trzy-sprawy',
  'osiagniecie-komplet',
  SECRET_LOCKED_ICON,
];

describe('localizedIcon: tajne trofea pod nazwą z hashem treści (B-155; D-261: SVG)', () => {
  it.each(Object.entries(SECRET_ICON_FILES))('%s: API podaje nazwę z hashem, plik istnieje, hash zgadza się z treścią', (icon, files) => {
    for (const locale of LOCALES) {
      const name = files[locale];
      expect(localizedIcon(icon, locale)).toBe(`${locale}/${name}`);
      // SVG to tekst - po checkoucie na Windows (core.autocrlf) końce linii bywają CRLF; hash liczymy z treści z LF.
      const text = readFileSync(join(achievements, locale, `${name}.svg`), 'utf8').replace(/\r\n/g, '\n');
      expect(name).toBe(`${icon}-${createHash('sha256').update(text).digest('hex').slice(0, 8)}`);
    }
  });

  it('stara, przewidywalna nazwa nie istnieje, a w katalogu jest po jednym pliku trofeum (bez starych hashy)', () => {
    for (const locale of LOCALES) {
      const files = readdirSync(join(achievements, locale));
      for (const icon of Object.keys(SECRET_ICON_FILES)) {
        expect(existsSync(join(achievements, locale, `${icon}.svg`))).toBe(false);
        expect(files.filter((file) => file.startsWith(`${icon}-`))).toHaveLength(1);
      }
    }
  });

  it('każdy plik trofeum z hashem ma wpis w mapie (nowe tajne trofeum nie zostanie zepsutym obrazkiem); w katalogach tylko SVG', () => {
    for (const locale of LOCALES) {
      const known = new Set(Object.values(SECRET_ICON_FILES).map((files) => `${files[locale]}.svg`));
      const all = readdirSync(join(achievements, locale));
      expect(all.filter((file) => /-[0-9a-f]{8}\.svg$/.test(file)).sort()).toEqual([...known].sort());
      expect(all.filter((file) => !file.endsWith('.svg'))).toEqual([]);
    }
  });

  it('każde osiągnięcie ma plik grafiki: każda grafika z migracji katalogu (źródło na wdrożeniu) jest na liście i ma plik', () => {
    // Nazwy grafik czytane wprost z migracji - nowa odznaka dodana migracją bez pliku (albo bez wpisu tutaj) wywala test, zamiast
    // pokazać pracownikowi pusty heksagon. `-zablokowane` (poza neutralną grafiką tajnych) to nazwy historyczne bez plików (D-174).
    // Uwaga: historia migracji zostaje - migracja zmieniająca nazwę grafiki albo wycofująca odznakę zostawi starą nazwę w starszym
    // pliku; wtedy dopisz tu jawny wyjątek (lista nazw wycofanych), zamiast przywracać stary plik.
    const migrations = join(__dirname, '..', '..', 'prisma', 'migrations');
    const fromMigrations = new Set<string>();
    for (const dir of readdirSync(migrations)) {
      const file = join(migrations, dir, 'migration.sql');
      if (!existsSync(file)) continue;
      for (const match of readFileSync(file, 'utf8').matchAll(/'(osiagniecie-[a-z0-9-]+)'/g)) {
        if (!match[1].endsWith('-zablokowane') || match[1] === SECRET_LOCKED_ICON) fromMigrations.add(match[1]);
      }
    }
    expect([...fromMigrations].sort()).toEqual([...CATALOG_ICONS].sort());
    for (const locale of LOCALES) {
      for (const icon of fromMigrations) {
        expect(existsSync(join(achievements, `${localizedIcon(icon, locale)}.svg`))).toBe(true);
      }
    }
  });

  it('każda odznaka z katalogu ma grafikę w obu językach (po nazwie, którą poda API)', () => {
    expect(CATALOG_ICONS.length).toBe(Object.keys(ACHIEVEMENT_TEXTS).length + 1);
    for (const locale of LOCALES) {
      for (const icon of CATALOG_ICONS) {
        expect(existsSync(join(achievements, `${localizedIcon(icon, locale)}.svg`))).toBe(true);
      }
    }
  });

  // Biała lista zamiast listy zakazów (security review D-261): tylko elementy rysunku, `url()` wyłącznie do własnych definicji,
  // bez atrybutów zdarzeń, odnośników, DOCTYPE/ENTITY i `javascript:`. SVG idą tylko przez <img>, ale plik jest publiczny.
  const ALLOWED_ELEMENTS = new Set(['svg', 'defs', 'linearGradient', 'radialGradient', 'stop', 'filter', 'feGaussianBlur', 'g', 'polygon', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline']);

  it('grafiki SVG: tylko elementy rysunku z białej listy, bez skryptów, zdarzeń i odwołań zewnętrznych', () => {
    for (const locale of LOCALES) {
      for (const file of readdirSync(join(achievements, locale))) {
        const svg = readFileSync(join(achievements, locale, file), 'utf8');
        const elements = [...svg.matchAll(/<([A-Za-z][\w:-]*)/g)].map((match) => match[1]);
        expect(elements.filter((name) => !ALLOWED_ELEMENTS.has(name))).toEqual([]);
        expect([...svg.matchAll(/url\(\s*([^)]*)\)/g)].map((match) => match[1]).filter((ref) => !/^#[\w-]+$/.test(ref))).toEqual([]);
        expect(svg).not.toMatch(/\son[a-z]+\s*=|href\s*=|<!|javascript:|@import/i);
      }
    }
  });

  it('jawne odznaki i nazwy spoza wzorca bez zmian', () => {
    expect(localizedIcon('osiagniecie-pierwsza-sprawa', 'pl')).toBe('pl/osiagniecie-pierwsza-sprawa');
    expect(localizedIcon('../zla-nazwa', 'pl')).toBe('../zla-nazwa');
    expect(localizedIcon(null, 'en')).toBeNull();
  });
});
