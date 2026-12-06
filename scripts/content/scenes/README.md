# Kompozytor scen (scripts/content/scenes)

Scena szkoleniowa to plik JSON z listą klocków. Skrypt składa z nich SVG w płaskim stylu Unfooly
i **sam wylicza hotspoty** (procenty względem obrazu), więc nikt nie przelicza
współrzędnych ręcznie. Docelowe miejsce w repo: `scripts/content/scenes/`
(ten sam projekt npm co skrypt TTS: tsx + vitest; jedyna zależność kompozytora to `opentype.js` - kontury tekstu, D-135).

## Użycie

```
# lista klocków
npx tsx scenes/cli.ts props

# scena -> SVG + hotspots.json (+ podgląd z ramkami)
npx tsx scenes/cli.ts build packages/content/modules/<slug>/scenes/biuro-anny.json \
  --out packages/content/modules/<slug>/assets/scenes --preview

# to samo + podmiana x/y/w/h hotspotów w module.json (po id)
npx tsx scenes/cli.ts build .../biuro-anny.json --out .../assets/scenes \
  --module packages/content/modules/<slug>/module.json --block scena-biuro

# to samo, ale dla hotspotów WEWNĄTRZ zagnieżdżonej sceny (media.kind: "scene") jednego
# hotspotu bloku --block, zamiast hotspotów najwyższego poziomu (B-086/D-071)
npx tsx scenes/cli.ts build .../pulpit.json --out .../assets/scenes \
  --module packages/content/modules/<slug>/module.json --block scena-biuro --nested monitor
```

`--preview` tworzy `*.preview.html` z czerwonymi ramkami hotspotów — do obejrzenia,
nie do repo (`.gitignore`: `*.preview.html`).

## Format sceny

```json
{
  "width": 1600, "height": 1000,
  "background": { "floorY": 780 },      // albo { "flat": true, "wall": "#4E40B8" } — jednolite tło bez podłogi (pulpit, zbliżenia)
  "items": [
    { "id": "kalendarz", "prop": "calendar", "x": 1280, "y": 120, "hotspot": true,
      "params": { "month": "WRZESIEŃ", "markedDay": 15, "note": "PRZELEWY DO 15:00 !!!" } },
    { "id": "monitor", "prop": "monitor", "x": 480, "y": 280, "hotspot": true,
      "partHotspots": { "sticky": "karteczka" },
      "params": { "screen": "mail", "sticky": ["Unfooly24!", "bank: to samo"] } },
    { "id": "roslina", "prop": "plant", "x": 1410, "y": 600 }
  ]
}
```

- `id` — kebab-case; gdy `hotspot: true`, to jest id hotspotu w `module.json`.
- `hotspot: "część"` — hotspotem jest tylko część klocka (np. karteczka na monitorze).
- `partHotspots: { część: id }` — dodatkowe hotspoty z części pod własnymi id.
- `scale` — skala klocka (hotspot liczy się po skalowaniu). `pad` — margines w px (domyślnie 8).
- Kolejność w `items` = kolejność rysowania (późniejszy przykrywa wcześniejszy).

## Tekst w grafice i języki (D-135)

**Tekst to krzywe.** Kompozytor zamienia każdy `<text>` klocka na `<path>` z konturów czcionek z repo (`fonts/`: Plus Jakarta Sans -
domyślna, Caveat - pismo odręczne przez `font-family="Caveat"`; obie OFL, licencje obok plików). Grafika wygląda tak samo w każdej
przeglądarce, build nie pobiera niczego z sieci, a wynik jest deterministyczny (stała precyzja `PATH_DECIMALS`, stały krok dopasowania) -
ta sama scena = te same bajty. Znak, którego czcionka nie ma (np. emoji), to błąd builda z nazwą znaku - rysuj ikonę ścieżką.

**Teksty per język (`strings`).** Scena z polem `strings` jest budowana osobno dla każdego języka do `<out>/<język>/<nazwa>.svg`
(hotspoty - wspólne dla języków - raz, w `<out>/<nazwa>.hotspots.json`). Parametr klocka odwołuje się do tekstu przez `{ "$t": "klucz" }`:

