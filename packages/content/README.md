# @cyberszkolo/content

Silnik interaktywnych szkoleń ("scen"): format modułu (JSON), walidacja (zod) i projekcja treści do klienta. Cel: kolejne moduły
szkoleniowe to wyłącznie treść (JSON + ilustracje + nagrania), bez kodu. Decyzje: `docs/decisions.md` D-051.

Część izomorficzna (`@cyberszkolo/content`, bez modułów Node) jest bezpieczna do importu w `apps/web`. Rzeczy wymagające Node
(`parseModule` i walidacja semantyczna, dopasowanie RE2 `compileAnswerRegex`, skrót treści `hashContent`) są w
`@cyberszkolo/content/dist/node` - NIE importować ich w `apps/web` (natywny moduł `re2`). Fixtury testowe: `@cyberszkolo/content/dist/fixtures`.

## Format modułu

```json
{
  "schemaVersion": 2,
  "slug": "sprawa-testowa",
  "title": "Sprawa testowa",
  "category": "EMAIL_SECURITY",
  "durationMinutes": 10,
  "mandatory": false,
  "blocks": [ { "id": "wideo", "type": "VIDEO", "url": "https://..." } ]
}
```

- `blocks[].id` jest stały i unikalny w module (klucz w postępie pracownika, notatkach i wersjach). Litery, cyfry, `-`, `_`; bez nazw z
  `Object.prototype` i `__proto__`.
- Każdy blok może mieć `title`, `narration { text, audioUrl, durationMs }`, `tip` (stała podpowiedź - sam tekst w dymku odtwarzacza,
  pole `client`, **publiczne od `/start` - nigdy odpowiedź ani wskazówka do niej**; nie mylić z sekretnymi `hints` zadania tekstowego;
  dozwolone w każdej `schemaVersion`) i `weight`. `mascot { pose, text }` i `pose` w `reactions` są
  przestarzałe (D-096): nadal przechodzą walidację (starsze wersje treści), import wypisuje ostrzeżenie, odtwarzacz czyta tylko tekst.
- Ścieżki zasobów (`image`, `character.avatar`, `narration.audioUrl`) są WZGLĘDNE względem `CONTENT_BASE_URL`: bez schematu, hosta, `..` i
  ścieżki bezwzględnej (walidacja odrzuca `https://`, `//`, `javascript:`). `audioUrl` i `durationMs` występują razem, a `image`/`avatar`
  jest wersjonowaną nazwą (`nazwa.<hash8>.ext`) - oba wpisuje skrypt `scripts/content` (`npm run tts`, `--assets`), NIE autor ręcznie po
  pierwszej publikacji; autor podaje tylko oryginalną nazwę pliku (audio: tekst narracji; zasoby: nazwę w `assets/`). Pełny opis potoku,
  layout katalogów i lint SVG: `docs/content-pipeline.md` (D-060). Podpowiedzi (`hints[].narration`, pole `secret`) NIE dostają audio -
  zostają tekstowe (B-082).
- Schematy są `.strict()`: literówka w nazwie pola to błąd walidacji.
- **Ilustracje SVG wolno ładować WYŁĄCZNIE przez `<img>`** - nigdy inline, przez `<object>`/`<iframe>`, nawigację ani
  `dangerouslySetInnerHTML` (SVG może zawierać skrypty; w `<img>` się nie wykonują).
- `EMBEDDED_HTML` wykonuje dowolny JS: tylko w `<iframe sandbox>` BEZ `allow-same-origin` (dziś `allow-scripts allow-downloads`)
  i przy obowiązującym CSP; sprawdzenie tego to warunek PR 2 (odtwarzacz).

Typy bloków: dotychczasowe `VIDEO`, `QUIZ`, `BRANCHING_SCENARIO`, `DRAG_AND_DROP`, `EMBEDDED_HTML` oraz `SCENE_HOTSPOTS`, `DIALOGUE`,
`NOTEPAD`, `EMAIL_ANALYSIS`, `TEXT_INPUT_GUIDED`, `ORDERING`, `TABS`, `NARRATIVE` (v4), `BRIEFING` (v5), `DOSSIER` (v5), `SUMMARY` (ostatni, co najwyżej
jeden). Pełny wzór każdego typu: `src/fixtures.ts` (`fullBlocks()`).

### schemaVersion 5: odprawa (`BRIEFING`) i zadania (D-081)

- `BRIEFING`: `steps[]` (1-8) zamkniętego typu `kind`: `typewriter { text, sub?, cta, nextLabel? }` (`nextLabel` ≤ 24 znaki, tylko na
  OSTATNIM kroku - etykieta przycisku w dolnym pasku zamiast „Dalej”, np. „Zaczynamy”, D-160; `cta` ostatniego kroku się nie
  wyświetla, D-106), `call { caller { name, role?, avatar? },
  text, cta }` (postać; bez maskotki), `caseFile { caseNo, title, fields[{ label, value }], stamp?, cta }`, `badge { cta }`,
  `start { text, cta }` (miejsce akcji na koniec odprawy). Każdy krok może mieć własne
  `narration` (TTS jak dziś; wpis w `audio.lock.json`: `<blockId>#steps.<N>.narration`). Nieoceniany, bez dowodów; zaliczany
  „Dalej” w dolnym pasku odtwarzacza, aktywnym na ostatnim kroku (po akcji na jego przedmiocie, jeśli go ma) albo po „Pomiń odprawę”
  (przeskok na ostatni krok) - D-106. Krok `badge` nie ma w treści żadnych danych gracza: imię, avatar i numer odznaki liczy
  wyłącznie klient z sesji (nigdy `module.json` ani `progress`).
