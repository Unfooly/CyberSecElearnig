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
- Kropka jest zawsze w kolorze akcentu `#8B5CF6` (D-257, 2026-12-05; wcześniej `#6C5CE7`), poza wersją mono. Nie zmieniaj jej koloru ani
  nie usuwaj. W panelu (pasek pracownika) logotyp ma 30 px; w zwiniętym pasku bocznym administratora - znak `u.` w kółku 50 px.
- Pliki rastrowe z dawnym `#6C5CE7` (nie podmieniane w D-257): `logo/png/*`, `logo/favicon.ico`, `logo/preview.png`,
  `apps/web/public/brand/{png/*,favicon.ico,icon-192.png,icon-512.png}` - do ponownego eksportu z SVG przy najbliższej okazji.
- Nie odtwarzaj logotypu fontem. Używaj SVG (najlepiej inline w komponencie `<Logo />`, żeby dziedziczyć kolor przez `currentColor` w wersji mono).

## Kolory (CSS variables)

```css
:root {
  --ink: #131313;          /* tekst główny, tła ciemne, przycisk "ink" */
  --paper: #F6F6F4;        /* tło strony */
  --surface: #FFFFFF;      /* karty, nav, inputy */
  --border: #E6E6E2;       /* obramowania, separatory */
  --muted: #666662;        /* tekst drugorzędny, nagłówki tabel (>= 4,5:1 także na accent-soft, D-290) */
  --muted-2: #686864;      /* placeholder, "wkrótce" (>= 4,5:1, D-290) */

  --accent: #6C5CE7;       /* primary: przyciski (tło `accent-solid` = ta sama wartość), aktywna zakładka, progres, kropka w logo */
  --accent-hover: #5B4BD6;
  --accent-soft: #EEEBFF;  /* tła pilli i wyróżnień */
  --accent-ink: #6D28D9;   /* tekst w kolorze akcentu, linki, lilac (D-290) */

  --success: #1E9E6A;  --success-soft: #E6F6EE;
  --warning: #C77C0F;  --warning-soft: #FFF3DF;
  --danger:  #D9483B;  --danger-soft:  #FDECEA;

  --highlight: #FFE066;    /* zakreślacz: WYŁĄCZNIE zakreślony wiersz-dowód w teczce sprawy (D-083) */
}
```

**Paleta „fiolet” (D-257, decyzja właściciela 2026-12-05) - jedna dla strony głównej, logowania, panelu administratora i panelu
pracownika.** Zastępuje wartości ciemnego motywu z D-237 i gradienty z D-243. Te same nazwy tokenów pod `[data-theme='dark']`
(globals.css; ustawia go `AppShell`):

| token | wartość | do czego |
|---|---|---|
| `paper` | #0B0810 | tło strony |
| `frame` | #0E0A14 | rama treści panelu administratora |
| `surface` | #16111E | karta, menu, okno, podpowiedź (zawsze nieprzezroczyste) |
| `raised` / `hover` | #1E1828 | element pod kursorem, kafelek w karcie |
| `border` | #2B2632 (= biel 9% na karcie) | linie dekoracyjne (karty, podziały) |
| `border-strong` | #70697C | obwódki kontrolek: pola, select, przełącznik i checkbox w stanie wyłączonym (>= 3:1, D-290) |
| obrys wyróżniony | `lilac` 35% (`border-lilac/35`) | karta wyróżniona |
| `accent` | #8B5CF6 | akcent marki BEZ tekstu: wykresy, paski postępu, kropki, obrysy, pierścień fokusu |
| `accent-solid` / `accent-hover` | #7C3AED / #6D28D9 | JEDYNE tło akcentu pod białym tekstem: przycisk główny, aktywna pozycja menu/zakładki/pigułki, plakietka (5,70:1; pod kursorem ciemniej, 7,10:1) |
| `accent-ink` | #A78BFA | tekst w kolorze akcentu (`text-accent` daje ten sam kolor) |
| `lilac` | #CDB9F7 | liliowy (drugi wiersz nagłówka, wyróżnienia) |
| `accent-deep` | #5B2FB5 | ciemny akcent (segmenty wykresów, rewers karty bez rangi) |
| `ink` / `muted` | #FFFFFF / #A7A1B2 | tekst / tekst drugorzędny |
| `success` / `warning` / `danger` | #7FE0C3 / #F2B04A / #F0705F | dobrze / uwaga / źle |

Tekst w kolorze stanu zawsze przez `success-ink`/`warning-ink`/`danger-ink` (klasy `text-success|warning|danger` dają je same -
`textColor` w `tailwind.config.ts`), nigdy hex na sztywno. Kontrast AA wszystkich par pilnuje `apps/web/src/lib/theme-contrast.test.ts`.