```json
{
  "width": 900, "height": 1600, "background": { "flat": true, "wall": "#4E40B8" },
  "strings": {
    "pl": { "dymek": "To Ty na tym filmie?" },
    "en": { "dymek": "Is that you in this video?" }
  },
  "items": [
    { "id": "dymek", "prop": "textBox", "x": 100, "y": 200, "hotspot": true,
      "params": { "w": 700, "h": 260, "size": 64, "text": { "$t": "dymek" }, "background": "#FFFFFF", "padding": 24 } }
  ]
}
```

Reguły sceny ze `strings` (błąd builda z nazwą sceny, elementu, slotu i języka):

- `pl` zawsze; te same klucze w każdym języku; każdy klucz użyty; odwołanie do istniejącego klucza; języki tylko `pl`, `en`.
- `{ "$t": … }` tylko w parametrze dopasowywanym do slotu (`FIT_PARAMS` w `compose.ts`; dziś `textBox.text`). Klocek z tekstem o stałym
  rozmiarze nie gwarantuje, że dłuższy tekst innego języka zmieści się w jego kształcie. Nowy klocek z tekstem do tłumaczenia = `fitText`
  (`text.ts`) + wpis w `FIT_PARAMS`.
- Każdy tekst w grafice pochodzi ze `strings` (albo jest samymi cyframi/maską: godzina, „12 3XX XX 41”) - domyślne etykiety klocka po
  polsku w scenie EN to błąd, nie cicha mieszanka języków.
- **Dopasowanie:** `fitText` zawija słowami i zmniejsza czcionkę od `size` w krokach 0,5 do minimum; nie mieści się = błąd (nigdy nie
  ucina i nie schodzi poniżej minimum).
- **Minimum na telefonie:** 14 px (16 px na ekranie telefonu narysowanym w scenie: klocki z `PHONE_SCREEN_PROPS` albo `"phoneScreen": true`)
  w skali odtwarzacza na telefonie 390×844 - obszar sceny 364×631 px (`PHONE_SCENE_BOX`, zmierzony w dev harness). `"phone": "contain"`
  (domyślnie: wariant pionowy, zbliżenie - cała scena w tym obszarze) albo `"panorama"` (scena pozioma na pełną wysokość, przewijana w
  bok). Minimum obowiązuje także same cyfry (kwota, numer bywają wskazówką). Tekst tła, którego nie trzeba czytać: `"decorative": true`
  na elemencie (bez minimum, ale nadal ze `strings`).
- **Nakładka w mniejszym slocie** (poprawki m3: liścik i pieczęć w raporcie zamknięcia): `"phoneWidth": <px>` - szerokość, w jakiej
  odtwarzacz pokazuje grafikę na 390×844 (zmierz slot: layout-check m11 wypisuje szerokości); skala kontroli = `phoneWidth / width`
  zamiast `"phone"`. `"minTextPx": 16` - minimum dla całej sceny (moduł w trybie prostym). Oba tylko w scenie ze `strings`.
- Slot liczy wysokość linii z akcentami i ogonkami (hhea czcionki: „Ż” nad linią, „ą/g” pod nią) - nic nie wychodzi poza prostokąt.
  Twarda spacja (U+00A0) łączy słowa przy zawijaniu („z kolei”); pusty napis w `strings` to błąd.

**Pseudo-lokalizacja `xx` (D-143).** Zanim powstanie EN, każda scena ze `strings` buduje się w teście (`pseudo-locale.test.ts`, CI) także
w `xx`: teksty z `strings.pl` o ~35% dłuższe, z akcentami, w [ ] (`composePseudoScene`, generator w `packages/content/src/pseudo-locale.ts`),
z tymi samymi regułami co wyżej. Wynik tylko w pamięci - `cli.ts` go nie zapisuje, a `xx` w `strings` źródła to błąd. Błąd w `xx` =
za mały slot albo zły układ: popraw klocek/scenę, nie skracaj tekstu PL. Sceny sprzed D-143 z takim błędem - `KNOWN_TOO_TIGHT` (B-156);
nowa scena tam nie trafia.

Sceny bez `strings` (moduły 1-2) budują się jak dotąd - jeden plik, tekst zamieniony na krzywe w obecnych rozmiarach, bez kontroli
minimum (decyzja właściciela D-135: wyglądają jak wcześniej, czytelność przez zbliżenia).