- Grafika kroku (D-084, opcjonalna): `image` (scena, plik z `assets/`, potok `--assets`; animacje CSS w SVG zatrzymuje odtwarzacz
  fragmentem `#static` przy reduced-motion), `hotspot { id, x, y, w, h }` (przedmiot kroku - D-086: przejście do kolejnego kroku, przycisk
  z etykietą `cta`; na ostatnim kroku to akcja aktywująca „Dalej” w pasku, D-106; krok ze sceną bez `hotspot` ma przycisk cta pod
  sceną - poza ostatnim krokiem, który nie ma przycisku, więc jego `cta` bez `hotspot` nie jest wyświetlany), `slots { tasks?, name?, number?, photo? }`
  (prostokąty na HTML: `tasks` tylko w caseFile z `tasks`, reszta tylko w badge), w caseFile także `closedImage` (zamknięta teczka,
  wymaga `hotspot`, klik otwiera `image`) i `openHotspot { id, x, y, w, h }` (D-086: przedmiot otwartych akt = `cta`, wymaga
  `closedImage`). Prostokąty w % sceny, w jej granicach; każde z tych pól wymaga `image`. Krok bez `image`
  wygląda jak dotąd (karta na jasnym tle). W scenie nie są używane `caller.avatar` (postać jest w grafice) ani avatar gracza
  (w slocie `photo` są jego inicjały). Wariant pionowy (D-098, opcjonalny): `portrait { image, closedImage?, hotspot?, openHotspot?,
  slots? }` - te same pola w % pionowej sceny (9:16, telefon w pionie: kontener sceny o proporcjach < 0.8); musi mieć dokładnie te
  same przedmioty, fazy teczki i sloty co scena pozioma (inaczej w pionie zniknęłoby przejście dalej albo dane gracza). Bez `portrait` -
  scena 16:9 w pasach.
- Miniatura modułu (D-084, opcjonalna): `thumbnail` na poziomie modułu - obraz 16:9 z `assets/` (potok `--assets`, klucz locka
  `module#thumbnail`), zapisywany przez import w `courses.thumbnail` i pokazywany na kartach katalogu i „moich kursów”.
- Okładki i numer sprawy (D-163, opcjonalne, od v5): `cover: { start, end, startPortrait?, endPortrait? }` - grafiki ekranu startu
  i końca modułu (poziome 1920×1080 z ważnymi elementami w prawej połowie, pionowe 1080×1350; osobny plik na język jak `limage`, v6),
  klucze locka `module#cover.<pole>`; `caseNumber` (1-999) - „Sprawa N” na ekranie startu. Poza skrótem treści (dodanie nie tworzy
  wersji kursu) i bez kolumn w bazie: API czyta je z module.json w obrazie (`apps/api/src/courses/module-meta.ts`). Bez okładki
  ekran ma ciemne tło #23232A.
- Uwaga startu (D-171, opcjonalna, od v5): `startNotice` (tekst ≤ 200 znaków, per język jak inne teksty) - czerwona ramka nad Start na
  ekranie startu, np. „Przed rozpoczęciem tego modułu należy ukończyć moduł …”. Tylko informacja (Start działa zawsze), poza skrótem
  treści, API czyta ją z module.json jak okładki.
- Wygląd okien (D-178, opcjonalne, czysto wizualne): `cover.backdrop` - tło odtwarzacza za ramką (jak okładki; tylko na komputerze -
  na telefonie ramka zajmuje cały ekran);
  TABS `look: "folder"` + `stamp` - teczka z przekładkami (zakładka może mieć `photo` + `photoAlt` - zdjęcie przypięte spinaczem do
  kartki, D-191; `background`/`backgroundPortrait` - tło pod teczką,
  np. biurko; tylko z folder); EMAIL_ANALYSIS `frame: "monitor"` - poczta na ekranie monitora (na szerokim ekranie lista
  odpowiedzi z prawej strony maila, D-188); QUIZ `frame: "monitor"` + `markUrl`, `page`, `background` (komplet; `backgroundScreen`
  opcjonalny; poza trybem prostym, bez `multiple`) - pytanie na fałszywej stronie w oknie przeglądarki na pulpicie, ten sam widok co
  zadanie z domeną (D-190); DOSSIER
  dokument `layout: "chat"` + `self` - czat w ramce telefonu (komórki [godzina, autor, treść]; wiersz może mieć
  `link` - fragment treści wiadomości pokazany jak link, bez adresu, D-192); SCENE_HOTSPOTS przedmiot `done: true` -
  miejsce obejrzane wcześniej (✓, nieklikalne; bez action/media/evidence/note/required, a pozostałe przedmioty z jawnym `required`).
  Podgląd: `dev-modules/dev-okna`.
