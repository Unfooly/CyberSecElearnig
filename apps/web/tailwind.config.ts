import type { Config } from 'tailwindcss';
import plugin from 'tailwindcss/plugin';

// Tokeny marki Unfooly - patrz docs/brand/BRAND.md. Kolory czytane ze zmiennych CSS (kanały RGB w globals.css): jasne wartości w :root,
// ciemny motyw panelu administratora pod [data-theme='dark'] (D-237) - motyw przełącza jeden atrybut, a modyfikatory /alpha działają.
const channel = (name: string) => `rgb(var(--c-${name}) / <alpha-value>)`;

const config: Config = {
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  // Wariant `dark:` = wewnątrz [data-theme="dark"] (panel administratora, D-237) - tylko dla wyjątków, których nie załatwiają tokeny
  // (np. mocniejsze przyciemnienie tła pod oknem). Kolory zwykłych elementów idą przez tokeny, nie przez `dark:`.
  darkMode: ['selector', '[data-theme="dark"]'],
  theme: {
    extend: {
      colors: {
        ink: { DEFAULT: channel('ink'), 2: channel('ink-2') },
        // Stały grafit (#131313 = jasne `ink`) - NIE przełącza się z motywem (D-271): konsole i nakładki na scenach odtwarzacza z białym
        // tekstem (rozmowa na żywo, przyciski na zdjęciu sceny, podpisy zbliżeń) - z `bg-ink` w ciemnym motywie byłaby biel na bieli.
        console: 'rgb(19 19 19 / <alpha-value>)',
        // Miniatura maila w galerii szablonów (D-295): kartka maila jest jasna w OBU motywach, jak w kliencie poczty - NIE przełącza się
        // z motywem. Kontrast na `mail` (#F4F1F9): `mail-ink` 16,6:1, `mail-muted` 8,3:1, `mail-avatar-ink` na `mail-avatar` 7,2:1.
        mail: {
          DEFAULT: 'rgb(244 241 249 / <alpha-value>)',
          ink: 'rgb(22 17 30 / <alpha-value>)',
          muted: 'rgb(74 68 88 / <alpha-value>)',
          avatar: 'rgb(217 204 245 / <alpha-value>)',
          'avatar-ink': 'rgb(76 29 149 / <alpha-value>)',
        },
        paper: channel('paper'),
        // Rama treści panelu administratora (D-257, #0E0A14 w ciemnym motywie).
        frame: channel('frame'),
        surface: channel('surface'),
        // Podniesiona powierzchnia (wiersz pod kursorem, kafelek w karcie).
        raised: channel('raised'),
        // Tło pod kursorem (przycisk drugorzędny, pozycja menu): jasny = paper, ciemny = raised.
        hover: channel('hover'),
        // Ustawienia v3: kolumna nawigacji, tło pól formularza, niebieski sygnałowy (kropki sekcji).
        'nav-panel': channel('nav-panel'),
        field: channel('field'),
        info: channel('info'),
        border: { DEFAULT: channel('border'), strong: channel('border-strong') },
        muted: { DEFAULT: channel('muted'), 2: channel('muted-2') },
        // `accent` - elementy bez tekstu (paski, kropki, obrysy, fokus); `accent-solid` - JEDYNE tło akcentu pod białym tekstem (D-290).
        // Jako tekst `text-accent` daje `accent-ink` (textColor niżej). `deep` - ciemny akcent (#5B2FB5, D-257) dla segmentów wykresów.
        accent: {
          DEFAULT: channel('accent'),
          solid: channel('accent-solid'),
          hover: channel('accent-hover'),
          soft: 'var(--accent-soft-c)',
          ink: channel('accent-ink'),
          deep: channel('accent-deep'),
        },
        lilac: channel('lilac'),
        // `*-ink` - tekst w kolorze stanu (na tle `*-soft` i na powierzchni), z kontrastem AA w obu motywach.
        // `success-fill` - stała ciemna zieleń (#17774F, biel na niej ~5,5:1) pod białym tekstem na przyciskach „Odbierz”/„Bezpieczne” -
        // nie przełącza się z motywem (w ciemnym `success` to mięta, biel na niej ~1,6:1; D-271), jak `danger-fill`.
        success: { DEFAULT: channel('success'), soft: 'var(--success-soft-c)', ink: channel('success-ink'), fill: 'rgb(23 119 79 / <alpha-value>)' },
        warning: { DEFAULT: channel('warning'), soft: 'var(--warning-soft-c)', ink: channel('warning-ink') },
        danger: { DEFAULT: channel('danger'), soft: 'var(--danger-soft-c)', ink: channel('danger-ink'), fill: channel('danger-fill'), 'fill-hover': channel('danger-fill-hover') },
        // Żółty i niebieski stopni ważności (D-349): `caution` - element bez tekstu, tekst zawsze `*-ink`.
        caution: { DEFAULT: channel('caution'), soft: 'var(--caution-soft-c)', ink: channel('caution-ink') },
        notice: { soft: 'var(--notice-soft-c)', ink: channel('notice-ink') },
        // Zakreślacz (kolor funkcyjny, D-083): wyłącznie zakreślony wiersz-dowód w teczce sprawy - nie tło ani akcent UI.
        highlight: '#FFE066',
        // Rangi osiągnięć (D-111): tło rewersu karty, ciemne odcienie wstęg z grafik trofeów (biały tekst, kontrast >= 4.5:1 - legendary 6.4:1, pozostałe >= 8.8:1).
        // rare (D-126, decyzja właściciela): rodzina szafiru trofeów modułu 2 od grafika (#1F7FB8) - tło rewersu to jej ciemny odcień
        // (kontrast z białym ~8.9:1); `rare-accent` to kolor trofeum, wyłącznie dla elementów NIETEKSTOWYCH (biały tekst na nim ma
        // 4.39:1, poniżej 4.5:1). Test: src/lib/rank-colors.test.ts.
        rank: { secret: '#7A2150', legendary: '#7A5A14', milestone: '#261D7A', rare: '#0E4E75', 'rare-accent': '#1F7FB8' },
      },
      // Kolor TEKSTU (D-290): `text-accent` i `text-success|warning|danger` dają odcienie tekstowe (`*-ink`, >= 4,5:1 na tłach panelu
      // w obu motywach - theme-contrast.test.ts). Jasne odcienie statusów i #8B5CF6 zostają dla teł, kropek, obrysów i wykresów
      // (`bg-*`, `border-*`, `fill-*`). Głębokie scalanie z `colors` - `text-success-soft` itd. działają jak dotąd.
      textColor: {
        accent: { DEFAULT: channel('accent-ink') },
        success: { DEFAULT: channel('success-ink') },
        warning: { DEFAULT: channel('warning-ink') },
        danger: { DEFAULT: channel('danger-ink') },
      },
      fontFamily: {
        // Jeden token `--font-ui` (globals.css, D-316): font marki (Jakarta) poza panelem, Inter w panelu po zalogowaniu (`data-ui="saas"`).
        // Cały stos w zmiennej - `var()` bez wartości w środku listy unieważniłby całą deklarację.
        sans: ['var(--font-ui)'],
        // Wyłącznie numer sprawy i treść dokumentów w teczce (BRAND.md) - nie do nagłówków ani UI.
        typewriter: ['var(--font-typewriter)', 'var(--font-typewriter-ext)', '"Courier Prime Fallback"', '"Courier Prime"', 'ui-monospace', 'monospace'],
      },
      // `text-xs` ze zmiennych (D-316): 12/16 px poza panelem, 13/20 px w panelu po zalogowaniu - opisy pomocnicze i daty nie mniejsze niż 13 px.
      fontSize: { xs: ['var(--fs-xs)', { lineHeight: 'var(--lh-xs)' }] },
      // Ze zmiennych (globals.css): jasny motyw 16/10/10 px; ciemny panel (D-257) karta 22 px, pola i komunikaty 12 px, przycisk - pigułka.
      borderRadius: { card: 'var(--r-card)', btn: 'var(--r-btn)', pill: 'var(--r-pill)' },
      height: { btn: 'var(--btn-h)' },
      boxShadow: {
        // Ze zmiennej (globals.css): w ciemnym motywie bez jasnej poświaty.
        card: 'var(--shadow-card)',
        // Poświata (D-257) - wyłącznie przycisk główny (`glow`) i karta wyróżniona (`glow-card`); poza ciemnym panelem i na wydruku `none`.
        glow: 'var(--shadow-glow)',
        'glow-card': 'var(--shadow-glow-card)',
      },
      // Ruch (BRAND.md, „Ruch”; D-090): czasy i krzywe - te same wartości w src/lib/motion.ts (animacje z JS) i globals.css (--motion-*).
      // Animować wyłącznie transform/opacity; każda animacja pod motion-safe albo z obsługą prefers-reduced-motion.
      transitionDuration: { fast: '120ms', base: '200ms', slow: '400ms' },
      transitionTimingFunction: { 'out-soft': 'cubic-bezier(.2,.8,.2,1)', 'in-out-soft': 'cubic-bezier(.65,0,.35,1)' },
      keyframes: {
        'digit-roll': { from: { opacity: '0', transform: 'translateY(60%)' }, to: { opacity: '1', transform: 'translateY(0)' } },
        'highlight-in': { from: { transform: 'scaleX(0)' }, to: { transform: 'scaleX(1)' } },
        'check-draw': { from: { strokeDashoffset: '24' }, to: { strokeDashoffset: '0' } },
        'rise-in': { from: { opacity: '0', transform: 'translateY(24px)' }, to: { opacity: '1', transform: 'translateY(0)' } },
        'overlay-in': { from: { opacity: '0', transform: 'scale(.96)' }, to: { opacity: '1', transform: 'scale(1)' } },
        'overlay-out': { from: { opacity: '1', transform: 'scale(1)' }, to: { opacity: '0', transform: 'scale(.96)' } },
        'badge-pop': { '0%': { opacity: '0', transform: 'scale(.6)' }, '70%': { opacity: '1', transform: 'scale(1.08)' }, '100%': { opacity: '1', transform: 'scale(1)' } },
      },
      animation: {
        'digit-roll': 'digit-roll 200ms cubic-bezier(.2,.8,.2,1) both',
        'highlight-in': 'highlight-in 350ms cubic-bezier(.2,.8,.2,1) both',
        'check-draw': 'check-draw 300ms cubic-bezier(.2,.8,.2,1) both',
        'rise-in': 'rise-in 400ms cubic-bezier(.2,.8,.2,1) both',
        'overlay-in': 'overlay-in 180ms cubic-bezier(.2,.8,.2,1) both',
        'overlay-out': 'overlay-out 140ms cubic-bezier(.65,0,.35,1) both',
        'badge-pop': 'badge-pop 400ms cubic-bezier(.2,.8,.2,1) both',
      },
    },
  },
  plugins: [
    // Odtwarzacz na komputerze (D-273): wariant `stage:` (scena między okrągłymi Wstecz/Dalej, tytuł w pigułce, X w rogu). Wtyczka, nie
    // `screens.stage: { raw }` - ekran-obiekt wyłącza w Tailwind 3 warianty `max-sm:`/`min-[..]:` w całej aplikacji (kod review 9a).
    // Warianty z wtyczek stoją w CSS przed `sm:`, więc `:root &` podnosi specyficzność o jedną klasę - `stage:px-0` wygrywa z `sm:px-5`.
    // Ten sam warunek wprost w globals.css (dwa `@media` z komentarzem D-273) - zmieniaj razem. Rozłączny z trybami telefonu (max-width
    // 767 w pionie, max-height 500 w poziomie).
    plugin(({ addVariant }) => {
      addVariant('stage', '@media (min-width: 1024px) and (min-height: 600px) { :root & }');
    }),
  ],
};

export default config;