**Kontrast (WCAG 2.1 AA, D-290).** Progi: tekst zwykły, pomocniczy i placeholder >= 4,5:1; tekst duży (>= 24 px albo >= 18,66 px
pogrubiony) >= 3:1; elementy interfejsu i ich stany (obwódki pól, przełączniki, checkboxy, ikony niosące znaczenie, pierścień fokusu, serie
wykresów) >= 3:1 do tła. Wyjątki: elementy wyłączone, czysta dekoracja, logo. **Biały tekst tylko na `--accent-solid`** (nigdy na
`accent` #8B5CF6) albo na `danger-fill`/`success-fill`. Tekst nie mniejszy niż 12 px. Nowa para kolorów (nowy token tła albo tekstu): dopisz
nazwę tokenu do list `texts`/`backgrounds` albo do testu elementów UI w `theme-contrast.test.ts` - test liczy kontrast wprost z
`globals.css` w obu motywach i pada przy każdej wartości poniżej progu. Całe strony sprawdza `node scripts/a11y-contrast.mjs <url>` (axe,
reguła color-contrast, oba motywy, 1440 i 390 px). Wydruk raportu zawsze jasny (`@media print` przywraca jasne tokeny). Odtwarzacz kursu i strony
prawne zostają w jasnym `:root` do czasu PR odtwarzacza.

**Zasada poświaty (D-257): świecą TYLKO trzy rzeczy.** (1) Jedna radialna plama akcentu u góry strony (`--glow-top`, klasa `page-glow`: na
ramie panelu administratora albo na tle strony pracownika - dokładnie jeden element). (2) Przycisk główny: `shadow-glow` =
`0 0 22px -4px rgba(139,92,246,.9)` (w `Button` primary). (3) Karta wyróżniona: `<Card highlight>` = obrys `lilac` 35% + `shadow-glow-card`.
Nic więcej nie świeci - bez poświat wokół innych elementów i bez nowych gradientów. Karta ma jedynie rozjaśnienie białe 3,5% w lewym górnym
rogu (`--card-sheen`), pas sekcji dashboardu - biel 2,2% i linie 5% (bez akcentu). Wszystko wyłącznie na ekranie; wydruk płaski.

**Szkielet panelu (D-257, `components/shell/`).** Administrator od 1024 px: pasek boczny 96 px z okrągłymi ikonami 44 px (aktywna
wypełniona `accent-solid` z poświatą; podpowiedź na kursorze i fokusie, `aria-label` na każdej), przycisk „Rozwiń menu” do 240 px z
nazwami (stan w `localStorage`, klucz `unfooly.sidebar.expanded`), na dole „Wyloguj”; treść w ramie: 14 px od krawędzi okna, promień
34 px, obrys `border`, tło `frame`, u góry ramy „Zgłoś podejrzany mail” i menu użytkownika. Poniżej 1024 px: górny pasek z burgerem, bez
ramy. Pracownik i kierownik działu: bez paska bocznego - poziomy pasek 68 px (logo, Kursy, Osiągnięcia, „Zgłoś podejrzany mail”, avatar).
Kształty: nagłówek strony 40 px / 800 (od 1024 px), przyciski-pigułki 44 px (`h-btn`, `rounded-pill` = 9999 px - tylko przyciski),
pola, komunikaty i rozwijane sekcje 12 px (`rounded-btn`), karty 22 px (`rounded-card`). Stan paska bocznego: `localStorage` (źródło)
powielony w cookie `unfooly_sidebar`, żeby serwer od razu renderował właściwą szerokość.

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

- Font UI: **Plus Jakarta Sans** (pliki w repo: `apps/web/src/app/fonts`, `next/font/local`), wagi 500, 600, 700, 800. Fallback: `system-ui`.
- H1 strony: 28 px / 800 / letter-spacing -0.02em. H2 sekcji/karty: 18 px / 700. Tekst: 14 px / 500, line-height 1.5.
- Liczby KPI: 32 px / 800 / letter-spacing -0.03em; jednostka obok w 16 px / 600 / muted.
- Nagłówki tabel: 12 px / 700 / uppercase / letter-spacing 0.04em / muted.
- Font „maszynowy” (wyjątek, D-081): **Courier Prime** (`next/font/local`, pliki w repo, klasa Tailwind `font-typewriter`),
  wagi 400 i 700 - WYŁĄCZNIE numer sprawy w odprawie i treść dokumentów w teczce sprawy. Nigdzie indziej (nagłówki, przyciski,
  tekst maszyny do pisania w odprawie - ten jest w Plus Jakarta Sans, „maszynowość” daje sama animacja pisania).

## Komponenty (jasny motyw - odtwarzacz i strony prawne; panel: sekcja „Szkielet panelu” wyżej; stare `mockups/*.html` są nieaktualne)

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

Ikony: UIcons by Flaticon, styl Bold Rounded (wypełnione: Solid Rounded) — wyłącznie z `@/components/icons` (D-327; nową ikonę dodajesz w `uicons-map.json`). Bez emoji w interfejsie (obecny „Czy wiedziałeś?" z sową i ikony avatarów zastępujemy inicjałami lub ikonami z `@/components/icons`).

## Czego nie robić

- Nie używać gradientów, cieni kolorowych ani obrazków „stockowych" - poza trzema poświatami z zasady D-257 (plama u góry strony,
  przycisk główny, karta wyróżniona).
- Nie mieszać zieleni marki (stara CyberSzkoło) z nowym fioletem — zieleń tylko jako status success.
- Nie stosować Inter/Roboto/Arial jako fontu UI.