- Zadania sprawy: `caseFile.tasks[] { id, text, completeWhen: blockId[] }` - lista pod kartą sprawy w odprawie i sekcja „Zadania” w
  notatniku (czytana z bloku BRIEFING bieżącej wersji treści). Klient odhacza zadanie, gdy wszystkie bloki z `completeWhen` są
  ukończone (to nie ocena). `completeWhen` wskazuje istniejące bloki modułu, nigdy `BRIEFING` (pominięcie odprawy nie odhacza
  zadań). Cele szkoleniowe modułu (`objectives[]`) zostają listą tekstów (katalog kursów), jak w v4.
- `narration.voice` (D-082): rola głosu nagrania - `narrator` (domyślnie), `komisarz`, `bank`, `marek` (`VOICE_ROLES`); pole tylko dla
  skryptu TTS (nie idzie do klienta). Mapowanie rola -> voiceId: `scripts/content/voices.json` (`docs/content-pipeline.md`, „Głosy”).
- Media obrazu hotspotu (`kind: "image"`): opcjonalne `imagePortrait` (D-104) - wariant dla telefonu w pionie (np. okno maila z dużym,
  zawijanym tekstem; kompozytor `mailWindowPortrait`/`browserHistoryPortrait` + `crop-zooms`), wspólne `alt`.
- Karty obracane (D-209): `SCENE_HOTSPOTS` z `presentation: "flipCards"` - odtwarzacz pokazuje przedmioty jako duże karty (przód:
  `hotspots[].cardImage`, podpis `label` pod kartą; klik obraca kartę o 180° i pokazuje `content` na odwrocie) zamiast sceny `image`.
  2-6 kart, każda z `cardImage` i `content`, bez `action`/`media`/`done`; `cardImage` tylko w tym trybie. Stan bloku, dowody i
  wymagalność jak w scenie; `image`/`imageAlt` zostają (starszy odtwarzacz). Moduł 4, blok `skutki`.
- Scena `SCENE_HOTSPOTS` w pionie (D-116): opcjonalne `imagePortrait` + `portraitHotspots[] { id, x, y, width, height }` (zawsze razem,
  te same id co `hotspots`, % grafiki pionowej) - na telefonie w pionie cała grafika pionowa bez panoramy (dowolne proporcje, „contain”).
  Źródło prostokątów: `*-pion.hotspots.json` kompozytora. Scena zagnieżdżona (`media.kind: "scene"`) może mieć `screen { x, y, w, h }`
  (%) - prostokąt ekranu monitora; okienka easter egga (`popups` w tej scenie) pojawiają się wyłącznie w nim.
- Media audio hotspotu: `audioUrl` + `transcript` (gotowy plik z `--assets`) ALBO `narration` (nagranie z potoku TTS, zwykle z
  `voice`; transkrypcją jest `narration.text`) - dokładnie jedno z nich.
- Easter egg (D-100): `media.kind: "popups"` (hotspot na zewnątrz albo w scenie zagnieżdżonej) - `items[]` (1-5) `{ title, body, button,
  behavior?: "dodge" | "none", countdown?: "GG:MM:SS" }`, `outro`, `badge? { id, label }`. Komiksowe okienka zamykane krzyżykiem, po
  nich `outro` i ukryte wyróżnienie w notatniku. To nie dowód: bez `evidence`/`note`, nigdy `required: true` i poza pulą wymaganych
  (także w domyślnym „wszystkie”). Serwer zapisuje przy ukończeniu bloku tylko flagę wyróżnienia (`progress.blocks[].easterEggs`, widok
  klienta `progress.distinctions`) - bez punktów, dowodów i XP. Wszystkie pola publiczne. `badge.id` unikalne w bloku, `requiredHotspots`
  nie może wskazać takiego hotspotu. `content` hotspotu z okienkami (wymagany w scenie zagnieżdżonej) nie jest wyświetlany.
- `DOSSIER` (D-083): teczka sprawy - `stamp?` (pieczątka), `documents[]` (1-6) `{ id, tab, org, title, meta?, columns[] (1-4),
  rows[] (1-30) { id, cells[] (tyle, ile kolumn), evidence?, note?, required? } }`. Wiersz-dowód (`evidence` + `note`) zakreśla się i
  trafia do notatnika, zwykła linijka pokazuje tylko „Ta linijka wygląda na zwykłą operację.”. Id dokumentów i wierszy unikalne w
  całym bloku (klucz notatki `<blockId>.<rowId>`), `note`/`required` tylko na dowodzie, najwyżej `MAX_DOSSIER_EVIDENCE` (50) dowodów.
  Nieoceniany (waga 0), wszystkie pola publiczne (bez klucza odpowiedzi, jak `evidence`/`note` scen). Odpowiedź
  `{ opened, noted }`: wszystkie dokumenty otwarte, wszystkie `required` zakreślone (sprawdza serwer, `evaluate.ts`).