**Tekst dowodów (`evidence`, D-138).** Element z `"evidence": "<klucz>"` (kebab-case) to tekst potrzebny do rozwiązania zadania. Kompozytor
zapisuje na `<svg>` atrybut `data-evidence="<klucz>:<najmniejszy rozmiar tekstu w px sceny> ..."` (tylko sceny z kluczami - reszta bez
zmian), a `layout-check` (m9) przelicza go na px ekranu telefonu 390×844 w scenie i w otwieranych zbliżeniach: największy wynik dla klucza
musi mieć co najmniej 15 px. Ten sam klucz w scenie i w jej zbliżeniu - wystarczy, że jedno z nich spełnia regułę. Element z kluczem bez
tekstu to błąd builda.

## Klocki

| prop | parametry | części |
|---|---|---|
| `window` | `w, h, sun` | |
| `calendar` | `month, markedDay, markedCell [r,c], note` | |
| `shelf` | `binders: kolory[]` | |
| `whiteboard` | `w, h, lines[]` (1. linia = tytuł) | |
| `door` | `open, label` | |
| `wallSign` | `text, arrow: left\|right\|none` | |
| `noticeBoard` | `w, h, title, notes[] ("tytuł|podtytuł", max 4)` | |
| `desktopIcon` | `icon: outlook\|trash\|folder\|browser\|game\|sheet, label, badge` (`game` - własna ikona gry, bez cudzych logotypów) | |
| `taskbar` | `w, clock, date` | |
| `mailWindow` | `from, to, date, subject, attachment, body[] ("!" = czerwona linia), button, link, footer[]` | |
| `paper` | `title, lines[] ("etykieta|wartość"), stamp` | |
| `desk` | `w, legs` | |
| `drawerUnit` | `drawers` | |
| `chair`, `plant`, `keyboardMouse` | — | |
| `monitor` | `screen: mail\|login\|locked\|blank\|spreadsheet, subject, sender, button, title, sticky[]` | `sticky` |
| `laptop` | jak `monitor` bez `sticky` | |
| `stickyNote` | `lines[] (max 3), color` | |
| `phone` | `led, display[] (2), note, body` | |
| `printer` | `paper, paperText, ready` | |
| `mug` | `label[] (2), color, steam` | |
| `smartphone` | `lines[] (3), badge` | |
| `box` | `w, h, label` | |
| `textBox` | `w, h, text` (napis albo lista akapitów; w scenie ze `strings` - `{ "$t": … }`), `size, align, valign, bold, hand, color, background, radius, padding, lineHeight, maxLines` - tekst dopasowany do slotu (D-135) | |

### Klocki odprawy (`props-odprawa.ts`, widok z góry na biurko, D-084)

Zarejestrowane w tym samym `PROPS` (`...ODPRAWA_PROPS`). Sceny 1600×900 z jednolitym tłem biurka
(`"background": { "flat": true, "wall": "#D9C3A5" }`); źródła: `examples/dev-modul-1/odprawa-*.json` (dawna treść modułu 1 jako moduł podglądu, D-175). Części `slot-*` to miejsca, w które
odtwarzacz wstawia HTML (zadania, dane gracza) - ich współrzędne (`*.hotspots.json`) trafiają do `steps[].slots` bloku BRIEFING.

| prop | parametry | części |
|---|---|---|
| `woodGrain` | `w, h` | |
| `phoneTop` | `state: ringing\|call\|idle, animated, caller, role, initials, timer` | `screen` |
| `mugTop`, `penTop` | `color` | |
| `coffeeRing`, `glassesTop`, `magnifier`, `laptopTopClosed` | — | |
| `notepadTop` | `lines[] (max 4)` | |
| `keysTop` | `tag` | |
| `newspaper` | `title, headline[] (2)` | |
| `caseFolderClosed` | `caseNo, stamp` | `cover` |
| `caseFolderOpen` | `caseNo, title, victim, victimRole, loss, when, reporter, stamp` | `slot-zadania` |
| `badgeWallet` | `unit` | `slot-zdjecie`, `slot-imie`, `slot-numer` |

Warianty pionowe (telefon, D-098): sceny 900×1600 (`examples/<slug>/*-pion.json`, `PION_PROPS`), ich współrzędne trafiają do
`steps[].portrait` bloku BRIEFING i `closing.portrait` (test w `odprawa.test.ts` pilnuje zgodności z `*-pion.hotspots.json`):

