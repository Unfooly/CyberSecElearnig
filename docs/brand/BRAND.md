# Unfooly — brand & UI guide

Platforma security awareness (dawniej „CyberSzkoło"). Nazwa marki: **Unfooly** (w logotypie zapis małymi literami: `unfooly.`).
Ton: pewny, prosty, bez straszenia. Pracownik nie jest „najsłabszym ogniwem" — jest kimś, kogo nie da się nabrać.

## Logo

Logotyp to **własne, geometryczne liternictwo** (nie font) — pliki SVG są samowystarczalne i nie wymagają żadnego fontu.

| Plik | Użycie |
|---|---|
| `logo/unfooly-wordmark.svg` | Podstawowe logo na jasnym tle (czarne litery, fioletowa kropka) |
| `logo/unfooly-wordmark-white.svg` | Na ciemnym tle |
| `logo/unfooly-wordmark-mono.svg` | Jednokolorowe (druk, stopka, watermark) |
| `logo/unfooly-icon.svg` | Ikona aplikacji / avatar (czarny kwadrat, `u.`) |
| `logo/unfooly-icon-accent.svg` | Ikona na fioletowym tle |
| `logo/unfooly-icon-light.svg` | Ikona na białym tle (np. w jasnym motywie systemu) |
| `logo/favicon.svg`, `logo/favicon.ico` | Favicon (SVG dla nowoczesnych przeglądarek, ICO jako fallback) |
| `logo/png/*` | Eksporty PNG: wordmark 1600 px, ikona 512/192/64/32/16 px |

Zasady:
- W nawigacji logotyp ma **26 px wysokości** (`height: 26px; width: auto`). Minimalna wysokość: 18 px.
- Pole ochronne: co najmniej wysokość litery „u" z każdej strony.
- Kropka jest zawsze w kolorze akcentu `#6C5CE7` (poza wersją mono). Nie zmieniaj jej koloru ani nie usuwaj.
- Nie odtwarzaj logotypu fontem. Używaj SVG (najlepiej inline w komponencie `<Logo />`, żeby dziedziczyć kolor przez `currentColor` w wersji mono).

## Kolory (CSS variables)

```css
:root {
  --ink: #131313;          /* tekst główny, tła ciemne, przycisk "ink" */
  --paper: #F6F6F4;        /* tło strony */
  --surface: #FFFFFF;      /* karty, nav, inputy */
  --border: #E6E6E2;       /* obramowania, separatory */
  --muted: #6F6F6B;        /* tekst drugorzędny, nagłówki tabel */
  --muted-2: #9A9A96;      /* tekst wyłączony, "wkrótce" */

  --accent: #6C5CE7;       /* primary: przyciski, aktywna zakładka, progres, kropka w logo */
  --accent-hover: #5B4BD6;
  --accent-soft: #EEEBFF;  /* tła pilli i wyróżnień */
  --accent-ink: #3F32B5;   /* tekst na accent-soft, linki (kontrast AA na białym) */

  --success: #1E9E6A;  --success-soft: #E6F6EE;
  --warning: #C77C0F;  --warning-soft: #FFF3DF;
  --danger:  #D9483B;  --danger-soft:  #FDECEA;

  --highlight: #FFE066;    /* zakreślacz: WYŁĄCZNIE zakreślony wiersz-dowód w teczce sprawy (D-083) */
}
```

**Ciemny motyw panelu administratora (D-237):** te same nazwy tokenów, inne wartości pod `[data-theme='dark']` (globals.css): tło #0E0E10,
powierzchnia #17171A, podniesiona #1E1E22, linie #2A2A2F/#36363C, tekst #F2F2EF, muted #8E8E89, akcent #8B7FF0 (przycisk główny
`accent-fill` #6C5CE7), lilac #B8AEFF, mint (success) #7FE0C3, warning #F2B04A, danger #F0705F; „soft” = kolor z alfą ~0,13. Tekst w
kolorze stanu zawsze przez `success-ink`/`warning-ink`/`danger-ink`, nigdy hex na sztywno. Wydruk zawsze jasny.

**Gradienty ciemnego panelu (D-243):** wyłącznie w kolorach marki i bardzo delikatnie - poświata tła strony (akcent 7% w lewym górnym
rogu, lilac 3,5% z prawej, przypięta do okna), pasy sekcji dashboardu (co druga grupa kart: biel 2,2% + akcent 4,5% gasnący od górnej
krawędzi, linia 5% u góry i u dołu; komponent `DashboardBand`), karty (klasa `card-surface` we wspólnym `Card`, kafelkach KPI i oknie
`Modal`: tło po przekątnej od `surface` do `card-tint` #1C1A28, obrys od `card-edge` #484276 w lewym górnym rogu do zwykłej linii).
Tokeny: `--glow-accent`, `--glow-lilac`, `--band-bg`, `--band-glow`, `--band-line`, `--c-card-tint`, `--c-card-edge` (blok
`[data-theme='dark']`), reguły w `@media screen` - wydruk płaski i jasny, jasny motyw bez zmian. Bez neonu i poświat wokół elementów;
nowe gradienty tylko przez te tokeny.

Semantyka: **accent** = akcja i postęp, **success** = komplet/ukończone, **warning** = zaległe/terminy, **danger** = tylko akcje destrukcyjne (Usuń) oraz pieczątki w treści szkoleń (POUFNE, PRIORYTET). Nie używaj zieleni jako koloru marki — zieleń zostaje wyłącznie statusem. **highlight** to kolor funkcyjny zakreślacza, nie tło ani akcent interfejsu.

Teczka sprawy (odtwarzacz, D-083): teczka `accent-soft` z krawędzią `border`, arkusze `surface`, aktywna przekładka `accent`, pieczątka POUFNE `danger`, zakreślony wiersz `highlight`; treść dokumentów w Courier Prime (`font-typewriter`).

Tailwind (jeśli projekt używa Tailwinda) — `tailwind.config.js`:

```js
theme: {
  extend: {
    colors: {
      ink: '#131313', paper: '#F6F6F4', surface: '#FFFFFF', border: '#E6E6E2',
      muted: { DEFAULT: '#6F6F6B', 2: '#9A9A96' },
      accent: { DEFAULT: '#6C5CE7', hover: '#5B4BD6', soft: '#EEEBFF', ink: '#3F32B5' },
      success: { DEFAULT: '#1E9E6A', soft: '#E6F6EE' },
      warning: { DEFAULT: '#C77C0F', soft: '#FFF3DF' },
      danger:  { DEFAULT: '#D9483B', soft: '#FDECEA' },
      highlight: '#FFE066',
    },
    fontFamily: { sans: ['"Plus Jakarta Sans"', 'system-ui', 'sans-serif'] },
    borderRadius: { card: '16px', btn: '10px' },
    boxShadow: { card: '0 1px 2px rgba(19,19,19,.04), 0 8px 24px -16px rgba(19,19,19,.18)' },
  }
}
```

## Typografia

- Font UI: **Plus Jakarta Sans** (Google Fonts / `next/font/google`), wagi 500, 600, 700, 800. Fallback: `system-ui`.
- H1 strony: 28 px / 800 / letter-spacing -0.02em. H2 sekcji/karty: 18 px / 700. Tekst: 14 px / 500, line-height 1.5.
- Liczby KPI: 32 px / 800 / letter-spacing -0.03em; jednostka obok w 16 px / 600 / muted.
- Nagłówki tabel: 12 px / 700 / uppercase / letter-spacing 0.04em / muted.
- Font „maszynowy” (wyjątek, D-081): **Courier Prime** (`next/font/google`, self-hosted, klasa Tailwind `font-typewriter`),
  wagi 400 i 700 - WYŁĄCZNIE numer sprawy w odprawie i treść dokumentów w teczce sprawy. Nigdzie indziej (nagłówki, przyciski,
  tekst maszyny do pisania w odprawie - ten jest w Plus Jakarta Sans, „maszynowość” daje sama animacja pisania).

## Komponenty (zobacz `mockups/*.html` — tam jest gotowy CSS dla każdego)

- **Nav**: 64 px, białe tło, dolna krawędź `--border`. Aktywna pozycja: tekst `--ink` + 2 px podkreślenie `--accent`. Moduły niegotowe: tekst `--muted-2` + pill „Wkrótce" (zamiast szarego, nieklikalnego linku bez wyjaśnienia).
- **Card**: `--surface`, border 1 px `--border`, radius 16 px, cień `card`. Nagłówek karty z separatorem.
- **KPI tile**: label (13 px muted) → wartość (32 px) → pasek postępu 6 px lub linia „delta". Kafelek bez danych: tło `--paper`, przerywany border, tekst wyjaśniający + pill „Moduł wkrótce". Nie pisz samego „Brak danych".
- **Button**: 40 px, radius 10 px, 700. `primary` = accent/biały, `secondary` = biały/border, `ghost` = tekst accent-ink. Wariant `sm` = 32 px.
- **Pill (status)**: radius 999, 12 px / 700, kropka 6 px przed tekstem. Warianty: ok / warn / acc / off.
- **Table**: wiersze 14 px padding, hover `#FAFAF8`, ostatni wiersz bez dolnej krawędzi; osoba = avatar z inicjałami (32 px, accent-soft) + nazwisko 600.
- **Progress bar**: 6 px, tło `--paper` + border, wypełnienie accent / success / warning.
- **Empty state**: ikona liniowa 28 px w kółku `--accent-soft`, jeden nagłówek, jedno zdanie, jeden przycisk primary. Nie zostawiaj pustej tabeli z „Brak danych do wyświetlenia".

## Ruch

Tokeny (D-090): `tailwind.config.ts` (`duration-fast|base|slow`, `ease-out-soft|in-out-soft`, `animate-*`), `globals.css` (`--motion-*`,
`--ease-*`) i `apps/web/src/lib/motion.ts` (animacje z JS) - te same wartości.

| token | wartość | do czego |
|---|---|---|
| `fast` | 120 ms | drobne stany (hover); wciśnięcie przedmiotu na scenie to celowo krótsze 100 ms (scale .98) |
| `base` | 200 ms | zmiana cyfry licznika, kolor tekstu, zamiany stanu |
| `slow` | 400 ms | przeloty (dowód do Notatnika), wejścia elementów sceny (legitymacja z dołu) |
| `ease-out-soft` | `cubic-bezier(.2,.8,.2,1)` | wejścia i przeloty (domyślna) |
| `ease-in-out-soft` | `cubic-bezier(.65,0,.35,1)` | wyjścia i powroty |

Zasady:
- Animujemy **`transform` i `opacity`** - zero przesunięć układu (np. pasek postępu wysuwa się `translateX`, nie rośnie `width`).
  Dozwolone wyjątki, bo nie ruszają układu: kolor (np. tekst wykonanego zadania → `muted`) i `stroke-dashoffset` rysowanego ptaszka.
- Każda animacja ma wariant **`prefers-reduced-motion`**: stan końcowy od razu albo sama opacity; bez przelotów, konfetti i drgań
  (Tailwind `motion-safe:`, w JS `prefersReducedMotion()`).
- Nakładki: wejście fade + scale .96 → 1 (180 ms, `ease-out-soft`), wyjście 140 ms (`ease-in-out-soft`). Zbliżenie przedmiotu na scenie
  ma własny ruch kamery (D-086) - nie dublujemy go.
- Znaleziony dowód: etykieta leci od klikniętego elementu do przycisku Notatnika (400 ms), ikona podskakuje 1 → 1.15 → 1 (250 ms),
  cyfra licznika „Dowody x/N” przewija się (200 ms). Zakreślacz w teczce wjeżdża od lewej (350 ms), ptaszek zadania się rysuje (300 ms).
- Odprawa: stempel PRIORYTET na zamkniętej teczce spada (scale 1.4 → 1, obrót −12°, lekkie przestrzelenie, 350 ms) - animacja
  jednorazowa w SVG sceny (`a-stamp`, zatrzymywana przez reduced-motion i `#static`); legitymacja wysuwa się z dołu (400 ms).
- Koniec modułu (ekran zamknięcia): liczby nabijają się (900 ms, D-089), pasek poziomu przesuwa się od stanu sprzed nagrody (600 ms),
  odznaki „wyskakują” (.6 → 1.08 → 1), przy pieczęci jednorazowe konfetti: max 30 cząstek, 1,2 s, w obrębie raportu.
  **Wyjątek kolorów:** konfetti używa `accent`, `accent-soft`, `success` i `highlight` (#FFE066) - jedyne miejsce, gdzie `success`
  i `highlight` są dekoracją, a nie statusem/zakreślaczem.
- Dźwięk nigdy nie zastępuje ruchu ani odwrotnie - oba są ozdobą, stan i tak jest widoczny od razu.

## Ikony

Ikony liniowe (stroke 2 px, zaokrąglone końce) — np. Lucide. Bez emoji w interfejsie (obecny „Czy wiedziałeś?" z sową i ikony avatarów zastępujemy inicjałami lub ikonami Lucide).

## Czego nie robić

- Nie używać gradientów, cieni kolorowych ani obrazków „stockowych".
- Nie mieszać zieleni marki (stara CyberSzkoło) z nowym fioletem — zieleń tylko jako status success.
- Nie stosować Inter/Roboto/Arial jako fontu UI.