- `SUMMARY` - zamknięcie sprawy (D-089, opcjonalne): `lessons[]` (1-5 zdań, ≤120 znaków; wnioski śledczego w raporcie) i
  `closing { image, stamp, note, slots { evidence, time, xp, lessons, signature, stamp, note } }` - raport 16:9, pieczęć i liścik z
  `assets/` (potok `--assets`), sloty `{ x, y, w, h }` w % raportu, w jego granicach. Wszystko publiczne (podsumowanie, nie klucz).
  Bez `closing` odtwarzacz pokazuje prosty ekran ukończenia. `closing.portrait { image, slots }` (D-098, opcjonalne): raport 9:16 dla
  telefonu w pionie z kompletem slotów (pieczęć i liścik te same pliki); bez niego telefon pokazuje panoramę raportu 16:9.

### schemaVersion 6: treść wielojęzyczna (D-114)

- **Pola wielojęzyczne:** każdy tekst dla gracza (tytuły, treści, etykiety, notatki, `alt`, podpowiedzi, reakcje, metadane modułu) to
  string (= `pl`) albo `{ "pl": "…", "en": "…" }`; `pl` wymagane, brak języka w polu = `pl`. Narracja: płaska (jak v5) albo
  `{ "voice": "oszust", "pl": { "text", "spokenText"?, "audioUrl"?, "durationMs"?, "cues"? }, "en"?: { … } }`. Jednojęzyczne zostają:
  `answer.accept[]`, `answer.regex`, `email.links[].url`, `caseNo`.
- Wersja kursu przechowuje wszystkie języki; walidacja semantyczna, API (`toResolved`), `toClientBlock` i harness pracują na treści
  rozwiniętej do jednego języka (`localizeContent`, `src/localize.ts`). Klasyfikacja pól (`FIELD_CLASSIFICATION`) nie zależy od języka.
- Reguły semantyczne sprawdzane w każdym użytym języku (błąd tylko w EN: prefiks `[en]`), reguła cyfr lektora (D-109) też.
- Nagrania narracji EN (D-212, B-146): `npm run tts` nagrywa każdy język obecny w narracji wielojęzycznej - obiekt `en` dostaje własne
  `audioUrl`/`durationMs`/`cues`, wpis locka ma klucz `<blok>#<ścieżka>@en` i pole `language: "en"` (`pl` bez zmian, bez sufiksu). Głos:
  rola z `voices.json` dla `en`, a bez wpisu `en` - głos `pl` (model wielojęzyczny). `--check` sprawdza oba języki. Wyjątek: przyznanie
  po podważeniu (`challengeLine`, pole tajne z jednym `audioUrl`) nadal tylko `pl` - tekst EN tego pola to czytelny błąd.
- Warstwa tekstu `textLayer` (D-114, tekst rysowany przez odtwarzacz na grafice) jest USUNIĘTA (i18n-4, D-137): pole jest odrzucane jak
  każde nieznane, a tekst sceny wpala kompozytor w grafikę (sekcja niżej).
- Notatki `kind`: `call`, `log`, `web`; role głosu: `karol`, `pawel`, `oszust` (`voices.json`: `"oszust": { "sameAs": "pawel" }`),
  `lektor-siec` (lektor modułu 5, D-160), `pawel-it` (Paweł z IT, prowadzący filmu i lektor modułu 6, D-315).
- Wszystko powyżej wymaga `schemaVersion: 6`. Moduł 1 (v5) jest bez zmian bajt w bajt (`src/module-1-golden.spec.ts`).
- `CALL_RECORDING` (D-115, oceniany, domyślna waga 1): `segments[]` (2-40) `{ id, speaker, narration (z `voice`), gapAfterMs? }`,
  `flags[]` `{ segmentId, category }` (`urgency` | `authority` | `fear` | `code_request` | `install_request`), `flagWindowAfterMs?`
  (1500), `falseTapPenalty?` (0,1), `evidence[]` `{ id, segmentId (segment z flagą), note }`. Oś czasu z długości nagrań
  (`recordingTimeline`, `src/recording.ts`). Odpowiedź `{ taps: [{ atMs } | { segmentId }] }`; ocena - `apps/api/src/courses/scoring/recording.ts`.
- `ANNOTATED_REPLAY` (D-115, nieoceniany): `source` `{ kind: "transcript", fromBlock }` albo `{ kind: "image", image, imagePortrait?, alt }`,
  `markers[]` (1-12) `{ n (1..N), anchor { segmentId } | { x, y }, title, text, narration? }`. Odpowiedź `{ seen: N }`.