| prop | parametry | części |
|---|---|---|
| `stackedHalves` | `prop` (klocek poziomy, domyślnie `caseFolderOpen`), `params`, `gap` | części klocka źródłowego (prawa połowa przesunięta pod lewą) |
| `badgeWalletPortrait` | `unit` | `slot-zdjecie`, `slot-imie`, `slot-numer` |

Oba składają inne klocki przez rejestr `prop-registry.ts` (`registeredProp`, wypełniany w `props.ts` po zbudowaniu `PROPS`) - nie
cyklicznym importem `PROPS` (kolejność importów modułów nie ma znaczenia). Nieznana nazwa klocka, klocek składający sam siebie albo
część przecinająca środek klocka (`stackedHalves`) to czytelny błąd.

`phoneTop` w stanie `ringing` dzwoni (klasy animacji `a-ring`, `a-wave`, `a-grow`; `animated: false` je wyłącza). Test
`odprawa.test.ts` pilnuje, że build KAŻDEJ sceny z `examples/<cel>/*.json` daje identyczny plik i identyczne `*.hotspots.json`
(B-128: jeden katalog na cel - `examples/<slug>/` dla modułu, wynik w `packages/content/modules/<slug>/assets/scenes` albo `assets/`
dla miniatury; `examples/og/` dla og:image), i że każda grafika w tych katalogach ma źródło. **Trofea osiągnięć od D-174 nie są wynikiem
kompozytora:** od D-261 to heksagonalne odznaki SVG od właściciela, bez tekstu (`apps/web/public/achievements/<język>/`, ten sam plik
w obu językach; tajne pod nazwą z hashem sha256 treści - `SECRET_ICON_FILES` w API, test `achievement-texts.spec.ts`). Klocki
`trophyBadge`/`trophyHelpdesk` i `trophy-files.ts` zostają w kodzie bez źródeł (B-167) - **nie** uruchamiaj `cli.ts build --out
apps/web/public/achievements/...`, nadpisałoby to odznaki właściciela. Nowy moduł = nowy katalog `examples/<slug>/`, test obejmuje go sam. Po zmianie klocka albo kompozytora przebuduj sceny
(`cli.ts build examples/<slug>/<scena>.json --out <assets>/scenes`) i opublikuj (`--assets`).

### Grafika og:image serwisu (D-126)

`examples/og/og-unfooly.json` → `apps/web/public/og/og-unfooly.svg` (1200×630; test `odprawa.test.ts` pilnuje identycznego builda i tego,
że jedyny tekst to nazwa i podtytuł). Klocki: `keyartTitle` (`title, subtitle, w` - ciemna plakietka z białym tekstem) oraz
`caseFolderClosed` i `phoneTop` z `wordless: true` (bez napisów; domyślnie wyłączone). PNG dla botów podglądu linków:
`node scripts/render-og-image.mjs` z katalogu repo (po każdej przebudowie SVG), wynik `apps/web/public/og/og-unfooly.png`.

### Klocki modułu 2 (`props-helpdesk.ts`, „Głos z helpdesku”, D-125)

Zarejestrowane w `PROPS` (`...HELPDESK_PROPS`), dostarczone przez grafika (paczki 1 i 2). Klocki są bez słów (poza cyframi i
numerami zamaskowanymi: 12 3XX XX 41, 214); napisy wpala scena klockami `textBox` w slotach `slot-*` (i18n-4, D-137 - dawniej `textLayer`
odtwarzacza). Moduł 2 jest tylko po polsku: teksty wprost w parametrach `textBox`, bez `strings` (wersja EN - B-146). Źródła scen:
`examples/glos-z-helpdesku/*.json` (sceny, zbliżenia, warianty `-pion`; legitymacja i pieczęć jak w module 1; trofea od D-174 - WebP
z generatora, nie sceny). Współrzędne hotspotów
w `module.json` pochodzą z `*.hotspots.json` (źródło prawdy); napisy bez slotu (strona „Zespół”, podpisy ikon pulpitu, hasło plakatu -
`noCodePoster` z `slogan: true`) mają współrzędne `textBox` wpisane ręcznie w scenie.