- `INTERROGATION` (D-118, oceniany przy sprzecznościach, domyślna waga 1; bez sprzeczności 0): `character { name, role?, avatar?, opening? }`,
  `questions[]` (1-15) `{ id, text, required?, opensDocuments?, lines[] }`, kwestia `{ id, text, narration? (z `voice`), fragment? { evidence?, note }
  | contradiction? { refutedBy: "<blok>.<element>", challengeLine { text }, note } }`, `documents?` - konsola w kształcie `DOSSIER.documents`
  (otwiera ją jedno pytanie z `opensDocuments`). `refutedBy` wskazuje dowód z WCZEŚNIEJSZEGO bloku; `contradiction` jest sekretem, a kwestia
  po podważeniu to sam tekst (bez nagrania - pole secret). Podważenie: `POST /courses/:id/blocks/:blockId/challenge { lineId, noteRef }`
  (odnośnik notatki `ref` z postępu; jedna próba na kwestię). Odpowiedź bloku `{ asked, noted, opened? }`; wynik = trafienia /
  (sprzeczności + pudła). Pisząc treść: kwestia z `fragment` jest publiczna i nigdy nie jest sprzecznością, więc pytanie ze sprzecznością
  ma mieć też zwykłe kwestie bez fragmentu (inaczej kandydat na kłamstwo jest oczywisty). Id kwestii idą do przeglądarki (`lineId` przy
  podważeniu) - mają być neutralne (np. `kod-odpowiedz`, nie `wpisal-liczbe`): id nie może zdradzać, że kwestia kłamie, ani czym ją obalić.
  D-252: `background?` + `backgroundPortrait?` - tło bloku (dekoracja bez alt, jak w `CALL_RECORDING`); to samo w `OSINT_SPOT` i `LIVE_CALL`.
- `OSINT_SPOT` (D-120, oceniany, domyślna waga 1): `image`, `imagePortrait?` + `portraitSpots?` (te same id), `imageAlt` (treść strony
  wpalona w grafikę), `prompt?`, `spots[]` (2-20) `{ id, label, x, y, w, h, used, note? (tylko użyty -
  dowód), trapText? (tylko pułapka), media? { kind: "audio", title, narration (z `voice`), image? + alt, imagePortrait?,
  secretEnding? { id, label, note? } } }`,
  `falseSpotPenalty?` (0,25). `used`, `note`, `trapText` i kara są sekretem. Odpowiedź `{ marked: [spotId], heard?: [secretEnding.id] }`; wynik
  = trafione użyte / wszystkie użyte − kara × zaznaczone pułapki (min. 0); `heard` - wyróżnienie w notatniku (bez punktów, jak easter egg).
- `LIVE_CALL` (D-122, oceniany, domyślna waga 1): `caller { display, number? }`, `choiceTimeLimitSec?` (5-60, domyślnie 12), `start`, `nodes[]`
  (1-20) `{ id, narration (głos postaci - wymagany `voice`), choices[] (2-4) { id, text, next }, silence? }`, `endings[]` (2-10) `{ id, outcome:
  good|partial|bad, narration }`, `infoChoices?` (odpowiedzi oddające informację). `next`/`silence` to id węzła albo `#<id zakończenia>`;
  graf bez cykli, każdy węzeł i zakończenie osiągalne, co najmniej jedno `good`, id odpowiedzi unikalne w całym bloku (`silence` zarezerwowane).
  `outcome` i `infoChoices` są sekretem (wynik i osiągnięcia liczy serwer); drzewo i teksty zakończeń klient zna - prowadzi rozmowę sam, więc
  id zakończeń niech nie zdradzają oceny (`k1`, `oddzwonienie`, nie `dobre`/`zle`). Węzeł bez `silence` nie odlicza czasu; dobre zakończenie
  musi być osiągalne samymi odpowiedziami (gracz bez limitu nie ma krawędzi `silence`).
  Odpowiedź `{ path: [choiceId | "silence"], timed }` (cisza tylko z limitem czasu); wynik good 1 / partial 0,5 / bad 0.
  D-129: `reject?` i `hangUp?` - `#<id zakończenia>` z outcome `good`: „Odrzuć” na ekranie przychodzącym (ścieżka `["reject"]`) i „Rozłącz”
  przez całą rozmowę (ostatni krok `"hangup"`); id `reject` i `hangup` zarezerwowane. Rozłączenie PO odpowiedzi z `infoChoices` serwer ocenia
  jako złe (0). Kolejność odpowiedzi w każdym węźle tasuje serwer (seed per przypisanie i węzeł) - autor nie musi jej mieszać.
- Moduły podglądu nowych bloków: `dev-modules/dev-*` (harness `?module=dev-…`, layout-check sekcje `modul2` i `prosty`) - import ich nie czyta.
  `dev-modul-1` (D-175) to dawna treść modułu 1 („Wyłudzone hasło”): domyślny moduł harnessu i większości sekcji layout-check, źródła scen
  w `scripts/content/scenes/examples/dev-modul-1`. Locki kopii zostają przy kluczach `wyludzone-haslo` (harness tłumaczy je na pliki
  lokalne; `tts`/`--assets` na kopii odmówią - slug nie zgadza się z katalogiem) - nie usuwaj tych kluczy z magazynu.

### Języki kursu i grafiki z wpalonym tekstem (D-133, D-134)

Tekst sceny jest WPALONY w grafikę, osobny plik na każdy język; `textLayer` (tekst rysowany przez odtwarzacz) usunięto w i18n-4 (D-137).

- `locales` (moduł): języki, w których kurs jest kompletny - zawsze z `pl`, np. `["pl"]` albo `["pl", "en"]`. Gracz w innym języku dostaje
  cały kurs po polsku z plakietką „Available in Polish only” (nigdy mieszanka). Moduł z `locales` przechodzi ostrzejszą walidację (błędy):
  każde pole wielojęzyczne ma każdy język z `locales` (zwykły string = tylko `pl`), każda grafika ma opis (`alt`/`imageAlt`).
  Moduły 1-2 (bez pola) - bez zmian; ich tekst jest wpalony po polsku (moduł 2 od i18n-4 - D-137).
- Grafiki z tekstem (scena, wariant pionowy, zbliżenia, scena zagnieżdżona, sceny odprawy, raport zamknięcia, OSINT, omówienie) mogą być
  wielojęzyczne: `"image": { "pl": "scenes/pl/telefon.svg", "en": "scenes/en/telefon.svg" }`. Prostokąty hotspotów są wspólne - zmienia się
  tylko tekst w grafice, nie układ. `--assets` publikuje każdy język osobno (klucz locka `<blok>#<ścieżka>@<język>` dla `en`; `pl` ma klucz
  jak zwykła ścieżka, więc zamiana ścieżki na `{ pl, en }` nie publikuje ponownie grafik PL).
- W module z `locales: ["pl", "en"]` także nazwy własne i teksty identyczne w obu językach zapisujesz jako `{ "pl": "Ola", "en": "Ola" }`
  - zwykły string to tylko `pl` (błąd „brak języka”), nie „wspólny dla wszystkich”.
- Opisy grafik dla czytnika ekranu (z tekstem widocznym w grafice): `imageAlt` sceny, `alt` zbliżenia, `alt` kroku odprawy ze sceną
  (`closedAlt` zamkniętej teczki), `alt`/`stampAlt`/`noteAlt` raportu zamknięcia. Etykieta dostępna hotspotu to jego `label`. Opis trafia do
  przeglądarki - mówi, co widać (w tym tekst z grafiki), i **nie zdradza odpowiedzi ćwiczenia** (np. „podejrzany link”, „to phishing”).
- Na grafice odtwarzacz rysuje WYŁĄCZNIE wartości dynamiczne z listy `DYNAMIC_OVERLAY_SLOTS` (BRIEFING: zadania, imię, numer, inicjały;
  SUMMARY: dowody X/Y, czas, XP, wnioski, podpis) - reszta tekstu jest w grafice.

### Tryb prosty (`simpleMode`, D-132) i blok `SWIPE_SORT`

Moduł 3 i kolejne: każdą minigrę ma przejść osoba nietechniczna bez instrukcji. `"simpleMode": true` na poziomie modułu (schemaVersion 6)
włącza ostrzejszą walidację - **błędy przy budowaniu treści**, nie ostrzeżenia (`semantics.ts`, `simpleModeErrors`):

- dozwolone bloki: `NARRATIVE`, `BRIEFING` (narracja/odprawa), `DIALOGUE`, `SCENE_HOTSPOTS`, `QUIZ` (wybór), `SWIPE_SORT`, `SUMMARY` (raport);
  każdy inny typ to błąd (w tym `ORDERING`, `INTERROGATION`, `CALL_RECORDING`, `LIVE_CALL`, `OSINT_SPOT`); żadnego limitu czasu;
- polecenie (`prompt`, `tip`) najwyżej 90 znaków i jedno zdanie (bez drugiego zdania po `.`/`!`/`?`/`…` i bez nowej linii - skróty z kropką
  w środku, np. „np. kliknij”, też są odrzucane: pisz bez nich); scena wymaga własnego `tip`;
- `QUIZ`: 2-3 odpowiedzi, dokładnie jedna `correct: true`, każda (także poprawna) z `feedback` ≤ 140 znaków (gracz widzi zdanie przy
  zaznaczonej odpowiedzi i przy poprawnej - D-204), `hint` wymagany, ale **od D-204 w QUIZ nieużywany** (jedna próba - nie ma kiedy go
  pokazać; zostaje na krok „Powtórz quiz”); z `"multiple": true` (wielokrotny wybór, D-158, **tylko** w trybie prostym): 3-6 odpowiedzi, co
  najmniej jedna poprawna i jedna błędna, `feedback` i `hint` jak wyżej - dobrze = dokładnie wszystkie poprawne;
- `VIDEO` (D-159): tylko plik z potoku zasobów - `src` (mp4/webm, ścieżka względna jak grafiki, osobny plik na język `{ pl, en }`) i
  opcjonalny `poster`; zewnętrzny `url` to błąd. Poza trybem prostym blok ma dokładnie jedno z `url`/`src`, a `poster` tylko przy `src`.
  Odtwarzacz: ramka 16:9 wpisana w obszar bloku, „Dalej” po końcu filmu, przewijanie do przodu dopiero po pierwszym obejrzeniu;