| prop | do czego |
|---|---|
| `phoneFaceUp`, `phoneHomeTiles`, `phoneLying`, `stickyLying`, `noCodePoster`, `monitorRemote` | biurko Karola (scena, telefon, karteczka, plakat, monitor) |
| `mfaListZoom`, `callLogZoom` | zbliżenia: seria powiadomień MFA, rejestr połączeń |
| `desktopRemoteIcon`, `remoteToolWindow` | pulpit z narzędziem zdalnej pomocy |
| `recorderTop`, `headphonesTop`, `transcriptPagesTop`, `highlighterTop` | sala odsłuchu (tło nagrania i omówienia) |
| `adminConsoleWindow` | konsola administratora (dziś nieużywany w treści - konsola przesłuchania jest w HTML, D-148) |
| `callCompareTop`, `intranetSheet` | porównanie w rejestrze połączeń |
| `teamWebsite`, `webinarFrame` | strona „Zespół” (OSINT) i kadr webinaru |
| `incomingCallScreen` | ekran połączenia przychodzącego (rozmowa na żywo, B-138b): sama ramka telefonu bez słów, numeru i przycisków (`ringing` - fale); części `slot-status`, `slot-caller`, `slot-number`, `slot-actions` pod HTML odtwarzacza |
| `avatarBust` | awatary postaci przesłuchań |
| `trophyHelpdesk` | trofea osiągnięć modułu 2: `kind` `dead-air`, `perfect-pitch`, `full-transcript`, `off-the-record`, `earned` (zablokowane bez nazw) |

`caseFolderOpen` przyjmuje `victimLabel` (domyślnie „Poszkodowana”), a `reportFolderOpen` - listę `bags` (domyślnie torebki modułu 1);
domyślne wartości zostawiają sceny modułu 1 bajt w bajt bez zmian (test `odprawa.test.ts`).

Klocki zamknięcia sprawy (`reportFolderOpen`, `reportPortrait`, `closedStamp`, `commissionerNote`, D-140) mają dwa tryby. Bez `strings`
w scenie rysują dotychczasowe napisy PL (moduły 1-2 - złote skróty SHA-256 ośmiu scen zamknięcia w `odprawa.test.ts` pilnują, że SVG
są bajt w bajt te same). W scenie ze `strings` wszystkie napisy idą przez `fitText` w pudełkach (minimum rozmiaru jak w `textBox`) i
mogą pochodzić ze `strings`: raport - `caseNo`, `title`, `labels` (`report`, `evidence`, `time`, `xp`, `lessons`, `signature`, `items`,
`bag`; domyślnie `REPORT_LABELS`), `bags` (pusta lista = bez sekcji „dowody rzeczowe”); pieczęć - `text`, `sub`; liścik - `lines`, `sign`.
W trybie dopasowania etykiety nie mają rozstrzelenia liter (`spacing`) - `fitText` mierzy szerokość bez niego.
`ruled: false` w raporcie usuwa liniaturę pod wnioskami - dla modułu z zasadami wpalonymi w grafikę (`textBox` z `evidence`, moduł 3).
Tylko w scenie ze `strings` (poprawki m3, tryb prosty): pieczęć `"layout": "compact"` (420×260, sam napis zawijany w dwa wiersze, bez
`sub` - podany to błąd) i liścik `"layout": "banner"` (320×140, wiersze `lines` łączone w jedno zdanie i zawijane, podpis pod nim). Raport bez dowodów
rzeczowych (`bags: []`) ma wtedy duże sloty `slot-liscik`/`slot-pieczec` pod podpisem (pion) i na pustej prawej stronie teczki (poziom).

### Klocki modułu 3 (`props-lancuszek.ts`, „Komunikatory i SMS-y”, tryb prosty, D-140, D-203)

Sceny ze `strings` (`pl`), napisy w klockach `textBox` (minimum 16 px: `"minTextPx": 16` w scenach telefonu, pilnuje kompozytor), tekst
dowodów z kluczem `evidence` (m9). Klocki rysują tylko kształty i wystawiają sloty; komunikator i SMS są generyczne - bez logo i nazwy
aplikacji, adresy wyłącznie w domenach `.test`. Źródła: `examples/lancuszek/*.json` (rozmowa i SMS poziomo `phone: "panorama"` i pionowo,
raport, miniatura bez tekstu). Rozmowa i SMS (D-255, D-256) to same ekrany w stylu czatu z modułu 1 (`ChatSheet`) na telefonie z grafiki
biurka modułu 1 - cele dotykowe to pasy ekranu po co najmniej 245 jednostek (≥ 44 px na scenie odniesienia trybu prostego, D-132).