- `SCENE_HOTSPOTS`: najwyżej 4 cele (z zagnieżdżonymi), każdy (także w scenie zagnieżdżonej) ≥ 44×44 px na scenie 480×270 px (pozioma, telefon w poziomie) i - przy
  `portraitHotspots` - 360×640 px (pionowa); cele sceny zagnieżdżonej na 401×216 px (a przy `portraitHotspots` także 296×166 px); np. 30% × 20%
  sceny poziomej;
- `SWIPE_SORT`: polecenie jak wyżej i `hint`.

Odtwarzacz w trybie prostym: odpowiedzi i karty ocenia serwer (`POST /courses/:id/blocks/:blockId/check` - „Dobrze”/„Nie tym razem” i
zdanie z `feedback`), cały tekst modułu min. 16 px, bez wyniku w blokach (ekran wyniku po zapisie pomijany). Pytanie quizu (D-204): klik
zaznacza, „Sprawdź” wysyła - **jedna próba** rozstrzyga, potem zaznaczone i poprawne z oceną i zdaniem, „Dalej” od razu, wynik z tej próby.
SWIPE_SORT: każda karta raz, po 2 błędach w bloku stała podpowiedź (`hint`). Tryb prosty jest
częścią wersji kursu (`course_versions.simpleMode`) - włączenie go przy tej samej treści tworzy nową wersję.

`SWIPE_SORT` (oceniany, domyślna waga 1, każdy moduł v6): `prompt`, `cards[]` (2-12) `{ id, channel: "sms" | "chat" | "situation", from?,
time?, text, attachment?, correct: "suspicious" | "ok", feedback (≤ 140) }`, `hint?`, `labels?: { suspicious, ok }` (≤ 16 znaków, `Localized`);
co najmniej jedna karta z każdym werdyktem. Wiadomość (`sms`/`chat`) ma nadawcę `from`; karta-sytuacja (`situation`, D-151) to sam tekst - bez
`from`, `time` i `attachment`; w bloku jeden rodzaj kart. Przesunięcie w lewo = „Podejrzane”, w prawo = „W porządku” (albo `labels`, np.
„Zapytaj IT” / „Bezpieczne”), dwa duże przyciski robią to samo. `correct`, `feedback` i `hint` są sekretem; karty idą do klienta z
nieprzejrzystymi id i przetasowane. Każda karta oceniana raz (`/check`), zapis bloku bez odpowiedzi, wynik = trafione werdykty / karty.

### Markdown w treści (TABS/SUMMARY/NARRATIVE `text`, TABS `tabs[].content`; teksty kroków BRIEFING to zwykły tekst)

Renderer po stronie klienta (`apps/web/src/app/courses/[courseId]/_components/simple-markdown.tsx`) obsługuje ZAMKNIĘTY,
wąski podzbiór: pogrubienie (`**tekst**`), kod (`` `tekst` ``), listy wypunktowane (`- `/`* `) i numerowane (`1. `, `2. `),
akapity (pusta linia). CELOWO bez HTML i bez linków (`<b>`, `[x](y)` wychodzą jako dosłowny tekst, nawet wewnątrz kodu -
`dangerouslySetInnerHTML` nigdy nie jest używane). Autor treści pisze WYŁĄCZNIE w tym podzbiorze - inny element markdown
(nagłówki `#`, cytaty `>`, tabele, zagnieżdżone listy) wyjdzie na ekranie dosłownie, nie jako sformatowany element.
Potrzeba nowego elementu to **pytanie do właściciela produktu** (rozszerzenie renderera, osobny mały commit z testem -
patrz `docs/decisions.md`), nie powód do improwizowania treści bez formatowania albo z inną składnią.

## Ocena i wynik

- Klient wysyła tylko swój wybór (indeks opcji, listę id, tekst). Poprawność i punkty (0-1) wylicza serwer (`apps/api/src/courses/scoring`).
- Wynik modułu = średnia ważona punktów bloków z wagą > 0. Domyślnie: `QUIZ`, `BRANCHING_SCENARIO`, `EMAIL_ANALYSIS`, `TEXT_INPUT_GUIDED`,
  `ORDERING` = 1; pozostałe (eksploracyjne) = 0 (wymagane do przejścia, poza wynikiem). Wagę można ustawić per blok.