| prop | do czego | części |
|---|---|---|
| `chatDossierScreen` | (D-256, zastąpił `strangerChatPhone` z D-203) rozmowa z „Martą” jako sam ekran telefonu w stylu czatu z modułu 1: fioletowy nagłówek z inicjałem i numerem, pigułka systemowa „Nieznany numer”, białe dymki „Marty” z imieniem, fioletowa odpowiedź Oli, dymek z kartą pliku; `rx`, `headerReach` jak w `smsDossierScreen` | `profil`, `pytania`, `odpowiedz`, `plik` (pasy ekranu, `CHAT_SCREEN.cuts`); sloty `slot-inicjal`, `slot-kontakt`, `slot-meta`, `slot-baner`, `slot-autor-1`/`-2`, `slot-pytania`, `slot-odpowiedz`, `slot-plik-nazwa`, `slot-plik-opis`, `slot-czas-1`/`-2`/`-3` |
| `smsDossierScreen` | (D-255, zastąpił `smsPhone` z D-203) SMS „konto wygasa” (smishing) jako sam ekran telefonu w stylu czatu z modułu 1 (`ChatSheet`): fioletowy nagłówek z inicjałem, trzy białe dymki; `rx` (promień rogów ekranu tła), `headerReach` (o ile cel nadawcy sięga ponad ekran) | `nadawca`, `presja`, `link`, `stop` (pasy ekranu po ≥ 245 jednostek, `SMS_SCREEN.cuts`); sloty `slot-inicjal`, `slot-nadawca`, `slot-meta`, `slot-autor`, `slot-presja`, `slot-link-opis`, `slot-link`, `slot-stop`, `slot-czas` |
| `graphiteDesk` | (D-231) ciemny, fasetowany blat z fioletową poświatą pod telefonem (`w`, `h`, `glowX`, `glowY`) - zamiast `woodGrain` w scenach telefonu modułu 3 i (D-251) w scenach z góry modułu 2 (odprawa, tła odsłuchu i omówienia, rejestr) | - |
| `chatZoom` | (D-231) zbliżenie elementu rozmowy/SMS-a bez ramy telefonu, tło przezroczyste; `kind`: `header`, `incoming`, `outgoing`, `file`, `smsHeader`, `smsRow` (od D-255/D-256 wszystkie w stylu czatu z modułu 1) | sloty: `smsHeader` - `slot-inicjal`, `slot-nadawca`, `slot-data`; `header` - te same + `slot-baner` (pigułka); `incoming` - `slot-autor`, `slot-tekst`, `slot-czas`; `outgoing` - `slot-tekst`, `slot-czas`; `file` - `slot-autor`, `slot-nazwa`, `slot-opis`, `slot-czas`; `smsRow` - `slot-tekst` |
| `chatPhoneIcon` | telefon z dymkami bez słów (miniatura modułu) | |

Klocki i sceny poprzedniej wersji („Łańcuszek”: telefon Oli, ekran logowania, odprawa) usunięte w B-184; obiekty w magazynie zostają dla
starej wersji kursu.

**Ekran telefonu na grafice tła (D-255, D-256, `screen-fill.ts`).** Sceny `examples/lancuszek/{komunikator,sms}{,-pion}.json` mają rozmiar wycinka grafiki biurka z
modułu 1 (`wyludzone-haslo/assets/images/telefon{,-pion}.webp`: poziomo 1298×730 od (311, 60), pionowo 800×1386 od (140, 160)), przezroczyste
tło i sam ekran (`chatDossierScreen` albo `smsDossierScreen`) w prostokącie ekranu telefonu (poziomo x 479, y 57, skala 0,486; pionowo x 98, y 145, skala 0,863). Kompozytor
robi tekst (krzywe, `"minTextPx": 16`, pseudo-lokalizacja) i hotspoty (procenty sceny = procenty WebP), a `screen-fill` nakłada SVG na wycinek
tła i zapisuje WebP obok SVG. **Przepis** `scenes/screen-fill/<cel>/<scena>.json` (scena, SVG, tło, `crop`, wynik) dostaje skróty SHA-256 wejść
i wyniku; `screen-fill.test.ts` pada, gdy SVG, tło albo WebP zmieni się bez ponownego uruchomienia, gdy scena zgubi `minTextPx` (WebP nie
mierzy `layout-check` m9) albo gdy pozycja napisu rozjedzie się ze slotem klocka. Kolejność (z `scripts/content`): build SVG →
`npx tsx scenes/screen-fill.ts scenes/screen-fill/lancuszek/sms.json` (i `sms-pion`, `komunikator`, `komunikator-pion`) → `module.json`
wskazuje WebP → publikacja `--assets`.

### Klocki modułu 4 (`props-naskroty.ts`, „Na skróty”, shadow IT, tryb prosty, D-153)

Model jak w module 3: klocki bez słów, napisy ze `strings` w `textBox` (`"minTextPx": 16` w każdej scenie), tekst dowodów z kluczem
`evidence`. Sceny używają klocków w skali 1, więc pozycja `textBox` = pozycja elementu + slot (przeliczone ręcznie w
`examples/na-skroty/*.json`). Narzędzia są fikcyjne i generyczne (bez logo); tabela klientów w oknie czatu jest rozmyta - bez danych.
Cel dotykowy mniejszego rysunku (ikona programu, pendrive) to część `cel` z parametru `target` - może wychodzić poza rysunek. Po D-201
(moduł według nagrania) klocki laptopa, okien, ikony i pendrive'a rysują już tylko miniaturę modułu; scena biurka Bartka, odprawa i klocek
`docWindow` usunięte w B-183.

| prop | do czego | części |
|---|---|---|
| `laptopFront` | laptop od frontu: `sw`, `sh`, `wallpaper`, `port: left\|right` | `slot-ekran`, `port` |
| `chatWindow` | okno darmowego czatu AI z rozmytą tabelą: `w`, `h`, `bubbleH`, `bar` (wysokość paska tytułu) | `slot-tytul`, `slot-prosba` |
| `cloudWindow` | okno prywatnego dysku w chmurze z folderem: `w`, `h`, `folder`, `bar` | `slot-tytul`, `slot-folder` |
| `appIcon` | ikona pobranego programu (bez liter): `size`, `target` | `cel` |
| `usbStick` | prywatny pendrive: `len`, `flip`, `target` | `cel` |
| `photoBoard` | (D-208) tablica 4 kart skutków ze zdjęciami, ciemna jak grafiki Dreaminy: `w`, `h`, `cols`, `gap`, `photo: left\|top` | `karta-1`…`karta-4`, `foto-1`…`foto-4` (kwadratowe okno zdjęcia), `slot-tytul-1`…`slot-tytul-4` |

**Scena ze zdjęciami (D-208, `photo-fill.ts`).** SVG sceny nie osadza obrazów (bez `href` - `odprawa.test.ts`), więc układ i tekst robi
kompozytor (tekst jako krzywe, `minTextPx`, pseudo-lokalizacja, hotspoty), a zdjęcia wkleja w okna `foto-*` osobny krok, który zapisuje
gotową scenę jako WebP obok SVG (skala 1,5: 2400×1500 i 1350×2400). Zdjęcia źródłowe w `scenes/photos/<cel>/` - PNG z Dreaminy
przycięte o 6,5% z góry (etykieta „AI”) i 9% z dołu (znak wodny), szerokość 1280, WebP q82. **Przepis** sceny:
`scenes/photos/<cel>/<scena>.json` (scena, SVG, wynik, zdjęcia w kolejności `foto-1`…`foto-4`, skala); `photo-fill` dopisuje do niego
skróty SHA-256 wejść i wyniku, a `photo-fill.test.ts` pada, gdy SVG, zdjęcie albo WebP zmieni się bez ponownego uruchomienia.
Kolejność (z `scripts/content`): build SVG → `npx tsx scenes/photo-fill.ts scenes/photos/na-skroty/tablica-skutki.json` (i `-pion`) →
`module.json` wskazuje WebP → publikacja `--assets`. Pozycje hotspotów jak dla SVG (`*.hotspots.json`; pionowe - ręcznie w
`portraitHotspots`). Pseudo-lokalizację i minimum 16 px sprawdza kompozytor na SVG; `layout-check` (m9) WebP nie mierzy (B-186). Przy wersji
EN - przepis i WebP per język.