- `EMAIL_ANALYSIS` i `ORDERING`: punkty częściowe (`scoring: "partial"`, domyślnie) albo wszystko-albo-nic (`"exact"`).
- `TEXT_INPUT_GUIDED`: `maxAttempts` (domyślnie 4), podpowiedzi po błędnych próbach (musi ich być mniej niż prób), punkty
  `max(floor, 1 - (próba - 1) * attemptPenalty)`; po wyczerpaniu prób 0 punktów i odsłonięcie `solution`. Opcjonalne
  `frame: "browser"` (D-094, pole `client`, czysto wizualne): pole jako pasek adresu w oknie przeglądarki, zła próba jako komunikat w
  oknie, po rozstrzygnięciu ostrzeżenie „Ta strona podszywa się pod bank” (stały tekst odtwarzacza, bez formularzy) - dla zadań „wpisz
  fałszywą domenę **banku**”. Innego scenariusza (np. fałszywe logowanie do poczty) nie oprawiaj tak bez B-118 (tekst ostrzeżenia z treści).
  Odpowiedź porównywana po normalizacji (`normalize.trim`, `normalize.collapseWhitespace`); wielkość liter ignorowana, chyba że
  `answer.caseSensitive: true`. `answer.regex`: zapisany jako `^...$`, max 200 znaków, dopasowywany silnikiem **RE2** (czas liniowy,
  D-052) do całej odpowiedzi (max 500 znaków). Składnia ograniczona do tego, co RE2 obsługuje: **bez backreferencji (`\1`) i lookahead/
  lookbehind (`(?=`, `(?!`, `(?<=`)** - walidacja odrzuca je z komunikatem. Wzorce, które w zwykłym silniku powodują ReDoS
  (`^(a+)+$`), są tu bezpieczne.
- `ORDERING`: co najmniej 3 elementy. Klient nie zna id z treści: dostaje nieprzejrzyste, inne w każdym przypisaniu (dotyczy też
  `criteria` w `EMAIL_ANALYSIS`), więc nazwy id w JSON-ie (`krok1`, `poprawne-1`) nie zdradzają klucza. Opcjonalnie (D-088, tablica
  śledcza) `start` i `end` `{ label, caption }` - „zdjęcia” na początku i końcu łańcucha (np. ofiara i strata); pola `client` -
  pamiętaj, że gracz je widzi: parafraza pierwszego/ostatniego kroku podpowiada jego pozycję.
- Bloki eksploracyjne (hotspoty, dialog, zakładki) wymagają odwiedzenia wskazanych elementów; to bramka UX (serwer sprawdza zgodność zgłoszonych
  id z treścią, nie faktyczne kliknięcia).

## Klucz odpowiedzi nie trafia do klienta (biała lista)

Do przeglądarki idzie wyłącznie wynik `toClientBlock`. Każde pole schematu bloku musi być w `FIELD_CLASSIFICATION` (`src/blocks.ts`) jako
`client` albo `secret`; test `classification.spec.ts` porównuje klasyfikację ze schematem, więc **nowe pole bez decyzji wywala CI**. Pole
sklasyfikowane jako `secret` (albo niesklasyfikowane) nigdy nie wychodzi. Dodatkowo: podpowiedzi zadania tekstowego zastępuje `hintCount`,
a kolejność `ORDERING`/`EMAIL_ANALYSIS` jest tasowana (seed z HMAC z kluczem serwera, patrz `apps/api/src/courses/client-view.ts`).

### Dodawanie nowego typu bloku

1. Schemat `.strict()` w `src/blocks.ts` (+ wpis w `BLOCK_SCHEMAS`, `blockSchema`, `DEFAULT_WEIGHT`).
2. `FIELD_CLASSIFICATION`: każde pole liściowe jako `client` albo `secret` (klucz odpowiedzi, podpowiedzi i rozwiązania to `secret`).
3. Walidacja relacji między polami w `validateBlockSemantics` (`src/semantics.ts`, tylko Node).
4. Fixtura w `src/fixtures.ts` wypełniająca WSZYSTKIE pola (test wycieku sprawdza po ścieżkach).
5. Ocena w `apps/api/src/courses/scoring/evaluate.ts` (+ testy) i, jeśli trzeba, transformacja w `toClientBlock`.

## Wersje treści

Zmiana treści kursu to NOWA wersja (`course_versions`, niemutowalna); przypisanie zostaje na wersji, na której zaczęło. Wersja 1
(`schemaVersion` 1) to treść sprzed silnika: bloki bez `id` dostają `b<indeks>`.

Import treści (PR 4) musi dla kursu BEZ wersji najpierw utworzyć wersję 1 z jego obecnej treści, dopiero potem dodać nową: rozpoczęte,
nieprzypięte przypisania rozwiązują się do najniższej wersji, więc bez wersji 1 trafiłyby na nową treść.

## Katalog modułu (`packages/content/modules/<slug>/`)

Każdy moduł ma **dwa pliki, w tej kolejności powstawania**:

1. **`SCENARIUSZ.md`** - źródło prawdy o treści: fabuła, postaci, dialogi, treść maila, pytania, oceny, reakcje maskotki. Pisze go
   (albo dostarcza) właściciel produktu, PRZED `module.json`.
2. **`module.json`** - wierne odwzorowanie `SCENARIUSZ.md` na schemat silnika. Tam, gdzie schemat czegoś nie przewiduje (np. pole
   wymagane przez zod, którego scenariusz nie precyzuje wprost), agent ZGŁASZA rozjazd i pyta - nie improwizuje po cichu treści,
   której nie ma w scenariuszu.

Opcjonalnie `assets/` (surowe źródła obrazów/avatarów przed publikacją - `docs/content-pipeline.md`) i, po publikacji,
`assets.lock.json`/`audio.lock.json` (generowane przez `scripts/content`, nie edytować ręcznie).