Raport pionowy modułu 4 jest wyższy niż 9:16 (900×1800, odtwarzacz przewija go w pionie - D-152): `reportPortrait` z `tallStats`,
`signatureAbove`, `rulesExtra` (wyższa sekcja zasad), `pageExtra` (dłuższa strona u dołu) i `slots` (liścik i pieczęć pod podpisem), a
scena deklaruje `"phoneWidth": 364` - raport jest na telefonie na całą szerokość, nie dopasowany do wysokości.

### Przezroczyste tło grafik otwieranych kliknięciem (D-101)

`"background": { "flat": true, "wall": "none" }` - scena bez prostokąta tła (tylko z `flat`). Narzędzia (z `scripts/content`):
`npx tsx scenes/crop-zooms.ts scenes/examples/<slug> <scena...>` (zbliżenie przedmiotu/dokumentu/okna: przezroczyste tło, ciasny kadr jedynego
elementu) i `npx tsx scenes/wrap-in-monitor.ts scenes/examples/<slug> <scena...>` (ekran komputera w ramce monitora `screenFrame`, tapeta = dawny
kolor tła). Zmieniają tylko tło, kadr i przesunięcia; są idempotentne (logika: `scene-tools.ts`, testy: `scene-tools.test.ts`). Klocek,
który rysuje coś NAD swoim pudełkiem (para z kubka, taśma karteczki), musi być w `OVERFLOW_TOP` - inaczej kadr go utnie. Reguła i test
w CI: `docs/content/MODULE-PLAYBOOK.md`.

| prop | parametry | części |
|---|---|---|
| `screenFrame` | `sw, sh` (ekran), `wallpaper` (#rgb/#rrggbb), `bezel` | |
| `mailWindowPortrait` | jak `mailWindow` (okno maila w pionie, duży zawijany tekst, D-104) | |
| `browserHistoryPortrait` | `rows[]` jak `browserHistory` („!” = wiersz wyróżniony) | |
| `reportPortrait` | `caseNo, title, bags[]` (raport zamknięcia jako jedna strona) | `slot-dowody`, `slot-czas`, `slot-xp`, `slot-wnioski`, `slot-podpis`, `slot-pieczec`, `slot-liscik` |

## Animacje

Każda scena ma na `<svg>` `id="static"` i blok `<style>` z animacjami CSS (`ANIM_CSS` w `compose.ts`); klocki dostają klasy
`a-blink`, `a-blink-slow`, `a-glow`, `a-pulse`, `a-steam`, `a-sway`, `a-flutter`, `a-bounce`, `a-ring`, `a-wave`, `a-grow`,
`a-shimmer` (opóźnienia `d1`, `d2`). Animacje działają też w `<img>` (bez skryptów). Zatrzymują je `prefers-reduced-motion` w samym
SVG oraz fragment `#static` w adresie obrazu (`#static:target`) - odtwarzacz dopisuje go przy reduced-motion do każdego obrazu sceny,
więc nie trzeba osobnych wariantów statycznych. Tylko `opacity`/`transform` - kształty i hotspoty się nie przesuwają.

Nowy klocek = jedna funkcja w `props.ts` zwracająca `{ svg, w, h, parts? }` w lokalnych
współrzędnych od (0,0) + wpis w `PROPS` + wiersz w tej tabeli. Test „każdy klocek renderuje
się z domyślnymi parametrami" łapie brakujące domyślne.

## Zasady bezpieczeństwa

- Cały tekst z JSON jest escapowany; SVG nie zawiera `<script>`, `on*=`, `href`, `foreignObject`
  ani `javascript:` — test to sprawdza. Lint SVG ze skryptu TTS (`--assets`) i tak przejdzie.
- Animacje to wyłącznie CSS w `<style>` sceny (bez SMIL i bez skryptów). Lint SVG (`--assets`) odrzuca w CSS `@import` i `url(...)`
  z zewnętrznym adresem.
- Id `clipPath` są prefiksowane id elementu, więc dwa monitory w jednej scenie nie kolidują.

## Paleta

`palette.ts` — te same kolory co maskotka: `ink #2B2440`, `purple #6C5CE7`, `orange #F0883A`
i neutralne. Nowe klocki używają wyłącznie `P.*`.
