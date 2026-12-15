// Prawdziwy test UKŁADU karty hotspotu (i sceny) W PRZEGLĄDARCE, BEZ backendu (bez Postgresa/Redisa/apps/api) -
// druga runda code review fix/hotspot-card-fit/B-101 znalazła bugi, których żaden test jsdom (Investigation.test.tsx)
// nie mógł wykryć, bo jsdom nie liczy layoutu CSS (container query, grid, cqw/cqh) - tylko prawdziwy Chromium to
// widzi. Użycie: `node scripts/layout-check.mjs` (spawnuje `next dev` z NEXT_PUBLIC_DEV_HARNESS=1, strona
// apps/web/src/app/dev/player-harness/page.dev.tsx renderuje PlayerStage z prawdziwą treścią modułu 1 - wyłącznie
// packages/content, bez importu do bazy). NIE jest częścią CI (B-101 w backlogu: "layout-check w CI") - uruchamiany
// RĘCZNIE, lokalnie, przed pushem każdego PR-a zmieniającego układ odtwarzacza (CLAUDE.md, reguła 12).
//
// Sprawdza dla każdej kombinacji (viewport x przedmiot) stan ZBLIŻENIA przedmiotu (feat/scene-zoom, D-086 - zastąpiło kartę hotspotu):
//  a) <html> się nie przewija (scrollHeight/Width <= innerHeight/Width) - cała strona, nie tylko ramka.
//  b) nakładka zbliżenia ([data-testid="scene-zoom"]) w całości w obszarze bloku i w viewporcie.
//  c) grafika zbliżenia (obraz, dokument, transkrypcja, scena zagnieżdżona, opis przedmiotu bez grafiki) ma wysokość > 0, leży w
//     nakładce i nie przekracza 88% jej wymiarów (okno na ekranie komputera - 94%, D-104/D-273).
//  d) przyciski nakładki (Zabierz/Odłóż, play/pauza, Transkrypcja, Wróć) W CAŁOŚCI w nakładce, w ramce odtwarzacza i w viewporcie,
//     cel dotyku >= 44px wysokości.
//  k) kamera (bez reduced-motion): środek klikniętego przedmiotu w środku nakładki (±2px), pudełko sceny z transformem.
//  e) (raz na viewport, przed otwarciem jakiegokolwiek zbliżenia) obraz GŁÓWNEJ sceny mieści się w obszarze bloku - bez
//     paska przewijania w tym obszarze (hotfix fix/player-scene-fit/B-100, ta sama rodzina bugów).
// Dla telefonu w pionie (390x844/360x800, feat/player-portrait, sekcja B) DODATKOWO (f-j), przez
// PORTRAIT_VIEWPORT_NAMES:
//  f) scena panuje WYŁĄCZNIE w poziomie (.scene-pan-container: scrollWidth>clientWidth, scrollHeight<=clientHeight) -
//     panorama faktycznie się włączyła, nie cichy fallback do "contain" (checkScenePansHorizontallyOnly).
//  g) startowa pozycja panoramy (scrollLeft) odpowiada data-initial-pan-x, które ScenePanContainer.tsx sam ustawił
//     na sobie (checkInitialPanX - nie duplikuje formuły centroidu hotspotów w tym skrypcie).
//  h) każdy hotspot (`[data-testid^="hotspot-overlay-"]`) ma cel dotyku >=44x44px (checkTouchTargetSize).
//  (b-d, k) jak wyżej - grafika i przyciski zbliżenia mieszczą się w WIDOCZNEJ części sceny (panorama jest szersza od ekranu).
//  j) cienie krawędzi panoramy/podpowiedź "przesuń" mieszczą się w viewporcie, nie przewijają się razem ze sceną
//     (checkPanoramaChromeInViewport - regresja znaleziona w code review, patrz ScenePanContainer.tsx).
// Zrzuty każdej sprawdzonej kombinacji trafiają do docs/brand/screens/layout-check/ (poza gitem, jak resztka
// docs/brand/screens/) - do wizualnej weryfikacji, niezależnie od wyniku. Pierwsze niepowodzenie zatrzymuje skrypt
// (kod wyjścia 1) z opisem: viewport, hotspot, który warunek i jakie wartości.
//
// DIALOGUE (fix/dialogue-sticky-questions, komunikator D-087): OSOBNA pętla (DIALOGUE_VIEWPORTS - 1920x1080, 1366x768, 844x390,
// 390x844) - `?block=rozmowa-anna` (packages/content/dev-modules/dev-modul-1, 5 pytań, >= 12 wiadomości po zadaniu wszystkich).
// (g2) kolumna wątku max 760 px, wyśrodkowana; wskaźnik pisania w wątku, chipy nieaktywne, gdy rozmówca pisze. Sprawdza NA STARCIE
// (także w trakcie "pisania" kwestii otwierającej), W TRAKCIE (drugie pytanie, rozmówca pisze) i PO ZAKOŃCZENIU
// (kod review: pierwsza wersja sprawdzała tylko start/koniec - stopka ma NAJWIĘKSZĄ wysokość akurat na starcie
// (wszystkie chipy naraz), więc same skrajne stany razem nie gwarantowały pokrycia stanu pośredniego):
// (j) lista pytań (chipy) w całości widoczna wewnątrz .player-frame ORAZ player-content-area (to drugie faktycznie
// przycina treść - overflow-clip - .player-frame samo nie gwarantuje, że coś w nim widoczne NIE jest obcięte);
// (e/k) obszar bloku (data-testid="player-content-area") się NIE przewija na żadnym z trzech etapów (reuse
// checkMainSceneFits, generyczny, nie SCENE_HOTSPOTS-specyficzny), strona się nie przewija PO zakończeniu (reuse
// checkNoPageScroll) - dokładnie to, co ten branch naprawia: wątek ma WŁASNY scroll, blok/strona nie muszą się już
// przewijać, żeby dotrzeć do kolejnego pytania; (l) PO zakończeniu: wątek faktycznie przewinął się wewnętrznie
// (scrollHeight>clientHeight - dowód, że test w ogóle wygenerował przepełnienie) i jest przewinięty do najnowszej
// wiadomości (<=80px od dołu) - w PRAWDZIWEJ przeglądarce łapie regres autoprzewijania (np. wyścig ze
// `scrollTo({behavior:'smooth'})`), którego jsdom nie jest w stanie zaobserwować.
//
// BRIEFING (feat/module-briefing, D-081): OSOBNA pętla (BRIEFING_VIEWPORTS: 1920x1080, 1366x768, 844x390, 390x844) po
// wszystkich krokach odprawy modułu 1 (`?block=odprawa`) - (m-o) w komentarzu przy checkBriefingStep.
// DOSSIER (feat/dossier-folder, D-083): ta sama lista rozdzielczości, każdy dokument teczki (`?block=akta-sprawy`) - (q-u)
// w komentarzu przy checkDossierDocument.
// ZAMKNIĘCIE SPRAWY (feat/case-closed, D-089): ta sama lista rozdzielczości, `?block=rozwiazanie-sprawy` w trakcie ceremonii i w
// stanie końcowym (`&completed=1`) - (z1-z7) w komentarzu przy checkCaseClosed. Tylko ta sekcja: LAYOUT_CHECK_SECTION=closing.
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { mkdir } from 'node:fs/promises';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { assertLocalDatabase } from './lib/local-db-guard.mjs';
import { launchPolishBrowser } from './lib/pl-browser.mjs';

// Layout-check bazy nie używa (harness bez backendu), ale uruchamiany przez dotenv z nielokalnym adresem bazy też odmawia startu (B-140).
assertLocalDatabase('scripts/layout-check.mjs', { required: false });

const WEB_PORT = process.env.LAYOUT_CHECK_WEB_PORT ?? '3112';
const WEB = `http://localhost:${WEB_PORT}`;
const OUT_DIR = join(process.cwd(), 'docs', 'brand', 'screens', 'layout-check');

const VIEWPORTS = [
  { name: '1920x1080', width: 1920, height: 1080 },
  { name: '1366x768', width: 1366, height: 768 },
  { name: '1024x768', width: 1024, height: 768 },
  { name: '844x390', width: 844, height: 390 }, // telefon w poziomie, niska wysokość (globals.css: pełny ekran bez marginesów)
  // Telefon w pionie (feat/player-portrait, sekcja B) - panorama sceny + bottom sheet. isMobile:true (nie tylko
  // hasTouch) - Playwright ustawia wtedy też meta viewport/user-agent mobilny, bliżej prawdziwego telefonu niż
  // samo emulowanie dotyku na zwykłym oknie desktopowym (844x390 wyżej celowo NIE ma isMobile - to inny, wcześniej
  // ustalony przypadek testowy "wąskie okno desktopu z dotykiem", kod review PR #44).
  { name: '390x844', width: 390, height: 844, isMobile: true },
  { name: '360x800', width: 360, height: 800, isMobile: true },
];
const PORTRAIT_VIEWPORT_NAMES = new Set(['390x844', '360x800']);

// DIALOGUE (fix/dialogue-sticky-questions; komunikator feat/dialogue-chat, D-087) - cztery rozdzielczości jak odprawa.
const DIALOGUE_VIEWPORTS = [
  { name: '1920x1080', width: 1920, height: 1080 },
  { name: '1366x768', width: 1366, height: 768 },
  { name: '844x390', width: 844, height: 390 },
  { name: '390x844', width: 390, height: 844, isMobile: true },
];
const DIALOGUE_MIN_MESSAGES = 12;

// BRIEFING (feat/module-briefing, D-081) - `?block=odprawa`, cztery rozdzielczości z planu PR 1. reducedMotion:'reduce':
// każdy krok od razu w stanie końcowym (pisanie, spadająca karta, pieczątka), więc pomiar nie zależy od czasu animacji.
const BRIEFING_VIEWPORTS = [
  { name: '1920x1080', width: 1920, height: 1080 },
  { name: '1366x768', width: 1366, height: 768 },
  { name: '844x390', width: 844, height: 390 },
  { name: '390x844', width: 390, height: 844, isMobile: true },
];
// Sceny odprawy (feat/briefing-scenes, D-084; bez przycisków cta od D-086): kolejne widoki (krok caseFile ma dwie fazy: zamknięta
// teczka -> akta). `item` - etykieta przedmiotu kroku (JEDYNE przejście dalej, przycisk na scenie); `fits` - elementy tekstowe/sloty
// na scenie (FitText), które muszą się zmieścić bez przepełnienia i leżeć w scenie; `clear` - elementy, które NIE mogą nachodzić na
// przedmiot (pasek tekstu nad telefonem, dymek obok czerwonej słuchawki); `image` - fragment nazwy pliku widocznego obrazu
// (reducedMotion:'reduce' w kontekście -> adres z #static, sprawdzane w checkBriefingScene).
const LEGITYMACJA_SLOTS = ['briefing-slot-photo', 'briefing-slot-name', 'briefing-slot-number'];
const BRIEFING_SCENE_VIEWS = [
  { item: 'Odbierz telefon', fits: ['briefing-scene-text'], clear: ['briefing-scene-text'], image: 'odprawa-biurko' },
  { item: 'Rozłącz', fits: ['briefing-bubble'], clear: ['briefing-bubble'], image: 'odprawa-rozmowa' },
  { item: 'Otwórz teczkę', fits: [], clear: [], image: 'odprawa-teczka', phase: 'closed' },
  { item: 'Zamknij teczkę', fits: ['briefing-slot-tasks'], clear: [], image: 'odprawa-akta', phase: 'open' },
  { item: 'Zabierz legitymację', fits: LEGITYMACJA_SLOTS, clear: [], image: 'odprawa-legitymacja', last: true },
];

// Tylko wybrane sekcje (szybka iteracja lokalna): LAYOUT_CHECK_SECTION=board,dialogue. Bez zmiennej - wszystko (tak do opisu PR).
const SECTIONS = ['hotspots', 'dialogue', 'catalog', 'reduced-motion', 'briefing', 'dossier', 'board', 'closing', 'motion', 'home', 'browser', 'bar', 'portrait', 'mobile-summary', 'easter', 'zoom-focus', 'mobile-module', 'single-next', 'achievements', 'ranking', 'module', 'hint', 'notes', 'modul2', 'prosty', 'monitor', 'koniec', 'jezyk', 'start', 'pseudo', 'coming-soon'];
// Sekcja `notes`: otwarty notatnik na każdym bloku obu modułów treści (niezależnie od LAYOUT_CHECK_MODULE).
const NOTES_MODULES = ['dev-modul-1', 'glos-z-helpdesku'];

// EASTER EGG (feat/easter-egg-game, D-100): okienka po ikonie gry na pulpicie (`?block=biuro-anny&hotspot=gra`) - dwa desktopy, telefon
// w poziomie i dwa w pionie; uciekający przycisk tylko tam, gdzie jest mysz (desktop). Patrz sekcja w pętli głównej (e1-e10).
// Telefony (D-117, decyzja właściciela): okienka PO JEDNYM, wyśrodkowane na ekranie monitora, tekst >= 15 px, licznik „n/3”. Jawna
// lista (dotyk + tryb telefonu odtwarzacza), nie „brak myszy” - nowy viewport dostaje tryb decyzją.
const EASTER_SINGLE_VIEWPORTS = new Set(['844x390', '390x844', '360x740']);
const EASTER_VIEWPORTS = [
  { name: '1920x1080', width: 1920, height: 1080, mouse: true },
  { name: '1366x768', width: 1366, height: 768, mouse: true },
  { name: '844x390', width: 844, height: 390 },
  { name: '390x844', width: 390, height: 844, isMobile: true },
  { name: '360x740', width: 360, height: 740, isMobile: true },
];

// KOŃCOWE PODSUMOWANIE NA TELEFONIE (feat/mobile-summary, D-099): dwa telefony w pionie, wszystkie bloki od rekonstrukcji do końca modułu
// (tablica śledcza, ostatnie pytanie w oknie przeglądarki, rozwiązanie sprawy, zamknięcie) w kolejnych stanach - patrz auditMobileView.
const MOBILE_SUMMARY_VIEWPORTS = [
  { name: '390x844', width: 390, height: 844, isMobile: true },
  { name: '360x740', width: 360, height: 740, isMobile: true },
];
const MOBILE_MIN_FONT_PX = 15;
const MOBILE_MIN_TARGET_PX = 44;

// SCENY PIONOWE (feat/portrait-scenes, D-098): dwa telefony w pionie (pionowe grafiki) i telefon w poziomie (stare grafiki 16:9).
const PORTRAIT_SCENE_VIEWPORTS = [
  { name: '390x844', width: 390, height: 844, isMobile: true, portrait: true },
  { name: '360x740', width: 360, height: 740, isMobile: true, portrait: true },
  { name: '844x390', width: 844, height: 390, portrait: false },
];

// DOLNY PASEK NA TELEFONIE (fix/mobile-player-bar): dwa telefony w pionie (scena < 640 px - jeden rząd ikon) i telefon w poziomie
// (scena >= 640 px - układ jak na desktopie). Bloki: scena z narracją, rozmowa (chipy), zadanie tekstowe (slajd).
const BAR_VIEWPORTS = [
  { name: '390x844', width: 390, height: 844, isMobile: true },
  { name: '360x740', width: 360, height: 740, isMobile: true },
  { name: '844x390', width: 844, height: 390 },
];
const BAR_BLOCKS = ['biuro-anny', 'rozmowa-anna', 'ostatnie-pytanie'];
const ONLY = process.env.LAYOUT_CHECK_SECTION?.split(',').filter(Boolean) ?? [];
for (const name of ONLY) if (!SECTIONS.includes(name)) throw new Error(`Nieznana sekcja LAYOUT_CHECK_SECTION: ${name} (są: ${SECTIONS.join(', ')})`);
// Moduł (B-128): LAYOUT_CHECK_MODULE=<slug> - sekcja `module` przechodzi wszystkie bloki TEGO modułu (harness `?module=<slug>`).
// Pozostałe sekcje sprawdzają konkretne elementy treści modułu 1 (id bloków, hotspotów), więc dla innego modułu są pomijane. Od D-175
// to dawna treść modułu 1 zachowana jako moduł podglądu `dev-modul-1` (packages/content/dev-modules) - prawdziwy moduł 1 ma nową treść.
const DEFAULT_MODULE = 'dev-modul-1';
const MODULE_SLUG = process.env.LAYOUT_CHECK_MODULE || DEFAULT_MODULE;
// Moduły podglądu `dev-*` (D-115) leżą w packages/content/dev-modules - jak w harnessie (apps/web/src/app/dev/harness-module.ts).
const moduleDir = (slug) => join(process.cwd(), 'packages', 'content', slug.startsWith('dev-') ? 'dev-modules' : 'modules', slug);
if (!/^[a-z0-9-]{1,64}$/.test(MODULE_SLUG) || !existsSync(join(moduleDir(MODULE_SLUG), 'module.json'))) {
  throw new Error(`LAYOUT_CHECK_MODULE: nie ma modułu "${MODULE_SLUG}" w packages/content/modules ani dev-modules.`);
}
// Dla innego modułu tylko sekcje ogólne: `module` (każdy blok), `catalog` (miniatura i karta kursu z `?module=`) i `modul2` (własny moduł
// podglądu nowych bloków, niezależny od LAYOUT_CHECK_MODULE).
const GENERIC_SECTIONS = ['module', 'catalog', 'modul2', 'notes', 'prosty', 'pseudo'];
if (MODULE_SLUG !== DEFAULT_MODULE) {
  const unsupported = ONLY.filter((name) => !GENERIC_SECTIONS.includes(name));
  if (unsupported.length > 0) {
    throw new Error(`LAYOUT_CHECK_MODULE=${MODULE_SLUG}: dostępne są tylko sekcje ${GENERIC_SECTIONS.join(', ')} (pozostałe sprawdzają treść modułu 1): ${unsupported.join(', ')}`);
  }
}
// Tytuł wielojęzyczny (schemaVersion 6) - harness pokazuje `pl`.
const MODULE_TITLE = ((title) => (typeof title === 'string' ? title : title.pl))(JSON.parse(readFileSync(join(moduleDir(MODULE_SLUG), 'module.json'), 'utf8')).title);
// Strona „w budowie” (D-157) wymaga serwera z COMING_SOON=1, który podmienia „/” - wtedy sekcja `home` (film na landingu) nie ma czego
// sprawdzać. Dlatego `coming-soon` idzie WYŁĄCZNIE osobnym przebiegiem (LAYOUT_CHECK_SECTION=coming-soon), nie w domyślnym „wszystko”.
const COMING_SOON_RUN = ONLY.includes('coming-soon');
if (COMING_SOON_RUN && ONLY.length > 1) throw new Error('LAYOUT_CHECK_SECTION=coming-soon uruchamiaj osobno (serwer z COMING_SOON=1 zmienia „/”).');
const runs = (section) =>
  MODULE_SLUG !== DEFAULT_MODULE && !GENERIC_SECTIONS.includes(section)
    ? false
    : ONLY.length === 0
      ? section !== 'coming-soon'
      : ONLY.includes(section);

// TABLICA ŚLEDCZA (ORDERING, feat/evidence-board, D-088) - `?block=rekonstrukcja`, te same cztery rozdzielczości; stany: pusta, w trakcie
// (3 ślady przypięte), po sprawdzeniu (odpowiedź serwera podstawiona przez page.route - harness nie ma backendu).
const BOARD_CORRECT_ORDER = ['mail', 'link', 'login', 'telefon', 'kod', 'przelew'];

// DOSSIER (feat/dossier-folder, D-083) - `?block=akta-sprawy`, te same cztery rozdzielczości co odprawa, każdy dokument.
const DOSSIER_TABS = ['Wyciąg bankowy', 'Logi logowania', 'Notatka IT', 'Procedury'];

// hotspotId: parametr ?hotspot= strony harnessu (HarnessAutoOpen.tsx klika przez niego, drilling w głąb dla
// zagnieżdżonych - "outlook" samo dociera do zbliżenia maila przez monitor). block: inny blok modułu niż domyślny (biuro).
// postOpen: dodatkowa interakcja PO otwarciu (transkrypcja, "Zabierz" przy przedmiocie bez dowodu - toast). nested: przedmiot
// WEWNĄTRZ sceny zagnieżdżonej (faza "inner-open", kamera na pulpicie - bez sprawdzenia (k) na scenie głównej). scene: zbliżenie
// przechodzi w scenę zagnieżdżoną (bez Zabierz/Odłóż). noMedia: ?stripMedia=1 (page.tsx) usuwa media prawdziwemu przedmiotowi -
// gałąź "opis zamiast grafiki" (treść sprzed D-086).
const HOTSPOT_CASES = [
  { name: 'karteczka', hotspotId: 'karteczka' },
  { name: 'kalendarz', hotspotId: 'kalendarz' },
  { name: 'drukarka', hotspotId: 'drukarka' },
  // „kubek+zabierz (nie dowód)” usunięty (D-187): bez „Zabierz” nie ma toastu „to nie dowód”.
  { name: 'kubek', hotspotId: 'kubek' },
  { name: 'telefon (audio)', hotspotId: 'telefon' },
  {
    name: 'telefon+transkrypcja',
    hotspotId: 'telefon',
    async postOpen(page) {
      // Scoped do dialogu: NarrationBar.tsx (pasek lektora, dolny pasek ramki) ma WŁASNY przycisk "Transkrypcja"
      // (transkrypcja narracji bloku, inna funkcja) - bez scope'owania getByRole złapałby OBA (strict mode).
      const dialog = page.getByRole('dialog');
      await dialog.getByRole('button', { name: 'Transkrypcja' }).click();
      await dialog.getByRole('region', { name: 'Transkrypcja' }).waitFor();
    },
  },
  { name: 'monitor-pulpit (scena)', hotspotId: 'monitor', scene: true },
  { name: 'outlook-mail', hotspotId: 'outlook', nested: true },
  // Historia przeglądarki (feat/browser-evidence) - druga ikona pulpitu, zbliżenie z Zabierz/Odłóż jak outlook.
  { name: 'przegladarka-historia', hotspotId: 'przegladarka', nested: true },
  { name: 'tablica (korytarz)', hotspotId: 'tablica', block: 'korytarz' },
  { name: 'karteczka-bez-mediow', hotspotId: 'karteczka', extraQuery: 'stripMedia=1' },
];

async function waitForServer(url, what, timeoutMs = 60000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const ok = await fetch(url)
      .then((r) => r.ok)
      .catch(() => false);
    if (ok) return;
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Timeout: ${what}`);
}

function fail(message) {
  const error = new Error(message);
  error.isLayoutCheckFailure = true;
  throw error;
}

// Obrazy modułu (B-139): czekamy na `decode()` każdego obrazu z zasobów modułu, aż zbiór obrazów się ustabilizuje, zamiast jednorazowo
// czytać `complete && naturalWidth`. Przyczyna fałszywych m1 to wyścig testu z odtwarzaczem, nie błąd ładowania: część grafik montuje się
// albo zmienia `src` dopiero po pomiarze kontenera (orientacja - OSINT, omówienie na grafice, warianty pionowe), więc jednorazowy odczyt
// łapał obraz przed żądaniem albo w trakcie podmiany. Diagnoza: 10 przebiegów sekcji `module` pojedynczo - 0 błędów; 3×3 równolegle
// (obciążenie `next dev`) - 5 fałszywych m1, a dla zgłoszonych obrazów 0 błędów sieci i 0 odpowiedzi innych niż 200.
// Pętla: po dwóch klatkach zbieramy obrazy modułu jeszcze niesprawdzone (nowe albo ze zmienionym `src`) i dekodujemy je; koniec, gdy przez
// `quietMs` (400 ms) nie pojawia się nic nowego. Odrzucone `decode()` przy zmianie `src` w trakcie to podmiana, nie błąd - obraz idzie do następnej rundy. Zepsuty jest obraz,
// którego dekodowanie się nie udało (albo bez wymiarów) albo nie skończyło się w limicie; raport podaje stan obrazu i wpis Resource Timing.
async function brokenModuleImages(page, timeoutMs = 30000, quietMs = 400) {
  return page.evaluate(async ({ limit, QUIET_MS }) => {
    const deadline = performance.now() + limit;
    const moduleImages = () => [...document.querySelectorAll('img')].filter((img) => /(module-assets|\/assets\/)/.test(img.src));
    const nextFrames = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const decodeWithin = (img, ms) =>
      new Promise((resolve) => {
        const timer = setTimeout(() => resolve('timeout'), ms);
        img.decode().then(
          () => {
            clearTimeout(timer);
            resolve(null);
          },
          (error) => {
            clearTimeout(timer);
            resolve(String(error?.message ?? error));
          },
        );
      });
    const checked = new Map(); // img -> sprawdzony src
    const failures = new Map(); // img -> błąd (null = bez wymiarów)
    let quietSince = performance.now();
    for (;;) {
      await nextFrames();
      const pending = moduleImages().filter((img) => checked.get(img) !== img.src);
      if (pending.length === 0) {
        // Koniec dopiero po chwili bez nowych obrazów - grafika montowana po pomiarze kontenera też trafia do sprawdzenia.
        if (performance.now() - quietSince >= QUIET_MS || performance.now() >= deadline) break;
        continue;
      }
      const remaining = deadline - performance.now();
      if (remaining <= 0) {
        for (const img of pending) failures.set(img, 'timeout');
        break;
      }
      await Promise.all(
        pending.map(async (img) => {
          const src = img.src;
          const error = await decodeWithin(img, remaining);
          if (img.src !== src) return; // podmiana w trakcie - sprawdzimy nowe źródło w następnej rundzie
          checked.set(img, src);
          if (error !== null || img.naturalWidth === 0) failures.set(img, error);
          else failures.delete(img);
        }),
      );
      quietSince = performance.now();
    }
    return [...failures]
      .filter(([img]) => img.isConnected)
      .map(([img, error]) => {
        // Wpis Resource Timing - po pełnym adresie albo bez fragmentu (`#static` przy reduced-motion). Obraz zdjęty z DOM (np. awatar
        // zastąpiony inicjałami po błędzie) nie jest tu zgłaszany - tak jak przed B-139.
        const url = img.currentSrc || img.src;
        const timing = performance.getEntriesByName(url).at(-1) ?? performance.getEntriesByName(url.split('#')[0]).at(-1);
        return {
          src: img.src,
          error,
          complete: img.complete,
          timing: timing ? { status: timing.responseStatus ?? null, ms: Math.round(timing.duration) } : null,
        };
      });
  }, { limit: timeoutMs, QUIET_MS: quietMs });
}
const describeBroken = (broken) =>
  broken
    .map((b) => {
      const request = b.timing ? `żądanie: status ${b.timing.status ?? '?'}, ${b.timing.ms} ms` : 'brak wpisu Resource Timing';
      return `${b.src} (${b.error ?? 'bez wymiarów'}; complete=${b.complete}, ${request})`;
    })
    .join(', ');

// Przedmioty sceny (także zagnieżdżone) ze zbliżeniem-grafiką albo sceną zagnieżdżoną - do otwarcia przez `?hotspot=` (m5). Tekst na nich
// jest wpalony w grafikę (D-133, i18n-4), więc wystarczy, że grafika się ładuje; czytelność pilnuje kompozytor (scripts/content/scenes).
function hotspotsWithGraphic(block) {
  const items = [];
  for (const hotspot of block.hotspots ?? []) {
    if (hotspot.media?.kind === 'image' || hotspot.media?.kind === 'scene') items.push({ id: hotspot.id, nested: false });
    for (const inner of hotspot.media?.scene?.hotspots ?? []) if (inner.media?.kind === 'image') items.push({ id: inner.id, nested: true });
  }
  return items;
}

// (m9) Tekst dowodów (D-138): grafiki z kompozytora niosą `data-evidence="klucz:rozmiar ..."` (najmniejszy tekst elementów oznaczonych
// `evidence`, w px sceny). Tu przeliczamy go na px ekranu: rozmiar × (wyświetlona szerokość grafiki / szerokość viewBox), z uwzględnieniem
// `object-fit: contain` (obraz w pudełku o innych proporcjach). Tylko obrazy, które gracz CZYTA: bez tych pod nakładką (`aria-hidden`
// sceny przy otwartym zbliżeniu) i bez przezroczystych (`opacity: 0` - zewnętrzna grafika przy zbliżeniu zagnieżdżonym); rozmiar z układu
// (`offsetWidth`), nie z `getBoundingClientRect` - kamera zbliżenia powiększa scenę transformem (do 4×), co zawyżałoby wynik. Uwaga:
// `offsetWidth` pomija też transformy, które realnie zmieniają rozmiar (np. `scale(var(--fit))` okienek easter egga) - grafika z kluczem
// w takim kontenerze dałaby wynik zawyżony; dziś żadna tam nie trafia.
// Zwraca { sizes: [{ key, px, src }], failed: [src] } - `failed`: SVG modułu, którego nie udało się pobrać (błąd m9, nie cichy pominięty).
async function evidenceTextSizes(page) {
  return page.evaluate(async () => {
    window.__evidenceSvg ??= new Map();
    const hidden = (el) => {
      for (let node = el; node && node !== document.body; node = node.parentElement) {
        if (node.getAttribute('aria-hidden') === 'true' || getComputedStyle(node).opacity === '0') return true;
      }
      return false;
    };
    const sizes = [];
    const failed = [];
    for (const img of document.querySelectorAll('img')) {
      if (!/(module-assets|\/assets\/)/.test(img.src) || img.getClientRects().length === 0 || hidden(img)) continue;
      const src = img.currentSrc || img.src;
      if (!window.__evidenceSvg.has(src)) window.__evidenceSvg.set(src, await fetch(src).then((r) => (r.ok ? r.text() : null)).catch(() => null));
      const text = window.__evidenceSvg.get(src);
      if (text === null) {
        failed.push(src.split('/').pop());
        continue;
      }
      const head = text.match(/<svg\b[^>]*>/)?.[0] ?? '';
      const evidence = head.match(/data-evidence="([^"]*)"/)?.[1];
      const viewBox = head.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/);
      if (!evidence || !viewBox) continue;
      const [vbW, vbH] = [Number(viewBox[1]), Number(viewBox[2])];
      const shownWidth = Math.min(img.offsetWidth, (img.offsetHeight * vbW) / vbH);
      for (const pair of evidence.split(' ')) {
        const [key, size] = pair.split(':');
        sizes.push({ key, px: (Number(size) * shownWidth) / vbW, src: src.split('/').pop() });
      }
    }
    return { sizes, failed };
  });
}

// Klucze dowodów oczekiwane w module (m9): `data-evidence` plików grafik modułu użytych w module.json (klucze z assets.lock.json) -
// m9 nie może przejść dlatego, że niczego nie zmierzył (grafika niepokazana, adres spoza wzorca, nieudane pobranie).
function expectedEvidenceKeys(slug) {
  const dir = moduleDir(slug);
  const lockPath = join(dir, 'assets.lock.json');
  if (!existsSync(lockPath)) return new Set();
  const moduleText = readFileSync(join(dir, 'module.json'), 'utf8');
  const keys = new Set();
  for (const entry of Object.values(JSON.parse(readFileSync(lockPath, 'utf8')).entries ?? {})) {
    // Tylko SVG z kompozytora niosą `data-evidence`. Scena ze zdjęciami (D-208, WebP z photo-fill.ts - moduł 4 `skutki`) nie jest mierzona
    // w m9: tekst pilnuje kompozytor na SVG tej samej sceny (`minTextPx: 16`, te same proporcje), luka opisana w B-186.
    if (!entry.original?.endsWith('.svg') || !moduleText.includes(entry.key)) continue;
    const file = join(dir, 'assets', entry.original);
    if (!existsSync(file)) continue;
    const evidence = readFileSync(file, 'utf8').match(/<svg\b[^>]*data-evidence="([^"]*)"/)?.[1];
    for (const pair of evidence?.split(' ') ?? []) keys.add(pair.split(':')[0]);
  }
  return keys;
}

async function boxOf(page, selector) {
  const box = await page.locator(selector).first().boundingBox();
  if (!box) fail(`Nie znaleziono elementu "${selector}" albo jest niewidoczny.`);
  return box;
}

async function checkNoPageScroll(page, label) {
  const { scrollHeight, scrollWidth, innerHeight, innerWidth } = await page.evaluate(() => ({
    scrollHeight: document.documentElement.scrollHeight,
    scrollWidth: document.documentElement.scrollWidth,
    innerHeight: window.innerHeight,
    innerWidth: window.innerWidth,
  }));
  if (scrollHeight > innerHeight || scrollWidth > innerWidth) {
    fail(`${label}: (a) strona się przewija - scrollHeight=${scrollHeight} innerHeight=${innerHeight}, scrollWidth=${scrollWidth} innerWidth=${innerWidth}.`);
  }
}

function contains(outer, inner) {
  return (
    inner.x >= outer.x - 0.5 &&
    inner.y >= outer.y - 0.5 &&
    inner.x + inner.width <= outer.x + outer.width + 0.5 &&
    inner.y + inner.height <= outer.y + outer.height + 0.5
  );
}

// Zbliżenie przedmiotu (D-086) - (b-d) z komentarza na górze pliku. Grafika: ostatni widoczny element treści zbliżenia (dla
// przedmiotu w scenie zagnieżdżonej - jego zbliżenie, nie pulpit pod spodem), dla sceny zagnieżdżonej - pudełko pulpitu.
async function checkZoomFits(page, testCase, label) {
  const viewport = page.viewportSize();
  const viewportBox = { x: 0, y: 0, width: viewport.width, height: viewport.height };
  const zoomBox = await boxOf(page, '[data-testid="scene-zoom"]');
  const contentAreaBox = await boxOf(page, '[data-testid="player-content-area"]');
  const frameBox = await boxOf(page, '.player-frame');
  if (!contains(contentAreaBox, zoomBox) || !contains(viewportBox, zoomBox)) {
    fail(`${label}: (b) nakładka zbliżenia poza obszarem bloku/viewportem - nakładka=${JSON.stringify(zoomBox)} obszar=${JSON.stringify(contentAreaBox)}.`);
  }

  const dialog = page.getByRole('dialog');
  const graphic = testCase.scene
    ? dialog.locator('.hotspot-nested-scene-box')
    : dialog.getByTestId('scene-zoom-graphic').last().locator(':scope > img, :scope > div, :scope > p, :scope > [role="region"]').first();
  const graphicBox = await graphic.boundingBox();
  if (!graphicBox || graphicBox.height <= 0) fail(`${label}: (c) grafika zbliżenia niewidoczna albo zerowej wysokości - ${JSON.stringify(graphicBox)}.`);
  if (!contains(zoomBox, graphicBox)) fail(`${label}: (c) grafika wychodzi poza nakładkę - grafika=${JSON.stringify(graphicBox)} nakładka=${JSON.stringify(zoomBox)}.`);
  // Okno na ekranie komputera (przedmiot sceny zagnieżdżonej, D-104: ZoomImage `wide`, max 94%) - przy szerszej scenie na komputerze (D-273)
  // ogranicza je szerokość, więc limit jak w komponencie; pozostałe zbliżenia 88%.
  const limit = testCase.nested ? 0.94 : 0.88;
  if (graphicBox.height > zoomBox.height * limit + 1 || graphicBox.width > zoomBox.width * limit + 1) {
    fail(`${label}: (c) grafika większa niż ${Math.round(limit * 100)}% nakładki - grafika=${graphicBox.width}x${graphicBox.height} nakładka=${zoomBox.width}x${zoomBox.height}.`);
  }

  const buttons = await dialog.getByRole('button').all();
  const names = [];
  for (const button of buttons) {
    if ((await button.getAttribute('data-testid'))?.startsWith('hotspot-overlay-')) continue; // przedmioty sceny zagnieżdżonej - (h)
    const box = await button.boundingBox();
    if (!box) continue;
    const name = (await button.getAttribute('aria-label')) ?? (await button.textContent())?.trim() ?? '?';
    names.push(name);
    if (!contains(zoomBox, box) || !contains(frameBox, box) || !contains(viewportBox, box)) {
      fail(`${label}: (d) przycisk "${name}" wychodzi poza nakładkę/ramkę/viewport - przycisk=${JSON.stringify(box)} nakładka=${JSON.stringify(zoomBox)}.`);
    }
    if (box.height < 44 - 0.5) fail(`${label}: (d) przycisk "${name}" ma ${box.height}px wysokości (<44px).`);
  }
  // Przy zwykłym przedmiocie jedynym przyciskiem jest „Zamknij” (D-187, zamiast Zabierz/Odłóż).
  const expected = testCase.scene ? ['Wróć'] : ['Zamknij'];
  for (const name of expected) if (!names.includes(name)) fail(`${label}: (d) brak przycisku "${name}" (są: ${names.join(', ')}).`);
  return names;
}

// (k) Kamera: środek klikniętego przedmiotu (sceny głównej) w środku nakładki - przedmiot "podjechał" na środek widoku.
async function checkCameraCentersItem(page, hotspotId, label) {
  const zoomBox = await boxOf(page, '[data-testid="scene-zoom"]');
  const itemBox = await page.getByTestId(`hotspot-overlay-${hotspotId}`).first().boundingBox();
  if (!itemBox) fail(`${label}: (k) przedmiot "${hotspotId}" niewidoczny.`);
  const dx = itemBox.x + itemBox.width / 2 - (zoomBox.x + zoomBox.width / 2);
  const dy = itemBox.y + itemBox.height / 2 - (zoomBox.y + zoomBox.height / 2);
  if (Math.abs(dx) > 2 || Math.abs(dy) > 2) fail(`${label}: (k) środek przedmiotu przesunięty względem środka nakładki o (${dx.toFixed(1)}, ${dy.toFixed(1)})px.`);
  // Pudełko sceny w obu wariantach (poziomy .scene-box, pionowy D-116 .briefing-scene-box) ma data-scene-variant.
  const transform = await page.locator('[data-scene-variant]').first().evaluate((el) => getComputedStyle(el).transform);
  if (!transform || transform === 'none') fail(`${label}: (k) pudełko sceny bez transformu kamery.`);
}

// (e) Scena GŁÓWNA (nie karta) mieści się w obszarze bloku, bez paska przewijania w tym obszarze - hotfix
// fix/player-scene-fit/B-100. Sprawdzane raz na viewport, PRZED otwarciem jakiejkolwiek karty hotspotu.
async function checkMainSceneFits(page, label) {
  const sceneArea = page.getByTestId('player-content-area');
  const { scrollHeight, clientHeight, scrollWidth, clientWidth } = await sceneArea.evaluate((el) => ({
    scrollHeight: el.scrollHeight,
    clientHeight: el.clientHeight,
    scrollWidth: el.scrollWidth,
    clientWidth: el.clientWidth,
  }));
  if (scrollHeight > clientHeight || scrollWidth > clientWidth) {
    fail(`${label}: (e) obraz sceny głównej nie mieści się w obszarze bloku - scrollHeight=${scrollHeight} clientHeight=${clientHeight}, scrollWidth=${scrollWidth} clientWidth=${clientWidth}.`);
  }
}

// Nazwa zrzutu przypadku ekranu startu/końca: moduł z zapytania, okładka, pseudo-język - dwa moduły z okładką nie nadpisują sobie zrzutów.
function caseShotName(testCase) {
  const slug = new URLSearchParams(testCase.query).get('module') ?? 'modul';
  return `${slug}-${testCase.cover ? 'okladka' : 'bez-okladki'}${testCase.query.includes('pseudo') ? '-xx' : ''}`;
}

async function shot(page, name) {
  await mkdir(OUT_DIR, { recursive: true });
  const path = join(OUT_DIR, `${name}.png`);
  await page.screenshot({ path });
  return path;
}

// (844x390, "telefon w poziomie") hasTouch:true na kontekście MA sprawić, że (pointer: coarse) faktycznie
// pasuje - bez tego sprawdzenia zmiana emulacji w przyszłej wersji Playwrighta po cichu wyłączyłaby testowaną
// gałąź globals.css (trzecia runda code review), a skrypt nadal zielono przechodziłby zwykłą, wyśrodkowaną ramkę
// biurkową zamiast pełnoekranowej ramki telefonu.
async function checkPointerCoarse(page, label) {
  const coarse = await page.evaluate(() => window.matchMedia('(pointer: coarse)').matches);
  if (!coarse) fail(`${label}: (pointer: coarse) nie pasuje mimo hasTouch:true - viewport NIE wchodzi w tryb "telefon w poziomie" (globals.css).`);
}

// (f) Telefon w pionie: scena panuje WYŁĄCZNIE w poziomie - .scene-pan-container (ScenePanContainer.tsx) musi mieć
// scrollWidth>clientWidth (panorama faktycznie włączona przez formułę "fit-height" w globals.css, nie cichy
// fallback do "contain" - w tym drugim przypadku scrollWidth==clientWidth i cała reszta sprawdzeń panoramy (g-i
// część) nie miałaby sensu) i scrollHeight<=clientHeight (bez przewijania w pionie - to strona/karta ma się
// przewijać, nie sama scena).
// Wariant pionowy sceny (D-116): (p1) grafika pionowa załadowana, bez panoramy (nic do przewinięcia w poziomie ani w pionie); (p2) scena
// w całości w obszarze sceny; (p3) KAŻDY przedmiot w całości w scenie i w oknie - widoczny bez przewijania.
async function checkPortraitSceneAllVisible(page, label) {
  // Grafika pionowa wczytana, zanim cokolwiek zmierzymy (pod obciążeniem `next dev` w pełnym przebiegu potrafi dojść później - jak B-139);
  // brak w limicie czasu - p1 niżej zgłosi błąd z wymiarami.
  await page
    .waitForFunction(() => {
      const img = document.querySelector('[data-scene-variant="portrait"] img');
      return !!img && img.complete && img.naturalWidth > 0;
    }, undefined, { timeout: 15000 })
    .catch(() => {});
  const info = await page.evaluate(() => {
    const box = document.querySelector('[data-scene-variant="portrait"]');
    const view = box?.parentElement?.parentElement;
    const rect = (el) => {
      const r = el.getBoundingClientRect();
      return { x: r.left, y: r.top, width: r.width, height: r.height };
    };
    const img = box?.querySelector('img');
    const scrollers = [...document.querySelectorAll('[data-testid="player-content-area"] *')].filter(
      (el) => el.scrollWidth > el.clientWidth + 1 && ['auto', 'scroll'].includes(getComputedStyle(el).overflowX),
    );
    return {
      exists: !!box,
      portraitImage: !!img && img.naturalWidth > 0 && img.naturalHeight > img.naturalWidth,
      image: img ? { src: img.currentSrc || img.src, complete: img.complete, w: img.naturalWidth, h: img.naturalHeight } : null,
      variant: document.querySelector('[data-scene-variant]')?.getAttribute('data-scene-variant') ?? null,
      box: box ? rect(box) : null,
      view: view ? rect(view) : null,
      panContainer: !!document.querySelector('.scene-pan-edge, .scene-pan-hint'),
      scrollers: scrollers.length,
      hotspots: box ? [...box.querySelectorAll('.scene-hotspot')].map((el) => ({ id: el.dataset.testid, ...rect(el) })) : [],
      viewport: { x: 0, y: 0, width: innerWidth, height: innerHeight },
    };
  });
  if (!info.exists || !info.portraitImage) {
    fail(`${label}: (p1) brak wariantu pionowego albo grafika nie jest pionowa (wariant: ${info.variant}, obraz: ${JSON.stringify(info.image)}).`);
  }
  if (info.panContainer || info.scrollers > 0) fail(`${label}: (p1) panorama/przewijanie w wariancie pionowym (pan=${info.panContainer}, przewijane=${info.scrollers}).`);
  if (!contains(info.view, info.box)) fail(`${label}: (p2) scena ${JSON.stringify(info.box)} poza obszarem sceny ${JSON.stringify(info.view)}.`);
  for (const h of info.hotspots) {
    if (!contains(info.box, h) || !contains(info.viewport, h)) fail(`${label}: (p3) przedmiot ${h.id} poza sceną/oknem - ${JSON.stringify(h)}.`);
  }
  if (info.hotspots.length === 0) fail(`${label}: (p3) brak przedmiotów w scenie.`);
}

async function checkScenePansHorizontallyOnly(page, label) {
  const box = page.locator('.scene-pan-container').first();
  const { scrollWidth, clientWidth, scrollHeight, clientHeight } = await box.evaluate((el) => ({
    scrollWidth: el.scrollWidth,
    clientWidth: el.clientWidth,
    scrollHeight: el.scrollHeight,
    clientHeight: el.clientHeight,
  }));
  if (scrollWidth <= clientWidth + 1) {
    fail(`${label}: (f) panorama się nie włączyła - .scene-pan-container scrollWidth=${scrollWidth} clientWidth=${clientWidth} (oczekiwano overflow).`);
  }
  if (scrollHeight > clientHeight + 1) {
    fail(`${label}: (f) scena przewija się w PIONIE - scrollHeight=${scrollHeight} clientHeight=${clientHeight} (panorama ma być wyłącznie pozioma).`);
  }
}

// (g) Startowa pozycja panoramy - scrollLeft po starcie ma odpowiadać data-initial-pan-x (fraction 0..1), które
// ScenePanContainer.tsx SAM ustawił na sobie po zmierzeniu WŁASNEGO scrollWidth/clientWidth - to sprawdzenie NIE
// duplikuje formuły centroidu hotspotów (computeHotspotCentroid, SceneHotspotsBlock.tsx) w tym skrypcie, tylko
// potwierdza, że kontener zastosował wartość, którą sam wyliczył.
async function checkInitialPanX(page, label) {
  const box = page.locator('.scene-pan-container').first();
  const { scrollLeft, scrollWidth, clientWidth, initialPanX } = await box.evaluate((el) => ({
    scrollLeft: el.scrollLeft,
    scrollWidth: el.scrollWidth,
    clientWidth: el.clientWidth,
    initialPanX: Number(el.dataset.initialPanX),
  }));
  const expected = initialPanX * (scrollWidth - clientWidth);
  if (Math.abs(scrollLeft - expected) > 2) {
    fail(`${label}: (g) startowy scrollLeft=${scrollLeft} nie odpowiada data-initial-pan-x=${initialPanX} (oczekiwano ~${expected.toFixed(1)}).`);
  }
}

// (h) Touch target >=44x44px (WCAG 2.5.5/2.5.8) - każdy hotspot na scenie głównej, niezależnie od tego, czy jest
// akurat widoczny w scrollowanym obszarze (boundingBox Playwrighta liczy rzeczywisty rozmiar niezależnie od tego,
// czy element jest w danej chwili przescrollowany poza widok - CSS min-width/height, globals.css, obowiązuje
// zawsze, nie tylko dla widocznej części panoramy).
async function checkTouchTargetSize(page, label) {
  const buttons = await page.locator('[data-testid^="hotspot-overlay-"]').all();
  if (buttons.length === 0) fail(`${label}: (h) nie znaleziono żadnego hotspotu na scenie.`);
  for (const button of buttons) {
    // Wariant pionowy sceny (D-116): cel dotyku to niewidoczne pole [data-hit] wokół drobnego przedmiotu, jeśli jest.
    const hit = button.locator('[data-hit]');
    const box = (await hit.count()) > 0 ? await hit.boundingBox() : await button.boundingBox();
    if (!box) continue;
    if (box.width < 44 || box.height < 44) {
      const name = await button.getAttribute('aria-label');
      fail(`${label}: (h) hotspot "${name}" ma cel dotyku ${box.width}x${box.height}px (<44x44px).`);
    }
  }
}

// (j) Cienie krawędzi panoramy i podpowiedź "przesuń" NIE przewijają się razem ze sceną (kod review - realny bug:
// pierwsza wersja miała je jako dzieci PRZEWIJANEGO kontenera zamiast osobnej, nieprzewijanej ramki dookoła niego,
// więc po starcie ze scrollLeft>0 wypadały w złym miejscu/poza ekranem) - ich bounding boxy muszą mieścić się w
// całości wewnątrz viewportu, niezależnie od aktualnej pozycji panoramy.
async function checkPanoramaChromeInViewport(page, label) {
  const viewport = page.viewportSize();
  const selectors = ['.scene-pan-edge--right', '.scene-pan-hint'];
  for (const selector of selectors) {
    const locator = page.locator(selector).first();
    if ((await locator.count()) === 0) continue; // prawy cień/podpowiedź mogą nie istnieć (canPan=false) - pomijamy.
    const box = await locator.boundingBox();
    if (!box) continue; // element w DOM, ale niewidoczny (np. opacity:0 - cień jeszcze nieujawniony) - nic do sprawdzenia.
    if (box.x < -0.5 || box.x + box.width > viewport.width + 0.5) {
      fail(`${label}: (j) "${selector}" wychodzi poza szerokość viewportu (x=${box.x}, width=${box.width}, viewport=${viewport.width}) - podejrzenie, że przewija się razem ze sceną.`);
    }
  }
}

// (j) Lista pytań (DialogueBlock.tsx, "Pytania do zadania") w CAŁOŚCI wewnątrz .player-frame ORAZ wewnątrz
// player-content-area (kod review: .player-frame nie odzwierciedla faktycznego przycinania - to
// player-content-area ma `overflow-clip`, więc TO ono jest granicą, która realnie obcina/ukrywa treść; sprawdzamy
// OBA, żeby regres w którymkolwiek złapał test). Sprawdzane na starcie rozmowy (wszystkie chipy naraz, najtrudniejszy
// przypadek). Lista może nie istnieć w DOM wcale (wszystkie pytania już zadane) - to nie jest błąd tego sprawdzenia,
// po prostu nic do sprawdzenia.
async function checkQuestionListVisible(page, label) {
  const list = page.getByRole('list', { name: 'Pytania do zadania' });
  if ((await list.count()) === 0) return;
  const frameBox = await boxOf(page, '.player-frame');
  const contentAreaBox = await boxOf(page, '[data-testid="player-content-area"]');
  const box = await list.first().boundingBox();
  if (!box) fail(`${label}: (j) lista pytań istnieje w DOM, ale nie jest widoczna.`);
  if (!contains(frameBox, box)) {
    fail(`${label}: (j) lista pytań ("Pytania do zadania") wychodzi poza ramkę odtwarzacza - lista=${JSON.stringify(box)} ramka=${JSON.stringify(frameBox)}.`);
  }
  if (!contains(contentAreaBox, box)) {
    fail(`${label}: (j) lista pytań wychodzi poza obszar bloku (player-content-area, overflow-clip) - lista=${JSON.stringify(box)} obszar=${JSON.stringify(contentAreaBox)}.`);
  }
}

// (l) Wątek (DialogueBlock.tsx, role="log"/aria-label="Historia rozmowy") faktycznie przewija się WEWNĘTRZNIE
// (scrollHeight>clientHeight - dowód, że test wygenerował więcej wiadomości niż mieści się na ekranie, inaczej
// pozostałe sprawdzenia przechodziłyby trywialnie na krótkiej treści) i BEZ ZBĘDNEGO OPÓŹNIENIA kończy przewinięty
// BLISKO DOŁU (odległość <=STICK_TO_BOTTOM_THRESHOLD_PX z DialogueBlock.tsx) - to sprawdzenie w PRAWDZIWEJ
// przeglądarce złapałoby regres autoprzewijania (np. wyścig ze `scrollTo({behavior:'smooth'})`, kod review), którego
// jsdom (testy jednostkowe) nie jest w stanie zaobserwować (nie liczy layoutu/animacji scrolla). POLLING zamiast
// jednorazowego odczytu po stałym `waitForTimeout` (kod review, druga runda: stałe opóźnienie jest niestabilne -
// ostatnie kliknięcie odpala `scrollTo({behavior:'smooth'})`, którego czas trwania w Chromium zależy od dystansu i
// wydajności maszyny, więc mogła nie zdążyć dobiec końca w 200ms na wolniejszym CI).
async function checkThreadScrolledToBottom(page, label, timeoutMs = 5000) {
  const log = page.getByRole('log', { name: 'Historia rozmowy' });
  const first = await log.evaluate((el) => ({ scrollHeight: el.scrollHeight, clientHeight: el.clientHeight }));
  if (first.scrollHeight <= first.clientHeight + 1) {
    fail(`${label}: (l) wątek NIE przewija się wewnętrznie (scrollHeight=${first.scrollHeight}, clientHeight=${first.clientHeight}) - test nie wygenerował dość wiadomości, żeby sprawdzić autoprzewijanie.`);
  }
  const start = Date.now();
  let last;
  do {
    last = await log.evaluate((el) => ({ scrollHeight: el.scrollHeight, clientHeight: el.clientHeight, scrollTop: el.scrollTop }));
    const distanceFromBottom = last.scrollHeight - last.scrollTop - last.clientHeight;
    if (distanceFromBottom <= 80) return;
    await page.waitForTimeout(50);
  } while (Date.now() - start < timeoutMs);
  const distanceFromBottom = last.scrollHeight - last.scrollTop - last.clientHeight;
  fail(`${label}: (l) wątek nie przewinął się do najnowszej wiadomości w ciągu ${timeoutMs}ms - odległość od dołu ${distanceFromBottom}px (>80px).`);
}

// Komunikator (D-087): rozmówca "pisze" przed każdą kwestią - `data-typing` na wątku mówi, czy właśnie pisze.
async function waitChatIdle(page) {
  await page.locator('[role="log"][data-typing="false"]').waitFor({ timeout: 20000 });
}

// Klika NAJWYŻEJ `maxQuestions` kolejnych dostępnych pytań, za każdym razem czekając, aż rozmówca skończy pisać (wszystkie kwestie
// pytania). `stopWhileTyping`: po ostatnim kliknięciu NIE czeka - stan pośredni ze wskaźnikiem pisania. Kończy wcześniej, gdy lista
// "Pytania do zadania" znika z DOM (wszystkie zadane).
async function clickSomeDialogueQuestions(page, maxQuestions, { stopWhileTyping = false } = {}) {
  const questionList = page.getByRole('list', { name: 'Pytania do zadania' });
  for (let asked = 0; asked < maxQuestions; asked += 1) {
    await waitChatIdle(page);
    if ((await questionList.count()) === 0) return;
    const chips = questionList.getByRole('button');
    if ((await chips.count()) === 0) return;
    await chips.first().click();
    if (stopWhileTyping && asked === maxQuestions - 1) {
      await page.getByTestId('dialogue-typing').waitFor();
      return;
    }
  }
  await waitChatIdle(page);
}

// (g2) Kolumna wątku: max 760 px i wyśrodkowana w wątku (tolerancja na pasek przewijania); wskaźnik pisania (gdy jest) w obszarze
// wątku; chipy nieaktywne (aria-disabled), gdy rozmówca pisze.
async function checkChatColumn(page, label) {
  const log = await boxOf(page, '[role="log"]');
  const thread = await boxOf(page, '[data-testid="dialogue-thread"]');
  if (thread.width > 760 + 0.5) fail(`${label}: (g2) kolumna wątku ma ${thread.width}px (> 760px).`);
  if (log.height < 80) fail(`${label}: (g2) wątek ma tylko ${log.height}px wysokości (< 80px) - rozmowy nie widać.`);
  const left = thread.x - log.x;
  const right = log.x + log.width - (thread.x + thread.width);
  if (Math.abs(left - right) > 20) fail(`${label}: (g2) kolumna wątku nie jest wyśrodkowana (lewy margines ${left.toFixed(1)}px, prawy ${right.toFixed(1)}px).`);
  const typing = page.getByTestId('dialogue-typing');
  if ((await typing.count()) > 0) {
    // Chipy od razu po wykryciu wskaźnika (krótka kwestia może skończyć się "pisać" w czasie czekania na przewinięcie niżej).
    for (const chip of await page.getByRole('list', { name: 'Pytania do zadania' }).getByRole('button').all()) {
      if ((await typing.count()) === 0) break;
      if ((await chip.getAttribute('aria-disabled')) !== 'true') fail(`${label}: (g2) chip "${await chip.textContent()}" aktywny, gdy rozmówca pisze.`);
    }
    // Autoprzewijanie (smooth) do wskaźnika może jeszcze trwać - do 3 s na dojechanie, zanim zmierzymy.
    await page
      .waitForFunction(
        () => {
          const logEl = document.querySelector('[role="log"]');
          const typingEl = document.querySelector('[data-testid="dialogue-typing"]');
          if (!logEl || !typingEl) return true;
          return typingEl.getBoundingClientRect().bottom <= logEl.getBoundingClientRect().bottom + 0.5;
        },
        undefined,
        { timeout: 3000 },
      )
      .catch(() => {});
    const box = await typing.boundingBox();
    // Wskaźnik mógł w międzyczasie zniknąć (kwestia przyszła) - wtedy nie ma czego mierzyć.
    if (box && !contains(log, box)) fail(`${label}: (g2) wskaźnik pisania poza wątkiem - ${JSON.stringify(box)}, wątek=${JSON.stringify(log)}.`);
  }
}

// Klika WSZYSTKIE dostępne pytania rozmowy po kolei - generuje realną, długą rozmowę (>=8 wiadomości dla
// rozmowa-anna, 5 pytań) do sprawdzenia (k)/(l) niżej.
async function clickAllDialogueQuestions(page) {
  const questionList = page.getByRole('list', { name: 'Pytania do zadania' });
  // Limit iteracji jako zabezpieczenie przed nieskończoną pętlą, gdyby stan się kiedyś nie zgadzał (nigdy nie
  // powinien zostać osiągnięty - rozmowa-anna ma dziś 5 pytań).
  for (let guard = 0; guard < 50; guard += 1) {
    if ((await questionList.count()) === 0) return;
    const chips = questionList.getByRole('button');
    if ((await chips.count()) === 0) return;
    await clickSomeDialogueQuestions(page, 1);
  }
  fail('clickAllDialogueQuestions: przekroczono limit iteracji - podejrzenie nieskończonej pętli.');
}

// BRIEFING (D-081), dla każdego kroku: (m) strona się nie przewija, obszar bloku (overflow-clip) nie przewija się, a
// odprawa nie ma poziomego przewijania (przewija się - jeśli w ogóle - tylko w pionie, wewnątrz siebie); (n) przycisk kroku
// po przewinięciu do niego leży w CAŁOŚCI w obszarze bloku i w ramce (osiągalny, nie przycięty przez overflow-clip);
// (o) górny pasek ma wyłącznie X i postęp (D-162: bez „Pomiń odprawę”, Notatnika i pełnego ekranu) i nie wypycha treści poza siebie.
// Wraca też nazwę kroku, który przewija się wewnętrznie (informacyjnie).
async function checkBriefingStep(page, cta, label) {
  await checkNoPageScroll(page, label);
  await checkMainSceneFits(page, label);
  const briefing = page.getByTestId('briefing-block');
  const { scrollWidth, clientWidth, scrollHeight, clientHeight } = await briefing.evaluate((el) => ({
    scrollWidth: el.scrollWidth,
    clientWidth: el.clientWidth,
    scrollHeight: el.scrollHeight,
    clientHeight: el.clientHeight,
  }));
  if (scrollWidth > clientWidth + 1) fail(`${label}: (m) odprawa przewija się w poziomie - scrollWidth=${scrollWidth} clientWidth=${clientWidth}.`);

  // D-086: jedynym przyciskiem kroku jest przedmiot na scenie (bez osobnego cta pod sceną).
  const button = page.getByRole('button', { name: cta, exact: true });
  if ((await button.count()) !== 1) fail(`${label}: (n) oczekiwany dokładnie jeden przycisk "${cta}" (przedmiot), jest ${await button.count()}.`);
  if ((await button.getAttribute('data-testid')) !== 'briefing-hotspot') fail(`${label}: (n) "${cta}" nie jest przedmiotem na scenie.`);
  await button.scrollIntoViewIfNeeded();
  const buttonBox = await button.boundingBox();
  if (!buttonBox) fail(`${label}: (n) przycisk "${cta}" niewidoczny.`);
  const contentAreaBox = await boxOf(page, '[data-testid="player-content-area"]');
  const frameBox = await boxOf(page, '.player-frame');
  if (!contains(contentAreaBox, buttonBox) || !contains(frameBox, buttonBox)) {
    fail(`${label}: (n) przycisk "${cta}" wychodzi poza obszar bloku/ramkę - przycisk=${JSON.stringify(buttonBox)} obszar=${JSON.stringify(contentAreaBox)}.`);
  }

  const topbar = page.locator('.player-topbar');
  const topbarControls = await topbar.locator('a, button').count();
  if (topbarControls !== 1) fail(`${label}: (o) w górnym pasku ${topbarControls} kontrolek zamiast samego X (D-162).`);
  const topbarOverflow = await topbar.evaluate((el) => el.scrollWidth - el.clientWidth);
  if (topbarOverflow > 1) fail(`${label}: (o) górny pasek przepełniony w poziomie o ${topbarOverflow}px.`);
  return scrollHeight > clientHeight + 1;
}

// Sceny odprawy (D-084), dla każdego widoku: (v) obraz sceny załadowany (lokalne assets/ przez /dev/module-assets) i to ten
// właściwy (faza teczki), z #static przy reduced-motion; (w) scena w CAŁOŚCI w obszarze bloku, a krok ze sceną nie
// przewija się wcale; (x) każdy tekst/slot (FitText) bez przepełnienia i w granicach sceny; (y) dymek rozmowy w prawej połowie
// sceny (x >= 45%) i bez części wspólnej z telefonem (lewa część sceny, x < 40%); pasek tekstu nad hotspotem telefonu, bez
// części wspólnej; (z) hotspot (gdy jest) w scenie.
async function checkBriefingScene(page, view, label, expectPortrait = false) {
  const scene = page.getByTestId('briefing-scene');
  const sceneBox = await boxOf(page, '[data-testid="briefing-scene"]');
  // (v') Orientacja sceny (D-098): telefon w pionie - pionowa grafika (*-pion.svg, 9:16); poziomo - scena 16:9 jak dotąd.
  const orientation = await scene.getAttribute('data-orientation');
  if (orientation !== (expectPortrait ? 'portrait' : 'landscape')) fail(`${label}: (v') scena "${orientation}" zamiast "${expectPortrait ? 'portrait' : 'landscape'}".`);
  const ratio = sceneBox.width / sceneBox.height;
  if (Math.abs(ratio - (expectPortrait ? 9 / 16 : 16 / 9)) > 0.03) fail(`${label}: (v') proporcje sceny ${ratio.toFixed(3)}.`);
  const contentAreaBox = await boxOf(page, '[data-testid="player-content-area"]');
  if (!contains(contentAreaBox, sceneBox)) fail(`${label}: (w) scena wychodzi poza obszar bloku - scena=${JSON.stringify(sceneBox)} obszar=${JSON.stringify(contentAreaBox)}.`);
  const briefingScroll = await page.getByTestId('briefing-block').evaluate((el) => el.scrollHeight - el.clientHeight);
  if (briefingScroll > 1) fail(`${label}: (w) krok ze sceną przewija się o ${briefingScroll}px.`);
  if (view.phase && (await scene.getAttribute('data-phase')) !== view.phase) fail(`${label}: (v) faza teczki inna niż "${view.phase}".`);

  const visibleImage = await scene.evaluate((el) => {
    const images = [...el.querySelectorAll('img')].filter((img) => getComputedStyle(img).opacity !== '0');
    const top = images[images.length - 1];
    return top ? { src: top.getAttribute('src'), loaded: top.complete && top.naturalWidth > 0 } : null;
  });
  if (!visibleImage?.loaded) fail(`${label}: (v) obraz sceny się nie załadował - ${JSON.stringify(visibleImage)}.`);
  const expectedImage = expectPortrait ? `${view.image}-pion` : `${view.image}.`;
  if (!visibleImage.src.includes(expectedImage)) fail(`${label}: (v) widoczny obraz "${visibleImage.src}" zamiast "${expectedImage}".`);
  if (!visibleImage.src.endsWith('#static')) fail(`${label}: (v) reduced-motion, a obraz sceny bez #static: ${visibleImage.src}.`);

  const rel = (box) => ({ x: ((box.x - sceneBox.x) / sceneBox.width) * 100, y: ((box.y - sceneBox.y) / sceneBox.height) * 100, right: ((box.x + box.width - sceneBox.x) / sceneBox.width) * 100, bottom: ((box.y + box.height - sceneBox.y) / sceneBox.height) * 100 });
  const overlaps = (a, b) => a.x < b.right && b.x < a.right && a.y < b.bottom && b.y < a.bottom;
  for (const testId of view.fits) {
    const element = page.getByTestId(testId);
    if ((await element.count()) !== 1) fail(`${label}: (x) brak elementu "${testId}" na scenie.`);
    const box = await element.boundingBox();
    if (!box || !contains(sceneBox, box)) fail(`${label}: (x) "${testId}" poza sceną - ${JSON.stringify(box)} scena=${JSON.stringify(sceneBox)}.`);
    const overflow = await element.evaluate((el) => ({
      x: el.scrollWidth - el.clientWidth,
      y: el.scrollHeight - el.clientHeight,
      font: parseFloat(getComputedStyle(el).fontSize),
      visible: getComputedStyle(el).overflow === 'visible',
    }));
    // D-103: tekst na czytelnym minimum (FitText minPx, >= 15 px) może być wyższy niż niski slot - jest wtedy widoczny w całości
    // (overflow visible, pudełko elementu i tak musi leżeć w scenie - wyżej). Szerokość zawsze musi się mieścić.
    const readableOverflow = overflow.visible && overflow.font >= 14.9 && overflow.y <= overflow.font * 0.5;
    if (overflow.x > 1 || (overflow.y > 1 && !readableOverflow)) fail(`${label}: (x) "${testId}" przepełniony (x=${overflow.x}px, y=${overflow.y}px, czcionka ${overflow.font}px).`);
    if (testId === 'briefing-bubble') {
      const r = rel(box);
      if (orientation === 'portrait') {
        // Scena pionowa (D-098): dymek komisarza w dolnej części sceny (y >= 62%), pod telefonem; nachodzenie na słuchawkę - `clear` niżej.
        if (r.y < 62 - 0.5) fail(`${label}: (y) dymek zaczyna się na ${r.y.toFixed(1)}% wysokości pionowej sceny (ma być >= 62%).`);
      } else {
        if (r.x < 45 - 0.5) fail(`${label}: (y) dymek zaczyna się na ${r.x.toFixed(1)}% szerokości sceny (ma być >= 45%).`);
        if (overlaps(r, { x: 0, y: 0, right: 40, bottom: 100 })) fail(`${label}: (y) dymek nachodzi na telefon (lewa część sceny).`);
      }
    }
  }
  const hotspotBox = await page.getByTestId('briefing-hotspot').boundingBox();
  if (!hotspotBox || !contains(sceneBox, hotspotBox)) fail(`${label}: (z) przedmiot poza sceną - ${JSON.stringify(hotspotBox)}.`);
  for (const testId of view.clear) {
    if (overlaps(rel(await page.getByTestId(testId).boundingBox()), rel(hotspotBox))) fail(`${label}: (y) "${testId}" nachodzi na przedmiot "${view.item}".`);
  }
}

// Przejście przez kroki odprawy (sceny D-084) z pomiarem każdego widoku. Przedmiot ostatniego kroku to akcja (D-106): aktywuje „Dalej”
// w pasku, nie zapisuje bloku - sprawdzamy, że po nim jest dokładnie jeden, aktywny „Dalej” (w pasku), i na nim kończymy.
async function walkBriefing(page, viewport, pageErrors, expectPortrait) {
  await page.goto(`${WEB}/dev/player-harness?block=odprawa`);
  await page.getByTestId('briefing-block').waitFor();
  for (const [index, view] of BRIEFING_SCENE_VIEWS.entries()) {
    const { item: cta } = view;
    const label = `${viewport.name} / odprawa widok ${index + 1} (${cta})`;
    await page.getByRole('button', { name: cta, exact: true }).waitFor();
    // Obraz sceny i dopasowanie tekstu (ResizeObserver) - chwila na załadowanie przed pomiarem.
    await page.waitForFunction(() => [...document.querySelectorAll('[data-testid="briefing-scene"] img')].every((img) => img.complete));
    await page.waitForTimeout(150);
    await shot(page, `${viewport.name}-odprawa-${index + 1}`);
    if (pageErrors.length > 0) fail(`${label}: (p) błąd strony: ${pageErrors.join(' | ')}`);
    const scrolls = await checkBriefingStep(page, cta, label);
    await checkBriefingScene(page, view, label, expectPortrait);
    await checkSingleNext(page, label);
    step(`${label}: (a, e, m-p, v-z, j1, j2) OK - ${expectPortrait ? 'pion' : 'poziom'}${scrolls ? ', krok przewija się wewnątrz odprawy (pionowo)' : ''}`, true);
    await page.getByTestId('briefing-hotspot').click();
    if (view.last) {
      await page.getByTestId('player-bottombar').locator('.pbar-next:enabled').waitFor({ timeout: 3000 }).catch(() => fail(`${label}: (j) po „${cta}” „Dalej” w pasku nieaktywny.`));
      await checkSingleNext(page, label);
      step(`${label}: (j1, j2) „${cta}” to akcja - jeden aktywny „Dalej” w pasku`, true);
      break;
    }
  }
}

// DOSSIER (D-083), dla każdego dokumentu: (q) strona i obszar bloku się nie przewijają, a teczka nie ma poziomego
// przewijania; (r) przewija się WYŁĄCZNIE lista wierszy - arkusz jako całość mieści się w teczce, a teczka w obszarze
// bloku; (s) wszystkie przekładki w całości w ramce (na telefonie w pionie pasek przekładek może przewijać się poziomo -
// wtedy każda przekładka ma być osiągalna po przewinięciu); (t) cel dotyku wiersza >= 44px wysokości; (u) błędy strony.
async function checkDossierDocument(page, label) {
  await checkNoPageScroll(page, label);
  await checkMainSceneFits(page, label);
  const dossier = page.getByTestId('dossier-block');
  const overflowX = await dossier.evaluate((el) => el.scrollWidth - el.clientWidth);
  if (overflowX > 1) fail(`${label}: (q) teczka przewija się w poziomie o ${overflowX}px.`);
  const contentAreaBox = await boxOf(page, '[data-testid="player-content-area"]');
  const dossierBox = await boxOf(page, '[data-testid="dossier-block"]');
  const sheetBox = await boxOf(page, '[role="tabpanel"]');
  if (!contains(contentAreaBox, dossierBox)) fail(`${label}: (r) teczka wychodzi poza obszar bloku - teczka=${JSON.stringify(dossierBox)} obszar=${JSON.stringify(contentAreaBox)}.`);
  if (!contains(dossierBox, sheetBox)) fail(`${label}: (r) arkusz wychodzi poza teczkę - arkusz=${JSON.stringify(sheetBox)} teczka=${JSON.stringify(dossierBox)}.`);
  for (const tab of await page.getByRole('tab').all()) {
    await tab.scrollIntoViewIfNeeded();
    const box = await tab.boundingBox();
    if (!box || !contains(dossierBox, box)) fail(`${label}: (s) przekładka "${await tab.textContent()}" poza teczką po przewinięciu - ${JSON.stringify(box)}.`);
  }
  const firstRow = await page.getByTestId('dossier-rows').locator('button').first().boundingBox();
  if (!firstRow || firstRow.height < 44) fail(`${label}: (t) wiersz ma cel dotyku ${firstRow?.height}px (<44px).`);
  const rows = page.getByTestId('dossier-rows');
  return rows.evaluate((el) => el.scrollHeight > el.clientHeight + 1);
}

// TABLICA ŚLEDCZA (D-088), w każdym stanie: (a) strona się nie przewija, (e) obszar bloku się nie przewija; (b1) tablica w całości w
// obszarze bloku, bez przewijania samej tablicy; (b2) każde pole, przypięta karta, zdjęcie i tacka w całości w tablicy, pola i karty
// się nie nakładają; (b3) tekst żadnej karty (na polu i na tacce) nie jest ucięty; (b4) liczba kart na tacce, "Sprawdź trop" tylko przy
// pełnej tablicy, cel dotyku kart >= 24 px; (b5) po sprawdzeniu: nić cała ciągła, zdanie informacji zwrotnej w tacce; (j1, j2) jeden
// „Dalej” - w dolnym pasku, aktywny (D-106). Informacyjnie: najmniejsza czcionka karty w px.
async function checkEvidenceBoard(page, label, { trayCards, result = false }) {
  await checkNoPageScroll(page, label);
  await checkMainSceneFits(page, label);
  const boardBox = await boxOf(page, '[data-testid="evidence-board"]');
  const contentAreaBox = await boxOf(page, '[data-testid="player-content-area"]');
  // Szeroki ekran (D-130, `data-min-scale`): scena nie maleje poniżej skali tekstu 14 px - może być wyższa niż obszar bloku i wtedy
  // przewija się w pionie wewnątrz `board-outer` (szerokość nadal w całości w obszarze, bez przewijania w poziomie).
  const minScale = await page.locator('[data-testid="evidence-board"][data-min-scale="true"]').count();
  if (minScale > 0) {
    const outer = await page.getByTestId('board-outer').evaluate((el) => ({ overflowY: getComputedStyle(el).overflowY, scrollX: el.scrollWidth - el.clientWidth }));
    const inWidth = boardBox.x >= contentAreaBox.x - 1 && boardBox.x + boardBox.width <= contentAreaBox.x + contentAreaBox.width + 1;
    if (!inWidth || outer.scrollX > 1) fail(`${label}: (b1) tablica szersza niż obszar bloku - ${JSON.stringify(boardBox)} obszar=${JSON.stringify(contentAreaBox)}.`);
    if (boardBox.height > contentAreaBox.height + 1 && outer.overflowY !== 'auto') fail(`${label}: (b1) tablica wyższa niż obszar, a nie przewija się (${outer.overflowY}).`);
  } else if (!contains(contentAreaBox, boardBox)) {
    fail(`${label}: (b1) tablica poza obszarem bloku - ${JSON.stringify(boardBox)} obszar=${JSON.stringify(contentAreaBox)}.`);
  }
  const info = await page.evaluate(() => {
    const board = document.querySelector('[data-testid="evidence-board"]');
    const rect = (el) => {
      const r = el.getBoundingClientRect();
      return { x: r.left, y: r.top, width: r.width, height: r.height };
    };
    const pieces = [
      ...[...board.querySelectorAll('[data-slot-index]')].map((el) => ({ kind: el.dataset.cardId ? 'karta' : 'pole', index: el.dataset.slotIndex, box: rect(el) })),
      ...[...board.querySelectorAll('[data-board-photo]')].map((el, i) => ({ kind: 'zdjęcie', index: String(i), box: rect(el) })),
    ];
    const texts = [...board.querySelectorAll('.board-card > span')].map((span) => ({
      text: span.textContent.slice(0, 30),
      clipped: span.scrollHeight > span.clientHeight + 1 || span.scrollWidth > span.clientWidth + 1,
      font: parseFloat(getComputedStyle(span).fontSize),
    }));
    const tray = board.querySelector('[data-board-tray]');
    return {
      pieces,
      texts,
      tray: rect(tray),
      trayCards: tray.querySelectorAll('[data-card-id]').length,
      // „Sprawdź trop” w miejscu „Dalej” (D-187): aktywny w pasku przy pełnej tablicy.
      check: (() => {
        const next = document.querySelector('[data-testid="player-bottombar"] .pbar-next');
        return !!next && next.textContent.trim() === 'Sprawdź trop' && !next.disabled;
      })(),
      dashed: board.querySelectorAll('[data-yarn="dashed"]').length,
      feedback: board.querySelector('[data-testid="board-feedback"]')?.textContent ?? '',
      barNextEnabled: !document.querySelector('[data-testid="player-bottombar"] .pbar-next')?.disabled,
      overflow: board.scrollHeight - board.clientHeight,
    };
  });
  if (info.overflow > 1) fail(`${label}: (b1) tablica przewija się o ${info.overflow}px.`);
  if (!contains(boardBox, info.tray)) fail(`${label}: (b2) tacka poza tablicą - ${JSON.stringify(info.tray)}.`);
  for (const piece of info.pieces) {
    // Karty są lekko obrócone (±2°) - tolerancja kilku pikseli na narożniki.
    const grown = { x: boardBox.x - 4, y: boardBox.y - 4, width: boardBox.width + 8, height: boardBox.height + 8 };
    if (!contains(grown, piece.box)) fail(`${label}: (b2) ${piece.kind} ${Number(piece.index) + 1} poza tablicą - ${JSON.stringify(piece.box)}.`);
  }
  for (let i = 0; i < info.pieces.length; i += 1) {
    for (let j = i + 1; j < info.pieces.length; j += 1) {
      const a = info.pieces[i].box;
      const b = info.pieces[j].box;
      const overlapX = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
      const overlapY = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
      if (overlapX > 4 && overlapY > 4) {
        fail(`${label}: (b2) ${info.pieces[i].kind} ${Number(info.pieces[i].index) + 1} i ${info.pieces[j].kind} ${Number(info.pieces[j].index) + 1} nachodzą na siebie.`);
      }
    }
  }
  const clipped = info.texts.filter((t) => t.clipped);
  if (clipped.length > 0) fail(`${label}: (b3) ucięty tekst karty: ${clipped.map((t) => `„${t.text}…” (${t.font}px)`).join(', ')}.`);
  if (info.trayCards !== trayCards) fail(`${label}: (b4) na tacce ${info.trayCards} kart, oczekiwano ${trayCards}.`);
  if (!result && info.check !== (trayCards === 0)) fail(`${label}: (b4) "Sprawdź trop" ${info.check ? 'widoczne' : 'niewidoczne'} przy ${trayCards} kartach na tacce.`);
  for (const piece of info.pieces) {
    if (piece.box.width < 24 || piece.box.height < 24) fail(`${label}: (b4) ${piece.kind} ${Number(piece.index) + 1} ma cel dotyku ${piece.box.width}x${piece.box.height}px.`);
  }
  if (result) {
    if (info.dashed !== 0) fail(`${label}: (b5) po sprawdzeniu nić ma ${info.dashed} przerywanych odcinków.`);
    if (!info.feedback.trim()) fail(`${label}: (b5) brak zdania informacji zwrotnej.`);
    if (!info.barNextEnabled) fail(`${label}: (b5) „Dalej” w dolnym pasku nieaktywny po sprawdzeniu.`);
  }
  await checkSingleNext(page, label);
  const minFont = Math.min(...info.texts.map((t) => t.font));
  if (Number.isFinite(minFont)) console.log(`     (informacyjnie) najmniejsza czcionka karty: ${minFont.toFixed(1)}px`);
}

// JEDEN „DALEJ” (D-106): (j1) w obszarze bloku (treść, scena, nakładki, wynik) nie ma ŻADNEGO przycisku/linku nawigacji dalej
// („Dalej”, „Kontynuuj”, „Przejdź dalej”, „Zakończ scenę”, „Sprawdź i dalej”, „Zakończ moduł/szkolenie”, „Wróć do biblioteki”,
// „Wchodzę”); (j2) w dolnym pasku jest dokładnie jeden przycisk dalej (.pbar-next). Akcje w bloku („Sprawdź trop”, „Zatwierdź”,
// Zabierz/Odłóż, krzyżyki okienek) są dozwolone.
const IN_BLOCK_NEXT = '^(Dalej|Kontynuuj|Przejdź dalej|Zakończ scenę|Sprawdź i dalej|Zakończ moduł|Zakończ szkolenie|Wróć do biblioteki|Wchodzę)$';
async function checkSingleNext(page, label) {
  const info = await page.evaluate((pattern) => {
    const re = new RegExp(pattern);
    const content = document.querySelector('[data-testid="player-content-area"]');
    const bar = document.querySelector('[data-testid="player-bottombar"]');
    const name = (el) => (el.getAttribute('aria-label') || el.textContent || '').replace(/\s+/g, ' ').trim();
    const inBlock = content ? [...content.querySelectorAll('button, a[href], [role="button"], [role="link"]')].filter((el) => re.test(name(el))).map(name) : ['brak obszaru bloku'];
    return { inBlock, forward: bar ? [...bar.querySelectorAll('.pbar-next')].map(name) : [] };
  }, IN_BLOCK_NEXT);
  if (info.inBlock.length > 0) fail(`${label}: (j1) przycisk nawigacji dalej w bloku: ${info.inBlock.join(', ')}.`);
  if (info.forward.length !== 1) fail(`${label}: (j2) w dolnym pasku ${info.forward.length} przycisków dalej (oczekiwany 1): ${info.forward.join(', ')}.`);
  return info.forward[0];
}

// TABLICA NA OSI (telefon w pionie, D-116, zastępuje zygzak z D-105): (a) strona się nie przewija; (s1-s5) audyt telefonu (pasek tacki
// przewija się w poziomie celowo); (g1) tablica z korkiem i nicią (data-layout=axis), START u góry, KONIEC na dole, pola w jednej
// kolumnie przy osi, każde pod poprzednim (bez nakładania); (g2) tekst każdej karty na scenie >= 15 px i nieucięty; (g3) w trakcie: tacka to pasek POD
// przewijaną sceną (nie w niej), w ekranie, z oczekiwaną liczbą śladów, „Sprawdź trop” tylko przy pustej tacce; (g4) po sprawdzeniu:
// nić ciągła, zdanie informacji zwrotnej NAD sceną, w ekranie (widoczne bez przewijania), „Dalej” w dolnym pasku aktywny; (j1, j2)
// jeden „Dalej” (D-106).
async function checkEvidenceZigzag(page, label, { trayCards, result = false }) {
  await checkNoPageScroll(page, label);
  await auditMobileView(page, label, { scrollX: '[data-board-tray] ul' });
  const info = await page.evaluate(() => {
    const board = document.querySelector('[data-testid="evidence-board"]');
    const outer = document.querySelector('[data-testid="board-outer"]');
    const rect = (el) => {
      const r = el.getBoundingClientRect();
      return { x: r.left, y: r.top, width: r.width, height: r.height };
    };
    const buttons = [...document.querySelectorAll('[data-testid="player-content-area"] button')];
    const result = document.querySelector('[role="group"][aria-label="Wynik"]');
    const tray = document.querySelector('[data-board-tray]');
    return {
      layout: board.dataset.layout,
      startTag: board.querySelector('[data-testid="board-axis-start"]') ? rect(board.querySelector('[data-testid="board-axis-start"]')) : null,
      endTag: board.querySelector('[data-testid="board-axis-end"]') ? rect(board.querySelector('[data-testid="board-axis-end"]')) : null,
      emptyLabels: [...board.querySelectorAll('button[data-slot-index]:not([data-card-id])')].map((el) => el.textContent.includes('Upuść tutaj')),
      trayTitle: document.querySelector('[data-board-tray] p')?.textContent ?? '',
      cork: !!board.querySelector('.board-cork'),
      yarn: board.querySelectorAll('[data-yarn]').length,
      dashed: board.querySelectorAll('[data-yarn="dashed"]').length,
      slots: [...board.querySelectorAll('[data-slot-index]')].sort((a, b) => Number(a.dataset.slotIndex) - Number(b.dataset.slotIndex)).map(rect),
      texts: [...board.querySelectorAll('.board-card > span')].map((span) => ({
        text: span.textContent.slice(0, 30),
        clipped: span.scrollHeight > span.clientHeight + 1 || span.scrollWidth > span.clientWidth + 1,
        font: parseFloat(getComputedStyle(span).fontSize),
      })),
      outer: rect(outer),
      tray: tray ? rect(tray) : null,
      trayInBoard: tray ? board.contains(tray) : false,
      trayCards: tray ? tray.querySelectorAll('[data-card-id]').length : 0,
      // „Sprawdź trop” w miejscu „Dalej” (D-187): aktywny w pasku przy pustej tacce.
      check: (() => {
        const next = document.querySelector('[data-testid="player-bottombar"] .pbar-next');
        return !!next && next.textContent.trim() === 'Sprawdź trop' && !next.disabled;
      })(),
      feedback: document.querySelector('[data-testid="board-feedback"]')?.textContent ?? '',
      result: result ? rect(result) : null,
      barNextEnabled: !document.querySelector('[data-testid="player-bottombar"] .pbar-next')?.disabled,
      viewportHeight: innerHeight,
    };
  });
  // D-116 (zastępuje zygzak D-105): pionowa oś, jedna kolumna pól, START nad pierwszym polem, KONIEC pod ostatnim.
  if (info.layout !== 'axis' || !info.cork || info.yarn === 0) fail(`${label}: (g1) nie tablica z osią, korkiem i nicią - ${JSON.stringify({ layout: info.layout, cork: info.cork, yarn: info.yarn })}.`);
  for (let i = 1; i < info.slots.length; i += 1) {
    const [a, b] = [info.slots[i - 1], info.slots[i]];
    if (Math.abs(a.x - b.x) > 2) fail(`${label}: (g1) pola ${i} i ${i + 1} nie w jednej kolumnie (x ${Math.round(a.x)} i ${Math.round(b.x)}).`);
    if (b.y < a.y + a.height - 1) fail(`${label}: (g1) pole ${i + 1} nachodzi na pole ${i}.`);
  }
  const firstSlot = info.slots[0];
  const lastSlot = info.slots[info.slots.length - 1];
  if (!info.startTag || !info.endTag || info.startTag.y + info.startTag.height > firstSlot.y || info.endTag.y < lastSlot.y + lastSlot.height) {
    fail(`${label}: (g1) START/KONIEC nie na końcach osi - ${JSON.stringify({ start: info.startTag, end: info.endTag })}.`);
  }
  if (!result && info.emptyLabels.some((ok) => !ok)) fail(`${label}: (g1) puste pole bez podpisu „Upuść tutaj”.`);
  if (!result && !/Do ułożenia \(\d+\)/.test(info.trayTitle)) fail(`${label}: (g3) tacka bez „Do ułożenia (n)” - „${info.trayTitle}”.`);
  const bad = info.texts.filter((t) => t.clipped || t.font < MOBILE_MIN_FONT_PX - 0.05);
  if (bad.length > 0) fail(`${label}: (g2) karty ucięte albo < 15 px: ${bad.map((t) => `„${t.text}…” (${t.font}px${t.clipped ? ', ucięta' : ''})`).join(', ')}.`);
  if (!result) {
    if (!info.tray || info.trayInBoard) fail(`${label}: (g3) tacka nie jest paskiem pod sceną.`);
    else if (info.tray.y < info.outer.y + info.outer.height - 1 || info.tray.y + info.tray.height > info.viewportHeight + 1) fail(`${label}: (g3) tacka nie pod sceną albo poza ekranem - tacka=${JSON.stringify(info.tray)} scena=${JSON.stringify(info.outer)}.`);
    if (info.trayCards !== trayCards) fail(`${label}: (g3) na tacce ${info.trayCards} śladów, oczekiwano ${trayCards}.`);
    if (info.check !== (trayCards === 0)) fail(`${label}: (g3) "Sprawdź trop" ${info.check ? 'widoczne' : 'niewidoczne'} przy ${trayCards} śladach na tacce.`);
  } else {
    if (info.dashed !== 0) fail(`${label}: (g4) po sprawdzeniu nić ma ${info.dashed} przerywanych odcinków.`);
    const resultOk = info.result && info.result.y + info.result.height <= info.outer.y + 1 && info.result.y >= 0 && info.result.y + info.result.height <= info.viewportHeight + 1;
    if (!info.feedback.trim() || !resultOk) fail(`${label}: (g4) wynik - zdanie „${info.feedback}”, panel ${JSON.stringify(info.result)} (oczekiwany nad sceną ${JSON.stringify(info.outer)}, w ekranie).`);
    if (!info.barNextEnabled) fail(`${label}: (g4) „Dalej” w dolnym pasku nieaktywny po sprawdzeniu.`);
  }
  await checkSingleNext(page, label);
  const minFont = Math.min(...info.texts.map((t) => t.font));
  if (Number.isFinite(minFont)) console.log(`     (informacyjnie) najmniejsza czcionka karty: ${minFont.toFixed(1)}px`);
}

// ZAMKNIĘCIE SPRAWY (feat/case-closed, D-089), w trakcie ceremonii (etap podpisu) i w stanie końcowym: (z1) strona i obszar bloku się
// nie przewijają; (z2) raport (16:9) w całości w obszarze bloku, obraz załadowany; (z3) każdy element w slocie (liczby, wnioski, podpis,
// pieczęć, liścik) leży w raporcie; (z4) liczby i każda linijka wniosków bez przepełnienia (tekst w slocie, nowrap - obcięty byłby
// niewidoczny); (z5) cel dotyku podpisu >= 44x44 (niewidoczne rozszerzenie .closing-sign-hit - slot na telefonie jest niższy); (z6)
// "Następna sprawa" w całości w obszarze bloku i w viewporcie, >= 44 px wysokości, "Wróć do biblioteki" - link w dolnym pasku (D-106),
// w viewporcie; (j1, j2) jeden „Dalej”; (z7) błędy strony.
const CLOSING_SLOTS = ['closing-evidence', 'closing-time', 'closing-xp', 'closing-lessons', 'closing-signature', 'closing-stamp', 'closing-note'];
async function checkCaseClosed(page, label, portrait) {
  await checkNoPageScroll(page, label);
  await checkMainSceneFits(page, label);
  const contentAreaBox = await boxOf(page, '[data-testid="player-content-area"]');
  const frameBox = await boxOf(page, '[data-testid="case-closed-frame"]');
  if (!contains(contentAreaBox, frameBox)) fail(`${label}: (z2) ramka raportu wychodzi poza obszar bloku - ramka=${JSON.stringify(frameBox)} obszar=${JSON.stringify(contentAreaBox)}.`);
  // Ramka jest kontenerem przewijania tylko w panoramie (telefon w pionie, overflow-x: auto); poza nią nie przycina (D-090: obszar dotyku
  // podpisu może wystawać), więc scrollHeight liczy wystające elementy, ale przewijania nie ma - pilnuje go (e) na obszarze bloku.
  const pan = await page.getByTestId('case-closed-frame').evaluate((el) => {
    const style = getComputedStyle(el);
    const scrolls = (value) => value === 'auto' || value === 'scroll';
    return { x: scrolls(style.overflowX) ? el.scrollWidth - el.clientWidth : 0, y: scrolls(style.overflowY) ? el.scrollHeight - el.clientHeight : 0 };
  });
  // Wysoki pionowy raport (D-152, grafika wyższa niż 9:16): na całą szerokość ramki, przewijany w pionie - proporcje z grafiki.
  const scrollY = (await page.getByTestId('case-closed-frame').getAttribute('data-scroll')) === 'y';
  if (pan.y > 1 && !scrollY) fail(`${label}: (z2) ramka raportu przewija się w pionie o ${pan.y}px.`);
  // Raport pionowy (D-098, D-107, closing.portrait w treści): na telefonie w pionie raport 9:16 w całości (bez panoramy), wypełnia
  // wolną wysokość, dane w slotach grafiki, pod nim tylko „Następna sprawa” na pełną szerokość (z8).
  const orientation = await page.getByTestId('case-closed-frame').getAttribute('data-orientation');
  if (portrait && orientation === 'portrait') {
    if (pan.x > 1) fail(`${label}: (z2) pionowy raport przewija się w poziomie o ${pan.x}px.`);
    const scene = await boxOf(page, '[data-testid="case-closed-scene"]');
    if (scrollY) {
      const ratio = await page.locator('[data-testid="case-closed-scene"] img').first().evaluate((img) => img.naturalWidth / img.naturalHeight);
      if (ratio >= 9 / 16 - 0.01) fail(`${label}: (z2) przewijanie w pionie przy grafice ${ratio.toFixed(3)} (nie wyższej niż 9:16).`);
      if (Math.abs(scene.width / scene.height - ratio) > 0.02) fail(`${label}: (z2) raport ${scene.width}x${scene.height} - inne proporcje niż grafika (${ratio.toFixed(3)}).`);
      if (Math.abs(scene.width - frameBox.width) > 2) fail(`${label}: (z2) wysoki raport ${Math.round(scene.width)} px - nie na całą szerokość ramki (${Math.round(frameBox.width)} px).`);
      if (pan.y <= 1) fail(`${label}: (z2) wysoki raport bez przewijania w pionie (raport ${Math.round(scene.height)} px, ramka ${Math.round(frameBox.height)} px).`);
    } else {
      if (!contains(contentAreaBox, scene)) fail(`${label}: (z2) pionowy raport wychodzi poza obszar bloku - ${JSON.stringify(scene)}.`);
      if (Math.abs(scene.width / scene.height - 9 / 16) > 0.02) fail(`${label}: (z2) raport ${scene.width}x${scene.height} - nie 9:16.`);
    }
    const next = await page.getByTestId('case-closed').getByRole('button', { name: /Następny moduł/ }).boundingBox();
    const actions = await boxOf(page, '[data-testid="case-closed-actions"]');
    if (!next || Math.abs(next.width - actions.width) > 1) fail(`${label}: (z6) „Następny moduł” nie na pełną szerokość (${next?.width} z ${actions.width}).`);
    // D-107: pod raportem TYLKO „Następna sprawa” (bez liczb, wniosków, wyniku zadań i paska poziomu).
    // Dozwolony też komunikat błędu (pobranie wyniku, restart) - to nie dubel danych z grafiki.
    const under = await page.getByTestId('case-closed-actions').evaluate((el) => ({
      controls: el.querySelectorAll('button, a, [role="progressbar"]').length,
      other: [...el.children].filter((child) => !child.matches('button') && !child.classList.contains('text-danger')).map((child) => child.textContent.trim()),
      text: el.querySelector('button')?.textContent.trim() ?? '',
    }));
    if (under.controls !== 1 || under.other.length > 0 || !/^Następny moduł/.test(under.text)) fail(`${label}: (z8) pod pionowym raportem coś poza „Następny moduł” - ${JSON.stringify(under)}.`);
    // D-107: wszystkie dane w slotach grafiki - liczby >= 18 px, wnioski i podpis >= 15 px, w raporcie, bez przepełnienia.
    const data = await page.evaluate(() => {
      const scene = document.querySelector('[data-testid="case-closed-scene"]');
      const info = (id) => {
        const el = document.querySelector(`[data-testid="${id}"]`);
        return el ? { font: parseFloat(getComputedStyle(el).fontSize), inScene: scene.contains(el), overflowX: el.scrollWidth - el.clientWidth, overflowY: el.scrollHeight - el.clientHeight } : null;
      };
      return { evidence: info('closing-evidence'), time: info('closing-time'), xp: info('closing-xp'), lessons: info('closing-lessons'), signed: info('closing-signed') };
    });
    for (const id of ['evidence', 'time', 'xp']) {
      const d = data[id];
      if (!d || !d.inScene || d.font < 18 - 0.05 || d.overflowX > 1) fail(`${label}: (z4) ${id} w pionie - ${JSON.stringify(d)} (oczekiwane w slocie raportu, >= 18 px, bez przepełnienia).`);
    }
    if (!data.lessons || !data.lessons.inScene || data.lessons.font < 15 - 0.05 || data.lessons.overflowY > 1 || data.lessons.overflowX > 1) fail(`${label}: (z4) wnioski w pionie - ${JSON.stringify(data.lessons)} (oczekiwane w slocie raportu, >= 15 px, bez przepełnienia).`);
    if (data.signed && (!data.signed.inScene || data.signed.font < 16 - 0.05 || data.signed.overflowX > 1)) fail(`${label}: (z4) podpis w pionie - ${JSON.stringify(data.signed)} (oczekiwany w slocie raportu, >= 16 px, bez przepełnienia).`);
    // D-107: grafika wypełnia wolną wysokość ramki (contain - ograniczona wysokością albo szerokością).
    const frame = await boxOf(page, '[data-testid="case-closed-frame"]');
    if (!scrollY && Math.abs(scene.height - frame.height) > 2 && Math.abs(scene.width - frame.width) > 2) fail(`${label}: (z8) raport ${Math.round(scene.width)}x${Math.round(scene.height)} nie wypełnia ramki ${Math.round(frame.width)}x${Math.round(frame.height)}.`);
  } else if (portrait) {
    // Panorama: raport szerszy niż ekran (przewijanie w poziomie), wnioski czytelne (>= 11 px).
    if (pan.x <= 1) fail(`${label}: (z2) telefon w pionie bez panoramy raportu (contain - tekst nieczytelny).`);
    const fontPx = await page.getByTestId('closing-lessons').evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    if (fontPx < 11) fail(`${label}: (z2) wnioski ${fontPx.toFixed(1)} px (< 11 px) w panoramie.`);
  } else {
    if (pan.x > 1) fail(`${label}: (z2) ramka raportu przewija się w poziomie o ${pan.x}px (poza telefonem w pionie raport ma się mieścić).`);
  }
  const sceneBox = await boxOf(page, '[data-testid="case-closed-scene"]');
  if ((!portrait || orientation === 'portrait') && !scrollY && !contains(contentAreaBox, sceneBox)) fail(`${label}: (z2) raport wychodzi poza obszar bloku - raport=${JSON.stringify(sceneBox)} obszar=${JSON.stringify(contentAreaBox)}.`);
  const loaded = await page.locator('[data-testid="case-closed-scene"] img').evaluateAll((els) => els.every((img) => img.naturalWidth > 0));
  if (!loaded) fail(`${label}: (z2) obraz raportu/pieczęci/liściku się nie załadował.`);
  for (const testId of CLOSING_SLOTS) {
    const locator = page.getByTestId(testId);
    if ((await locator.count()) === 0) continue;
    const box = await locator.boundingBox();
    if (!box || !contains(sceneBox, box)) fail(`${label}: (z3) ${testId} poza raportem - ${JSON.stringify(box)} raport=${JSON.stringify(sceneBox)}.`);
  }
  const overflows = await page.evaluate(() => {
    const out = [];
    for (const id of ['closing-evidence', 'closing-time', 'closing-xp']) {
      const el = document.querySelector(`[data-testid="${id}"]`);
      if (el && el.scrollWidth > el.clientWidth + 1) out.push(`${id}: ${el.scrollWidth} > ${el.clientWidth}`);
    }
    const list = document.querySelector('[data-testid="closing-lessons"]');
    if (list) {
      if (list.scrollHeight > list.clientHeight + 1) out.push(`wnioski w pionie: ${list.scrollHeight} > ${list.clientHeight}`);
      for (const item of list.querySelectorAll('li')) {
        if (item.scrollWidth > list.clientWidth + 1) out.push(`"${item.textContent}": ${item.scrollWidth} > ${list.clientWidth}`);
      }
    }
    return out;
  });
  if (overflows.length > 0) fail(`${label}: (z4) tekst wychodzi poza slot - ${overflows.join('; ')}.`);
  // (z5) tylko na etapie podpisu (później przycisku już nie ma - sam podpis).
  if ((await page.getByRole('button', { name: 'Podpisz raport' }).count()) > 0) {
    // Wysoki raport (D-152): podpis może być poza widokiem ramki (fokus przewija do niego dopiero na etapie podpisu).
    if (scrollY) await page.getByTestId('closing-signature').scrollIntoViewIfNeeded();
    const signBox = await boxOf(page, '[data-testid="closing-signature"]');
    const hits = await page.evaluate(({ x, y }) => [[x, y - 21], [x, y + 21], [x - 21, y], [x + 21, y]].map(([px, py]) => !!document.elementFromPoint(px, py)?.closest('[data-testid="closing-signature"]')), {
      x: signBox.x + signBox.width / 2,
      y: signBox.y + signBox.height / 2,
    });
    if (hits.includes(false)) fail(`${label}: (z5) cel dotyku podpisu < 44x44 (trafienia ±21 px od środka: ${hits.join(', ')}; slot ${JSON.stringify(signBox)}).`);
    // Widoczna etykieta „Podpisz raport” (D-130) w polu podpisu (szerokość; wysokość - z tolerancją jednej linii nad slotem).
    const signLabel = await boxOf(page, '[data-testid="closing-sign-label"]');
    if (signLabel.x < signBox.x - 1 || signLabel.x + signLabel.width > signBox.x + signBox.width + 1) {
      fail(`${label}: (z5) etykieta „Podpisz raport” szersza niż pole podpisu (${JSON.stringify(signLabel)} w ${JSON.stringify(signBox)}).`);
    }
  }
  const viewport = page.viewportSize();
  const inViewport = (box) => box && box.x >= 0 && box.y >= 0 && box.x + box.width <= viewport.width + 1 && box.y + box.height <= viewport.height + 1;
  const nextCase = await page.getByTestId('case-closed').getByRole('button', { name: /Następny moduł/ }).boundingBox();
  if (!nextCase || !contains(contentAreaBox, nextCase) || !inViewport(nextCase) || nextCase.height < 44) fail(`${label}: (z6) przycisk "Następny moduł" poza obszarem bloku/viewportem albo < 44 px - ${JSON.stringify(nextCase)}.`);
  // „Wróć do biblioteki” (D-106): link w dolnym pasku, nie pod raportem.
  const library = await page.getByTestId('player-bottombar').getByRole('link', { name: 'Wróć do biblioteki' }).boundingBox();
  if (!library || !inViewport(library) || library.height < 44) fail(`${label}: (z6) „Wróć do biblioteki” w pasku poza viewportem albo < 44 px - ${JSON.stringify(library)}.`);
  if ((await checkSingleNext(page, label)) !== 'Wróć do biblioteki') fail(`${label}: (j2) przycisk dalej w pasku ekranu zamknięcia to nie „Wróć do biblioteki”.`);
}

const children = [];
let webLog = '';
// KOŃCOWE PODSUMOWANIE NA TELEFONIE (D-099) - ogólny audyt jednego stanu bloku w pionie:
//  (s1) strona i obszar bloku bez przewijania w poziomie; żaden element w obszarze bloku nie przewija się w poziomie;
//  (s2) każdy widoczny tekst w obszarze bloku >= 15 px (tekst z DOM - napisy wypalone w grafikach SVG nie są tekstem strony); tekst w
//       slocie grafiki oznaczony [data-graphic-text] jest pominięty TYLKO, gdy ten sam tekst jest też widoczny obok w >= 15 px;
//  (s3) żaden widoczny tekst nie jest ucięty: mieści się w ekranie w poziomie i w każdym przodku, który przycina (overflow inny niż
//       visible); w pionie wolno wyjść poza przodka, który przewija się w pionie (overflow-y auto/scroll) - tekst jest osiągalny - ale
//       każdy taki kontener przewijany musi się mieścić w przycinających przodkach;
//  (s4) każdy widoczny przycisk/link/pole w obszarze bloku i w dolnym pasku >= 44 px wysokości i szerokości;
//  (s5) dolny pasek w całości w ekranie.
// Opcje (D-103, cały moduł): frame - obszar audytu to cała ramka odtwarzacza (paski, notatnik; zamknięty notatnik pomijany);
// scrollX - selektor kontenerów CELOWO przewijanych w poziomie (chipy rozmowy D-097, zakładki teczki, panorama sceny): bez (s1) dla nich
// i bez poziomego (s3) dla ich treści; skipTargets - bez (s4) (cele dotyku poza zakresem B-121, np. fragmenty maila).
async function auditMobileView(page, label, { frame = false, scrollX = null, skipTargets = false } = {}) {
  const all = await page.evaluate(
    ({ minFont, minTarget, frame, scrollX }) => {
      const intentional = (el) => !!scrollX && !!el.closest(scrollX);
      const out = [];
      const doc = document.documentElement;
      const contentArea = document.querySelector('[data-testid="player-content-area"]');
      const bar = document.querySelector('[data-testid="player-bottombar"]');
      if (!contentArea) return ['brak obszaru bloku'];
      const shown = (el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && el.getBoundingClientRect().width > 1 && el.getBoundingClientRect().height > 1;
      const describe = (el, text) => `${el.tagName.toLowerCase()}${el.dataset.testid ? `[${el.dataset.testid}]` : ''} „${(text ?? el.textContent ?? '').trim().slice(0, 40)}”`;
      if (doc.scrollWidth > doc.clientWidth + 1) out.push(`(s1) strona przewija się w poziomie o ${doc.scrollWidth - doc.clientWidth}px`);
      // Obszary audytu: treść bloku i - gdy otwarty - notatnik (D-103: tekst min. 15 px w całym module, także w notatniku).
      const drawer = document.querySelector('[data-testid="notes-drawer"]');
      const playerFrame = document.querySelector('.player-frame');
      const roots = frame && playerFrame ? [playerFrame] : [contentArea, ...(drawer && drawer.getAttribute('aria-hidden') !== 'true' && shown(drawer) ? [drawer] : [])];
      for (const area of roots) {
      for (const el of [area, ...area.querySelectorAll('*')]) {
        const s = getComputedStyle(el);
        if ((s.overflowX === 'auto' || s.overflowX === 'scroll') && el.scrollWidth > el.clientWidth + 1 && shown(el) && !intentional(el)) out.push(`(s1) ${describe(el)} przewija się w poziomie (${el.scrollWidth} > ${el.clientWidth})`);
      }
      const walker = document.createTreeWalker(area, NodeFilter.SHOW_TEXT);
      const seen = new Set();
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const text = node.textContent.trim();
        const el = node.parentElement;
        // [data-graphic-text]: tekst w slocie grafiki z czytelną kopią (>= 15 px) obok - jak napis wypalony w SVG (D-099).
        if (!text || !el || !shown(el) || el.closest('svg, .sr-only, [data-graphic-text], [data-testid="notes-drawer"][aria-hidden="true"]')) continue;
        const scrollsX = intentional(el);
        const range = document.createRange();
        range.selectNodeContents(node);
        const rects = [...range.getClientRects()].filter((r) => r.width > 0.5 && r.height > 0.5);
        if (rects.length === 0) continue;
        const font = parseFloat(getComputedStyle(el).fontSize);
        const key = `${describe(el, text)}`;
        if (font < minFont - 0.05 && !seen.has(`f${key}`)) {
          seen.add(`f${key}`);
          out.push(`(s2) ${key} ma ${font.toFixed(1)}px`);
        }
        for (const r of rects) {
          if (!scrollsX && (r.left < -0.5 || r.right > innerWidth + 0.5)) {
            if (!seen.has(`x${key}`)) out.push(`(s3) ${key} poza ekranem w poziomie (${Math.round(r.left)}..${Math.round(r.right)})`);
            seen.add(`x${key}`);
          }
          let verticalScroller = false;
          for (let anc = el; anc && anc !== doc; anc = anc.parentElement) {
            const s = getComputedStyle(anc);
            const a = anc.getBoundingClientRect();
            if (!scrollsX && s.overflowX !== 'visible' && (r.left < a.left - 1 || r.right > a.right + 1) && !seen.has(`c${key}`)) {
              seen.add(`c${key}`);
              out.push(`(s3) ${key} ucięty w poziomie przez ${describe(anc)}`);
            }
            // Wyjście poza przodka przewijanego w pionie jest dozwolone (tekst osiągalny przewinięciem) - wtedy wyższych przodków w pionie
            // już nie sprawdzamy; sam kontener przewijany musi się mieścić w przodkach, które przycinają (pętla (s3) niżej).
            if (!verticalScroller && s.overflowY !== 'visible' && (r.top < a.top - 1 || r.bottom > a.bottom + 1)) {
              if (s.overflowY === 'auto' || s.overflowY === 'scroll') verticalScroller = true;
              else if (!seen.has(`v${key}`)) {
                seen.add(`v${key}`);
                out.push(`(s3) ${key} ucięty w pionie przez ${describe(anc)}`);
              }
            }
            if (anc === area) break;
          }
        }
      }
      // (s3) kontener przewijany w pionie (w obszarze bloku) w całości w każdym przycinającym przodku - inaczej dół jego treści jest nieosiągalny.
      for (const scroller of [...area.querySelectorAll('*')].filter((el) => /auto|scroll/.test(getComputedStyle(el).overflowY) && shown(el))) {
        const r = scroller.getBoundingClientRect();
        for (let anc = scroller.parentElement; anc && anc !== doc; anc = anc.parentElement) {
          const s = getComputedStyle(anc);
          const a = anc.getBoundingClientRect();
          const clipsY = s.overflowY !== 'visible' && !/auto|scroll/.test(s.overflowY);
          if (clipsY && (r.top < a.top - 1 || r.bottom > a.bottom + 1)) {
            out.push(`(s3) kontener przewijany ${describe(scroller)} wystaje poza ${describe(anc)}`);
            break;
          }
          if (/auto|scroll/.test(s.overflowY) || anc === area) break;
        }
      }
      // [data-graphic-text] (pominięty wyżej) wymaga czytelnej kopii: ten sam tekst w widocznym elemencie bez znacznika, >= 15 px.
      // Porównanie po węzłach tekstowych (nie textContent przodków - ten zawierałby sam tekst grafiki).
      const readableTexts = new Set();
      const textWalker = document.createTreeWalker(area, NodeFilter.SHOW_TEXT);
      for (let node = textWalker.nextNode(); node; node = textWalker.nextNode()) {
        const el = node.parentElement;
        if (!el || el.closest('[data-graphic-text], .sr-only, svg') || !shown(el) || parseFloat(getComputedStyle(el).fontSize) < minFont - 0.05) continue;
        readableTexts.add(node.textContent.replace(/\s+/g, ' ').trim());
      }
      for (const graphic of area.querySelectorAll('[data-graphic-text]')) {
        const text = graphic.textContent.replace(/\s+/g, ' ').trim();
        if (!text || !shown(graphic)) continue;
        if (!readableTexts.has(text)) out.push(`(s2) ${describe(graphic)} (tekst grafiki) bez czytelnej kopii >= ${minFont}px`);
      }
      for (const el of area.querySelectorAll('button, a[href], input, textarea, select, [role="button"]')) {
        if (!shown(el)) continue;
        const r = el.getBoundingClientRect();
        if (r.height < minTarget - 0.5 || r.width < minTarget - 0.5) out.push(`(s4) ${describe(el, el.getAttribute('aria-label') ?? el.textContent)} ${Math.round(r.width)}x${Math.round(r.height)} (< ${minTarget})`);
      }
      }
      for (const el of bar ? bar.querySelectorAll('button, a[href]') : []) {
        if (!shown(el)) continue;
        const r = el.getBoundingClientRect();
        if (r.height < minTarget - 0.5 || r.width < minTarget - 0.5) out.push(`(s4) ${describe(el, el.getAttribute('aria-label') ?? el.textContent)} ${Math.round(r.width)}x${Math.round(r.height)} (< ${minTarget})`);
      }
      if (bar) {
        const b = bar.getBoundingClientRect();
        if (b.top < -0.5 || b.bottom > innerHeight + 0.5 || b.height < 1) out.push(`(s5) dolny pasek poza ekranem (${Math.round(b.top)}..${Math.round(b.bottom)} z ${innerHeight})`);
      }
      return out;
    },
    { minFont: MOBILE_MIN_FONT_PX, minTarget: MOBILE_MIN_TARGET_PX, frame, scrollX },
  );
  // Bez duplikatów (w trybie frame przyciski paska są i w ramce, i w pętli paska).
  const problems = [...new Set(skipTargets ? all.filter((problem) => !problem.startsWith('(s4)')) : all)];
  if (problems.length > 0) fail(`${label}:\n  ${problems.join('\n  ')}`);
}

function start(command, args, env, cwd) {
  const child = spawn(command, args, { env: { ...process.env, ...env }, cwd, shell: false });
  children.push(child);
  child.stdout.on('data', (chunk) => (webLog += chunk.toString()));
  child.stderr.on('data', (chunk) => (webLog += chunk.toString()));
  return child;
}

// next dev (Next 14) forkuje osobny proces serwera i sprząta go WYŁĄCZNIE na SIGTERM/exit - child.kill() na
// Windows to TerminateProcess (nie SIGTERM), więc te handlery się nie wykonują i serwer zostaje osierocony na
// porcie. taskkill /T (drzewo procesów) /F (wymuszony) naprawia to na Windows; gdzie indziej zwykły SIGTERM
// wystarcza (next dev go obsługuje poprawnie).
function killTree(child) {
  if (!child.pid) return;
  if (process.platform === 'win32') {
    spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { shell: false, stdio: 'ignore' });
  } else {
    child.kill();
  }
}

const results = [];
function step(label, ok) {
  results.push({ label, ok });
  console.log(`${ok ? 'OK  ' : 'BŁĄD'} ${label}`);
}

let browser;
try {
  await mkdir(OUT_DIR, { recursive: true });

  start(
    process.execPath,
    [join(process.cwd(), 'node_modules', 'next', 'dist', 'bin', 'next'), 'dev', '-p', WEB_PORT],
    // COMING_SOON jawnie: flaga z powłoki nie może podmienić „/” w zwykłym przebiegu (sekcja `home`).
    { NEXT_PUBLIC_DEV_HARNESS: '1', COMING_SOON: COMING_SOON_RUN ? '1' : '' },
    join(process.cwd(), 'apps', 'web'),
  );

  await waitForServer(`${WEB}/dev/player-harness`, 'start web (dev harness)');

  browser = await launchPolishBrowser(chromium);

  for (const viewport of runs('hotspots') ? VIEWPORTS : []) {
    console.log(`\n--- viewport: ${viewport.name} ---`);
    // hasTouch: true - globals.css rozstrzyga tryb "telefon w poziomie" (844x390) po (pointer: coarse), nie tylko
    // wymiarach (kod review PR #44: wąskie/niskie okno na DESKTOPIE z myszą nie ma łapać tego trybu) - bez emulacji
    // dotyku Playwright zostaje przy (pointer: fine) i 844x390 dostałoby zwykłą, wyśrodkowaną ramkę biurkową zamiast
    // pełnoekranowej ramki telefonu, którą layout-check ma sprawdzać. Nieszkodliwe dla większych viewportów - żaden
    // z pozostałych nie spełnia warunków max-height/max-width tych reguł niezależnie od typu wskaźnika.
    const context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
      hasTouch: true,
      isMobile: viewport.isMobile ?? false,
    });
    const page = await context.newPage();
    const isPortrait = PORTRAIT_VIEWPORT_NAMES.has(viewport.name);

    await page.goto(`${WEB}/dev/player-harness`);
    await page.getByTestId('player-content-area').waitFor();
    await shot(page, `${viewport.name}-00-scena-glowna`);
    await checkMainSceneFits(page, `${viewport.name} / scena główna`);
    step(`${viewport.name} / scena główna: (e) mieści się bez przewijania`, true);
    if (viewport.name === '844x390') {
      await checkPointerCoarse(page, `${viewport.name} / scena główna`);
      step(`${viewport.name}: (pointer: coarse) faktycznie pasuje (hasTouch:true działa)`, true);
    }
    if (isPortrait) {
      await checkPointerCoarse(page, `${viewport.name} / scena główna`);
      await checkTouchTargetSize(page, `${viewport.name} / scena główna`);
      // Wariant pionowy sceny (D-116): grafika pionowa w całości, każdy przedmiot widoczny bez przewijania. Bez wariantu - panorama.
      if ((await page.locator('[data-scene-variant]').first().getAttribute('data-scene-variant')) === 'portrait') {
        await checkPortraitSceneAllVisible(page, `${viewport.name} / scena główna`);
        step(`${viewport.name} / scena główna: (p1-p3) wariant pionowy - wszystkie przedmioty widoczne bez przewijania`, true);
      } else {
        await checkScenePansHorizontallyOnly(page, `${viewport.name} / scena główna`);
        await checkInitialPanX(page, `${viewport.name} / scena główna`);
        await checkPanoramaChromeInViewport(page, `${viewport.name} / scena główna`);
        step(`${viewport.name} / scena główna: (f-h, j) panorama OK`, true);
      }
    }

    for (const testCase of HOTSPOT_CASES) {
      const label = `${viewport.name} / ${testCase.name}`;
      const query = new URLSearchParams({ hotspot: testCase.hotspotId });
      if (testCase.block) query.set('block', testCase.block);
      if (testCase.extraQuery) new URLSearchParams(testCase.extraQuery).forEach((v, k) => query.set(k, v));
      await page.goto(`${WEB}/dev/player-harness?${query.toString()}`);
      // Kamera dojeżdża 450 ms (bez reduced-motion) - czekamy na fazę "open" (dla przedmiotu w scenie zagnieżdżonej "inner-open").
      await page.locator(`[data-testid="scene-zoom"][data-phase="${testCase.nested ? 'inner-open' : 'open'}"]`).waitFor();
      if (testCase.postOpen) await testCase.postOpen(page);
      // Crossfade grafiki (200 ms) i ładowanie obrazu zbliżenia.
      await page.waitForFunction(() => [...document.querySelectorAll('[data-testid="scene-zoom"] img')].every((img) => img.complete));
      await page.waitForTimeout(300);

      await shot(page, `${viewport.name}-${testCase.name}`);
      await checkNoPageScroll(page, label);
      const names = await checkZoomFits(page, testCase, label);
      if (!testCase.nested) await checkCameraCentersItem(page, testCase.hotspotId, label);
      step(`${label}: (a-d${testCase.nested ? '' : ', k'}) OK - przyciski: ${names.join(', ')}`, true);
    }

    await context.close();
  }

  // DIALOGUE (fix/dialogue-sticky-questions) - patrz komentarz na górze pliku.
  for (const viewport of runs('dialogue') ? DIALOGUE_VIEWPORTS : []) {
    console.log(`\n--- viewport (DIALOGUE): ${viewport.name} ---`);
    const context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
      hasTouch: true,
      isMobile: viewport.isMobile ?? false,
    });
    const page = await context.newPage();

    await page.goto(`${WEB}/dev/player-harness?block=rozmowa-anna`);
    await page.getByTestId('player-content-area').waitFor();
    // Kwestia otwierająca też jest "pisana" (D-087) - stan ze wskaźnikiem, potem start z wiadomością.
    // Wskaźnik otwarcia żyje 0,7-2,2 s - przy wolnym starcie next dev może już zniknąć; wtedy ten stan pomijamy (sprawdza go "w trakcie").
    if (await page.getByTestId('dialogue-typing').waitFor({ timeout: 5000 }).then(() => true, () => false)) {
      await shot(page, `${viewport.name}-dialogue-00-pisze-otwarcie`);
      await checkChatColumn(page, `${viewport.name} / rozmowa-anna (pisze - otwarcie)`);
    }
    await waitChatIdle(page);
    await shot(page, `${viewport.name}-dialogue-00-start`);
    await checkQuestionListVisible(page, `${viewport.name} / rozmowa-anna (start)`);
    // (e/k na starcie) sprawdzane też TERAZ, nie tylko po zakończeniu rozmowy (kod review: stopka na starcie ma
    // WSZYSTKIE chipy naraz, czyli NAJWIĘKSZĄ wysokość - "po rozmowie" (poniżej) ma akurat najmniejszą stopkę i sam
    // by nie złapał regresu widocznego tylko przy dużej liczbie chipów).
    await checkMainSceneFits(page, `${viewport.name} / rozmowa-anna (start)`);
    step(`${viewport.name} / rozmowa-anna: (j, e) lista pytań mieści się w ramce/obszarze bloku na starcie`, true);

    // Stan POŚREDNI: jedno pytanie w pełni zadane, drugie w trakcie - rozmówca pisze (wskaźnik), chipy nieaktywne.
    await clickSomeDialogueQuestions(page, 2, { stopWhileTyping: true });
    await shot(page, `${viewport.name}-dialogue-01-pisze`);
    await checkMainSceneFits(page, `${viewport.name} / rozmowa-anna (w trakcie)`);
    await checkChatColumn(page, `${viewport.name} / rozmowa-anna (w trakcie, pisze)`);
    step(`${viewport.name} / rozmowa-anna: (e, g2) w trakcie - obszar bloku bez przewijania, wskaźnik pisania w wątku, chipy nieaktywne`, true);

    await clickAllDialogueQuestions(page);
    await page.waitForTimeout(200);
    await shot(page, `${viewport.name}-dialogue-02-po-rozmowie`);
    const messages = await page.getByTestId('dialogue-thread').getByRole('listitem').count();
    if (messages < DIALOGUE_MIN_MESSAGES) fail(`${viewport.name} / rozmowa-anna: po rozmowie tylko ${messages} wiadomości (< ${DIALOGUE_MIN_MESSAGES}).`);
    await checkNoPageScroll(page, `${viewport.name} / rozmowa-anna (po rozmowie)`);
    await checkMainSceneFits(page, `${viewport.name} / rozmowa-anna (po rozmowie)`);
    await checkChatColumn(page, `${viewport.name} / rozmowa-anna (po rozmowie)`);
    await checkThreadScrolledToBottom(page, `${viewport.name} / rozmowa-anna (po rozmowie)`);
    step(`${viewport.name} / rozmowa-anna: (k, l, g2) ${messages} wiadomości - strona/obszar bloku bez przewijania, kolumna ≤ 760 px wyśrodkowana, wątek na dole`, true);

    await context.close();
  }

  // Dowolny moduł (B-128, LAYOUT_CHECK_MODULE=<slug>, domyślnie moduł 1): KAŻDY blok w harnessie `?module=<slug>&block=<id>` na 4
  // rozdzielczościach + telefonie w pionie: (m1) blok się renderuje (obszar bloku widoczny), obrazy modułu załadowane; (m2) dolny pasek
  // w ekranie; (m3) strona bez poziomego przewijania; (m4) bez błędów strony i konsoli; (m5) zbliżenia się ładują; (m9, tylko 390×844)
  // tekst dowodów ≥ 15 px w scenie albo w zbliżeniu (D-138); (m10, kurs w trybie prostym) maszyna do pisania odprawy w ramce nad sceną,
  // ≥ 16 px (D-145). Minimalna siatka dla nowego modułu - sekcje wyżej sprawdzają szczegóły modułu 1.
  if (runs('module')) {
    const moduleJson = JSON.parse(readFileSync(join(moduleDir(MODULE_SLUG), 'module.json'), 'utf8'));
    const blockIds = moduleJson.blocks.map((block) => block.id);
    // Okna z myszą (`pointer: fine`; hasTouch daje `coarse`): laptop z paskami przeglądarki (1366x650) i 1920x1080 ze skalowaniem Windows
    // 125% (1536x730) - niskie okna na komputerze. Dodane przy skali kursu 125% (D-185); skala wycofana (D-189), przypadki zostają.
    const mouseViewports = [
      { name: '1366x650 mysz', width: 1366, height: 650, mouse: true },
      { name: '1536x730 mysz', width: 1536, height: 730, mouse: true },
    ];
    for (const viewport of [...BRIEFING_VIEWPORTS, { name: '360x800', width: 360, height: 800, isMobile: true }, ...mouseViewports]) {
      const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height }, hasTouch: !viewport.mouse, isMobile: viewport.isMobile ?? false });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message.slice(0, 200)));
      page.on('console', (message) => {
        if (message.type() === 'error') errors.push(message.text().slice(0, 200));
      });
      let zooms = 0;
      // (m9) tylko telefon 390×844 (zasada właściciela: tekst dowodu ≥ 15 px na 390 px w scenie ALBO w otwieranym zbliżeniu).
      const evidencePhone = viewport.name === '390x844';
      const evidenceBest = new Map();
      const evidenceFailed = new Set();
      const noteEvidence = async () => {
        if (!evidencePhone) return;
        const { sizes, failed } = await evidenceTextSizes(page);
        for (const src of failed) evidenceFailed.add(src);
        for (const { key, px, src } of sizes) {
          if (!evidenceBest.has(key) || evidenceBest.get(key).px < px) evidenceBest.set(key, { px, src });
        }
      };
      for (const blockId of blockIds) {
        const label = `${viewport.name} / moduł ${MODULE_SLUG} / ${blockId}`;
        errors.length = 0;
        await page.goto(`${WEB}/dev/player-harness?module=${MODULE_SLUG}&block=${encodeURIComponent(blockId)}`);
        await page.getByTestId('player-content-area').waitFor({ timeout: 30000 });
        const broken = await brokenModuleImages(page);
        const info = await page.evaluate(() => {
          const bar = document.querySelector('[data-testid="player-bottombar"]')?.getBoundingClientRect();
          return {
            barInView: !!bar && bar.top >= -1 && bar.bottom <= window.innerHeight + 1,
            overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          };
        });
        if (broken.length > 0) fail(`${label}: (m1) obrazy modułu nie załadowane: ${describeBroken(broken)}`);
        if (!info.barInView) fail(`${label}: (m2) dolny pasek poza ekranem.`);
        if (info.overflowX > 1) fail(`${label}: (m3) strona przewija się w poziomie o ${info.overflowX}px.`);
        if (errors.length > 0) fail(`${label}: (m4) błędy: ${errors.join(' | ')}`);
        await noteEvidence();
        // (m13, D-154) przed interakcją żaden przedmiot sceny nie ma widocznej ramki ani wypełnienia (nie zdradza odpowiedzi; ramki dopiero
        // po pudłach). Kursor poza sceną (bez :hover), fokus nie na przedmiocie. Drzwi (`action: next`, data-state ready/blocked) są
        // wyjściem ze sceny, nie odpowiedzią (D-129) - zostają widoczne i nie są tu liczone.
        const moduleBlockType = moduleJson.blocks.find((candidate) => candidate.id === blockId)?.type;
        if (moduleBlockType === 'SCENE_HOTSPOTS') {
          await page.mouse.move(1, 1);
          await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
          await page.waitForTimeout(150); // przejście koloru ramki trwa 100 ms - odczyt po wygaszeniu ewentualnego :hover
          const visibleFrames = await page.evaluate(() => {
            const alpha = (color) => {
              const match = color.match(/rgba?\(([^)]+)\)/);
              if (!match) return color === 'transparent' ? 0 : 1;
              const parts = match[1].split(/[ ,/]+/).filter(Boolean);
              return parts.length > 3 ? Number(parts[3]) : 1;
            };
            return [...document.querySelectorAll('.scene-hotspot')]
              .filter((el) => !['ready', 'blocked'].includes(el.getAttribute('data-state')))
              .map((el) => ({ id: el.getAttribute('data-testid'), state: el.getAttribute('data-state'), border: getComputedStyle(el).borderTopColor, bg: getComputedStyle(el).backgroundColor }))
              .filter((h) => alpha(h.border) > 0.01 || alpha(h.bg) > 0.01);
          });
          if (visibleFrames.length > 0) fail(`${label}: (m13) przed interakcją widoczna ramka przedmiotu: ${JSON.stringify(visibleFrames)}.`);
          step(`${label}: (m13) przedmioty bez widocznej ramki przed interakcją`, true);
        }
        // (m12) ekran połączenia przychodzącego w ramce telefonu (LIVE_CALL z `ringScreen`, B-138b): ramka albo karta (niski obszar,
        // przepełniony slot); w ramce przełącznik i przyciski w prostokącie slotu, cele ≥ 44 px, nazwa dzwoniącego nieucięta, numer i
        // status w ramce. Telefon w poziomie (wysokość < 500 px) - karta.
        const moduleBlock = moduleJson.blocks.find((candidate) => candidate.id === blockId);
        const ringState = () =>
          page.evaluate(() => {
            const frame = document.querySelector('[data-testid="live-call-ring-frame"]');
            const card = document.querySelector('[data-testid="live-call-answer"]');
            if (!frame) return { frame: false, card: !!card };
            const slot = frame.querySelector('[data-testid="live-call-ring-actions"]').getBoundingClientRect();
            // Kontrolki są w opakowaniu dociśniętym do dołu (`mt-auto`) wewnątrz slotu.
            const controls = [...frame.querySelectorAll('[data-testid="live-call-ring-actions"] > div > *')].map((el) => {
              const r = el.getBoundingClientRect();
              return { text: el.textContent.trim().slice(0, 24), h: r.height, inside: r.top >= slot.top - 1 && r.bottom <= slot.bottom + 1 && r.left >= slot.left - 1 && r.right <= slot.right + 1 };
            });
            const caller = frame.querySelector('[data-testid="live-call-caller"] span');
            const box = frame.getBoundingClientRect();
            const texts = [...frame.querySelectorAll('p')].map((p) => p.getBoundingClientRect()).every((r) => r.left >= box.left - 1 && r.right <= box.right + 1);
            return { frame: true, controls, callerClipped: caller.scrollWidth > caller.clientWidth + 1, texts };
          });
        const checkRing = (ring, where, short) => {
          if (short && ring.frame) fail(`${where}: (m12) telefon w poziomie - oczekiwano karty, jest ramka telefonu.`);
          if (!ring.frame && !ring.card) fail(`${where}: (m12) ani ramki telefonu, ani karty połączenia przychodzącego.`);
          if (ring.frame) {
            const outside = ring.controls.filter((c) => !c.inside).map((c) => c.text);
            const small = ring.controls.filter((c) => c.h < 43.5).map((c) => `${c.text} ${Math.round(c.h)}px`);
            if (outside.length > 0) fail(`${where}: (m12) poza slotem przycisków: ${outside.join(', ')}`);
            if (small.length > 0) fail(`${where}: (m12) cele < 44 px: ${small.join(', ')}`);
            if (ring.callerClipped) fail(`${where}: (m12) nazwa dzwoniącego ucięta.`);
            if (!ring.texts) fail(`${where}: (m12) tekst statusu, nazwy albo numeru wychodzi poza ramkę.`);
          }
          step(`${where}: (m12) ekran przychodzący - ${ring.frame ? `ramka telefonu, ${ring.controls.length} kontrolki w slocie` : 'karta'} OK`, true);
        };
        if (moduleBlock?.type === 'LIVE_CALL' && moduleBlock.ringScreen) {
          checkRing(await ringState(), label, viewport.height < 500);
          // Ramka blisko minimum (520 px): niskie okna desktopu - przy dwuwierszowym podpisie przełącznika slot się przepełnia i ekran
          // ma przejść na kartę (albo wszystko mieści się w slocie). Rozmiar okna zmieniany na żywo (ResizeObserver), potem przywracany.
          if (viewport.name === '1366x768') {
            for (const height of [690, 700, 710, 720, 740]) {
              await page.setViewportSize({ width: 1280, height });
              await page.waitForTimeout(300);
              const frameHeight = await page.evaluate(() => document.querySelector('[data-testid="live-call-ring-frame"]')?.getBoundingClientRect().height ?? null);
              checkRing(await ringState(), `1280x${height} (ramka ${frameHeight === null ? 'brak' : `${Math.round(frameHeight)} px`}) / moduł ${MODULE_SLUG} / ${blockId}`, false);
            }
            await page.setViewportSize({ width: viewport.width, height: viewport.height });
          }
        }
        // (m7) tacka tablicy śledczej w układzie poziomym (D-129): wszystkie ślady widoczne bez poziomego przewijania tacki (dwa rzędy
        // przy 7+ śladach). Telefon w pionie: tacka to przewijany pasek pod sceną (D-105) - bez tej kontroli.
        const tray = await page.evaluate(() => {
          const list = document.querySelector('[data-board-tray] ul[data-tray-rows]');
          if (!list) return null;
          const box = list.getBoundingClientRect();
          const cards = [...list.querySelectorAll('[data-card-id]')].map((card) => card.getBoundingClientRect());
          return {
            scroll: list.scrollWidth - list.clientWidth,
            hidden: cards.filter((card) => card.right > box.right + 1 || card.left < box.left - 1 || card.bottom > box.bottom + 1 || card.top < box.top - 1).length,
            cards: cards.length,
          };
        });
        if (tray && (tray.scroll > 1 || tray.hidden > 0)) fail(`${label}: (m7) tacka śladów przewija się albo ucina karty (${JSON.stringify(tray)}).`);
        // (m8) karty śladów na tablicy poziomej na szerokim ekranie (D-130, `data-min-scale`): tekst co najmniej 14 px i nieucięty w karcie.
        // Telefon w poziomie - tablica „contain” jak dotąd (podpowiedź obrócenia telefonu), bez tej kontroli.
        const cards = await page.evaluate(() =>
          [...document.querySelectorAll('[data-min-scale="true"] [data-board-tray] ul[data-tray-rows] [data-card-id] > span')].map((span) => ({
            text: (span.textContent ?? '').slice(0, 30),
            size: parseFloat(getComputedStyle(span).fontSize),
            clipped: span.scrollHeight > span.clientHeight + 1,
          })),
        );
        const badCards = cards.filter((card) => card.size < 13.9 || card.clipped);
        if (badCards.length > 0) fail(`${label}: (m8) karta śladu za mała albo ucięta: ${JSON.stringify(badCards)}.`);
        // Na szerokich viewportach desktopu tablica MUSI być w minimalnej skali (inaczej m8 nie sprawdziłoby niczego). Liczy się szerokość
        // obszaru bloku, nie okna: niskie okno (1366x650 z myszą, D-185) ogranicza ramkę wysokością - tam tablica jest „contain” (B-175).
        const hasBoard = await page.locator('[data-testid="evidence-board"][data-orientation="landscape"]').count();
        const areaWidth = await page.evaluate(() => document.querySelector('[data-testid="player-content-area"]')?.getBoundingClientRect().width ?? 0);
        if (hasBoard > 0 && viewport.width >= 1280 && areaWidth >= 1280 && !viewport.isMobile && cards.length === 0) {
          fail(`${label}: (m8) tablica pozioma na szerokim ekranie bez minimalnej skali (data-min-scale) albo bez kart na tacce.`);
        }
        // (m10) maszyna do pisania w odprawie kursu w trybie prostym (D-145): ramka NAD sceną (nie nakładka), tekst ≥ 16 px (także
        // niewidoczna warstwa rezerwująca miejsce i podtytuł), ramka mieści cały tekst i jest w ekranie, scena pod nią nadal widoczna.
        const block = moduleJson.blocks.find((candidate) => candidate.id === blockId);
        if (moduleJson.simpleMode && block?.type === 'BRIEFING' && block.steps?.[0]?.kind === 'typewriter') {
          const typewriter = await page.evaluate(() => {
            const frame = document.querySelector('[data-testid="briefing-scene-text"]');
            const scene = document.querySelector('[data-testid="briefing-scene"]');
            if (!frame) return null;
            const box = frame.getBoundingClientRect();
            const sceneBox = scene?.getBoundingClientRect();
            const sizes = [...frame.querySelectorAll('p, span')]
              .filter((node) => (node.textContent ?? '').trim().length > 0)
              .map((node) => parseFloat(getComputedStyle(node).fontSize));
            return {
              above: frame.getAttribute('data-layout') === 'above' && !scene?.contains(frame),
              minFont: Math.min(...sizes),
              clipped: frame.scrollHeight > frame.clientHeight + 1 || frame.scrollWidth > frame.clientWidth + 1,
              inView: box.top >= -1 && box.bottom <= window.innerHeight + 1 && box.left >= -1 && box.right <= window.innerWidth + 1,
              // Nad sceną albo obok niej (niskie okno w poziomie) - byle prostokąty się nie przecinały.
              overlapsScene:
                !!sceneBox && box.bottom > sceneBox.top + 1 && box.top < sceneBox.bottom - 1 && box.right > sceneBox.left + 1 && box.left < sceneBox.right - 1,
              sceneHeight: Math.round(sceneBox?.height ?? 0),
            };
          });
          if (!typewriter) fail(`${label}: (m10) brak tekstu maszyny do pisania w odprawie.`);
          else {
            const problems = [];
            if (!typewriter.above) problems.push('ramka na scenie (nakładka), nie poza nią');
            if (!Number.isFinite(typewriter.minFont)) problems.push('brak tekstu do zmierzenia w ramce');
            if (typewriter.minFont < 15.95) problems.push(`tekst ${typewriter.minFont.toFixed(1)} px < 16 px`);
            if (typewriter.clipped) problems.push('tekst ucięty w ramce');
            if (!typewriter.inView) problems.push('ramka poza ekranem');
            if (typewriter.overlapsScene) problems.push('ramka zasłania scenę');
            if (typewriter.sceneHeight < 200) problems.push(`scena za niska (${typewriter.sceneHeight} px)`);
            if (problems.length > 0) fail(`${label}: (m10) maszyna do pisania: ${problems.join(', ')} (${JSON.stringify(typewriter)}).`);
            else step(`${label}: (m10) maszyna do pisania poza sceną (nad nią albo obok), ${typewriter.minFont.toFixed(1)} px, scena ${typewriter.sceneHeight} px`, true);
          }
        }
      }
      // (m5) zbliżenia i sceny zagnieżdżone (telefon, pulpit, plakat...) - otwierane przez `?hotspot=`: grafika załadowana.
      for (const block of moduleJson.blocks) {
        for (const { id: hotspotId, nested } of hotspotsWithGraphic(block)) {
          const label = `${viewport.name} / moduł ${MODULE_SLUG} / ${block.id} / ${hotspotId}`;
          await page.goto(`${WEB}/dev/player-harness?module=${MODULE_SLUG}&block=${encodeURIComponent(block.id)}&hotspot=${encodeURIComponent(hotspotId)}`);
          // Grafika zbliżenia montuje się dopiero po dojeździe kamery (faza "open", w scenie zagnieżdżonej "inner-open") - bez czekania na
          // nią kontrola obrazów skończyłaby się, zanim zbliżenie w ogóle trafi do DOM.
          await page.locator(`[data-testid="scene-zoom"][data-phase="${nested ? 'inner-open' : 'open'}"]`).waitFor({ timeout: 30000 });
          await page.waitForFunction(() => document.querySelectorAll('[data-testid="scene-zoom"] img').length > 0, null, { timeout: 30000 });
          const broken = await brokenModuleImages(page);
          if (broken.length > 0) fail(`${label}: (m5) obrazy zbliżenia nie załadowane: ${describeBroken(broken)}`);
          await noteEvidence();
          zooms += 1;
        }
      }
      // (m9) raport zamknięcia: tekst wpalony w grafikę raportu (np. zasady modułu 3, D-140) mierzymy na ekranie zamknięcia.
      const closingSummary = moduleJson.blocks.find((block) => block.type === 'SUMMARY' && block.closing);
      if (evidencePhone && closingSummary) {
        await page.goto(`${WEB}/dev/player-harness?module=${MODULE_SLUG}&block=${encodeURIComponent(closingSummary.id)}&completed=1`);
        await page.getByTestId('case-closed-scene').waitFor({ timeout: 30000 });
        const brokenClosing = await brokenModuleImages(page);
        if (brokenClosing.length > 0) fail(`${viewport.name} / moduł ${MODULE_SLUG}: (m9) grafika raportu zamknięcia nie załadowana: ${describeBroken(brokenClosing)}`);
        await noteEvidence();
      }
      // (m11) ekran zamknięcia w pionie (poprawki m3): liścik i pieczęć nie zasłaniają zasad (slot wniosków - zasady wpalone w grafikę
      // raportu leżą w nim) ani podpisu. Prostokąty obrazów z object-contain liczone z naturalnych proporcji obrazu w slocie.
      if (viewport.isMobile && viewport.height > viewport.width && closingSummary?.closing?.portrait) {
        const portraitSlots = closingSummary.closing.portrait.slots;
        // Ekran zamknięcia otwiera wyżej tylko m9 (390×844) - na innych telefonach wchodzimy tu sami.
        if (!evidencePhone) {
          await page.goto(`${WEB}/dev/player-harness?module=${MODULE_SLUG}&block=${encodeURIComponent(closingSummary.id)}&completed=1`);
          await page.getByTestId('case-closed-scene').waitFor({ timeout: 30000 });
        }
        await page.waitForFunction(() => ['closing-note', 'closing-stamp'].every((id) => document.querySelector(`[data-testid="${id}"]`)?.complete), null, { timeout: 30000 });
        const overlap = await page.evaluate(({ lessons, signature }) => {
          // case-closed-scene = ramka raportu (aspect 9/16 w pionie) - sloty z module.json są w % jej wymiarów.
          const box = document.querySelector('[data-testid="case-closed-scene"]')?.getBoundingClientRect();
          if (!box) return { error: 'brak ramki raportu' };
          // Sloty pionowe porównujemy tylko z układem pionowym (w poziomie dałyby fałszywy wynik).
          if (!document.querySelector('[data-testid="case-closed-frame"][data-orientation="portrait"]')) return { error: 'ekran zamknięcia nie w układzie pionowym' };
          const pct = (slot) => ({ left: box.left + (slot.x / 100) * box.width, top: box.top + (slot.y / 100) * box.height, right: box.left + ((slot.x + slot.w) / 100) * box.width, bottom: box.top + ((slot.y + slot.h) / 100) * box.height });
          // Liścik jest obrócony (rotate -5°): getBoundingClientRect to obwiednia obróconego elementu - prostokąt obrazu z niej jest
          // nieco większy niż rzeczywisty (zapas po bezpiecznej stronie: kontrola może zgłosić zasłanianie, którego nie ma, nie odwrotnie).
          const contained = (img) => {
            const r = img.getBoundingClientRect();
            const ratio = img.naturalWidth > 0 && img.naturalHeight > 0 ? img.naturalWidth / img.naturalHeight : r.width / r.height;
            const width = Math.min(r.width, r.height * ratio), height = width / ratio;
            return { left: r.left + (r.width - width) / 2, top: r.top + (r.height - height) / 2, right: r.left + (r.width + width) / 2, bottom: r.top + (r.height + height) / 2, width };
          };
          const hit = (a, b) => a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1;
          const areas = { zasady: pct(lessons), podpis: pct(signature) };
          return Object.fromEntries(
            ['closing-note', 'closing-stamp'].map((id) => {
              const img = document.querySelector(`[data-testid="${id}"]`);
              if (!img) return [id, { missing: true }];
              const rect = contained(img);
              return [id, { width: Math.round(rect.width), covers: Object.entries(areas).filter(([, area]) => hit(rect, area)).map(([name]) => name) }];
            }),
          );
        }, { lessons: portraitSlots.lessons, signature: portraitSlots.signature });
        const label = `${viewport.name} / moduł ${MODULE_SLUG} / zamknięcie`;
        if (overlap.error) fail(`${label}: (m11) ${overlap.error}.`);
        else {
          const bad = Object.entries(overlap).filter(([, info]) => info.missing || info.covers.length > 0);
          if (bad.length > 0) fail(`${label}: (m11) liścik/pieczęć zasłaniają zasady albo podpis: ${JSON.stringify(Object.fromEntries(bad))}.`);
          else step(`${label}: (m11) liścik i pieczęć bez zasłaniania zasad i podpisu (szerokość: ${Object.entries(overlap).map(([id, info]) => `${id} ${info.width} px`).join(', ')})`, true);
        }
      }
      // (m9) każdy klucz dowodu: największy rozmiar ze sceny i zbliżeń ≥ 15 px; w kursie w trybie prostym ≥ 16 px (D-132, poprawki m3).
      if (evidencePhone) {
        const evidenceMin = moduleJson.simpleMode ? 16 : 15;
        const small = [...evidenceBest].filter(([, best]) => best.px < evidenceMin - 0.05);
        for (const [key, best] of small) fail(`${viewport.name} / moduł ${MODULE_SLUG}: (m9) tekst dowodu „${key}” ma najwyżej ${best.px.toFixed(1)} px (${best.src}) - minimum ${evidenceMin} px w scenie albo w zbliżeniu.`);
        const unseen = [...expectedEvidenceKeys(MODULE_SLUG)].filter((key) => !evidenceBest.has(key));
        if (unseen.length > 0) fail(`${viewport.name} / moduł ${MODULE_SLUG}: (m9) klucze dowodów bez pomiaru (grafika niepokazana na telefonie albo niepobrana): ${unseen.join(', ')}`);
        if (evidenceFailed.size > 0) fail(`${viewport.name} / moduł ${MODULE_SLUG}: (m9) nie udało się pobrać SVG do pomiaru: ${[...evidenceFailed].join(', ')}`);
        if (small.length === 0 && unseen.length === 0 && evidenceFailed.size === 0) {
          const list = [...evidenceBest].map(([key, best]) => `${key} ${best.px.toFixed(1)}`).join(', ');
          step(`${viewport.name} / moduł ${MODULE_SLUG}: (m9) tekst dowodów ≥ ${evidenceMin} px: ${evidenceBest.size > 0 ? list : 'brak oznaczonych'}`, true);
        }
      }
      // (m6) raport zamknięcia: wnioski zawijają się w slocie i nie są ucięte (poziomo i w pionie), czcionka nie mniejsza niż dolny limit.
      const summary = moduleJson.blocks.find((block) => block.type === 'SUMMARY' && block.closing);
      if (summary) {
        const label = `${viewport.name} / moduł ${MODULE_SLUG} / raport zamknięcia`;
        await page.goto(`${WEB}/dev/player-harness?module=${MODULE_SLUG}&block=${encodeURIComponent(summary.id)}&completed=1`);
        await page.getByTestId('closing-lessons').waitFor({ timeout: 30000 });
        await brokenModuleImages(page);
        const lessons = await page.getByTestId('closing-lessons').evaluate((list) => {
          const box = list.getBoundingClientRect();
          const scene = document.querySelector('[data-testid="case-closed-scene"]').getBoundingClientRect();
          const items = [...list.querySelectorAll('li')];
          return {
            layout: list.getAttribute('data-layout'),
            portrait: document.querySelector('[data-testid="case-closed-frame"]')?.getAttribute('data-orientation') === 'portrait',
            font: parseFloat(getComputedStyle(list).fontSize),
            // Czcionka zmniejszona przez dopasowanie (rozmiar w px wpisany w styl) - inaczej rozmiar wyjściowy, skalowany z raportem.
            shrunk: /^[\d.]+px$/.test(list.style.fontSize),
            clippedY: list.scrollHeight > list.clientHeight + 1 && getComputedStyle(list).overflowY !== 'visible',
            clippedX: items.some((item) => item.scrollWidth > list.clientWidth + 1),
            shown: items.every((item) => (item.querySelector('[data-testid="closing-lesson-typed"]')?.textContent ?? '').length > 3),
            // Ostatni wiersz wniosków w granicach raportu (tekst wychodzący poza slot nie może wyjść poza stronę).
            inScene: items.length > 0 && items[items.length - 1].getBoundingClientRect().bottom <= scene.bottom + 1 && box.left >= scene.left - 1,
          };
        });
        // Moduł bez `lessons` (zasady wpalone w grafikę raportu, D-140): lista wniosków ma być pusta - nic nie nachodzi na grafikę.
        const noLessons = !(summary.lessons?.length > 0);
        if (noLessons) {
          const count = await page.getByTestId('closing-lessons').locator('li').count();
          if (count !== 0) fail(`${label}: (m6) moduł bez wniosków w treści, a raport pokazuje ${count} wniosków.`);
        }
        if (!noLessons && (lessons.clippedY || lessons.clippedX)) fail(`${label}: (m6) wnioski ucięte (${JSON.stringify(lessons)}).`);
        if (!noLessons && !lessons.shown) fail(`${label}: (m6) wnioski niepokazane w całości (${JSON.stringify(lessons)}).`);
        if (!noLessons && !lessons.inScene) fail(`${label}: (m6) wnioski poza raportem (${JSON.stringify(lessons)}).`);
        // Dolna granica ZMNIEJSZANIA czcionki wniosków (LESSONS_MIN_PX w CaseClosedScreen.tsx): 15 px w pionie, 10 px w poziomie.
        // Rozmiar wyjściowy skaluje się z raportem jak przed D-128 (na telefonie w poziomie cały raport jest mały) - granica dotyczy
        // tylko dopasowania: wnioski niemieszczące się w slocie nie są zmniejszane poniżej niej.
        if (lessons.shrunk && lessons.font < (lessons.portrait ? 15 : 10) - 0.05) fail(`${label}: (m6) czcionka wniosków poniżej dolnej granicy (${JSON.stringify(lessons)}).`);
        // Moduł 1 w poziomie: wnioski jednowierszowe na liniaturze raportu, jak przed D-128 (wygląd bez zmian).
        if (MODULE_SLUG === DEFAULT_MODULE && !lessons.portrait && lessons.layout !== 'ruled') {
          fail(`${label}: (m6) wnioski modułu 1 w poziomie mają zostać na liniaturze (układ „ruled”) (${JSON.stringify(lessons)}).`);
        }
      }
      step(`${viewport.name} / moduł ${MODULE_SLUG}: ${blockIds.length} bloków (m1-m4), ${zooms} zbliżeń (m5), wnioski raportu (m6), tacka śladów (m7, m8) OK`, true);
      await context.close();
    }
  }

  // PODPOWIEDŹ W SCENIE NA TELEFONIE (decyzja właściciela 2026-10-13): na szerokości < 640 px podpowiedź sceny (Hint `overlay`) to pasek
  // przyklejony do dołu obszaru bloku na pełną szerokość (dymek 30% był wąski i zasłaniał środek grafiki). Na 390×844, w pierwszej scenie z
  // podpowiedzią modułu 1 i modułu 3 (gdy jest w repo): (h1) rozwinięta podpowiedź sięga obu krawędzi obszaru bloku (±2 px), (h2) jej dół
  // leży przy dole obszaru i nie wchodzi na dolny pasek, (h3) przycisk zwijania ma co najmniej 44×44 px, (h4) tekst ≥ 15 px (tryb
// prosty: 16 px); zrzut ekranu.
  if (runs('hint')) {
    for (const slug of [DEFAULT_MODULE, 'lancuszek'].filter((s) => existsSync(join(moduleDir(s), 'module.json')))) {
      const moduleJson = JSON.parse(readFileSync(join(moduleDir(slug), 'module.json'), 'utf8'));
      const scene = moduleJson.blocks.find((block) => block.type === 'SCENE_HOTSPOTS' && block.tip);
      if (!scene) {
        fail(`podpowiedź / ${slug}: brak sceny z podpowiedzią (tip).`);
        continue;
      }
      const label = `390x844 / podpowiedź / ${slug} / ${scene.id}`;
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
      const page = await context.newPage();
      await page.goto(`${WEB}/dev/player-harness?module=${slug}&block=${encodeURIComponent(scene.id)}`);
      await page.getByTestId('hint-overlay').waitFor({ timeout: 30000 });
      // Tylko czekanie na grafikę sceny (zrzut); obrazy sprawdza sekcja `module`.
      await brokenModuleImages(page);
      // Podpowiedź zwija się sama po kilku sekundach - rozwijamy ją jawnie (stan z aria-expanded przycisku „Pokaż podpowiedź”, który przy
      // rozwiniętym dymku jest sr-only - stąd force) i mierzymy od razu po rozwinięciu.
      const show = page.getByTestId('hint-overlay').getByRole('button', { name: 'Pokaż podpowiedź' });
      if ((await show.getAttribute('aria-expanded')) !== 'true') await show.click({ force: true });
      await page.waitForFunction(() => document.querySelector('[data-testid="hint-overlay"] button[aria-label="Pokaż podpowiedź"]')?.getAttribute('aria-expanded') === 'true');
      await page.waitForTimeout(300);
      const m = await page.evaluate(() => {
        const area = document.querySelector('[data-testid="player-content-area"]').getBoundingClientRect();
        const bar = document.querySelector('[data-testid="player-bottombar"]').getBoundingClientRect();
        const status = document.querySelector('[data-testid="hint-overlay"] [role="status"]');
        const bubble = status.parentElement.getBoundingClientRect();
        const closeButton = document.querySelector('[data-testid="hint-overlay"] button[aria-label="Zwiń podpowiedź"]');
        if (!closeButton) return null;
        const close = closeButton.getBoundingClientRect();
        return {
          area: { left: area.left, right: area.right, bottom: area.bottom },
          bubble: { left: bubble.left, right: bubble.right, bottom: bubble.bottom, top: bubble.top },
          barTop: bar.top,
          close: { w: close.width, h: close.height },
          font: parseFloat(getComputedStyle(status).fontSize),
        };
      });
      if (!m) {
        fail(`${label}: (h3) brak przycisku „Zwiń podpowiedź”.`);
        await context.close();
        continue;
      }
      if (Math.abs(m.bubble.left - m.area.left) > 2 || Math.abs(m.bubble.right - m.area.right) > 2) fail(`${label}: (h1) podpowiedź nie na pełną szerokość obszaru bloku (${JSON.stringify(m)}).`);
      if (Math.abs(m.bubble.bottom - m.area.bottom) > 2 || m.bubble.bottom > m.barTop + 1) fail(`${label}: (h2) podpowiedź nie przy dole obszaru albo na dolnym pasku (${JSON.stringify(m)}).`);
      if (m.close.w < 43.5 || m.close.h < 43.5) fail(`${label}: (h3) przycisk zwijania mniejszy niż 44 px (${JSON.stringify(m.close)}).`);
      // Minimum tekstu na telefonie: 15 px (D-103), w trybie prostym 16 px (D-132).
      const minFont = moduleJson.simpleMode ? 16 : 15;
      if (m.font < minFont - 0.1) fail(`${label}: (h4) tekst podpowiedzi ${m.font} px < ${minFont} px.`);
      await shot(page, `390x844-podpowiedz-${slug}`);
      step(`${label}: (h1-h4) pasek na pełną szerokość przy dole sceny, zwijanie 44 px, tekst ${m.font} px OK`, true);
      await context.close();
    }
  }

  // RAMKA NA KAŻDYM BLOKU (uwaga właściciela po przejściu modułów 1 i 2 na desktopie 1920×975: cała ramka przesuwała się w lewo - ucięty
  // X i początek treści). Każdy blok modułu 1 i 2 (każdy używany typ bloku; odprawa także na drugim kroku), dwa desktopy: (o1) ramki nie da
  // się przewinąć, także celowo (scrollLeft, scrollIntoView i focus() bez preventScroll na X wyjścia); (o2) ramka stoi w miejscu, X wyjścia
  // i początek treści są w ramce; (o5) strona bez przewijania w poziomie. Od D-162 bez notatnika (o3, o4 - panel notatnika - usunięte).
  if (runs('notes')) {
    const NOTES_VIEWPORTS = [
      { name: '1920x975', width: 1920, height: 975 },
      { name: '1366x768', width: 1366, height: 768 },
    ];
    for (const viewport of NOTES_VIEWPORTS) {
      for (const slug of NOTES_MODULES) {
        const blocks = JSON.parse(readFileSync(join(moduleDir(slug), 'module.json'), 'utf8')).blocks;
        const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height }, reducedMotion: 'reduce' });
        const page = await context.newPage();
        // Nagrania modułu 2 są tylko w magazynie treści - harness ich nie ma, a ta sekcja ich nie potrzebuje.
        await page.route('**/dev/module-assets/*/audio/**', (route) => route.fulfill({ status: 200, contentType: 'audio/mpeg', path: join(process.cwd(), 'apps', 'web', 'public', 'sfx', 'msg-receive.mp3') }));
        const measure = () =>
          page.evaluate(() => {
            const frame = document.querySelector('main.player-frame');
            const rect = (el) => {
              const r = el.getBoundingClientRect();
              return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
            };
            const scrolled = [frame, ...(function ancestors(el) { return el.parentElement ? [el.parentElement, ...ancestors(el.parentElement)] : []; })(frame)]
              .filter((el) => el.scrollLeft !== 0 || el.scrollTop !== 0)
              .map((el) => `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 40)} L${el.scrollLeft} T${el.scrollTop}`);
            return {
              frame: rect(frame),
              exit: rect(frame.querySelector('a[aria-label="Zakończ i wróć do listy kursów"]')),
              content: rect(frame.querySelector('[data-testid="player-content-area"]')),
              scrolled,
              pageScrollX: window.scrollX,
              overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
            };
          });
        // To, co potrafi zrobić dowolny fokus albo scrollIntoView wewnątrz ramki.
        const tryToScrollFrame = () =>
          page.evaluate(async () => {
            const frame = document.querySelector('main.player-frame');
            const exit = frame.querySelector('a[aria-label="Zakończ i wróć do listy kursów"]');
            frame.scrollLeft = 200;
            exit.scrollIntoView();
            const active = document.activeElement;
            exit.focus();
            if (active instanceof HTMLElement) active.focus({ preventScroll: true });
            await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          });
        const near = (a, b) => Math.abs(a - b) <= 1;
        const check = async (label, before) => {
          const now = await measure();
          if (now.scrolled.length > 0) fail(`${label}: (o1) przewinięta ramka albo jej przodek: ${now.scrolled.join(' | ')}`);
          if (!near(now.frame.left, before.frame.left) || !near(now.frame.right, before.frame.right) || !near(now.frame.top, before.frame.top)) {
            fail(`${label}: (o2) ramka się przesunęła (${before.frame.left.toFixed(0)}-${before.frame.right.toFixed(0)} -> ${now.frame.left.toFixed(0)}-${now.frame.right.toFixed(0)}).`);
          }
          if (!near(now.exit.left, before.exit.left) || now.exit.left < now.frame.left - 1) fail(`${label}: (o2) X wyjścia przesunięty albo ucięty (left ${now.exit.left.toFixed(0)}, było ${before.exit.left.toFixed(0)}).`);
          if (!near(now.content.left, before.content.left)) fail(`${label}: (o2) początek treści przesunięty (left ${now.content.left.toFixed(0)}, było ${before.content.left.toFixed(0)}).`);
          if (now.pageScrollX !== 0 || now.overflowX > 1) fail(`${label}: (o5) strona przewija się w poziomie.`);
          return now;
        };
        const notebook = async (label) => {
          const before = await measure();
          await tryToScrollFrame();
          await check(label, before);
        };
        for (const block of blocks) {
          const label = `${viewport.name} / ramka / ${slug} / ${block.id}`;
          await page.goto(`${WEB}/dev/player-harness?module=${slug}&block=${encodeURIComponent(block.id)}`);
          await page.getByTestId('player-content-area').waitFor({ timeout: 30000 });
          // Pole tekstowe z fokusem (zadanie tekstowe) - przypadek zgłoszony w module 1.
          const input = page.locator('[data-testid="player-content-area"] input[type="text"]').first();
          if (await input.count()) await input.click();
          await notebook(label);
          if (block.type === 'BRIEFING') {
            // Drugi krok odprawy (rozmowa z komisarzem) - przypadek zgłoszony w module 2.
            await page.locator('[data-testid="briefing-hotspot"]').first().click();
            await page.getByTestId('briefing-bubble').waitFor({ timeout: 10000 });
            await notebook(`${label} (krok 2)`);
            await shot(page, `${viewport.name}-ramka-${slug}-odprawa-krok-2`);
          }
        }
        step(`${viewport.name} / ramka / ${slug}: ${blocks.length} bloków (${[...new Set(blocks.map((b) => b.type))].join(', ')}) - (o1, o2, o5) ramka nie do przewinięcia, bez przesunięcia OK`, true);
        await context.close();
      }
    }
  }

  // Moduł 2 - nowe bloki i v6 (D-114/D-115) na module podglądu packages/content/dev-modules/dev-modul-2 (treść modułu 2 dopiero w fazie 1g):
  //  (n1) odsłuch nagrania: fala, odtwarzanie, „Czerwona flaga”, „Sprawdź flagi” w obszarze bloku, cele ≥ 44 px; F dodaje flagę;
  //  (n2) transkrypcja: flagi przy kwestiach 44x44, wysyłka, WYNIK (odpowiedź serwera podstawiona) - kwestie z rozstrzygnięciem, „Dalej” aktywny;
  //  (n3) omówienie na transkrypcji: karta znacznika w obszarze bloku, numery ≥ 44 px, „Dalej” aktywny dopiero po ostatnim znaczniku;
  //  (n4) omówienie na grafice: obraz załadowany, znaczniki na obrazie;
  //  (n5) scena i zbliżenie (grafiki z wpalonym tekstem, D-133): obie grafiki załadowane;
  //  (n6) wszędzie: strona bez przewijania w poziomie, dolny pasek w ekranie, bez błędów strony i konsoli.
  //  (n7) przesłuchanie (D-118): pytania, akcje kwestii, wybór dowodu i przyznanie w obszarze bloku, cele ≥ 44 px; konsola w bloku,
  //       wszystkie zakładki i ślady do zaznaczenia (odpowiedź /challenge podstawiona z treści modułu podglądu).
  if (runs('modul2')) {
    const DEMO = 'dev-modul-2';
    const inArea = async (page, selector) => {
      const area = await boxOf(page, '[data-testid="player-content-area"]');
      const box = await page.locator(selector).first().boundingBox();
      return !!box && contains(area, box);
    };
    const minTarget = (page, selector) =>
      page.locator(selector).evaluateAll((elements) => Math.min(...elements.map((el) => Math.min(el.getBoundingClientRect().width, el.getBoundingClientRect().height))));
    for (const viewport of [...BRIEFING_VIEWPORTS, { name: '360x800', width: 360, height: 800, isMobile: true }]) {
      for (const reduced of viewport.name === '1366x768' ? [false, true] : [false]) {
        const context = await browser.newContext({
          viewport: { width: viewport.width, height: viewport.height },
          hasTouch: true,
          isMobile: viewport.isMobile ?? false,
          reducedMotion: reduced ? 'reduce' : 'no-preference',
        });
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', (error) => errors.push(error.message.slice(0, 200)));
        page.on('console', (message) => {
          if (message.type() === 'error') errors.push(message.text().slice(0, 200));
        });
        await page.route('**/dev/module-assets/*/audio/**', (route) => route.fulfill({ status: 200, contentType: 'audio/mpeg', path: join(process.cwd(), 'apps', 'web', 'public', 'sfx', 'msg-receive.mp3') }));
        const tag = `${viewport.name}${reduced ? ' (reduced-motion)' : ''} / moduł 2 demo`;
        const open = async (blockId) => {
          errors.length = 0;
          await page.goto(`${WEB}/dev/player-harness?module=${DEMO}&block=${blockId}`);
          await page.getByTestId('player-content-area').waitFor({ timeout: 30000 });
          await page.waitForFunction(() => [...document.querySelectorAll('img')].every((img) => img.complete), null, { timeout: 30000 });
        };
        const common = async (label) => {
          const info = await page.evaluate(() => {
            const bar = document.querySelector('[data-testid="player-bottombar"]')?.getBoundingClientRect();
            return { barInView: !!bar && bar.top >= -1 && bar.bottom <= window.innerHeight + 1, overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth };
          });
          if (!info.barInView) fail(`${label}: (n6) dolny pasek poza ekranem.`);
          if (info.overflowX > 1) fail(`${label}: (n6) strona przewija się w poziomie o ${info.overflowX}px.`);
          if (errors.length > 0) fail(`${label}: (n6) błędy: ${errors.join(' | ')}`);
        };

        // (n1) odsłuch
        await open('nagranie');
        let label = `${tag} / nagranie (odsłuch)`;
        for (const id of ['recording-wave', 'recording-play', 'recording-flag', 'recording-submit']) {
          await page.getByTestId(id).scrollIntoViewIfNeeded();
          if (!(await inArea(page, `[data-testid="${id}"]`))) fail(`${label}: (n1) ${id} poza obszarem bloku.`);
        }
        const listenTarget = await minTarget(page, '[data-testid="call-recording"] button:not([disabled])');
        if (listenTarget < 43.5) fail(`${label}: (n1) przycisk mniejszy niż 44 px (${listenTarget.toFixed(1)}).`);
        await page.getByTestId('recording-wave').focus();
        await page.keyboard.press('f');
        if ((await page.getByTestId('recording-tap-marker').count()) !== 1) fail(`${label}: (n1) F nie dodało flagi.`);
        await shot(page, `${viewport.name}${reduced ? '-rm' : ''}-modul2-odsluch`);
        await common(label);
        step(`${label}: (n1, n6) OK`, true);

        // (n2) transkrypcja i wynik
        label = `${tag} / nagranie (transkrypcja + wynik)`;
        await page.getByRole('tab', { name: 'Transkrypcja' }).click();
        const flagTarget = await minTarget(page, '[data-testid^="recording-segment-flag-"]');
        if (flagTarget < 43.5) fail(`${label}: (n2) flaga przy kwestii mniejsza niż 44 px (${flagTarget.toFixed(1)}).`);
        await page.getByTestId('recording-segment-flag-s1').click();
        await page.getByTestId('recording-segment-flag-s2').click();
        await page.route('**/api/courses/*/progress', (route) =>
          route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
              status: 'IN_PROGRESS',
              currentBlockIndex: 1,
              score: 40,
              lastResult: {
                blockIndex: 0,
                blockId: 'nagranie',
                type: 'CALL_RECORDING',
                correct: false,
                points: 0.23,
                detail: {
                  flags: [
                    { segmentId: 's1', category: 'fear', hit: true },
                    { segmentId: 's3', category: 'urgency', hit: false },
                    { segmentId: 's4', category: 'code_request', hit: false },
                  ],
                  falseTaps: 1,
                },
                reaction: { text: 'Część manipulacji umknęła - zobacz omówienie.' },
              },
              notes: [],
              gamification: null,
            }),
          }),
        );
        await page.getByTestId('recording-submit').click();
        await page.getByTestId('call-recording-result').waitFor({ timeout: 15000 });
        await page.getByTestId('recording-result-s4').scrollIntoViewIfNeeded();
        if (!(await inArea(page, '[data-testid="recording-result-s4"]'))) fail(`${label}: (n2) ostatnia rozstrzygnięta kwestia poza obszarem bloku.`);
        if (await page.locator('.pbar-next').isDisabled()) fail(`${label}: (n2) „Dalej” nieaktywny po wyniku.`);
        await shot(page, `${viewport.name}${reduced ? '-rm' : ''}-modul2-wynik`);
        await page.unroute('**/api/courses/*/progress');
        await common(label);
        step(`${label}: (n2, n6) OK`, true);

        // (n3) omówienie na transkrypcji
        await open('omowienie');
        label = `${tag} / omówienie (transkrypcja)`;
        if (!(await inArea(page, '[data-testid="replay-card"]'))) fail(`${label}: (n3) karta znacznika poza obszarem bloku.`);
        const markerTarget = await minTarget(page, '[data-testid^="replay-marker-"]');
        if (markerTarget < 43.5) fail(`${label}: (n3) znacznik mniejszy niż 44 px (${markerTarget.toFixed(1)}).`);
        if (!(await page.locator('.pbar-next').isDisabled())) fail(`${label}: (n3) „Dalej” aktywny przed ostatnim znacznikiem.`);
        await page.getByTestId('replay-next').click();
        await page.getByTestId('replay-next').click();
        if (!(await inArea(page, '[data-testid="replay-card"]'))) fail(`${label}: (n3) karta ostatniego znacznika poza obszarem bloku.`);
        await page.getByTestId('replay-marker-3').scrollIntoViewIfNeeded();
        if (!(await inArea(page, '[data-testid="replay-marker-3"]'))) fail(`${label}: (n3) znacznik 3 poza obszarem bloku.`);
        if (await page.locator('.pbar-next').isDisabled()) fail(`${label}: (n3) „Dalej” nieaktywny po ostatnim znaczniku.`);
        await shot(page, `${viewport.name}${reduced ? '-rm' : ''}-modul2-omowienie`);
        await common(label);
        step(`${label}: (n3, n6) OK`, true);

        // (n4) omówienie na grafice
        await open('omowienie-grafika');
        label = `${tag} / omówienie (grafika)`;
        // Grafika omówienia montuje się dopiero po pomiarze orientacji (ReplayImage) - czekamy na nią, potem na jej dekodowanie.
        await page.locator('[data-testid="annotated-replay"] img').waitFor({ state: 'attached', timeout: 30000 });
        const brokenReplay = await brokenModuleImages(page);
        if (brokenReplay.length > 0) fail(`${label}: (n4) grafika omówienia nie załadowana: ${describeBroken(brokenReplay)}`);
        const pins = await page.evaluate(() => {
          const img = document.querySelector('[data-testid="annotated-replay"] img');
          const box = img?.getBoundingClientRect();
          return {
            loaded: !!img && img.naturalWidth > 0,
            inside: [...document.querySelectorAll('[data-testid^="replay-marker-"]')].every((pin) => {
              const r = pin.getBoundingClientRect();
              const cx = r.left + r.width / 2;
              const cy = r.top + r.height / 2;
              return !!box && cx >= box.left && cx <= box.right && cy >= box.top && cy <= box.bottom;
            }),
          };
        });
        if (!pins.loaded) fail(`${label}: (n4) grafika omówienia nie załadowana.`);
        if (!pins.inside) fail(`${label}: (n4) znacznik poza grafiką.`);
        if (!(await inArea(page, '[data-testid="replay-card"]'))) fail(`${label}: (n4) karta znacznika poza obszarem bloku.`);
        await common(label);
        step(`${label}: (n4, n6) OK`, true);

        // (n5) scena i zbliżenie (bez warstwy tekstu - D-133, i18n-4)
        await open('biuro-helpdesk');
        label = `${tag} / scena i zbliżenie`;
        await page.getByTestId('hotspot-overlay-telefon').click();
        // Grafika zbliżenia montuje się po dojeździe kamery (faza "open") - czekamy na nią, potem na dekodowanie.
        await page.locator('[data-testid="scene-zoom"][data-phase="open"]').waitFor({ timeout: 10000 });
        await page.waitForFunction(
          () => {
            const zoom = [...document.querySelectorAll('[data-testid="scene-zoom"] img')];
            return zoom.length > 0 && zoom.every((img) => img.complete);
          },
          null,
          { timeout: 30000 },
        );
        const brokenZoom = await brokenModuleImages(page);
        if (brokenZoom.length > 0) fail(`${label}: (n5) grafika sceny albo zbliżenia nie załadowana: ${describeBroken(brokenZoom)}`);
        await shot(page, `${viewport.name}${reduced ? '-rm' : ''}-modul2-zblizenie`);
        await common(label);
        step(`${label}: (n5, n6) OK`, true);

        // (n7) przesłuchanie (D-118): podważenie dowodem (odpowiedź /challenge podstawiona z treści modułu podglądu - trafienie, gdy odnośnik
        // notatki podglądu `<blok>.<element>` = refutedBy) i konsola.
        const demoBlocks = JSON.parse(readFileSync(join(process.cwd(), 'packages', 'content', 'dev-modules', DEMO, 'module.json'), 'utf8')).blocks;
        await page.route('**/api/courses/*/blocks/*/challenge', async (route) => {
          const { lineId, noteRef } = JSON.parse(route.request().postData() ?? '{}');
          const blockId = decodeURIComponent(route.request().url().split('/blocks/')[1].split('/')[0]);
          const found = demoBlocks.find((b) => b.id === blockId)?.questions.flatMap((q) => q.lines).find((l) => l.id === lineId);
          const correct = found?.contradiction?.refutedBy === noteRef;
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
              blockId,
              lineId,
              correct,
              ...(correct ? { line: found.contradiction.challengeLine, note: { blockId, ...found.contradiction.note, ref: `${blockId}.${lineId}` } } : {}),
              evidence: { collected: 1, total: 4, perBlock: [{ blockId, collected: 1, total: 3 }] },
            }),
          });
        });
        // Kwestia otwierająca „pisze się” (wskaźnik) - chipy pod wątkiem przesuwają się, a klik Playwrighta w ruchomy element ponawia
        // przewinięcie z wymuszonym wyrównaniem i przesuwa kontenery z overflow: hidden (artefakt testu, jak przy easter eggu).
        const openingShown = () => page.waitForFunction(() => !document.querySelector('[data-testid="dialogue-typing"]'), null, { timeout: 15000 });
        // Żaden kontener odtwarzacza (poza listami, które przewijają się celowo) nie jest przesunięty w bok.
        const noShift = async (where) => {
          const shifted = await page.evaluate(() =>
            [...document.querySelectorAll('*')]
              .filter((el) => el.scrollLeft > 0 && !el.matches('[role="tablist"], .dialogue-chips'))
              .map((el) => `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 60)} L${el.scrollLeft}`),
          );
          if (shifted.length > 0) fail(`${where}: (n7) kontener przesunięty w bok: ${shifted.join(' | ')}`);
        };
        await open('przesluchanie-karola');
        label = `${tag} / przesłuchanie (podważenie)`;
        await openingShown();
        await page.getByRole('button', { name: 'Czy podawałeś jakieś kody?' }).click();
        const lie = page.getByTestId('interrogation-line').filter({ hasText: 'Nie, żadnych kodów' });
        await lie.waitFor({ timeout: 15000 });
        await page.getByTestId('interrogation-line').filter({ hasText: 'Telefon cały czas' }).waitFor({ timeout: 15000 });
        const chipTarget = await minTarget(page, '[data-testid="interrogation-block"] ul[aria-label="Pytania do zadania"] button');
        if (chipTarget < 43.5) fail(`${label}: (n7) pytanie mniejsze niż 44 px (${chipTarget.toFixed(1)}).`);
        await lie.click();
        await page.getByRole('button', { name: 'Podważ', exact: true }).scrollIntoViewIfNeeded();
        if (!(await inArea(page, '[data-testid="interrogation-actions"]'))) fail(`${label}: (n7) akcje kwestii poza obszarem bloku.`);
        const actionTarget = await minTarget(page, '[data-testid="interrogation-actions"] button');
        if (actionTarget < 43.5) fail(`${label}: (n7) akcja kwestii mniejsza niż 44 px (${actionTarget.toFixed(1)}).`);
        await page.getByRole('button', { name: 'Podważ', exact: true }).click();
        await page.getByTestId('interrogation-picker').waitFor();
        if (!(await inArea(page, '[data-testid="interrogation-picker"]'))) fail(`${label}: (n7) wybór dowodu poza obszarem bloku.`);
        const evidenceTarget = await minTarget(page, '[data-testid="interrogation-evidence"]');
        if (evidenceTarget < 43.5) fail(`${label}: (n7) dowód do wyboru mniejszy niż 44 px (${evidenceTarget.toFixed(1)}).`);
        await shot(page, `${viewport.name}${reduced ? '-rm' : ''}-modul2-podwazenie`);
        await page.getByTestId('interrogation-evidence').filter({ hasText: 'liczbę 47' }).click();
        const admission = page.getByTestId('interrogation-admission');
        await admission.waitFor({ timeout: 10000 });
        await admission.scrollIntoViewIfNeeded();
        if (!(await inArea(page, '[data-testid="interrogation-admission"]'))) fail(`${label}: (n7) przyznanie poza obszarem bloku.`);
        if (!(await lie.textContent())?.includes('Sprzeczność obalona')) fail(`${label}: (n7) kwestia bez oznaczenia obalonej sprzeczności.`);
        await shot(page, `${viewport.name}${reduced ? '-rm' : ''}-modul2-przyznanie`);
        await noShift(label);
        await common(label);
        step(`${label}: (n7, n6) pytania, akcje kwestii i wybór dowodu w bloku, ≥ 44 px, przyznanie po trafieniu OK`, true);

        await open('przesluchanie-pawla');
        label = `${tag} / przesłuchanie (konsola)`;
        await openingShown();
        await page.getByRole('button', { name: 'Pokaż, co widać w konsoli.' }).click();
        const consolePanel = page.getByTestId('interrogation-console');
        await consolePanel.waitFor({ timeout: 15000 });
        if (!(await inArea(page, '[data-testid="interrogation-console"]'))) fail(`${label}: (n7) konsola poza obszarem bloku.`);
        const consoleTarget = await minTarget(page, '[data-testid="interrogation-console"] button');
        if (consoleTarget < 43.5) fail(`${label}: (n7) przycisk konsoli mniejszy niż 44 px (${consoleTarget.toFixed(1)}).`);
        for (const tab of ['Logowania', 'Reguły poczty', 'Programy', 'CRM']) {
          await consolePanel.getByRole('tab', { name: tab }).click();
          const evidenceRow = consolePanel.locator('[data-testid="dossier-rows"] button').filter({ hasText: /9:0[469]|9:31/ }).first();
          await evidenceRow.scrollIntoViewIfNeeded();
          if (!(await inArea(page, '[data-testid="interrogation-console"] [data-testid="dossier-rows"]'))) fail(`${label}: (n7) wiersze zakładki ${tab} poza obszarem bloku.`);
          await evidenceRow.click();
        }
        if (!(await consolePanel.textContent())?.includes('Konsola przejrzana.')) fail(`${label}: (n7) konsola nieprzejrzana po zaznaczeniu śladów.`);
        await noShift(label);
        await shot(page, `${viewport.name}${reduced ? '-rm' : ''}-modul2-konsola`);
        await consolePanel.getByRole('button', { name: 'Zamknij konsolę' }).click();
        await page.getByTestId('interrogation-console-open').waitFor();
        await common(label);
        step(`${label}: (n7, n6) konsola w bloku, zakładki i ślady ≥ 44 px, przejrzana OK`, true);
        await page.unroute('**/api/courses/*/blocks/*/challenge');

        // (n8) OSINT (D-121): strona w wariancie zgodnym z orientacją (telefon w pionie - pionowa, przewijana), obszary ≥ 44 px, zaznaczanie,
        // nagranie przy obszarze (transkrypcja doczytana do końca - ukryte zakończenie w notatniku), wynik na tej samej stronie.
        await open('osint');
        label = `${tag} / OSINT`;
        const osintVariant = await page.getByTestId('osint-frame').getAttribute('data-variant');
        const phonePortrait = viewport.width < viewport.height;
        if (osintVariant !== (phonePortrait ? 'portrait' : 'landscape')) fail(`${label}: (n8) wariant strony ${osintVariant} (telefon w pionie: ${phonePortrait}).`);
        // Telefon (także w poziomie - niska ramka): strona na całą szerokość ramki, przewijana; „contain” dawał tam nieczytelną miniaturę.
        const osintScroll = await page.evaluate(() => {
          const frame = document.querySelector('[data-testid="osint-frame"]');
          return { scroll: frame.dataset.scroll === 'true', pageWidth: document.querySelector('[data-testid="osint-page"]').getBoundingClientRect().width, frameWidth: frame.clientWidth };
        });
        const phoneViewport = phonePortrait || viewport.height <= 500;
        if (osintScroll.scroll !== phoneViewport) fail(`${label}: (n8) przewijana strona: ${osintScroll.scroll} (telefon: ${phoneViewport}).`);
        if (phoneViewport && osintScroll.pageWidth < osintScroll.frameWidth - 2) fail(`${label}: (n8) strona węższa niż ramka (${osintScroll.pageWidth.toFixed(0)} < ${osintScroll.frameWidth}).`);
        const spotTarget = await page.evaluate(() =>
          Math.min(
            ...[...document.querySelectorAll('[data-testid="osint-spot"] [data-hit]')].map((hit) => {
              const r = hit.getBoundingClientRect();
              return Math.min(r.width, r.height);
            }),
          ),
        );
        if (spotTarget < 43.5) fail(`${label}: (n8) obszar mniejszy niż 44 px (${spotTarget.toFixed(1)}).`);
        for (const name of ['Paweł Nowicki, specjalista IT, helpdesk', 'Webinar: Bezpieczna praca zdalna', 'Godziny otwarcia']) {
          const spotButton = page.getByRole('button', { name, exact: true });
          await spotButton.scrollIntoViewIfNeeded();
          await spotButton.click();
          if ((await spotButton.getAttribute('aria-pressed')) !== 'true') fail(`${label}: (n8) obszar „${name}” nie zaznaczony.`);
        }
        await page.getByTestId('osint-play').scrollIntoViewIfNeeded();
        await page.getByTestId('osint-play').click();
        const player = page.getByTestId('osint-player');
        await player.waitFor();
        if (!(await inArea(page, '[data-testid="osint-player"]'))) fail(`${label}: (n8) nakładka nagrania poza obszarem bloku.`);
        await page.getByTestId('osint-transcript').evaluate((region) => region.scrollTo({ top: region.scrollHeight }));
        await page.getByTestId('osint-secret-ending').waitFor({ timeout: 10000 });
        await shot(page, `${viewport.name}${reduced ? '-rm' : ''}-modul2-osint-webinar`);
        await player.getByRole('button', { name: 'Zamknij nagranie' }).click();
        await page.route('**/api/courses/*/progress', (route) =>
          route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
              status: 'IN_PROGRESS',
              currentBlockIndex: 1,
              score: 50,
              lastResult: {
                blockIndex: 0,
                blockId: 'osint',
                type: 'OSINT_SPOT',
                correct: false,
                points: 0.25,
                detail: {
                  spots: demoBlocks
                    .find((b) => b.id === 'osint')
                    .spots.map((s) => ({ id: s.id, used: s.used, marked: ['zespol-pawel', 'webinar', 'godziny'].includes(s.id), ...(s.trapText ? { trapText: s.trapText } : {}) })),
                },
              },
              notes: [],
              gamification: null,
            }),
          }),
        );
        await page.locator('.pbar-next').click();
        await page.getByTestId('osint-summary').waitFor({ timeout: 15000 });
        await page.getByTestId('osint-explanations').scrollIntoViewIfNeeded();
        if (!(await inArea(page, '[data-testid="osint-explanations"]'))) fail(`${label}: (n8) wyjaśnienia wyniku poza obszarem bloku.`);
        await shot(page, `${viewport.name}${reduced ? '-rm' : ''}-modul2-osint-wynik`);
        await page.unroute('**/api/courses/*/progress');
        // Wyróżnienie w notatniku - notatnik usunięty z odtwarzacza (D-162).
        await noShift(label);
        await common(label);
        step(`${label}: (n8, n6) wariant strony, obszary ≥ 44 px, nagranie z ukrytym zakończeniem, wynik na stronie OK`, true);

        // (n9) Rozmowa na żywo (D-123): ekran przed połączeniem (przełącznik limitu, „Odbierz” ≥ 44 px, w obszarze bloku), połączenie - kwestia
        // ≥ 15 px, odpowiedzi ≥ 44 px w obszarze, pasek odliczania; zakończenie; wynik z oceną i transkrypcją na tym samym ekranie.
        await open('na-zywo');
        label = `${tag} / rozmowa na żywo`;
        for (const id of ['live-call-answer', 'live-call-no-limit']) {
          if (!(await inArea(page, `[data-testid="${id}"]`))) fail(`${label}: (n9) ${id} poza obszarem bloku.`);
        }
        const ringTarget = await minTarget(page, '[data-testid="live-call-answer"], label:has([data-testid="live-call-no-limit"])');
        if (ringTarget < 43.5) fail(`${label}: (n9) cel na ekranie połączenia mniejszy niż 44 px (${ringTarget.toFixed(1)}).`);
        await shot(page, `${viewport.name}${reduced ? '-rm' : ''}-modul2-rozmowa-dzwoni`);
        await page.getByTestId('live-call-answer').click();
        await page.getByTestId('live-call-line').waitFor();
        await page.getByTestId('live-call-timer').waitFor({ timeout: 5000 });
        const lineFont = await page.getByTestId('live-call-line').evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
        if (lineFont < 14.95) fail(`${label}: (n9) kwestia dzwoniącego ${lineFont}px (< 15).`);
        const choiceTarget = await minTarget(page, '[data-testid="live-call-choice"]');
        if (choiceTarget < 43.5) fail(`${label}: (n9) odpowiedź mniejsza niż 44 px (${choiceTarget.toFixed(1)}).`);
        const choiceCount = await page.getByTestId('live-call-choice').count();
        for (let i = 0; i < choiceCount; i++) {
          if (!(await inArea(page, `[data-testid="live-call-choice"]:nth-of-type(${i + 1})`))) fail(`${label}: (n9) odpowiedź ${i + 1} poza obszarem bloku.`);
        }
        await shot(page, `${viewport.name}${reduced ? '-rm' : ''}-modul2-rozmowa`);
        await page.getByRole('button', { name: /Jaką liczbę mam wpisać/ }).click();
        await page.getByTestId('live-call-line').filter({ hasText: 'szybko' }).waitFor();
        await page.getByRole('button', { name: /Rozłączam się i dzwonię/ }).click();
        await page.getByTestId('live-call-ending').waitFor();
        if (!(await inArea(page, '[data-testid="live-call-ending"]'))) fail(`${label}: (n9) zakończenie poza obszarem bloku.`);
        await page.route('**/api/courses/*/progress', (route) =>
          route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
              status: 'IN_PROGRESS',
              currentBlockIndex: 1,
              score: 100,
              lastResult: { blockIndex: 0, blockId: 'na-zywo', type: 'LIVE_CALL', correct: true, points: 1, detail: { ending: 'koniec-a', outcome: 'good', gaveInfo: [] } },
              notes: [],
              gamification: null,
            }),
          }),
        );
        await page.locator('.pbar-next').click();
        await page.getByTestId('live-call-outcome').waitFor({ timeout: 15000 });
        await page.getByTestId('live-call-ending').scrollIntoViewIfNeeded();
        if (!(await inArea(page, '[data-testid="live-call-ending"]'))) fail(`${label}: (n9) zakończenie w wyniku poza obszarem bloku.`);
        await shot(page, `${viewport.name}${reduced ? '-rm' : ''}-modul2-rozmowa-wynik`);
        await page.unroute('**/api/courses/*/progress');
        await noShift(label);
        await common(label);
        step(`${label}: (n9, n6) ekran połączenia, odpowiedzi ≥ 44 px, kwestia ≥ 15 px, limit czasu, zakończenie i wynik OK`, true);

        await context.close();
      }
    }
  }

  // JĘZYK KURSU (D-133, D-162): kurs dwujęzyczny (`?localeUi=switch`) i kurs bez języka gracza (`?localeUi=badge`) - od D-162 BEZ
  // przełącznika i plakietki w odtwarzaczu (decyzja właściciela): (j0) żadnej kontrolki języka; (j1) pasek górny bez przepełnienia w
  // poziomie i każdy jego element w ramce; (j3) strona bez przewijania w poziomie; (j4) węziej: przedmiot odprawy („Odbierz telefon”) w całości
  // w obszarze bloku.
  if (runs('jezyk')) {
    for (const viewport of [...BRIEFING_VIEWPORTS, { name: '360x740', width: 360, height: 740, isMobile: true }]) {
      const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height }, hasTouch: true, isMobile: viewport.isMobile ?? false, reducedMotion: 'reduce' });
      const page = await context.newPage();
      for (const variant of ['switch', 'badge']) {
        const label = `${viewport.name} / język / ${variant === 'switch' ? 'kurs dwujęzyczny' : 'kurs bez języka gracza'}`;
        await page.goto(`${WEB}/dev/player-harness?block=odprawa&localeUi=${variant}`);
        await page.getByTestId('player-content-area').waitFor({ timeout: 30000 });
        const narrow = viewport.width < 640;
        const leftovers = await page.locator('[data-testid^="course-language"], [data-testid^="polish-only-badge"]').count();
        if (leftovers > 0) fail(`${label}: (j0) w odtwarzaczu jest kontrolka języka (${leftovers}) - od D-162 nie powinno jej być.`);
        const info = await page.evaluate(() => {
          const bar = document.querySelector('.player-topbar');
          const frame = document.querySelector('main.player-frame').getBoundingClientRect();
          // Wypełnienie paska postępu wysuwa się zza lewej krawędzi toru (translateX, overflow-hidden, D-090) - z założenia poza torem.
          const outside = [...bar.querySelectorAll('a, button, h1, [data-testid]:not([data-testid="progress-fill"])')]
            .filter((el) => {
              const r = el.getBoundingClientRect();
              return r.width > 0 && (r.left < frame.left - 1 || r.right > frame.right + 1);
            })
            .map((el) => el.getAttribute('data-testid') ?? el.getAttribute('aria-label') ?? el.textContent.trim().slice(0, 30));
          return {
            overflow: bar.scrollWidth - bar.clientWidth,
            outside,
            pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          };
        });
        if (info.overflow > 1) fail(`${label}: (j1) pasek górny przepełniony o ${info.overflow}px.`);
        if (info.outside.length > 0) fail(`${label}: (j1) poza ramką: ${info.outside.join(', ')}`);
        if (info.pageOverflow > 1) fail(`${label}: (j3) strona przewija się w poziomie o ${info.pageOverflow}px.`);
        // (j4) Wąski ekran: przedmiot odprawy w obszarze bloku (układ 'fill' z overflow-clip).
        if (narrow) {
          const area = await boxOf(page, '[data-testid="player-content-area"]');
          const item = await page.getByRole('button', { name: 'Odbierz telefon' }).boundingBox();
          if (!item || !contains(area, item)) fail(`${label}: (j4) przedmiot odprawy „Odbierz telefon” poza obszarem bloku.`);
        }
        await shot(page, `${viewport.name}-jezyk-${variant}`);
        step(`${label}: (j0-j4) bez kontrolki języka, pasek górny bez przepełnienia, w ramce OK`, true);
      }
      await context.close();
    }
  }

  // EKRAN STARTU MODUŁU (szablon modułu, D-163): `?start=1` - moduły 1-5 z okładką (`cover` z treści, D-167, D-170, D-173), moduł 2 bez
  // okładki (`noCover=1` - tło strony #0B0810, D-266) i moduł 5 w pseudo-lokalizacji (dłuższy tytuł i opis). Sprawdzamy:
  //  (s1) strona bez przewijania; (s2) Start, X, CC i głośnik w całości na ekranie, cele >= 44 px; (s3) tytuł bez przepełnienia w poziomie,
  //  opis >= 16 px; (s4) komputer: tytuł, opis i Start w kolumnie treści (lewa połowa); telefon: karta przy dolnej krawędzi, okładka nad nią;
  //  (s5) kategoria w ekranie i nie nachodzi na X; (s6) okładka się wczytała / bez okładki - ciemne tło; (s7) okienko głośności w ekranie,
  //  suwak i „Wycisz lektora” nieprzycięte (elementFromPoint), karta bez przewijania przy otwartym okienku, Escape je zamyka; (s8) Start prowadzi do pierwszego bloku (obszar bloku widoczny, ekranu startu nie ma);
  //  (s9) uwaga startu w czerwonej ramce (D-171; moduł 1, też xx): w ekranie, nad Start, w panelu, ≥ 16 px, bez przepełnienia.
  if (runs('start')) {
    const START_CASES = [
      { name: 'moduł 5 z okładką', query: 'module=najlatwiejsze-drzwi&start=1', cover: true },
      { name: 'moduł 1 z okładką i uwagą', query: 'module=dev-modul-1&start=1', cover: true, notice: true },
      { name: 'moduł 1 „Webinar” z okładką i uwagą', query: 'module=wyludzone-haslo&start=1', cover: true, notice: true },
      { name: 'moduł 2 bez okładki', query: 'module=glos-z-helpdesku&start=1&noCover=1', cover: false },
      { name: 'moduł 2 z okładką', query: 'module=glos-z-helpdesku&start=1', cover: true },
      { name: 'moduł 3 z okładką', query: 'module=lancuszek&start=1', cover: true },
      { name: 'moduł 4 z okładką', query: 'module=na-skroty&start=1', cover: true },
      { name: 'moduł 5 xx', query: 'module=najlatwiejsze-drzwi&start=1&pseudo=1', cover: true },
      // Moduł 5 po angielsku (B-146 pkt 2): tytuł i podtytuł EN.
      { name: 'moduł 5 en', query: 'module=najlatwiejsze-drzwi&start=1&locale=en', cover: true },
      { name: 'moduł 1 xx z uwagą', query: 'module=dev-modul-1&start=1&pseudo=1', cover: true, notice: true },
    ];
    const START_VIEWPORTS = [...BRIEFING_VIEWPORTS, { name: '360x740', width: 360, height: 740, isMobile: true }];
    for (const viewport of START_VIEWPORTS) {
      const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height }, hasTouch: true, isMobile: viewport.isMobile ?? false, reducedMotion: 'reduce' });
      const page = await context.newPage();
      for (const testCase of START_CASES) {
        const label = `${viewport.name} / start / ${testCase.name}`;
        await page.goto(`${WEB}/dev/player-harness?${testCase.query}`);
        await page.getByTestId('module-start').waitFor({ timeout: 30000 });
        const narrow = viewport.width < 640;
        if (testCase.cover) await page.waitForFunction(() => document.querySelector('[data-testid="module-start-cover"]')?.complete === true, null, { timeout: 15000 });
        const info = await page.evaluate(() => {
          const rect = (el) => {
            if (!el) return null;
            const r = el.getBoundingClientRect();
            return { x: r.x, y: r.y, width: r.width, height: r.height };
          };
          const root = document.querySelector('[data-testid="module-start"]');
          const buttons = [...root.querySelectorAll('a, button')].map((el) => ({ name: el.getAttribute('aria-label') ?? el.textContent.trim(), box: rect(el) }));
          const h1 = root.querySelector('h1');
          const subtitle = root.querySelector('main p.module-start-subtitle');
          const notice = root.querySelector('[data-testid="module-start-notice"]');
          const cover = root.querySelector('[data-testid="module-start-cover"]');
          return {
            scrollY: document.documentElement.scrollHeight - innerHeight,
            scrollX: document.documentElement.scrollWidth - innerWidth,
            buttons,
            h1: rect(h1),
            h1Overflow: h1.scrollWidth - h1.clientWidth,
            subtitle: rect(subtitle),
            subtitleSize: subtitle ? parseFloat(getComputedStyle(subtitle).fontSize) : null,
            notice: notice
              ? { box: rect(notice), size: parseFloat(getComputedStyle(notice).fontSize), border: getComputedStyle(notice).borderTopColor, overflow: notice.scrollWidth - notice.clientWidth }
              : null,
            card: rect(root.querySelector('.module-start-card')),
            category: rect(root.querySelector('[data-testid="module-start-category"]')),
            cover: cover ? { loaded: cover.naturalWidth > 0, box: rect(cover) } : null,
            background: getComputedStyle(root).backgroundColor,
          };
        });
        const screen = { x: 0, y: 0, width: viewport.width, height: viewport.height };
        if (info.scrollY > 1 || info.scrollX > 1) fail(`${label}: (s1) strona się przewija (${info.scrollX}x${info.scrollY}).`);
        for (const name of ['Start', 'Zakończ i wróć do listy kursów', 'Napisy']) {
          const button = info.buttons.find((b) => b.name === name);
          if (!button) fail(`${label}: (s2) brak przycisku „${name}”.`);
          if (!contains(screen, button.box)) fail(`${label}: (s2) „${name}” poza ekranem - ${JSON.stringify(button.box)}.`);
          if (button.box.height < 43.5 || button.box.width < 43.5) fail(`${label}: (s2) „${name}” ma ${button.box.width}x${button.box.height}px (<44).`);
        }
        const speaker = info.buttons.find((b) => /^Głośność lektora|^Lektor wyciszony/.test(b.name));
        if (!speaker || !contains(screen, speaker.box)) fail(`${label}: (s2) głośnik poza ekranem albo go brak.`);
        if (info.h1Overflow > 1) fail(`${label}: (s3) tytuł przepełniony w poziomie o ${info.h1Overflow}px.`);
        if (info.subtitle && info.subtitleSize < 16) fail(`${label}: (s3) opis ma ${info.subtitleSize}px (<16).`);
        if (info.subtitle && !contains(screen, info.subtitle)) fail(`${label}: (s3) opis poza ekranem - ${JSON.stringify(info.subtitle)}.`);
        const start = info.buttons.find((b) => b.name === 'Start').box;
        if (narrow) {
          if (Math.abs(info.card.y + info.card.height - viewport.height) > 1) fail(`${label}: (s4) karta nie przylega do dolnej krawędzi - ${JSON.stringify(info.card)}.`);
          if (testCase.cover && !(info.cover.box.y < info.card.y)) fail(`${label}: (s4) okładka nie jest nad kartą.`);
        } else {
          // Szerokość kolumny treści z DOM (`div.module-start-panel`, 50%, na niskim ekranie szerszy - globals.css; od D-266 bez tła), treść jest
          // wyśrodkowana w pionie.
          const panelRight = (await page.locator('div.module-start-panel[aria-hidden="true"]').boundingBox()).width + 1;
          for (const [what, box] of [['tytuł', info.h1], ['opis', info.subtitle], ['uwaga', info.notice?.box], ['Start', start]]) {
            if (box && box.x + box.width > panelRight) fail(`${label}: (s4) ${what} wychodzi poza kolumnę treści (prawa krawędź ${box.x + box.width} > ${panelRight}).`);
          }
        }
        // (s9) Uwaga startu (D-171): jest tam, gdzie moduł ją ma, w ekranie, przed Start, tekst ≥ 16 px bez przepełnienia, czerwona ramka.
        if (Boolean(testCase.notice) !== Boolean(info.notice)) fail(`${label}: (s9) uwaga startu ${testCase.notice ? 'nie pokazała się' : 'pokazała się bez pola w module'}.`);
        if (info.notice) {
          if (!contains(screen, info.notice.box)) fail(`${label}: (s9) uwaga poza ekranem - ${JSON.stringify(info.notice.box)}.`);
          if (info.notice.box.y + info.notice.box.height > start.y + 1) fail(`${label}: (s9) uwaga nie leży nad przyciskiem Start.`);
          if (info.notice.size < 16) fail(`${label}: (s9) uwaga ma ${info.notice.size}px (<16).`);
          if (info.notice.overflow > 0) fail(`${label}: (s9) tekst uwagi wychodzi poza ramkę w poziomie.`);
          if (info.notice.border !== 'rgb(217, 72, 59)') fail(`${label}: (s9) ramka uwagi nie jest czerwona (#D9483B) - ${info.notice.border}.`);
        }
        const close = info.buttons.find((b) => b.name === 'Zakończ i wróć do listy kursów').box;
        if (!contains(screen, info.category)) fail(`${label}: (s5) kategoria poza ekranem - ${JSON.stringify(info.category)}.`);
        if (info.category.x < close.x + close.width) fail(`${label}: (s5) kategoria nachodzi na X.`);
        if (testCase.cover && !info.cover?.loaded) fail(`${label}: (s6) okładka się nie wczytała.`);
        // Szeroko (D-168): okładka w prawej części ekranu - od 40% (niski ekran: 52%) do prawej krawędzi, cała wysokość.
        if (testCase.cover && !narrow) {
          const fromLeft = viewport.height <= 520 ? 0.52 : 0.4;
          const box = info.cover.box;
          if (Math.abs(box.x - viewport.width * fromLeft) > 2 || Math.abs(box.x + box.width - viewport.width) > 2 || Math.abs(box.height - viewport.height) > 2) {
            fail(`${label}: (s6) okładka nie leży w prawej części ekranu (od ${fromLeft * 100}% do krawędzi) - ${JSON.stringify(box)}.`);
          }
        }
        // Wygląd „fiolet” (D-266): tło ekranu startu = tło strony ciemnego motywu (#0B0810), dawniej #23232A.
        if (!testCase.cover && (info.cover || info.background !== 'rgb(11, 8, 16)')) fail(`${label}: (s6) bez okładki oczekiwano tła #0B0810 (jest ${info.background}).`);
        // (s7) Okienko głośności w ekranie, Escape zamyka.
        await page.getByRole('button', { name: /^Głośność lektora|^Lektor wyciszony/ }).click();
        const panel = await page.getByTestId('volume-panel').boundingBox();
        if (!panel || !contains(screen, panel)) fail(`${label}: (s7) okienko głośności poza ekranem - ${JSON.stringify(panel)}.`);
        // boundingBox nie widzi przycięcia przez przodka z overflow - sprawdzamy, że oba końce okienka (suwak i „Wycisz lektora”) są naprawdę
        // na wierzchu w swoim punkcie, a karta nie zaczęła się przewijać.
        const clipped = await page.evaluate(() => {
          const panelEl = document.querySelector('[data-testid="volume-panel"]');
          const card = document.querySelector('.module-start-card');
          const hit = (el) => {
            const r = el.getBoundingClientRect();
            const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
            return top === el || el.contains(top);
          };
          const targets = [...panelEl.querySelectorAll('input, button')];
          // Karta przewijana (telefon: overflow auto) nie może urosnąć o okienko; na komputerze karta ma overflow visible (okienko wystaje).
          const scrolls = getComputedStyle(card).overflowY !== 'visible';
          return { hidden: targets.filter((el) => !hit(el)).map((el) => el.textContent.trim() || el.type), cardScroll: scrolls ? card.scrollHeight - card.clientHeight : 0 };
        });
        if (clipped.hidden.length > 0) fail(`${label}: (s7) w okienku głośności zasłonięte/przycięte: ${clipped.hidden.join(', ')}.`);
        if (clipped.cardScroll > 1) fail(`${label}: (s7) karta przewija się przy otwartym okienku (${clipped.cardScroll}px).`);
        await shot(page, `${viewport.name}-start-${caseShotName(testCase)}-glosnosc`);
        await page.keyboard.press('Escape');
        if ((await page.getByTestId('volume-panel').count()) > 0) fail(`${label}: (s7) Escape nie zamknął okienka głośności.`);
        await shot(page, `${viewport.name}-start-${caseShotName(testCase)}`);
        // (s8) Start -> pierwszy blok.
        await page.getByRole('button', { name: 'Start' }).click();
        await page.getByTestId('player-content-area').waitFor({ timeout: 15000 });
        if ((await page.getByTestId('module-start').count()) > 0) fail(`${label}: (s8) ekran startu został po kliknięciu Start.`);
        step(`${label}: (s1-s8) bez przewijania, przyciski w ekranie >= 44 px, panel/karta, kategoria, okładka, okienko głośności, Start OK`, true);
      }
      await context.close();
    }
  }

  // PSEUDO-LOKALIZACJA (D-143): każdy blok modułów w modelu z `locales` (moduł 3 i kolejne; moduły 1-2 mają grafiki z wpalonym PL) na
  // 390×844 z tekstami treści w `xx` (`?pseudo=1`: dłuższe o ~35%, z akcentami, w [ ]) - STAN POCZĄTKOWY bloku (bez interakcji; stany
  // po interakcji: B-157). Sprawdzamy prostokąty linii tekstu (nie glify - akcent ucięty ciasnym line-height łapią tylko zrzuty):
  //  (x1) teksty treści naprawdę w xx (co najmniej jeden widoczny tekst z „~]”);
  //  (x2) strona bez przewijania w poziomie, dolny pasek w ekranie, bez błędów strony i konsoli;
  //  (x3) żaden widoczny tekst xx nie jest ucięty przez przodka z overflow hidden/clip ani wielokropkiem (koniec „~]” musi być widać).
  // Napisy interfejsu odtwarzacza są po polsku w kodzie (D-133) - xx sprawdza miejsce na teksty treści w tych samych kontrolkach.
  // Coś się nie mieści = poprawka układu albo slotu, nie skracanie tekstu PL (decyzja właściciela 2026-10-16).
  if (runs('pseudo')) {
    const modulesRoot = join(process.cwd(), 'packages', 'content', 'modules');
    const pseudoModules = readdirSync(modulesRoot)
      .filter((slug) => existsSync(join(modulesRoot, slug, 'module.json')))
      .map((slug) => ({ slug, json: JSON.parse(readFileSync(join(modulesRoot, slug, 'module.json'), 'utf8')) }))
      .filter(({ json }) => Array.isArray(json.locales));
    if (pseudoModules.length === 0) fail('pseudo: brak modułu z `locales` do sprawdzenia.');
    // Moduł podglądu trybu prostego: SWIPE_SORT z własnymi etykietami (D-151, najdłuższa dozwolona - 16 znaków) i kartami-sytuacjami -
    // etykiety w xx na 390 px muszą się mieścić w przyciskach (decyzja właściciela 2026-10-23).
    // Tylko bloki SWIPE_SORT (pozostałe bloki podglądu sprawdza sekcja `prosty`; raport bez lessons-tekstu na starcie nie ma czego badać).
    const devSimple = JSON.parse(readFileSync(join(moduleDir('dev-tryb-prosty'), 'module.json'), 'utf8'));
    pseudoModules.push({ slug: 'dev-tryb-prosty', json: { ...devSimple, blocks: devSimple.blocks.filter((block) => block.type === 'SWIPE_SORT') } });
    const pseudoFailures = [];
    const viewport = { name: '390x844', width: 390, height: 844, isMobile: true };
    const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message.slice(0, 200)));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text().slice(0, 200));
    });
    for (const { slug, json } of pseudoModules) {
      // Film (VIDEO) nie ma widocznego tekstu treści - lektor i napisy są wpalone w obraz, a tytuł jest tylko nazwą odtwarzacza dla czytnika
      // (uwaga właściciela 2026-11-17) - nie ma czego mierzyć w xx.
      for (const blockId of json.blocks.filter((block) => block.type !== 'VIDEO').map((block) => block.id)) {
        const label = `${viewport.name} / xx / ${slug} / ${blockId}`;
        errors.length = 0;
        await page.goto(`${WEB}/dev/player-harness?module=${slug}&block=${encodeURIComponent(blockId)}&pseudo=1`);
        await page.getByTestId('player-content-area').waitFor({ timeout: 30000 });
        // Maszyna do pisania odprawy (D-145) dopisuje tekst - reduced-motion pokazuje go od razu; chwila na fonty i układ.
        await page.waitForTimeout(300);
        const info = await page.evaluate(() => {
          const frame = document.querySelector('main.player-frame');
          const bar = document.querySelector('[data-testid="player-bottombar"]')?.getBoundingClientRect();
          if (!frame) return { pseudoTexts: 0, clipped: ['brak ramki odtwarzacza (main.player-frame)'], barInView: !!bar, overflowX: 0 };
          const walker = document.createTreeWalker(frame, NodeFilter.SHOW_TEXT);
          const clipped = [];
          let pseudoTexts = 0;
          while (walker.nextNode()) {
            const node = walker.currentNode;
            const text = node.textContent;
            if (!text.includes('~')) continue;
            const el = node.parentElement;
            // Bez pomijania aria-hidden: widoczny tekst maszyny do pisania odprawy jest aria-hidden (czytnik dostaje go osobno).
            if (!el || el.closest('.sr-only, [hidden]')) continue;
            const style = getComputedStyle(el);
            if (style.visibility === 'hidden' || el.getClientRects().length === 0) continue;
            // Niewidoczne kopie rezerwujące miejsce (D-128) mają opacity 0 gdzieś w przodkach.
            let transparent = false;
            for (let a = el; a && a !== frame.parentElement; a = a.parentElement) if (getComputedStyle(a).opacity === '0') transparent = true;
            if (transparent) continue;
            pseudoTexts += /~\]/.test(text) ? 1 : 0;
            const range = document.createRange();
            range.selectNodeContents(node);
            const rects = [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0);
            if (rects.length === 0) continue;
            const short = text.trim().slice(0, 40);
            if (style.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1) clipped.push(`${short} (wielokropek)`);
            // Przodek z overflow hidden/clip ucina tekst wychodzący poza swój prostokąt; przewijany (auto/scroll) - nie (da się przewinąć).
            let checkX = true;
            let checkY = true;
            for (let a = el; a && a !== document.body && (checkX || checkY); a = a.parentElement) {
              const s = getComputedStyle(a);
              const box = a.getBoundingClientRect();
              const clips = (value) => value === 'hidden' || value === 'clip';
              const scrolls = (value) => value === 'auto' || value === 'scroll';
              const outX = checkX && clips(s.overflowX) && rects.some((r) => r.left < box.left - 1 || r.right > box.right + 1);
              const outY = checkY && clips(s.overflowY) && rects.some((r) => r.top < box.top - 1 || r.bottom > box.bottom + 1);
              if (outX || outY) {
                clipped.push(`${short} (ucięte ${outX ? 'w poziomie' : 'w pionie'} przez ${a.tagName.toLowerCase()}${a.dataset.testid ? `[${a.dataset.testid}]` : ''})`);
                break;
              }
              if (scrolls(s.overflowX)) checkX = false;
              if (scrolls(s.overflowY)) checkY = false;
            }
          }
          return {
            pseudoTexts,
            clipped,
            barInView: !!bar && bar.top >= -1 && bar.bottom <= window.innerHeight + 1,
            overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          };
        });
        // Wszystkie bloki przed werdyktem (pełna lista do poprawek układu), potem jeden błąd sekcji.
        const problems = [];
        if (info.pseudoTexts === 0) problems.push('(x1) brak widocznego tekstu w xx (podgląd ?pseudo=1 nie zadziałał?)');
        if (info.overflowX > 1) problems.push(`(x2) strona przewija się w poziomie o ${info.overflowX}px`);
        if (!info.barInView) problems.push('(x2) dolny pasek poza ekranem');
        if (errors.length > 0) problems.push(`(x2) błędy: ${errors.join(' | ')}`);
        if (info.clipped.length > 0) problems.push(`(x3) tekst xx ucięty: ${info.clipped.slice(0, 5).join('; ')}`);
        await shot(page, `${viewport.name}-xx-${slug}-${blockId}`);
        if (problems.length > 0) pseudoFailures.push(label);
        step(problems.length === 0 ? `${label}: (x1-x3) ${info.pseudoTexts} tekstów xx, bez ucięć, strona bez przewijania w poziomie OK` : `${label}: ${problems.join('; ')}`, problems.length === 0);
      }
    }
    await context.close();
    if (pseudoFailures.length > 0) fail(`pseudo: ${pseudoFailures.length} bloków z błędami (lista wyżej): ${pseudoFailures.join(', ')}`);
  }

  // TRYB PROSTY (D-132, moduł 3 i kolejne) na module podglądu packages/content/dev-modules/dev-tryb-prosty:
  //  (p1) cały widoczny tekst ramki odtwarzacza ≥ 16 px (klasa .simple-mode);
  //  (p2) przyciski odpowiedzi i werdyktu ≥ 44 px, karta i zdanie po werdykcie w obszarze bloku, dolny pasek w ekranie, strona bez
  //       przewijania w poziomie, bez błędów strony i konsoli;
  //  (p3) wybór (D-204, D-277): zaznaczenie bez oceny, „Dalej” w pasku (≥ 44 px) sprawdza, jedna zła próba - „Nie tym razem”, zdanie i poprawna na zielono, „Dalej” aktywny;
  //  (p4) SWIPE_SORT przyciskami (pierwsze 3 karty) i gestem myszy (pozostałe, w lewo i w prawo wg treści): zdanie po każdej karcie,
  //       „Dalej” aktywny po ostatniej.
  // Odpowiedź /check podstawiona z treści modułu podglądu (harness nie ma backendu; id kart w harnessie są jawne).
  // EKRAN KOŃCA MODUŁU (szablon modułu, D-165): `?completed=1&start=1` (dane modułu) - moduł 5 z okładką i nagrodą (`reward=1`: poziom,
  // nowe osiągnięcie), moduł 1 z okładką bez nagrody (wnioski `lessons`), moduły 2-4 z okładką (D-173), moduł 2 bez okładki
  // (`noCover=1`), moduł 5 xx. Sprawdzamy:
  //  (k1) strona bez przewijania; (k2) pieczątka, nagłówek i trzy kafelki widoczne bez przewijania, wartości kafelków nieucięte;
  //  (k3) przyciski ≥ 44 px i osiągalne (komputer: bez przewijania panelu; telefon i nisko: po przewinięciu karty - w ekranie);
  //  (k4) komputer: treść w lewych 60% szerokości (D-272: ciemny motyw zamiast jasnego panelu); telefon: karta przy dolnej krawędzi,
  //       okładka nad nią; (k5) zasady ≥ 15 px; (k6) okładka wczytana, tło ciemnego motywu #0B0810.
  if (runs('koniec')) {
    const END_CASES = [
      { name: 'moduł 5 z okładką i nagrodą', query: 'module=najlatwiejsze-drzwi&block=podsumowanie&completed=1&start=1&reward=1', cover: true },
      { name: 'moduł 1 z okładką', query: 'module=dev-modul-1&block=rozwiazanie-sprawy&completed=1&start=1', cover: true },
      { name: 'moduł 1 „Webinar” z okładką', query: 'module=wyludzone-haslo&block=zasady&completed=1&start=1', cover: true },
      { name: 'moduł 2 bez okładki', query: 'module=glos-z-helpdesku&block=rozwiazanie-sprawy&completed=1&start=1&noCover=1', cover: false },
      { name: 'moduł 2 z okładką', query: 'module=glos-z-helpdesku&block=rozwiazanie-sprawy&completed=1&start=1', cover: true },
      { name: 'moduł 3 z okładką', query: 'module=lancuszek&block=raport&completed=1&start=1', cover: true },
      { name: 'moduł 4 z okładką', query: 'module=na-skroty&block=raport&completed=1&start=1', cover: true },
      { name: 'moduł 5 xx', query: 'module=najlatwiejsze-drzwi&block=podsumowanie&completed=1&start=1&reward=1&pseudo=1', cover: true },
      // Moduł 5 po angielsku (B-146 pkt 2): cztery zasady EN.
      { name: 'moduł 5 en', query: 'module=najlatwiejsze-drzwi&block=podsumowanie&completed=1&start=1&reward=1&locale=en', cover: true },
    ];
    for (const viewport of [...BRIEFING_VIEWPORTS, { name: '360x740', width: 360, height: 740, isMobile: true }]) {
      const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height }, hasTouch: true, isMobile: viewport.isMobile ?? false, reducedMotion: 'reduce' });
      const page = await context.newPage();
      for (const testCase of END_CASES) {
        const label = `${viewport.name} / koniec / ${testCase.name}`;
        await page.goto(`${WEB}/dev/player-harness?${testCase.query}`);
        await page.getByTestId('module-end').waitFor({ timeout: 30000 });
        if (testCase.cover) await page.waitForFunction(() => document.querySelector('[data-testid="module-end-cover"]')?.complete === true, null, { timeout: 15000 });
        const narrow = viewport.width < 640;
        const screen = { x: 0, y: 0, width: viewport.width, height: viewport.height };
        const info = await page.evaluate(() => {
          const rect = (el) => {
            if (!el) return null;
            const r = el.getBoundingClientRect();
            return { x: r.x, y: r.y, width: r.width, height: r.height };
          };
          const root = document.querySelector('[data-testid="module-end"]');
          const card = root.querySelector('.module-end-card');
          return {
            scroll: [document.documentElement.scrollWidth - innerWidth, document.documentElement.scrollHeight - innerHeight],
            card: rect(card),
            cardScroll: card.scrollHeight - card.clientHeight,
            top: ['[data-testid="module-end-stamp"]', 'h1', '[data-testid="module-end-wynik"]', '[data-testid="module-end-punkty"]'].map((s) => ({ s, box: rect(root.querySelector(s)) })),
            tileCut: [...root.querySelectorAll('dd')].filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.textContent),
            content: ['h1', 'dl', '[data-testid="module-end-level"]', 'section'].map((s) => rect(root.querySelector(s))).filter(Boolean),
            rulesFont: root.querySelector('section ol') ? parseFloat(getComputedStyle(root.querySelector('section ol')).fontSize) : null,
            cover: rect(root.querySelector('[data-testid="module-end-cover"]')),
            coverLoaded: root.querySelector('[data-testid="module-end-cover"]')?.naturalWidth > 0,
            background: getComputedStyle(root).backgroundColor,
          };
        });
        if (info.scroll.some((v) => v > 1)) fail(`${label}: (k1) strona się przewija (${info.scroll}).`);
        for (const { s, box } of info.top) if (!box || !contains(screen, box) || !contains(info.card, box)) fail(`${label}: (k2) „${s}” poza ekranem/kartą bez przewijania - ${JSON.stringify(box)}.`);
        if (info.tileCut.length > 0) fail(`${label}: (k2) ucięte wartości kafelków: ${info.tileCut.join(', ')}.`);
        if (!narrow && viewport.height >= 600 && info.cardScroll > 1) fail(`${label}: (k3) panel przewija się o ${info.cardScroll}px na komputerze.`);
        // Harness nie przekazuje nextCourse - zamiast zablokowanego „Następny moduł · wkrótce” jest „Zobacz osiągnięcia” (D-225).
        for (const name of ['Wróć do biblioteki', 'Zagraj jeszcze raz', /Następny moduł|Zobacz osiągnięcia/]) {
          const target = page.locator('[data-testid="module-end"] main :is(a, button)').filter({ hasText: name }).first();
          await target.scrollIntoViewIfNeeded();
          const box = await target.boundingBox();
          if (!box || !contains(screen, box)) fail(`${label}: (k3) „${name}” nieosiągalny - ${JSON.stringify(box)}.`);
          if (box.height < 43.5) fail(`${label}: (k3) „${name}” ma ${box.height}px wysokości (<44).`);
        }
        if (narrow) {
          if (Math.abs(info.card.y + info.card.height - viewport.height) > 1) fail(`${label}: (k4) karta nie przylega do dolnej krawędzi - ${JSON.stringify(info.card)}.`);
          if (testCase.cover && !(info.cover.y < info.card.y)) fail(`${label}: (k4) okładka nie jest nad kartą.`);
        } else {
          const panelRight = viewport.width * 0.6 + 1;
          for (const box of info.content) if (box.x + box.width > panelRight) fail(`${label}: (k4) treść wychodzi poza lewe 60% ekranu (${(box.x + box.width).toFixed(0)} > ${panelRight.toFixed(0)}).`);
        }
        if (info.rulesFont !== null && info.rulesFont < 14.9) fail(`${label}: (k5) zasady ${info.rulesFont}px < 15px.`);
        if (testCase.cover && !info.coverLoaded) fail(`${label}: (k6) okładka się nie wczytała.`);
        // Szeroko (D-168): okładka końca od 45% szerokości do prawej krawędzi, cała wysokość.
        if (testCase.cover && !narrow) {
          const box = info.cover;
          if (Math.abs(box.x - viewport.width * 0.45) > 2 || Math.abs(box.x + box.width - viewport.width) > 2 || Math.abs(box.height - viewport.height) > 2) {
            fail(`${label}: (k6) okładka nie leży w prawej części ekranu (od 45% do krawędzi) - ${JSON.stringify(box)}.`);
          }
        }
        // Ciemny motyw (D-272): tło ekranu to `--paper` ciemnego motywu (#0B0810), z okładką i bez.
        if (info.background !== 'rgb(11, 8, 16)') fail(`${label}: (k6) oczekiwano ciemnego tła #0B0810 (jest ${info.background}).`);
        if (!testCase.cover && info.cover) fail(`${label}: (k6) bez okładki nie powinno być obrazu okładki.`);
        await page.evaluate(() => document.querySelector('.module-end-card').scrollTo(0, 0));
        await shot(page, `${viewport.name}-koniec-${caseShotName(testCase)}`);
        step(`${label}: (k1-k6) bez przewijania strony, pieczątka/nagłówek/kafelki, przyciski ≥ 44 px osiągalne, panel/karta, zasady ≥ 15 px, okładka OK`, true);
      }
      await context.close();
    }
  }

  // QUIZ W KARCIE (D-271 bez grafiki monitora; D-277 makieta `kursy layout`): moduł 5 (wielokrotny wybór) i moduł 3 (pojedynczy), także w
  // pseudo-lokalizacji xx, na komputerze, telefonie w poziomie i w pionie. Odpowiedzi /check podstawione z treści (jak sekcja `prosty`).
  // Sprawdzamy:
  //  (q1) karta w obszarze bloku; na komputerze (`stage`, ≥ 1024×600) pytanie leży wprost na karcie sceny - bez obrysu własnej karty, na
  //       ≥ 95% szerokości obszaru; poza tym karta z obrysem 1 px;
  //  (q2) bez przewijania strony i obszaru bloku (przewija się tylko karta), bez przepełnienia w poziomie w karcie, tekst ≥ 16 px;
  //  (q3) odpowiedzi ≥ 44 px, litery A, B, C… w kolejności; „Dalej” nieaktywny przed zaznaczeniem, potem ≥ 44 px i sprawdza (bez „Sprawdź”);
  //  (q4) zła odpowiedź (D-204): kolor i ✕ w kółku po prawej (litera zostaje), zdanie w karcie (po przewinięciu - widoczne w jej obrysie);
  //  (q5) po tej jednej próbie poprawne odpowiedzi na zielono z ✓ i „Poprawna odpowiedź”, „Dalej” aktywny; (q6) brak błędów strony i konsoli;
  //  (q7) bez ilustracji, także gdy treść pytania ją ma (D-277, decyzja właściciela);
  //  (q8) komputer: w pigułce „Pytanie N z M”, segmenty postępu = pytania quizu, bez pigułki napisów lektora, „Odtwórz” i CC, nieaktywny
  //       „Dalej” i „Wstecz” bez widocznego podpisu (makieta).
  /**
   * Odpowiedź /check pytania quizu jak w API po D-204 (jedna próba rozstrzyga): werdykt, zdanie zaznaczonej (pojedynczy wybór) oraz oceny
   * zaznaczonych i poprawnych niezaznaczonych (`picked`) - harness nie ma backendu. `block.options[].feedback` - tekst (już rozwinięty).
   * KOPIA logiki `decidedView`/`evaluateCheck` z apps/api/src/courses/scoring/evaluate.ts - zmiana tam wymaga zmiany tutaj.
   */
  const quizCheckReply = (block, body) => {
    const multi = Array.isArray(body.options);
    const picked = multi ? body.options : [body.option];
    const good = multi ? block.options.every((option, index) => (option.correct === true) === picked.includes(index)) : block.options[picked[0]].correct === true;
    const options = block.options.flatMap((option, index) =>
      picked.includes(index) || option.correct === true
        ? [{ option: index, result: option.correct === true ? 'good' : 'bad', feedback: option.feedback, picked: picked.includes(index) }]
        : [],
    );
    return { blockId: block.id, result: good ? 'good' : 'bad', feedback: multi ? '' : block.options[picked[0]].feedback, done: true, options };
  };

  if (runs('monitor')) {
    // `illustration: true` - treść pytania ma ilustrację (q7: nie może się pokazać).
    const MONITOR_CASES = [
      // Moduł 5 z ilustracjami przy pytaniach (standard quizu, 2026-11-22) - także q7.
      { slug: 'najlatwiejsze-drzwi', block: 'ktos-za-toba', illustration: true },
      // Moduł 3 po D-203: pytanie z ilustracją (dawne `zaloguj` bez ilustracji usunięte z treści).
      { slug: 'lancuszek', block: 'smishing', illustration: true },
      // Najdłuższe pytania z ilustracją (code review D-206): q2 - mieszczą się bez przewijania także z widoczną ilustracją (390x844, 360x800).
      { slug: 'lancuszek', block: 'niebezpieczne', illustration: true },
      { slug: 'najlatwiejsze-drzwi', block: 'cos-podpiete', illustration: true },
      // Moduł 5 po nowym filmie (D-213): pytanie o strefy sieci z kadrem z filmu.
      { slug: 'najlatwiejsze-drzwi', block: 'strefy', illustration: true },
      // Moduł 5 po angielsku (B-146 pkt 2, `?locale=en`): wszystkie pytania z ilustracją - przed przełączeniem `locales` na ["pl", "en"].
      ...['ktos-za-toba', 'cos-podpiete', 'gosc-prosi', 'strefy'].map((block) => ({ slug: 'najlatwiejsze-drzwi', block, illustration: true, locale: 'en' })),
      { slug: 'najlatwiejsze-drzwi', block: 'ktos-za-toba', pseudo: true },
      // Ilustracja obok pytania (D-200): na ekranie monitora - pojedynczy i wielokrotny wybór; (q7) niżej.
      { slug: 'dev-ilustracja', block: 'instalowac', illustration: true },
      { slug: 'dev-ilustracja', block: 'skutki', illustration: true },
    ];
    // 360x800 (popularny Android): poniżej progu chowania ilustracji (820 px wysokości, Illustrated.tsx) - pytanie mieści się bez ilustracji.
    for (const viewport of [...BRIEFING_VIEWPORTS, { name: '360x800', width: 360, height: 800, isMobile: true }, { name: '360x740', width: 360, height: 740, isMobile: true }]) {
      const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height }, hasTouch: true, isMobile: viewport.isMobile ?? false, reducedMotion: 'reduce' });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message.slice(0, 200)));
      page.on('console', (message) => {
        if (message.type() === 'error') errors.push(message.text().slice(0, 200));
      });
      let quiz;
      await page.route('**/api/courses/*/blocks/*/check', async (route) => {
        const body = JSON.parse(route.request().postData() ?? '{}');
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(quizCheckReply(quiz, body)) });
      });
      for (const testCase of MONITOR_CASES) {
        const label = `${viewport.name} / monitor / ${testCase.slug} ${testCase.block}${testCase.pseudo ? ' xx' : ''}${testCase.locale ? ` ${testCase.locale}` : ''}`;
        const json = JSON.parse(readFileSync(join(moduleDir(testCase.slug), 'module.json'), 'utf8'));
        quiz = json.blocks.find((b) => b.id === testCase.block);
        // Zdanie po odpowiedzi w języku przypadku (`locale`, jak treść w harnessie), bez tłumaczenia - po polsku.
        const text = (value) => (typeof value === 'string' ? value : (value[testCase.locale ?? 'pl'] ?? value.pl));
        quiz = { ...quiz, options: quiz.options.map((option) => ({ ...option, feedback: text(option.feedback ?? '') })) };
        errors.length = 0;
        await page.goto(`${WEB}/dev/player-harness?module=${testCase.slug}&block=${testCase.block}${testCase.pseudo ? '&pseudo=1' : ''}${testCase.locale ? `&locale=${testCase.locale}` : ''}`);
        await page.getByTestId('monitor-screen').waitFor({ timeout: 30000 });
        // Przypadek w innym języku: harness naprawdę pokazał pytanie w tym języku (inaczej sprawdzenie układu mierzyłoby tekst PL).
        if (testCase.locale) {
          const prompt = text(quiz.prompt);
          const shown = await page.evaluate((expected) => document.querySelector('[data-testid="monitor-screen"]').textContent.includes(expected), prompt);
          if (!shown) fail(`${label}: pytanie nie jest w języku ${testCase.locale} („${prompt}”).`);
        }
        // Komputer = wariant `stage` (tailwind.config.ts, globals.css).
        const desk = viewport.width >= 1024 && viewport.height >= 600;
        const geometry = async () =>
          page.evaluate(() => {
            const rect = (el) => {
              const r = el.getBoundingClientRect();
              return { x: r.x, y: r.y, width: r.width, height: r.height };
            };
            const screenEl = document.querySelector('[data-testid="monitor-screen"]');
            const area = document.querySelector('[data-testid="player-content-area"]');
            const texts = [...screenEl.querySelectorAll('*')].filter((el) => !el.closest('.sr-only, [aria-hidden="true"]') && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()));
            return {
              screen: rect(screenEl),
              area: rect(area),
              border: getComputedStyle(screenEl).borderTopWidth,
              screenOverflowX: screenEl.scrollWidth - screenEl.clientWidth,
              screenOverflowY: screenEl.scrollHeight - screenEl.clientHeight,
              areaScroll: area.scrollHeight - area.clientHeight,
              pageScroll: [document.documentElement.scrollWidth - innerWidth, document.documentElement.scrollHeight - innerHeight],
              minFont: Math.min(...texts.map((el) => parseFloat(getComputedStyle(el).fontSize))),
            };
          });
        const g = await geometry();
        // (q7) Bez ilustracji (D-277), także gdy treść pytania ją ma; bez grafiki monitora (D-271).
        const pictures = await page.evaluate(() => document.querySelectorAll('[data-testid="monitor-stage"] img, [data-testid="illustration-figure"]').length);
        if (pictures > 0) fail(`${label}: (q7) w pytaniu quizu jest grafika (${pictures}) - quiz bez ilustracji (D-277).`);
        // (q1) Karta w obszarze bloku; na komputerze pytanie wprost na karcie sceny (bez własnego obrysu, na całą szerokość obszaru).
        if (!contains(g.area, g.screen)) fail(`${label}: (q1) karta poza obszarem bloku - ${JSON.stringify(g.screen)}.`);
        if (desk) {
          if (g.border !== '0px') fail(`${label}: (q1) komputer - pytanie w osobnej karcie z obrysem ${g.border} (makieta: wprost na karcie sceny).`);
          if (g.screen.width < g.area.width * 0.95) fail(`${label}: (q1) komputer - pytanie węższe niż karta sceny (${g.screen.width.toFixed(0)} z ${g.area.width.toFixed(0)}).`);
        } else if (g.border !== '1px') {
          fail(`${label}: (q1) karta bez obrysu 1 px (${g.border}).`);
        }
        // (q8) Komputer (makieta): pigułka z numerem pytania, segmenty po pytaniach quizu, bez napisów lektora i „Odtwórz”, przyciski bez podpisów
        // przed odpowiedzią.
        if (desk) {
          const bar = await page.evaluate(() => {
            const visible = (el) => !!el && el.getBoundingClientRect().width > 1 && getComputedStyle(el).visibility !== 'hidden';
            const back = document.querySelector('[aria-label="Wstecz"] .pbar-label');
            const next = document.querySelector('.pbar-next [data-testid="forward-label"]');
            return {
              step: visible(document.querySelector('[data-testid="player-quiz-step"]')) ? document.querySelector('[data-testid="player-quiz-step"]').textContent : null,
              segments: document.querySelectorAll('[data-testid="progress-segments"] > span').length,
              captions: visible(document.querySelector('[data-testid="narration-pill"]')),
              play: visible(document.querySelector('[aria-label="Odtwórz nagranie"], [aria-label="Wstrzymaj nagranie"]')),
              cc: visible(document.querySelector('[aria-label="Napisy"]')),
              backLabel: visible(back) && back.getBoundingClientRect().width > 2,
              nextLabel: visible(next) && next.getBoundingClientRect().width > 2,
            };
          });
          if (!/^Pytanie \d+ z \d+$/.test(bar.step ?? '')) fail(`${label}: (q8) w pigułce brak „Pytanie N z M” (${bar.step}).`);
          const total = Number(/z (\d+)$/.exec(bar.step ?? '')?.[1]);
          if (bar.segments !== total) fail(`${label}: (q8) segmentów postępu ${bar.segments} zamiast ${total} (pytania quizu).`);
          if (bar.captions || bar.play || bar.cc) fail(`${label}: (q8) w quizie widać pigułkę napisów (${bar.captions}), „Odtwórz” (${bar.play}) albo CC (${bar.cc}).`);
          if (bar.backLabel || bar.nextLabel) fail(`${label}: (q8) widoczny podpis „Wstecz” (${bar.backLabel}) albo nieaktywnego „Dalej” (${bar.nextLabel}).`);
        }
        if (g.areaScroll > 1 || g.pageScroll.some((v) => v > 1)) fail(`${label}: (q2) przewija się obszar bloku (${g.areaScroll}) albo strona (${g.pageScroll}).`);
        if (g.screenOverflowX > 1) fail(`${label}: (q2) treść ekranu przepełniona w poziomie o ${g.screenOverflowX}px.`);
        // Pytanie i odpowiedzi mieszczą się w całości, bez przewijania (uwaga właściciela 2026-11-17) - PL na komputerze (szeroko) i w pionie
        // na telefonie; xx (dłuższy przekład) i telefon w poziomie (≈ 250 px wysokości obszaru) mogą przewijać ekran.
        if (!testCase.pseudo && viewport.width >= 360 && viewport.height >= 600 && g.screenOverflowY > 1) {
          fail(`${label}: (q2) pytanie i odpowiedzi nie mieszczą się - ekran przewija się o ${g.screenOverflowY}px.`);
        }
        if (g.minFont < 15.9) fail(`${label}: (q2) tekst ${g.minFont}px < 16px.`);
        const optionSelector = quiz.multiple ? '[data-testid="simple-multi-option"]' : '[data-testid="simple-option"]';
        const marks = await page.locator(optionSelector).evaluateAll((els) => els.map((el) => ({ h: el.getBoundingClientRect().height, mark: el.querySelector('[aria-hidden="true"]')?.textContent })));
        if (marks.some((m) => m.h < 43.5)) fail(`${label}: (q3) odpowiedź niższa niż 44 px (${marks.map((m) => m.h).join(', ')}).`);
        if (marks.map((m) => m.mark).join('') !== 'ABCDEFGH'.slice(0, marks.length)) fail(`${label}: (q3) litery odpowiedzi: ${marks.map((m) => m.mark).join(',')}.`);
        // Widoczność elementu w obrysie ekranu BEZ przewijania przez test - po ocenie blok sam przewija ekran do zdania (osoba widząca
        // ma zobaczyć werdykt bez szukania go pod krawędzią ekranu).
        const visibleInScreen = (selector) =>
          page.locator(selector).first().evaluate((el) => {
            const s = document.querySelector('[data-testid="monitor-screen"]').getBoundingClientRect();
            const r = el.getBoundingClientRect();
            return r.top >= s.top - 1 && r.bottom <= s.bottom + 1 && r.left >= s.left - 1 && r.right <= s.right + 1;
          });
        const wrong = quiz.options.findIndex((option) => !option.correct);
        const rights = quiz.options.map((option, index) => (option.correct ? index : -1)).filter((index) => index >= 0);
        // D-204, D-277: zaznaczenie i „Dalej” w pasku (bez „Sprawdź” w bloku) - jedna (zła) próba rozstrzyga pytanie.
        if ((await page.locator('[data-testid="simple-check"], [data-testid="simple-multi-check"]').count()) > 0) fail(`${label}: (q3) w bloku jest „Sprawdź” (D-277: sprawdza „Dalej”).`);
        const checkButton = page.locator('.pbar-next');
        if (!(await checkButton.isDisabled())) fail(`${label}: (q3) „Dalej” aktywny przed zaznaczeniem odpowiedzi.`);
        await page.locator(optionSelector).nth(wrong).click();
        const checkTarget = await checkButton.evaluate((el) => el.getBoundingClientRect().height);
        if (checkTarget < 43.5) fail(`${label}: (q3) „Dalej” niższy niż 44 px (${checkTarget}).`);
        await checkButton.click();
        await page.locator('[data-testid="simple-feedback"][data-result="bad"]').waitFor({ timeout: 10000 });
        await page.waitForTimeout(400); // płynne przewinięcie ekranu do zdania (bez reduced-motion byłoby animowane)
        const resultOf = (el) => ({
          result: el.dataset.result,
          picked: el.dataset.picked,
          mark: el.querySelector('[aria-hidden="true"]')?.textContent,
          icon: el.querySelector('[data-testid="option-result-icon"]')?.dataset.result,
          text: el.textContent,
        });
        const bad = await page.locator(optionSelector).nth(wrong).evaluate(resultOf);
        if (bad.result !== 'bad' || bad.icon !== 'bad' || !/^[A-H]$/.test(bad.mark ?? '')) fail(`${label}: (q4) zła odpowiedź bez litery i ✕ po prawej (${JSON.stringify(bad)}).`);
        if (!(await visibleInScreen('[data-testid="simple-feedback"]'))) fail(`${label}: (q4) zdanie po odpowiedzi poza ekranem.`);
        // (q5) Po rozstrzygnięciu: poprawne (niezaznaczone) na zielono z ✓ i zdaniem, „Dalej” aktywny od razu.
        await page.waitForFunction(() => document.querySelector('.pbar-next') && !document.querySelector('.pbar-next').disabled, null, { timeout: 10000 });
        if (desk) {
          // (q8) Po odpowiedzi segment bieżącego pytania biały (makieta 090927), żaden nie jest już „oglądany”.
          const segs = await page.evaluate(() => [...document.querySelectorAll('[data-testid="progress-segments"] > span')].map((s) => s.dataset.state));
          if (segs.includes('current')) fail(`${label}: (q8) po odpowiedzi segment pytania nadal „bieżący” (${segs.join(',')}).`);
          const after = await page.evaluate(() => ({
            label: document.querySelector('.pbar-next [data-testid="forward-label"]')?.getBoundingClientRect().width ?? 0,
            focus: document.activeElement?.classList.contains('pbar-next') ?? false,
          }));
          if (after.label < 2) fail(`${label}: (q8) po odpowiedzi „Dalej” bez widocznego podpisu.`);
        }
        // (q3) Fokus po sprawdzeniu zostaje na „Dalej” (w trakcie sprawdzania przycisk jest nieaktywny - fokus wraca, code review D-277).
        if (!(await page.evaluate(() => document.activeElement?.classList.contains('pbar-next') ?? false))) fail(`${label}: (q3) po sprawdzeniu fokus nie jest na „Dalej”.`);
        const shown = await Promise.all(rights.map((index) => page.locator(optionSelector).nth(index).evaluate(resultOf)));
        if (shown.some((s) => s.result !== 'good' || s.picked !== 'false' || s.icon !== 'good' || !s.text.includes('Poprawna odpowiedź'))) {
          fail(`${label}: (q5) poprawna odpowiedź bez oznaczenia ✓ i zdania (${JSON.stringify(shown)}).`);
        }
        await shot(page, `${viewport.name}-monitor-${testCase.slug}${testCase.pseudo ? '-xx' : ''}-zle`);
        const after = await geometry();
        if (after.areaScroll > 1 || after.pageScroll.some((v) => v > 1)) fail(`${label}: (q5) po odpowiedzi przewija się obszar bloku albo strona.`);
        if (errors.length > 0) fail(`${label}: (q6) błędy: ${errors.join(' | ')}`);
        step(`${label}: (q1-q7${desk ? ', q8' : ''}) ${desk ? 'pytanie wprost na karcie sceny, pigułka „Pytanie N z M”, segmenty quizu' : 'karta z obrysem'}, bez ilustracji, bez przewijania strony, tekst ≥ 16 px, A/B/C i „Dalej” ≥ 44 px, „Dalej” sprawdza, ✕ i poprawne ✓, zdanie w karcie OK`, true);
      }
      // (q9) Quiz niezaliczony (D-207, `?quizFailed=1`): ekran wyniku w obszarze bloku bez przewijania strony, tekst ≥ 16 px, w pasku
      // „Powtórz quiz” (aktywny, ≥ 44 px), bez narracji pytania w pasku.
      {
        const label = `${viewport.name} / quiz niezaliczony / najlatwiejsze-drzwi`;
        errors.length = 0;
        await page.goto(`${WEB}/dev/player-harness?module=najlatwiejsze-drzwi&block=strefy&quizFailed=1`);
        await page.getByTestId('quiz-failed').waitFor({ timeout: 30000 });
        const f = await page.evaluate(() => {
          const area = document.querySelector('[data-testid="player-content-area"]').getBoundingClientRect();
          const box = document.querySelector('[data-testid="quiz-failed"]').getBoundingClientRect();
          const next = document.querySelector('.pbar-next');
          const fonts = [...document.querySelectorAll('[data-testid="quiz-failed"] p, [data-testid="quiz-failed"] h2')].map((el) => parseFloat(getComputedStyle(el).fontSize));
          return {
            inside: box.top >= area.top - 1 && box.bottom <= area.bottom + 1,
            minFont: Math.min(...fonts),
            next: { text: next?.textContent?.trim(), disabled: next?.disabled, height: next?.getBoundingClientRect().height },
            pageScroll: [document.documentElement.scrollWidth - innerWidth, document.documentElement.scrollHeight - innerHeight],
          };
        });
        if (!f.inside) fail(`${label}: (q9) ekran wyniku poza obszarem bloku.`);
        if (f.minFont < 15.9) fail(`${label}: (q9) tekst ${f.minFont}px < 16px.`);
        if (f.next.text !== 'Powtórz quiz' || f.next.disabled || f.next.height < 43.5) fail(`${label}: (q9) przycisk w pasku: ${JSON.stringify(f.next)}.`);
        if (f.pageScroll.some((v) => v > 1)) fail(`${label}: (q9) przewija się strona (${f.pageScroll}).`);
        if (errors.length > 0) fail(`${label}: (q9) błędy: ${errors.join(' | ')}`);
        await shot(page, `${viewport.name}-quiz-niezaliczony`);
        step(`${label}: (q9) wynik i próg w obszarze bloku, tekst ≥ 16 px, „Powtórz quiz” w pasku, bez przewijania strony`, true);
      }
      // (q11) Podgląd „Wstecz” ekranu z ilustracją na cały obszar (D-215, uwaga właściciela 2026-11-28: grafika robiła się mała obok
      // napisów): `?back=1` - blok `tabela` modułu 4 ukończony, bieżący następny; po „Wstecz” wariant „cover”, grafika wypełnia obszar
      // bloku (≥ 90% wysokości i szerokości), tytuł na panelu ≥ 16 px, panel w obszarze, bez przewijania strony.
      {
        const label = `${viewport.name} / wstecz / na-skroty tabela`;
        errors.length = 0;
        await page.goto(`${WEB}/dev/player-harness?module=na-skroty&block=tabela&back=1`);
        await page.getByTestId('player-content-area').waitFor({ timeout: 30000 });
        await page.getByRole('button', { name: /Wstecz/ }).click();
        await page.getByTestId('review-block').waitFor({ timeout: 10000 });
        await page.waitForTimeout(300);
        const b = await page.evaluate(() => {
          const area = document.querySelector('[data-testid="player-content-area"]').getBoundingClientRect();
          const ill = document.querySelector('[data-testid="review-block"] [data-testid="illustrated"]');
          const box = ill?.getBoundingClientRect();
          const panel = document.querySelector('[data-testid="review-block"] [data-testid="illustration-panel"]');
          const title = panel?.querySelector('p');
          const p = panel?.getBoundingClientRect();
          return {
            variant: ill?.getAttribute('data-variant'),
            fillH: box ? box.height / area.height : 0,
            fillW: box ? box.width / area.width : 0,
            panelInside: p ? p.top >= area.top - 1 && p.bottom <= area.bottom + 1 : false,
            titleFont: title ? parseFloat(getComputedStyle(title).fontSize) : 0,
            pageScroll: [document.documentElement.scrollWidth - innerWidth, document.documentElement.scrollHeight - innerHeight],
          };
        });
        if (b.variant !== 'cover') fail(`${label}: (q11) podgląd nie jest w układzie „cover” (jest ${b.variant}).`);
        if (b.fillH < 0.9 || b.fillW < 0.9) fail(`${label}: (q11) grafika nie wypełnia obszaru bloku (${b.fillW.toFixed(2)} x ${b.fillH.toFixed(2)}).`);
        if (!b.panelInside) fail(`${label}: (q11) panel z tekstem poza obszarem bloku.`);
        if (b.titleFont < 15.9) fail(`${label}: (q11) tytuł ${b.titleFont}px < 16px.`);
        if (b.pageScroll.some((v) => v > 1)) fail(`${label}: (q11) przewija się strona (${b.pageScroll}).`);
        if (errors.length > 0) fail(`${label}: (q11) błędy: ${errors.join(' | ')}`);
        await shot(page, `${viewport.name}-wstecz-cover`);
        step(`${label}: (q11) podgląd „Wstecz” w układzie „cover”, grafika na cały obszar, panel w obszarze, tytuł ≥ 16 px, bez przewijania strony`, true);
      }
      // (q8) Ilustracja obok tekstu (NARRATIVE, D-200, układ D-205): wczytana, ≥ 60 px, w oknie; na komputerze tekst Z LEWEJ i ilustracja
      // z prawej (co najmniej połowa szerokości obszaru treści), na telefonie tekst pod ilustracją; tekst ≥ 16 px; bez przewijania strony.
      {
        const label = `${viewport.name} / ilustracja / dev-ilustracja tabela`;
        errors.length = 0;
        await page.goto(`${WEB}/dev/player-harness?module=dev-ilustracja&block=tabela`);
        await page.getByTestId('illustrated').waitFor({ timeout: 30000 });
        await page.waitForFunction(() => document.querySelector('[data-testid="illustration"]')?.complete === true, null, { timeout: 15000 });
        const n = await page.evaluate(() => {
          const img = document.querySelector('[data-testid="illustration"]');
          const r = img.getBoundingClientRect();
          const text = [...document.querySelectorAll('[data-testid="illustrated"] p')].find((p) => p.textContent.includes('Bartek'));
          const t = text.getBoundingClientRect();
          const area = document.querySelector('[data-testid="player-content-area"]').getBoundingClientRect();
          return {
            natural: img.naturalWidth,
            // Szerokość NARYSOWANEJ grafiki (object-contain: ramka bywa szersza niż obraz).
            img: { top: r.top, bottom: r.bottom, left: r.left, right: r.right, height: r.height, width: Math.min(r.width, (r.height * img.naturalWidth) / Math.max(1, img.naturalHeight)) },
            text: { top: t.top, left: t.left, right: t.right },
            areaWidth: area.width,
            font: parseFloat(getComputedStyle(text).fontSize),
            pageScroll: [document.documentElement.scrollWidth - innerWidth, document.documentElement.scrollHeight - innerHeight],
          };
        });
        const side = viewport.width >= 640;
        if (n.natural === 0 || n.img.height < 60 || n.img.top < 0 || n.img.bottom > viewport.height) fail(`${label}: (q8) ilustracja niewidoczna - ${JSON.stringify(n.img)}.`);
        if (side ? n.text.right > n.img.left + 1 : n.text.top < n.img.bottom - 1) fail(`${label}: (q8) tekst nie ${side ? 'z lewej obok' : 'pod'} ilustracji - ${JSON.stringify(n)}.`);
        // D-205: duża ilustracja na komputerze (uwaga właściciela - „za dużo wolnego miejsca”); niski ekran ogranicza ją wysokością (2/3 okna).
        if (side && n.img.width < n.areaWidth * 0.4) fail(`${label}: (q8) ilustracja za mała (${Math.round(n.img.width)} px przy obszarze ${Math.round(n.areaWidth)} px).`);
        if (n.font < 15.9) fail(`${label}: (q8) tekst ${n.font}px < 16px.`);
        if (n.pageScroll.some((v) => v > 1)) fail(`${label}: (q8) przewija się strona (${n.pageScroll}).`);
        if (errors.length > 0) fail(`${label}: (q8) błędy: ${errors.join(' | ')}`);
        await shot(page, `${viewport.name}-ilustracja-tabela`);
        step(`${label}: (q8) ilustracja ${side ? 'z prawej (duża), tekst z lewej' : 'nad tekstem'}, tekst ≥ 16 px, bez przewijania strony`, true);
      }
      // (q10) Karty obracane (D-209, moduł 4 `skutki`): karty z ilustracją w obszarze bloku (szeroko - jeden rząd), podpis ≥ 16 px; po
      // obróceniu wszystkich - tekst odwrocia ≥ 16 px i w całości w karcie (bez przewijania odwrocia), „Dalej” aktywne, strona bez przewijania.
      // Także w pseudo-lokalizacji `xx` (B-187: tekst ~35% dłuższy) - na komputerze. Na telefonie odwrocie w `xx` się nie mieści
      // (844x390: +49 px) - przed wersją EN modułu 4 decyzja: krótsze teksty EN albo powiększone odwrocie (B-187, pkt 1).
      for (const pseudo of viewport.width >= 1024 ? [false, true] : [false]) {
        const label = `${viewport.name} / karty obracane / na-skroty skutki${pseudo ? ' xx' : ''}`;
        errors.length = 0;
        await page.goto(`${WEB}/dev/player-harness?module=na-skroty&block=skutki${pseudo ? '&pseudo=1' : ''}`);
        await page.getByTestId('flip-cards-block').waitFor({ timeout: 30000 });
        await page.waitForFunction(() => [...document.querySelectorAll('[data-testid="flip-card-image"]')].every((img) => img.complete && img.naturalWidth > 0), null, { timeout: 15000 });
        const buttons = page.getByTestId('flip-card').locator('button');
        const count = await buttons.count();
        for (let i = 0; i < count; i += 1) await buttons.nth(i).click();
        // Obrót 600 ms (bez reduced-motion) - pomiar po jego końcu.
        await page.waitForTimeout(800);
        const c = await page.evaluate(() => {
          const area = document.querySelector('[data-testid="player-content-area"]').getBoundingClientRect();
          const cells = [...document.querySelectorAll('[data-testid="flip-card"]')];
          const rects = cells.map((cell) => cell.querySelector('.flip-card').getBoundingClientRect());
          const next = document.querySelector('.pbar-next');
          return {
            count: cells.length,
            flipped: cells.filter((cell) => cell.dataset.flipped === 'true').length,
            inside: rects.every((r) => r.top >= area.top - 1 && r.bottom <= area.bottom + 1 && r.left >= area.left - 1 && r.right <= area.right + 1),
            oneRow: rects.every((r) => Math.abs(r.top - rects[0].top) < 2),
            minHeight: Math.min(...rects.map((r) => r.height)),
            // Tytuł na górze karty (przód, 2026-11-26 - zamiast podpisu pod kartą).
            labelFont: Math.min(...cells.map((cell) => parseFloat(getComputedStyle(cell.querySelector('.flip-card-front .flip-card-title')).fontSize))),
            backs: cells.map((cell) => {
              const face = cell.querySelector('.flip-card-back');
              return { font: parseFloat(getComputedStyle(face.querySelector('[data-testid="flip-card-back"]')).fontSize), overflow: face.scrollHeight - face.clientHeight };
            }),
            next: { disabled: next?.disabled, text: next?.textContent?.trim() },
            pageScroll: [document.documentElement.scrollWidth - innerWidth, document.documentElement.scrollHeight - innerHeight],
          };
        });
        const wideArea = viewport.width / viewport.height >= 1.2;
        if (c.count !== 4 || c.flipped !== 4) fail(`${label}: (q10) kart ${c.count}, odwróconych ${c.flipped} (oczekiwane 4/4).`);
        if (!c.inside) fail(`${label}: (q10) karta poza obszarem bloku.`);
        if (wideArea && !c.oneRow) fail(`${label}: (q10) szeroki ekran - karty powinny być w jednym rzędzie.`);
        if (c.minHeight < 120) fail(`${label}: (q10) karta za niska (${Math.round(c.minHeight)} px).`);
        if (c.labelFont < 15.9) fail(`${label}: (q10) tytuł karty ${c.labelFont}px < 16px.`);
        for (const [i, back] of c.backs.entries()) {
          if (back.font < 15.9) fail(`${label}: (q10) odwrocie karty ${i + 1}: tekst ${back.font}px < 16px.`);
          if (back.overflow > 1) fail(`${label}: (q10) odwrocie karty ${i + 1}: tekst nie mieści się (${back.overflow} px).`);
        }
        if (c.next.disabled) fail(`${label}: (q10) po obróceniu wszystkich kart „Dalej” nieaktywne.`);
        if (c.pageScroll.some((v) => v > 1)) fail(`${label}: (q10) przewija się strona (${c.pageScroll}).`);
        if (errors.length > 0) fail(`${label}: (q10) błędy: ${errors.join(' | ')}`);
        await shot(page, `${viewport.name}-karty-obracane${pseudo ? '-xx' : ''}`);
        step(`${label}: (q10) 4 karty w obszarze bloku${wideArea ? ' w jednym rzędzie' : ''}, tytuł i odwrocie ≥ 16 px, tekst w całości, „Dalej” po wszystkich`, true);
      }
      await context.close();
    }
  }

  if (runs('prosty')) {
    const DEMO = 'dev-tryb-prosty';
    const demoBlocks = JSON.parse(readFileSync(join(moduleDir(DEMO), 'module.json'), 'utf8')).blocks;
    for (const viewport of [...BRIEFING_VIEWPORTS, { name: '360x800', width: 360, height: 800, isMobile: true }]) {
      const context = await browser.newContext({
        viewport: { width: viewport.width, height: viewport.height },
        hasTouch: true,
        isMobile: viewport.isMobile ?? false,
        reducedMotion: 'reduce',
      });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message.slice(0, 200)));
      page.on('console', (message) => {
        if (message.type() === 'error') errors.push(message.text().slice(0, 200));
      });
      const mistakes = new Map();
      await page.route('**/api/courses/*/blocks/*/check', async (route) => {
        const body = JSON.parse(route.request().postData() ?? '{}');
        const blockId = decodeURIComponent(route.request().url().split('/blocks/')[1].split('/')[0]);
        const block = demoBlocks.find((b) => b.id === blockId);
        if (block.type === 'QUIZ') {
          // D-204: jedna próba rozstrzyga - jak w API.
          await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(quizCheckReply(block, body)) });
          return;
        }
        // SWIPE_SORT: każda karta raz, podpowiedź po 2 błędach.
        const answer = block.cards.find((card) => card.id === body.card);
        const good = answer.correct === body.verdict;
        const count = (mistakes.get(blockId) ?? 0) + (good ? 0 : 1);
        mistakes.set(blockId, count);
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ blockId, result: good ? 'good' : 'bad', feedback: answer.feedback, ...(count >= 2 ? { hint: block.hint } : {}), done: false }),
        });
      });
      const open = async (blockId) => {
        mistakes.clear();
        errors.length = 0;
        await page.goto(`${WEB}/dev/player-harness?module=${DEMO}&block=${blockId}`);
        await page.getByTestId('player-content-area').waitFor({ timeout: 30000 });
      };
      const inArea = async (selector) => {
        await page.locator(selector).first().scrollIntoViewIfNeeded();
        const area = await boxOf(page, '[data-testid="player-content-area"]');
        const box = await page.locator(selector).first().boundingBox();
        return !!box && contains(area, box);
      };
      const minTarget = (selector) =>
        page.locator(selector).evaluateAll((elements) => Math.min(...elements.map((el) => Math.min(el.getBoundingClientRect().width, el.getBoundingClientRect().height))));
      const minFont = () =>
        page.evaluate(() => {
          const frame = document.querySelector('main.player-frame');
          const walker = document.createTreeWalker(frame, NodeFilter.SHOW_TEXT);
          let min = Infinity;
          let where = '';
          while (walker.nextNode()) {
            const node = walker.currentNode;
            const el = node.parentElement;
            if (!node.textContent.trim() || !el || el.closest('.sr-only, svg, [aria-hidden="true"], [hidden]')) continue;
            const rect = el.getBoundingClientRect();
            const style = getComputedStyle(el);
            if (rect.width === 0 || rect.height === 0 || style.visibility === 'hidden') continue;
            const size = parseFloat(style.fontSize);
            if (size < min) {
              min = size;
              where = node.textContent.trim().slice(0, 40);
            }
          }
          return { min, where };
        });
      const common = async (label) => {
        const font = await minFont();
        if (font.min < 15.9) fail(`${label}: (p1) tekst ${font.min}px < 16px („${font.where}”).`);
        const info = await page.evaluate(() => {
          const bar = document.querySelector('[data-testid="player-bottombar"]')?.getBoundingClientRect();
          return { barInView: !!bar && bar.top >= -1 && bar.bottom <= window.innerHeight + 1, overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth };
        });
        if (!info.barInView) fail(`${label}: (p2) dolny pasek poza ekranem.`);
        if (info.overflowX > 1) fail(`${label}: (p2) strona przewija się w poziomie o ${info.overflowX}px.`);
        if (errors.length > 0) fail(`${label}: (p2) błędy: ${errors.join(' | ')}`);
      };
      const forwardEnabled = () => page.waitForFunction(() => document.querySelector('.pbar-next') && !document.querySelector('.pbar-next').disabled, null, { timeout: 10000 });

      // (p3) wybór
      await open('wybor');
      let label = `${viewport.name} / tryb prosty / wybór`;
      await common(label);
      const optionTarget = await minTarget('[data-testid="simple-option"]');
      if (optionTarget < 43.5) fail(`${label}: (p2) odpowiedź mniejsza niż 44 px (${optionTarget.toFixed(1)}).`);
      const quiz = demoBlocks.find((b) => b.id === 'wybor');
      const wrong = quiz.options.findIndex((option) => !option.correct);
      const right = quiz.options.findIndex((option) => option.correct);
      // D-204, D-277: klik tylko zaznacza (bez oceny), „Dalej” w pasku (≥ 44 px) sprawdza - jedna próba rozstrzyga; bez „Sprawdź” w bloku.
      if ((await page.locator('[data-testid="simple-check"]').count()) > 0) fail(`${label}: (p3) w bloku jest „Sprawdź” - odpowiedź ma sprawdzać „Dalej” (D-277).`);
      if (!(await page.locator('.pbar-next').isDisabled())) fail(`${label}: (p3) „Dalej” aktywny przed zaznaczeniem odpowiedzi.`);
      await page.getByTestId('simple-option').nth(wrong).click();
      if ((await page.locator('[data-testid="simple-feedback"][data-result]').count()) > 0) fail(`${label}: (p3) ocena po samym zaznaczeniu, bez „Dalej”.`);
      const choiceCheck = await minTarget('.pbar-next');
      if (choiceCheck < 43.5) fail(`${label}: (p3) „Dalej” niższy niż 44 px (${choiceCheck.toFixed(1)}).`);
      await page.locator('.pbar-next').click();
      await page.locator('[data-testid="simple-feedback"][data-result="bad"]').waitFor({ timeout: 10000 });
      if (!(await inArea('[data-testid="simple-feedback"]'))) fail(`${label}: (p2) zdanie po sprawdzeniu poza obszarem bloku.`);
      if ((await page.getByTestId('simple-option').nth(right).getAttribute('data-result')) !== 'good') fail(`${label}: (p3) poprawna odpowiedź nie pokazana na zielono.`);
      if (!(await inArea('[data-testid="simple-option"][data-picked="false"]'))) fail(`${label}: (p3) poprawna odpowiedź poza obszarem bloku.`);
      await forwardEnabled();
      await common(`${label} (po sprawdzeniu)`);
      await shot(page, `${viewport.name}-prosty-wybor-sprawdzone`);
      step(`${label}: (p1-p3) tekst ≥ 16 px, odpowiedzi i „Dalej” ≥ 44 px, „Dalej” sprawdza, zdanie i poprawna na zielono, „Dalej” po jednej próbie OK`, true);

      // (p6) wideo z potoku zasobów (D-159): ramka 16:9 (±2%) w całości w obszarze bloku i w viewporcie, obszar bloku się NIE przewija (ramka
      // wpisana w wysokość), plik i plakat z bazy zasobów (200, video/mp4); „Dalej” nieaktywny do końca filmu, aktywny po `ended`.
      await open('film');
      label = `${viewport.name} / tryb prosty / wideo`;
      await common(label);
      const player = page.getByTestId('video-player');
      await player.waitFor();
      const videoInfo = await page.evaluate(() => {
        const area = document.querySelector('[data-testid="player-content-area"]');
        const v = document.querySelector('[data-testid="video-player"]');
        const r = v.getBoundingClientRect();
        return { box: { x: r.x, y: r.y, width: r.width, height: r.height }, areaScroll: area.scrollHeight - area.clientHeight, src: v.currentSrc || v.getAttribute('src'), poster: v.getAttribute('poster') };
      });
      if (!(await inArea('[data-testid="video-player"]'))) fail(`${label}: (p6) film poza obszarem bloku - ${JSON.stringify(videoInfo.box)}.`);
      if (videoInfo.box.x < -1 || videoInfo.box.x + videoInfo.box.width > viewport.width + 1 || videoInfo.box.y + videoInfo.box.height > viewport.height + 1) fail(`${label}: (p6) film poza viewportem - ${JSON.stringify(videoInfo.box)}.`);
      if (Math.abs(videoInfo.box.width / videoInfo.box.height - 16 / 9) > 0.04) fail(`${label}: (p6) proporcja ramki ${(videoInfo.box.width / videoInfo.box.height).toFixed(3)} zamiast 16:9.`);
      if (videoInfo.areaScroll > 1) fail(`${label}: (p6) obszar bloku przewija się o ${videoInfo.areaScroll}px - film nie wpisany w wysokość.`);
      for (const [what, url, type] of [['film', videoInfo.src, 'video/mp4'], ['plakat', videoInfo.poster, 'image/jpeg']]) {
        const res = url ? await page.request.get(new URL(url, WEB).toString()) : null;
        if (!res || res.status() !== 200 || !res.headers()['content-type']?.startsWith(type)) fail(`${label}: (p6) ${what} ${url} -> ${res?.status()} ${res?.headers()['content-type']}.`);
      }
      if (!(await page.locator('.pbar-next').isDisabled())) fail(`${label}: (p6) „Dalej” aktywny przed obejrzeniem filmu.`);
      await shot(page, `${viewport.name}-prosty-wideo`);
      // Przewinięcie na koniec przed obejrzeniem wraca do początku (blokada do pierwszego obejrzenia); potem film od początku do końca
      // (wyciszony, plik podglądu ma kilka sekund) - zdarzenie `ended` jak po obejrzeniu.
      const seekBack = await player.evaluate((v) => new Promise((resolve) => {
        const go = () => {
          v.addEventListener('seeked', () => resolve(v.currentTime), { once: true });
          v.currentTime = Math.max(0, v.duration - 0.2);
        };
        if (v.readyState >= 1) go(); else v.addEventListener('loadedmetadata', go, { once: true });
      }));
      if (seekBack > 1.5) fail(`${label}: (p6) przewinięcie na koniec przed obejrzeniem nie zostało cofnięte (czas ${seekBack}s).`);
      await player.evaluate((v) => new Promise((resolve) => {
        v.muted = true;
        v.addEventListener('ended', resolve, { once: true });
        v.play().catch(() => {});
      }));
      await forwardEnabled();
      step(`${label}: (p1, p2, p6) ramka 16:9 w obszarze bez przewijania, plik i plakat z bazy zasobów, „Dalej” dopiero po końcu filmu OK`, true);

      // (p5) wielokrotny wybór (D-158, D-204, D-277): pola ≥ 44 px, sprawdza „Dalej” w pasku (≥ 44 px); jedna próba ze wszystkimi odpowiedziami (najdłuższy stan - ocena
      // i zdanie przy każdej) rozstrzyga: oceny w obszarze bloku (z przewijaniem), „Dalej” aktywny.
      await open('wybor-wielokrotny');
      label = `${viewport.name} / tryb prosty / wielokrotny wybór`;
      await common(label);
      const multiTarget = await minTarget('[data-testid="simple-multi-option"]');
      if (multiTarget < 43.5) fail(`${label}: (p5) odpowiedź mniejsza niż 44 px (${multiTarget.toFixed(1)}).`);
      const multiQuiz = demoBlocks.find((b) => b.id === 'wybor-wielokrotny');
      const multiOption = (index) => page.getByTestId('simple-multi-option').nth(index);
      const setSelection = async (indexes) => {
        for (let index = 0; index < multiQuiz.options.length; index += 1) {
          const box = multiOption(index).locator('input');
          if ((await box.isChecked()) !== indexes.includes(index)) await multiOption(index).click();
        }
      };
      // D-277: sprawdza „Dalej” w pasku (bez „Sprawdź” w bloku).
      if ((await page.locator('[data-testid="simple-multi-check"]').count()) > 0) fail(`${label}: (p5) w bloku jest „Sprawdź” - odpowiedź ma sprawdzać „Dalej” (D-277).`);
      const checkBtn = page.locator('.pbar-next');
      // Jedna próba: wszystkie odpowiedzi naraz (oceny przy każdej - najdłuższa lista zdań).
      await setSelection(multiQuiz.options.map((_, index) => index));
      const checkBox = await checkBtn.boundingBox();
      if (!checkBox || checkBox.height < 43.5) fail(`${label}: (p5) „Dalej” niższy niż 44 px - ${JSON.stringify(checkBox)}.`);
      await checkBtn.click();
      await page.locator('[data-testid="simple-feedback"][data-result="bad"]').waitFor({ timeout: 10000 });
      const marks = await page.locator('[data-testid="simple-multi-option"][data-result]').count();
      if (marks !== multiQuiz.options.length) fail(`${label}: (p5) ocenionych odpowiedzi ${marks} zamiast ${multiQuiz.options.length}.`);
      if (!(await inArea('[data-testid="simple-multi-option"][data-result="bad"]'))) fail(`${label}: (p5) ocena błędnej odpowiedzi poza obszarem bloku.`);
      if (!(await inArea('[data-testid="simple-feedback"]'))) fail(`${label}: (p5) werdykt poza obszarem bloku.`);
      // Po rozstrzygnięciu zaznaczenia nie da się zmienić - druga próba niemożliwa.
      // Pole jest aria-disabled (Playwright nie klika „nieaktywnego”) - klik wymuszony, jak osoba klikająca mimo blokady.
      await multiOption(0).click({ force: true });
      if (!(await multiOption(0).locator('input').isChecked())) fail(`${label}: (p5) zaznaczenie zmienione po rozstrzygnięciu - druga próba możliwa.`);
      await forwardEnabled();
      await common(`${label} (po sprawdzeniu)`);
      await shot(page, `${viewport.name}-prosty-wielokrotny-sprawdzone`);
      step(`${label}: (p1, p2, p5) pola i „Dalej” ≥ 44 px, „Dalej” sprawdza, oceny przy wszystkich zaznaczonych w obszarze bloku, „Dalej” po jednej próbie OK`, true);

      // (p4) SWIPE_SORT - każdy blok modułu podglądu: wiadomości (domyślne etykiety, jak dawny moduł 3) i sytuacje z własnymi etykietami (D-151,
      // najdłuższa dozwolona - 16 znaków).
      for (const sort of demoBlocks.filter((b) => b.type === 'SWIPE_SORT')) {
      await open(sort.id);
      label = `${viewport.name} / tryb prosty / SWIPE_SORT ${sort.id}`;
      await common(label);
      const verdictTarget = await minTarget('[data-testid="swipe-suspicious"], [data-testid="swipe-ok"]');
      if (verdictTarget < 43.5) fail(`${label}: (p2) przycisk werdyktu mniejszy niż 44 px (${verdictTarget.toFixed(1)}).`);
      // Etykiety przycisków: własne z treści albo domyślne - w całości w przycisku (bez ucięcia).
      const labelClip = await page.evaluate(() =>
        [...document.querySelectorAll('[data-testid="swipe-suspicious"], [data-testid="swipe-ok"]')]
          .filter((button) => button.scrollWidth > button.clientWidth + 1 || button.scrollHeight > button.clientHeight + 1)
          .map((button) => button.textContent.trim()),
      );
      if (labelClip.length > 0) fail(`${label}: (p4) etykieta werdyktu ucięta: ${labelClip.join(', ')}`);
      const expectedLabels = sort.labels ? [sort.labels.suspicious, sort.labels.ok] : ['Podejrzane', 'W porządku'];
      const shownLabels = [await page.getByTestId('swipe-suspicious').textContent(), await page.getByTestId('swipe-ok').textContent()].map((text) => text.trim());
      if (shownLabels.join('|') !== expectedLabels.join('|')) fail(`${label}: (p4) etykiety ${shownLabels.join(' / ')} zamiast ${expectedLabels.join(' / ')}.`);
      // Sposób oceny wybierany per werdykt (nie per pozycja - kolejność kart tasuje serwer): pierwsza karta z danym werdyktem przyciskiem,
      // druga gestem, dalej na zmianę - przyciski i gest pokrywają oba kierunki niezależnie od tasowania.
      const used = new Set();
      for (let index = 0; index < sort.cards.length; index += 1) {
        const card = page.getByTestId('swipe-card');
        if (!(await inArea('[data-testid="swipe-card"]'))) fail(`${label}: (p2) karta ${index + 1} poza obszarem bloku.`);
        const id = await card.getAttribute('data-card-id');
        const expected = sort.cards.find((candidate) => candidate.id === id);
        const byButton = !used.has(`button-${expected.correct}`) || (used.has(`gesture-${expected.correct}`) && index % 2 === 0);
        used.add(`${byButton ? 'button' : 'gesture'}-${expected.correct}`);
        if (byButton) {
          await page.getByTestId(expected.correct === 'suspicious' ? 'swipe-suspicious' : 'swipe-ok').click();
        } else {
          const box = await card.boundingBox();
          const startX = box.x + box.width / 2;
          const y = box.y + Math.min(box.height / 2, 40);
          await page.mouse.move(startX, y);
          await page.mouse.down();
          await page.mouse.move(startX + (expected.correct === 'suspicious' ? -1 : 1) * Math.max(120, box.width * 0.4), y, { steps: 6 });
          await page.mouse.up();
        }
        await page.locator('[data-testid="simple-feedback"][data-result="good"]', { hasText: expected.feedback.slice(0, 30) }).waitFor({ timeout: 10000 });
        if (!byButton && !(await inArea('[data-testid="simple-feedback"]'))) fail(`${label}: (p2) zdanie po werdykcie poza obszarem bloku.`);
        if (index === sort.cards.length - 2) await shot(page, `${viewport.name}-prosty-swipe-${sort.id}`);
      }
      const missing = ['button-suspicious', 'button-ok', 'gesture-suspicious', 'gesture-ok'].filter((kind) => !used.has(kind));
      if (missing.length > 0) fail(`${label}: (p4) nie sprawdzono: ${missing.join(', ')} (za mało kart z danym werdyktem w module podglądu).`);
      await forwardEnabled();
      await common(`${label} (po ostatniej karcie)`);
      step(`${label}: (p1, p2, p4) ${sort.cards.length} kart - etykiety ${expectedLabels.join(' / ')}, przyciski i gest w obu kierunkach, zdanie po każdej, „Dalej” po ostatniej OK`, true);
      }

      // (p1) narracja i raport - cały tekst ≥ 16 px także poza minigrami.
      for (const blockId of ['odprawa', 'raport']) {
        await open(blockId);
        await common(`${viewport.name} / tryb prosty / ${blockId}`);
      }
      step(`${viewport.name} / tryb prosty / narracja i raport: (p1, p2) tekst ≥ 16 px OK`, true);
      await context.close();
    }
  }

  // Miniatury kursów (D-084, /dev/courses-harness): (c1) każda miniatura załadowana, 16:9 (±2%), w całości w swojej karcie;
  // (c2) karta bez miniatury nie ma obrazka (dotychczasowy wygląd); (c3) strona bez poziomego przewijania.
  for (const viewport of runs('catalog') ? BRIEFING_VIEWPORTS : []) {
    const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height }, hasTouch: true, isMobile: viewport.isMobile ?? false });
    const page = await context.newPage();
    const label = `${viewport.name} / katalog kursów`;
    await page.goto(`${WEB}/dev/courses-harness?module=${MODULE_SLUG}`);
    // Miniatura jest ozdobna (alt="", tytuł w nagłówku karty obok - D-222), więc szukamy jej po data-title, nie po nazwie obrazka.
    const thumbs = page.locator(`img[data-title="${MODULE_TITLE.replaceAll('"', '\\"')}"]`);
    await thumbs.first().waitFor();
    await page.waitForFunction(() => [...document.querySelectorAll('img')].every((img) => img.complete));
    await shot(page, `${viewport.name}-katalog`);
    const count = await thumbs.count();
    if (count !== 2) fail(`${label}: (c1) oczekiwane 2 miniatury (biblioteka + katalog), jest ${count}.`);
    for (const thumb of await thumbs.all()) {
      const info = await thumb.evaluate((img) => {
        const card = img.closest('.rounded-card:not(img)') ?? img.parentElement;
        const r = img.getBoundingClientRect();
        const c = card.getBoundingClientRect();
        return { loaded: img.naturalWidth > 0, ratio: r.width / r.height, inside: r.left >= c.left - 1 && r.right <= c.right + 1 && r.top >= c.top - 1 && r.bottom <= c.bottom + 1 };
      });
      if (!info.loaded) fail(`${label}: (c1) miniatura się nie załadowała.`);
      if (Math.abs(info.ratio - 16 / 9) > 0.04) fail(`${label}: (c1) proporcja miniatury ${info.ratio.toFixed(3)} zamiast 16:9.`);
      if (!info.inside) fail(`${label}: (c1) miniatura wychodzi poza kartę.`);
    }
    if ((await page.locator('img[data-title="Kurs bez miniatury"]').count()) !== 0) fail(`${label}: (c2) karta bez miniatury ma obrazek.`);
    const overflowX = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (overflowX > 1) fail(`${label}: (c3) strona przewija się w poziomie o ${overflowX}px.`);
    step(`${label}: (c1-c3) OK`, true);
    await context.close();
  }

  // Osiągnięcia (D-308, /dev/achievements-harness; karty z obrotem z D-111 zastąpione): (a1) grafiki odznak załadowane i w swoich
  // przyciskach (niezdobyte z kłódką), na telefonie w pionie jedna kolumna (siatka z BadgeCollection); (a2) klik odznaki otwiera panel w granicach ekranu, „Przypnij” >= 44 px;
  // (a3) „Pokaż starsze” na osi czasu dokleja następną stronę (GET przechwycony), tytuły pozycji mieszczą się w karcie; (a4) pierwsza
  // strona osi i karty poziomu/doświadczenia bez wyjścia poza ekran; (a5) strona bez poziomego przewijania; (a6) przypięcie z panelu -
  // pinezki na 2 odznakach (D-112). Ranking - osobna sekcja `ranking` (D-310).
  for (const viewport of runs('achievements') ? VIEWPORTS.filter((v) => v.name !== '1024x768') : []) {
    for (const reduced of [false, true]) {
      const context = await browser.newContext({
        viewport: { width: viewport.width, height: viewport.height },
        hasTouch: true,
        isMobile: viewport.isMobile ?? false,
        ...(reduced ? { reducedMotion: 'reduce' } : {}),
      });
      const page = await context.newPage();
      const label = `${viewport.name} / osiągnięcia${reduced ? ' (reduced-motion)' : ''}`;
      // Harness ma szkielet panelu (AppShell, D-257), który pyta o avatar zalogowanego (useMyAvatar) - bez sesji 401 w konsoli. Podstawiona
      // odpowiedź „bez avatara” (inicjały), jak przy innych sekcjach bez backendu.
      await page.route('**/api/users/me/avatar', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '{"avatarUrl":null}' }));
      // Błędy w konsoli (np. hydratacja przez niepoprawne zagnieżdżenie HTML) - strona ma się renderować bez nich.
      const consoleErrors = [];
      page.on('console', (message) => {
        if (message.type() === 'error') consoleErrors.push(message.text().slice(0, 200));
      });
      await page.goto(`${WEB}/dev/achievements-harness`);
      const cards = page.getByTestId('achievement-card');
      await cards.first().waitFor();
      await page.waitForFunction(() => [...document.querySelectorAll('img')].every((img) => img.complete && img.naturalWidth > 0));
      const imagesInside = await cards.evaluateAll((els) =>
        els.every((el) => {
          // Zdobyta odznaka ma grafikę, niezdobyta celowo kłódkę (D-341).
          const picture = el.querySelector(el.dataset.unlocked === 'true' ? 'img' : '[data-testid="achievement-lock"]');
          if (!picture) return false;
          const r = picture.getBoundingClientRect();
          const c = el.getBoundingClientRect();
          return r.left >= c.left - 1 && r.right <= c.right + 1 && r.top >= c.top - 1 && r.bottom <= c.bottom + 1;
        }),
      );
      if (!imagesInside) fail(`${label}: (a1) grafika odznaki wychodzi poza swój przycisk.`);
      if (PORTRAIT_VIEWPORT_NAMES.has(viewport.name)) {
        // Telefon w pionie: kafelki jeden pod drugim (`grid-cols-1 sm:grid-cols-2` w BadgeCollection).
        const stacked = await page.evaluate(() => {
          const boxes = [...document.querySelectorAll('[data-testid="achievement-card"]')].map((el) => el.getBoundingClientRect());
          return boxes.length >= 2 && boxes.every((r, i) => i === 0 || r.top >= boxes[i - 1].bottom - 1);
        });
        if (!stacked) fail(`${label}: (a1) na telefonie odznaki nie są w jednej kolumnie.`);
      }

      // (a4) karty kolumn (poziom, doświadczenie, działania, odznaki) w granicach ekranu.
      const outside = await page.evaluate(() =>
        ['level-card', 'experience-radar', 'activity-item']
          .flatMap((id) => [...document.querySelectorAll(`[data-testid="${id}"]`)])
          .map((el) => el.getBoundingClientRect())
          .filter((r) => r.left < -1 || r.right > document.documentElement.clientWidth + 1).length,
      );
      if (outside > 0) fail(`${label}: (a4) ${outside} elementów kart wychodzi poza ekran.`);

      // (a3) „Pokaż starsze”: następna strona przechwycona, pozycji przybywa, tytuły w granicach pozycji.
      await page.route('**/api/gamification/activity?*', (route) =>
        route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            items: [{ key: 'BADGE:old', type: 'BADGE', at: '2026-06-01T10:00:00.000Z', title: 'Bardzo długa nazwa starszej odznaki na dwie linie', icon: 'pl/osiagniecie-pierwsza-sprawa', thumbnail: null, courseId: null, xp: 50 }],
            nextCursor: null,
          }),
        }),
      );
      const before = await page.getByTestId('activity-item').count();
      await page.getByRole('button', { name: 'Pokaż starsze' }).click();
      await page.waitForFunction((n) => document.querySelectorAll('[data-testid="activity-item"]').length > n, before);
      const titleOverflow = await page.evaluate(() =>
        [...document.querySelectorAll('[data-testid="activity-item"]')].filter((li) => {
          const r = li.getBoundingClientRect();
          return [...li.querySelectorAll('p')].some((p) => p.getBoundingClientRect().right > r.right + 1);
        }).length,
      );
      if (titleOverflow > 0) fail(`${label}: (a3) ${titleOverflow} tytułów na osi wychodzi poza pozycję.`);
      await shot(page, `${viewport.name}-osiagniecia${reduced ? '-reduced' : ''}`);

      // (a2) + (a6) panel odznaki i przypięcie (D-112): zapis przechwycony (harness bez backendu).
      await page.route('**/api/gamification/pinned', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '{"pinned":[]}' }));
      const target = cards.filter({ hasNot: page.getByTestId('achievement-pin-mark') }).and(page.locator('[data-unlocked="true"]')).first();
      await target.click();
      const dialog = page.getByTestId('badge-dialog');
      await dialog.waitFor();
      const dialogBox = await dialog.boundingBox();
      if (!dialogBox || dialogBox.x < -1 || dialogBox.x + dialogBox.width > viewport.width + 1) fail(`${label}: (a2) panel odznaki poza ekranem.`);
      const pinButton = page.getByTestId('achievement-pin');
      await pinButton.click();
      await page.getByRole('button', { name: 'Odepnij' }).waitFor();
      // Po przypięciu (2 przypięte) panel ma też strzałki kolejności - mierzymy wszystkie przyciski panelu.
      const smallDialogButtons = await page.locator('[data-testid="badge-dialog"] button').evaluateAll((buttons) =>
        buttons.map((b) => b.getBoundingClientRect()).filter((r) => r.height < 43.5).length,
      );
      if (smallDialogButtons > 0) fail(`${label}: (a2) ${smallDialogButtons} przycisków panelu odznaki niższych niż 44 px.`);
      await page.keyboard.press('Escape');
      const pinMarks = await page.getByTestId('achievement-pin-mark').count();
      if (pinMarks !== 2) fail(`${label}: (a6) pinezki na ${pinMarks} odznakach zamiast 2.`);

      const overflowX = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (overflowX > 1) fail(`${label}: (a5) strona przewija się w poziomie o ${overflowX}px.`);
      if (consoleErrors.length > 0) fail(`${label}: błędy w konsoli: ${consoleErrors.join(' | ')}`);
      step(`${label}: (a1-a6) OK`, true);
      await context.close();
    }
  }

  // Ranking (D-346, /dev/ranking-harness): (k1) karta 1. miejsca, 3 karty następnych, tabela od 5. + separator + własny wiersz (Ty na 34.);
  // w wariancie `leader` „Ty” w karcie 1. miejsca z serią; (k2) przypięte odznaki 24 px, stuknięcie pokazuje nazwę w ekranie; (k3) liga
  // działów pod rankingiem - 4 wiersze, „Twój dział”, przełącznik okresu zmienia liczby, przyciski >= 44 px; (k4) karty, baner i wiersze
  // mieszczą się w szerokości (bez ucinania nazwisk i XP), strona bez poziomego przewijania; (k5) `unavailable` i `empty` - komunikat
  // zamiast rankingu osób; (k6) bez błędów konsoli.
  // Wszystkie widoki, także 1024x768 (lg z menu bocznym - tam pierwsza wersja się rozjeżdżała, przegląd PR 11b) i 1280x800 (xl).
  for (const viewport of runs('ranking') ? [...VIEWPORTS, { name: '1280x800', width: 1280, height: 800 }] : []) {
    const context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
      hasTouch: true,
      isMobile: viewport.isMobile ?? false,
    });
    const page = await context.newPage();
    await page.route('**/api/users/me/avatar', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '{"avatarUrl":null}' }));
    let consoleErrors = [];
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text().slice(0, 200));
    });
    for (const state of ['', 'leader', 'tie', 'empty', 'unavailable']) {
      consoleErrors = [];
      const label = `${viewport.name} / ranking${state ? ` (${state})` : ''}`;
      await page.goto(`${WEB}/dev/ranking-harness${state ? `?state=${state}` : ''}`);
      await page.getByTestId('department-league').waitFor();
      if (state === 'unavailable') {
        if (!(await page.getByTestId('ranking-unavailable').isVisible())) fail(`${label}: (k5) brak komunikatu „Ranking pojawi się wkrótce”.`);
        if ((await page.getByTestId('leader-card').count()) > 0) fail(`${label}: (k5) karta 1. miejsca mimo niedostępnego rankingu.`);
        if (!(await page.getByTestId('department-league-empty').isVisible())) fail(`${label}: (k5) liga działów nie pokazuje braku danych.`);
      } else if (state === 'empty') {
        if (!(await page.getByTestId('ranking-empty').isVisible())) fail(`${label}: (k5) brak komunikatu o pustym tygodniu.`);
        if (!(await page.getByTestId('ranking-toolbar').isVisible())) fail(`${label}: (k5) pusty tydzień bez przełącznika okresu.`);
      } else {
        const leader = page.getByTestId('leader-card');
        const cards = page.getByTestId('place-card');
        if ((await leader.count()) !== 1 || (await cards.count()) !== 3) fail(`${label}: (k1) kart ${await leader.count()}+${await cards.count()} zamiast 1+3.`);
        const rows = page.getByTestId('ranking-row');
        const expectedRows = state === 'leader' ? 16 : 17;
        if ((await rows.count()) !== expectedRows) fail(`${label}: (k1) wierszy ${await rows.count()} zamiast ${expectedRows}.`);
        const meHolder = state === 'leader' ? leader : rows.last();
        if ((await meHolder.getAttribute('data-me')) !== 'true') fail(`${label}: (k1) „Ty” nie tam, gdzie powinien.`);
        if ((await page.getByTestId('leader-streak').count()) !== (state === 'leader' ? 1 : 0)) fail(`${label}: (k1) seria nie tylko na własnej karcie 1. miejsca.`);
        if (state === 'tie') {
          const places = await page.locator('[data-testid="medal"]').evaluateAll((medals) => medals.map((medal) => medal.getAttribute('data-place')));
          const firstRowRank = (await rows.first().locator('td').first().textContent())?.trim();
          if (places.join(',') !== '1,2,2,4' || firstRowRank !== '5') fail(`${label}: (k1) remis: medale ${places.join(',')}, pierwszy wiersz ${firstRowRank}.`);
        }
        // (k4) nic nie ucięte: nazwiska w całości, XP w jednej linii i w karcie, treść banera w banerze i nie na pucharach, tabela nie
        // szersza niż sekcja rankingu, liga pod rankingiem.
        const geometry = await page.evaluate(() => {
          const issues = [];
          const rect = (el) => el.getBoundingClientRect();
          for (const name of document.querySelectorAll('[data-testid="leaderboard-name"]')) {
            if (name.scrollWidth > name.clientWidth + 1) issues.push(`nazwisko ucięte: ${name.textContent}`);
          }
          for (const card of document.querySelectorAll('[data-testid="leader-card"], [data-testid="place-card"]')) {
            // Wszystko w karcie (także medal, moduły i seria) mieści się w jej szerokości.
            for (const el of card.querySelectorAll('[data-testid], span, p, li')) {
              if (rect(el).width > 0 && (rect(el).right > rect(card).right + 1 || rect(el).left < rect(card).left - 1)) issues.push(`poza kartą: ${el.textContent?.slice(0, 40)}`);
            }
          }
          const banner = document.querySelector('[data-testid="ranking-banner"]');
          const texts = [...banner.querySelectorAll('h1, p')].map((el) => {
            const range = document.createRange();
            range.selectNodeContents(el);
            return range.getBoundingClientRect();
          });
          for (const img of banner.querySelectorAll('img')) {
            const r = rect(img);
            if (r.width > 0 && texts.some((t) => t.left < r.right && t.right > r.left && t.top < r.bottom && t.bottom > r.top)) issues.push('tekst banera wchodzi na puchar');
          }
          if (texts.some((t) => t.left < rect(banner).left || t.right > rect(banner).right)) issues.push('tekst wychodzi poza baner');
          const board = document.querySelector('[data-testid="ranking-board"]');
          const table = document.querySelector('[data-testid="ranking-table"]');
          const league = document.querySelector('[data-testid="department-league"]');
          if (board && table) {
            if (table.scrollWidth > table.parentElement.clientWidth + 1) issues.push(`tabela szersza niż jej pudełko (${table.scrollWidth} > ${table.parentElement.clientWidth})`);
            if (rect(table).right > rect(board).right + 1) issues.push('tabela wychodzi poza sekcję rankingu');
            if (league && rect(league).top < rect(board).bottom) issues.push('liga działów nie stoi pod rankingiem');
          }
          return issues;
        });
        if (geometry.length > 0) fail(`${label}: (k4) ${geometry.join(' | ')}.`);
        // (k2) miniatury 24 px i nazwa po stuknięciu w granicach ekranu.
        const minis = await page.locator('[data-testid="pinned-badge"] img').evaluateAll((imgs) =>
          imgs.filter((img) => img.getBoundingClientRect().width > 0).map((img) => img.getBoundingClientRect().width),
        );
        if (minis.length === 0 || minis.some((w) => Math.abs(w - 24) > 0.5)) fail(`${label}: (k2) miniatury: ${JSON.stringify(minis.slice(0, 4))}.`);
        const firstBadge = leader.getByTestId('pinned-badge').first();
        await firstBadge.click();
        const tip = await leader.getByRole('tooltip').boundingBox();
        if (!tip || tip.x < -1 || tip.x + tip.width > viewport.width + 1) fail(`${label}: (k2) nazwa odznaki po stuknięciu poza ekranem.`);
        await page.keyboard.press('Escape');
        // (k2) dymek odznaki w wierszu tabeli (przy nazwisku od sm): widoczny w całości, nie ucięty przez pudełko tabeli.
        const rowBadge = rows.locator('[data-testid="pinned-badge"]').first();
        if (await rowBadge.isVisible()) {
          await rowBadge.click();
          const rowTip = rows.getByRole('tooltip').first();
          const visible = await rowTip.evaluate((el) => {
            const r = el.getBoundingClientRect();
            const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
            return r.height > 0 && r.left >= -1 && r.right <= window.innerWidth + 1 && (el === hit || el.contains(hit));
          });
          if (!visible) fail(`${label}: (k2) dymek odznaki w wierszu tabeli ucięty albo zasłonięty.`);
          await page.keyboard.press('Escape');
        }
        // (k3) liga działów i przełącznik okresu.
        const league = page.getByTestId('department-league');
        const deptRows = league.getByTestId('department-row');
        if ((await deptRows.count()) !== 4) fail(`${label}: (k3) wierszy działów ${await deptRows.count()} zamiast 4.`);
        if ((await league.getByText('Twój dział').count()) !== 1) fail(`${label}: (k3) brak jednego „Twój dział”.`);
        const smallButtons = await league.locator('button').evaluateAll((buttons) => buttons.map((b) => b.getBoundingClientRect()).filter((r) => r.height < 43.5).length);
        if (smallButtons > 0) fail(`${label}: (k3) ${smallButtons} przycisków ligi niższych niż 44 px.`);
        const before = await deptRows.first().textContent();
        await league.getByRole('button', { name: 'Cały czas' }).click();
        const after = await deptRows.first().textContent();
        if (before === after) fail(`${label}: (k3) przełącznik „Cały czas” nie zmienił danych.`);
        await league.getByRole('button', { name: 'Q4 2026' }).click();
      }
      // Zrzut od góry strony (baner i karty) - klikanie ligi działów przewinęło stronę na dół.
      await page.evaluate(() => window.scrollTo(0, 0));
      await shot(page, `${viewport.name}-ranking${state ? `-${state}` : ''}`);
      // Ciemny motyw (D-298) do obejrzenia: sam zrzut, układ jest ten sam.
      if (state === '' || state === 'leader') {
        const setTheme = (theme) => page.evaluate((value) => document.querySelector('[data-ui="saas"]').setAttribute('data-theme', value), theme);
        const theme = await page.evaluate(() => document.querySelector('[data-ui="saas"]').getAttribute('data-theme'));
        await setTheme('dark');
        await page.waitForTimeout(400); // przejścia kolorów (transition-colors) w menu
        await shot(page, `${viewport.name}-ranking${state ? `-${state}` : ''}-ciemny`);
        await setTheme(theme);
      }
      const overflowX = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (overflowX > 1) fail(`${label}: (k4) strona przewija się w poziomie o ${overflowX}px.`);
      if (consoleErrors.length > 0) fail(`${label}: (k6) błędy w konsoli: ${consoleErrors.join(' | ')}`);
      step(`${label}: (k1-k6) OK`, true);
    }
    await context.close();
  }

  // Animacje scen (D-084) przy reducedMotion:'reduce': (r1) KAŻDY obraz SVG w obszarze bloku (scena, zagnieżdżona scena
  // pulpitu, zbliżenie maila) ma w adresie #static - zatrzymuje animacje CSS w pliku - i się ładuje; (r2) scena nadal mieści się w
  // obszarze bloku; (r3) zbliżenie bez ruchu kamery (pudełko sceny bez transformu), grafika i przyciski się mieszczą.
  for (const viewport of runs('reduced-motion') ? BRIEFING_VIEWPORTS : []) {
    const context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
      hasTouch: true,
      isMobile: viewport.isMobile ?? false,
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    for (const [name, query] of [['scena główna', ''], ['pulpit + mail', '?hotspot=outlook']]) {
      const label = `${viewport.name} / reduced-motion: ${name}`;
      await page.goto(`${WEB}/dev/player-harness${query}`);
      await page.getByTestId('player-content-area').waitFor();
      if (query) {
        await page.locator('[data-testid="scene-zoom"][data-phase="inner-open"]').waitFor();
        const transform = await page.locator('[data-scene-variant]').first().evaluate((el) => getComputedStyle(el).transform);
        if (transform !== 'none') fail(`${label}: (r3) reduced-motion, a pudełko sceny ma transform kamery: ${transform}.`);
        await checkZoomFits(page, { nested: true }, label);
      }
      await page.waitForFunction(() => [...document.querySelectorAll('[data-testid="player-content-area"] img')].every((img) => img.complete));
      const images = await page.locator('[data-testid="player-content-area"] img').evaluateAll((els) =>
        els.map((img) => ({ src: img.getAttribute('src') ?? '', loaded: img.naturalWidth > 0 })),
      );
      // Tylko obrazy scen z modułu (lokalne assets/ przez /dev/module-assets albo magazyn treści) - nie grafiki aplikacji (maskotka).
      const svgs = images.filter((img) => /\.svg(#|$)/i.test(img.src) && /(module-assets|\/assets\/)/.test(img.src));
      if (svgs.length === 0) fail(`${label}: (r1) brak obrazów SVG sceny.`);
      for (const img of svgs) {
        if (!img.src.endsWith('#static')) fail(`${label}: (r1) obraz bez #static: ${img.src}`);
        if (!img.loaded) fail(`${label}: (r1) obraz się nie załadował: ${img.src}`);
      }
      if (!query) await checkMainSceneFits(page, label);
      step(`${label}: (r1-r2) ${svgs.length} obraz(y) z #static OK`, true);
    }
    await context.close();
  }

  // BRIEFING (feat/module-briefing, D-081) - patrz checkBriefingStep.
  for (const viewport of runs('briefing') ? BRIEFING_VIEWPORTS : []) {
    console.log(`\n--- viewport (BRIEFING): ${viewport.name} ---`);
    const context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
      hasTouch: true,
      isMobile: viewport.isMobile ?? false,
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    // (p) Błędy strony (np. niezgodność hydratacji) - geometria bywa wtedy poprawna, a nakładka błędu next dev i tak wisi
    // (tak było przy pierwszej wersji usePrefersReducedMotion w BriefingBlock.tsx).
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message.split('\n')[0]));
    await walkBriefing(page, viewport, pageErrors, PORTRAIT_VIEWPORT_NAMES.has(viewport.name));
    await context.close();
  }

  // SCENY PIONOWE (feat/portrait-scenes, D-098): telefon w pionie (390x844, 360x740) - pionowe grafiki odprawy (9:16) i ich hotspoty/sloty,
  // dymek komisarza w dolnej części (y >= 62%), bez nakładania na przedmiot; poziomo (844x390) - stare grafiki 16:9. (r1) Obrót telefonu w
  // trakcie kroku (otwarta teczka): wariant się przełącza (pion <-> poziom), faza kroku zostaje. Zamknięcie sprawy w pionie - raport 9:16,
  // przyciski pod nim jeden pod drugim (checkCaseClosed).
  for (const viewport of runs('portrait') ? PORTRAIT_SCENE_VIEWPORTS : []) {
    console.log(`\n--- viewport (SCENY PIONOWE): ${viewport.name} ---`);
    const context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
      hasTouch: true,
      isMobile: viewport.isMobile ?? false,
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message.split('\n')[0]));
    await walkBriefing(page, viewport, pageErrors, viewport.portrait);

    // D-116: sceny SCENE_HOTSPOTS z wariantem pionowym - telefon w pionie: pionowa grafika, wszystkie przedmioty widoczne bez przewijania;
    // w poziomie - scena pozioma jak dotąd.
    for (const block of ['korytarz', 'biuro-anny']) {
      await page.goto(`${WEB}/dev/player-harness?block=${block}`);
      await page.getByTestId('player-content-area').waitFor();
      await page.waitForFunction(() => [...document.querySelectorAll('[data-scene-variant] img')].every((img) => img.complete && img.naturalWidth > 0));
      const variant = await page.locator('[data-scene-variant]').first().getAttribute('data-scene-variant');
      const sceneLabel = `${viewport.name} / scena ${block}`;
      if (viewport.portrait) {
        if (variant !== 'portrait') fail(`${sceneLabel}: (p1) telefon w pionie bez wariantu pionowego sceny (${variant}).`);
        await checkPortraitSceneAllVisible(page, sceneLabel);
        await checkTouchTargetSize(page, sceneLabel);
        await shot(page, `${viewport.name}-scena-pion-${block}`);
        step(`${sceneLabel}: (p1-p3, h) wariant pionowy, wszystkie przedmioty widoczne bez przewijania, cele dotyku >= 44 px`, true);
      } else if (variant !== 'landscape') {
        fail(`${sceneLabel}: w poziomie wariant ${variant} zamiast sceny poziomej.`);
      }
    }

    // (r1) Obrót w trakcie kroku: teczka otwarta (faza "open"), obrót do drugiej orientacji i z powrotem - faza bez zmian, wariant zmienia się.
    const label = `${viewport.name} / obrót w trakcie kroku`;
    await page.goto(`${WEB}/dev/player-harness?block=odprawa`);
    await page.getByTestId('briefing-block').waitFor();
    for (const cta of ['Odbierz telefon', 'Rozłącz', 'Otwórz teczkę']) {
      await page.getByRole('button', { name: cta, exact: true }).click();
    }
    await page.getByRole('button', { name: 'Zamknij teczkę', exact: true }).waitFor();
    const scene = page.getByTestId('briefing-scene');
    const rotate = async (width, height) => {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(250);
    };
    await rotate(viewport.height, viewport.width);
    const rotated = { orientation: await scene.getAttribute('data-orientation'), phase: await scene.getAttribute('data-phase') };
    await rotate(viewport.width, viewport.height);
    const back = { orientation: await scene.getAttribute('data-orientation'), phase: await scene.getAttribute('data-phase') };
    const expected = viewport.portrait ? ['landscape', 'portrait'] : ['portrait', 'landscape'];
    if (rotated.orientation !== expected[0] || back.orientation !== expected[1]) fail(`${label}: (r1) orientacja po obrotach ${rotated.orientation} -> ${back.orientation} zamiast ${expected.join(' -> ')}.`);
    if (rotated.phase !== 'open' || back.phase !== 'open') fail(`${label}: (r1) faza teczki zgubiona przy obrocie (${rotated.phase}, ${back.phase}).`);
    if ((await page.getByTestId('briefing-slot-tasks').count()) !== 1) fail(`${label}: (r1) po obrocie brak zadań w slocie.`);
    step(`${label}: (r1) wariant ${expected.join(' -> ')}, faza teczki "open" zachowana`, true);

    // Zamknięcie sprawy (stan końcowy, `?completed=1`).
    const closingLabel = `${viewport.name} / zamknięcie (pion: raport 9:16)`;
    await page.goto(`${WEB}/dev/player-harness?block=rozwiazanie-sprawy&completed=1`);
    await page.locator('[data-testid="case-closed"][data-stage="done"]').waitFor({ timeout: 10000 });
    await page.waitForFunction(() => [...document.querySelectorAll('[data-testid="case-closed-scene"] img')].every((img) => img.complete));
    await page.waitForTimeout(300);
    const frameOrientation = await page.getByTestId('case-closed-frame').getAttribute('data-orientation');
    if (frameOrientation !== (viewport.portrait ? 'portrait' : 'landscape')) fail(`${closingLabel}: raport "${frameOrientation}".`);
    await shot(page, `${viewport.name}-pion-zamkniecie`);
    await checkCaseClosed(page, closingLabel, viewport.portrait);
    if (pageErrors.length > 0) fail(`${closingLabel}: błąd strony: ${pageErrors.join(' | ')}`);
    step(`${closingLabel}: (z1-z7) OK - ${frameOrientation}`, true);

    // (f1) Ścieżka zastępcza (moduł bez `portrait`, `?noPortrait=1`) na telefonie w pionie: odprawa 16:9 w pasach, raport jako panorama.
    // Tylko 390x844 - próg czytelności panoramy (11 px) ustalono dla tej wysokości; na niższym ekranie (360x740) panorama daje ~9,7 px
    // (zachowanie sprzed D-098, dla modułów bez `portrait` - B-120).
    if (viewport.portrait && viewport.name === '390x844') {
      const fallback = `${viewport.name} / bez wariantu pionowego`;
      await page.goto(`${WEB}/dev/player-harness?block=odprawa&noPortrait=1`);
      await page.getByRole('button', { name: 'Odbierz telefon', exact: true }).waitFor();
      await page.waitForFunction(() => [...document.querySelectorAll('[data-testid="briefing-scene"] img')].every((img) => img.complete));
      await checkBriefingScene(page, BRIEFING_SCENE_VIEWS[0], `${fallback}: odprawa`, false);
      await page.goto(`${WEB}/dev/player-harness?block=rozwiazanie-sprawy&completed=1&noPortrait=1`);
      await page.locator('[data-testid="case-closed"][data-stage="done"]').waitFor({ timeout: 10000 });
      await page.waitForFunction(() => [...document.querySelectorAll('[data-testid="case-closed-scene"] img')].every((img) => img.complete));
      await page.waitForTimeout(300);
      if ((await page.getByTestId('case-closed-frame').getAttribute('data-orientation')) !== 'landscape') fail(`${fallback}: raport bez portrait nie jest poziomy.`);
      await checkCaseClosed(page, `${fallback}: zamknięcie (panorama)`, true);
      step(`${fallback}: (f1) odprawa 16:9 i panorama raportu OK`, true);
    }
    await context.close();
  }

  // DOSSIER (feat/dossier-folder, D-083) - patrz checkDossierDocument.
  for (const viewport of runs('dossier') ? BRIEFING_VIEWPORTS : []) {
    console.log(`\n--- viewport (DOSSIER): ${viewport.name} ---`);
    const context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
      hasTouch: true,
      isMobile: viewport.isMobile ?? false,
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message.split('\n')[0]));
    await page.goto(`${WEB}/dev/player-harness?block=akta-sprawy`);
    await page.getByTestId('dossier-block').waitFor();
    for (const [index, tab] of DOSSIER_TABS.entries()) {
      const label = `${viewport.name} / teczka: ${tab}`;
      await page.getByRole('tab', { name: tab }).click();
      await page.waitForTimeout(100);
      // Klikamy wiersze po kolei aż do pierwszego zakreślonego (aria-pressed=true) - stan z żółtym tłem i komunikatem
      // „Zakreślone…” też ma się zmieścić. Dokument bez dowodów (Procedury) kończy na komunikacie zwykłej linijki.
      const rowButtons = await page.getByTestId('dossier-rows').locator('button').all();
      for (const rowButton of rowButtons) {
        await rowButton.click();
        if ((await rowButton.getAttribute('aria-pressed')) === 'true') break;
      }
      await shot(page, `${viewport.name}-teczka-${index + 1}`);
      if (pageErrors.length > 0) fail(`${label}: (u) błąd strony: ${pageErrors.join(' | ')}`);
      const scrolls = await checkDossierDocument(page, label);
      step(`${label}: (a, e, q-u) OK${scrolls ? ' - lista wierszy przewija się wewnątrz arkusza' : ''}`, true);
    }
    await context.close();
  }

  // TABLICA ŚLEDCZA (D-088) - patrz checkEvidenceBoard; telefony w pionie (D-105) - checkEvidenceZigzag.
  for (const viewport of runs('board') ? [...BRIEFING_VIEWPORTS, { name: '360x740', width: 360, height: 740, isMobile: true }] : []) {
    console.log(`\n--- viewport (TABLICA): ${viewport.name} ---`);
    const context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
      hasTouch: true,
      isMobile: viewport.isMobile ?? false,
    });
    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message.split('\n')[0]));
    // Odpowiedź serwera na "Sprawdź trop": 4 z 6 na miejscu (zamienione dwa środkowe), jak z prawdziwego /progress.
    await page.route('**/api/courses/*/progress', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          assignmentId: 'dev-harness',
          status: 'IN_PROGRESS',
          currentBlockIndex: 1,
          score: null,
          completedAt: null,
          lastResult: {
            blockIndex: 0,
            blockId: 'rekonstrukcja',
            type: 'ORDERING',
            points: 4 / 6,
            correct: false,
            detail: { correctOrder: BOARD_CORRECT_ORDER },
            reaction: { pose: 'thinking', text: 'Blisko. Kluczowe: logowanie oszusta było przed telefonem. Dzwonił, bo już był w środku.' },
          },
          gamification: null,
        }),
      }),
    );
    await page.goto(`${WEB}/dev/player-harness?block=rekonstrukcja`);
    const board = page.getByTestId('evidence-board');
    await board.waitFor();
    const expectedOrientation = viewport.height > viewport.width ? 'portrait' : 'landscape';
    await page.waitForFunction((orientation) => document.querySelector('[data-testid="evidence-board"]')?.getAttribute('data-orientation') === orientation, expectedOrientation);
    // Telefon w pionie (D-105): tablica zygzakiem, tacka pod sceną; przypięcie jak na tablicy poziomej - ślad, potem pole.
    const zigzag = expectedOrientation === 'portrait';
    const checkBoard = zigzag ? checkEvidenceZigzag : checkEvidenceBoard;
    const checks = zigzag ? '(a, s1-s5, g1-g3)' : '(a, e, b1-b4)';

    const tray = page.getByRole('group', { name: 'Ślady do przypięcia' });
    const pinFirstTrayCardTo = async (slot) => {
      await tray.getByRole('button', { name: /^Ślad: / }).first().click();
      await page.getByRole('button', { name: new RegExp(`^Pole ${slot}, puste`) }).click();
    };

    await shot(page, `${viewport.name}-tablica-1-pusta`);
    await checkBoard(page, `${viewport.name} / tablica pusta`, { trayCards: 6 });
    step(`${viewport.name} / tablica pusta: ${checks} OK`, true);

    // (b6) Przeciąganie myszą w prawdziwej przeglądarce: klon karty ma tło kartki (tokeny poza drzewem tablicy - portal) i ląduje na polu.
    // Ruch pionowy - na telefonie poziomy ruch na tacce przewija tackę.
    const firstCard = tray.getByRole('button', { name: /^Ślad: / }).first();
    const cardText = ((await firstCard.getAttribute('aria-label')) ?? '').replace(/^Ślad: /, '').replace(/ - przypnij do pola \d+$/, '');
    // Szeroki ekran (D-130): scena może być wyższa niż obszar i przewijać się - karta z tacki (na dole) najpierw w widok.
    await firstCard.scrollIntoViewIfNeeded();
    const from = await firstCard.boundingBox();
    const to = await page.getByRole('button', { name: /^Pole 1, puste/ }).boundingBox();
    // Przewijana scena (D-130): po przewinięciu do karty pole 1 musi nadal być w oknie - inaczej przeciąganie myszą nie ma dokąd trafić.
    const view = page.viewportSize();
    if (!to || to.y < 0 || to.y + to.height > view.height) fail(`${label}: (b6) pole 1 poza oknem po przewinięciu do karty z tacki - ${JSON.stringify(to)}.`);
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2 - 40, { steps: 4 });
    await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 });
    const clone = await page.evaluate(() => {
      const el = document.querySelector('body > .board-card');
      return el ? { background: getComputedStyle(el).backgroundColor, font: parseFloat(getComputedStyle(el.querySelector('span')).fontSize) } : null;
    });
    await shot(page, `${viewport.name}-tablica-1b-przeciaganie`);
    await page.mouse.up();
    if (!clone) fail(`${viewport.name} / tablica: (b6) brak klonu karty w trakcie przeciągania.`);
    if (/rgba\(0, 0, 0, 0\)|transparent/.test(clone.background)) fail(`${viewport.name} / tablica: (b6) klon karty bez tła (${clone.background}).`);
    const pinned = await page.getByRole('button', { name: /^Pole 1: / }).getAttribute('aria-label');
    if (!pinned?.includes(cardText)) fail(`${viewport.name} / tablica: (b6) po upuszczeniu na polu 1 jest „${pinned}”, oczekiwano „${cardText}”.`);
    step(`${viewport.name} / tablica: (b6) przeciąganie myszą - klon z tłem (${clone.background}, ${clone.font.toFixed(1)}px), ślad na polu 1`, true);

    for (const slot of [2, 3]) await pinFirstTrayCardTo(slot);
    await page.waitForTimeout(300);
    await shot(page, `${viewport.name}-tablica-2-w-trakcie`);
    await checkBoard(page, `${viewport.name} / tablica w trakcie`, { trayCards: 3 });
    step(`${viewport.name} / tablica w trakcie (3 z 6): ${checks} OK`, true);

    // Reszta pól po kolei (odpowiedź serwera jest podstawiona - kolejność gracza nie ma tu znaczenia).
    for (const slot of [4, 5, 6]) await pinFirstTrayCardTo(slot);
    await page.getByRole('button', { name: 'Sprawdź trop' }).click();
    await page.waitForFunction(() => document.querySelector('[data-testid="evidence-board"]')?.getAttribute('data-phase') === 'settled', undefined, { timeout: 10000 });
    await page.waitForTimeout(900); // przelot kart (700 ms)
    await shot(page, `${viewport.name}-tablica-3-po-sprawdzeniu`);
    if (pageErrors.length > 0) fail(`${viewport.name} / tablica: błąd strony: ${pageErrors.join(' | ')}`);
    await checkBoard(page, `${viewport.name} / tablica po sprawdzeniu`, { trayCards: 0, result: true });
    step(`${viewport.name} / tablica po sprawdzeniu: ${zigzag ? '(a, s1-s5, g1, g2, g4)' : '(a, e, b1-b5)'} OK`, true);
    await context.close();
  }

  // ZAMKNIĘCIE SPRAWY (feat/case-closed, D-089) - patrz checkCaseClosed. W trakcie: prawdziwa ceremonia (bez reduced-motion) po
  // "Zakończ moduł" z odpowiedzią /progress podstawioną przez page.route (harness nie ma backendu) - pomiar na etapie podpisu, potem
  // klik w podpis i stan końcowy po pieczęci i liściku. Końcowe: `?completed=1` (powrót do ukończonego kursu) z reduced-motion.
  for (const viewport of runs('closing') ? BRIEFING_VIEWPORTS : []) {
    console.log(`\n--- viewport (ZAMKNIĘCIE): ${viewport.name} ---`);
    const portrait = PORTRAIT_VIEWPORT_NAMES.has(viewport.name);
    // „wysoki” (D-152, telefon w pionie): ceremonia z pionowym raportem wyższym niż 9:16 - grafika podmieniona na 900x1900 (sloty treści w %
    // tej samej grafiki); raport na całą szerokość, przewijany w pionie, ceremonia sama zjeżdża do pieczęci i liściku (z8).
    // „wysoki-bez-ruchu”: ten sam raport, świeże ukończenie z reduced-motion (bez ceremonii) - widok od razu przy pieczęci i liściku (z8),
    // bez animacji przewijania (z10).
    for (const mode of portrait ? ['ceremonia', 'końcowe', 'wysoki', 'wysoki-bez-ruchu'] : ['ceremonia', 'końcowe']) {
      const ceremony = mode === 'ceremonia' || mode === 'wysoki';
      const context = await browser.newContext({
        viewport: { width: viewport.width, height: viewport.height },
        hasTouch: true,
        isMobile: viewport.isMobile ?? false,
        reducedMotion: ceremony ? 'no-preference' : 'reduce',
      });
      const page = await context.newPage();
      const pageErrors = [];
      page.on('pageerror', (error) => pageErrors.push(error.message.split('\n')[0]));
      await page.route('**/api/courses/*/progress', (route) =>
        route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            assignmentId: 'dev-harness',
            status: 'COMPLETED',
            currentBlockIndex: 1,
            score: 83,
            completedAt: new Date().toISOString(),
            lastResult: { blockIndex: 0, blockId: 'rozwiazanie-sprawy', type: 'SUMMARY' },
            evidence: { collected: 20, total: 22, perBlock: [] },
            gamification: {
              xpGained: 350,
              newLevel: 2,
              previousLevel: 1,
              leveledUp: true,
              // Najgorszy przypadek dolnego rzędu (D-090, B-116): pasek poziomu + 3 odznaki z długimi nazwami.
              unlockedBadges: [
                { code: 'pierwsza-sprawa', title: 'Pierwsza zamknięta sprawa', icon: 'badge', xpReward: 50 },
                { code: 'tropiciel', title: 'Tropiciel wszystkich dowodów', icon: 'badge', xpReward: 50 },
                { code: 'bez-bledu', title: 'Rekonstrukcja bez jednego błędu', icon: 'badge', xpReward: 50 },
              ],
              levelProgressBeforePercent: 40,
              levelProgressAfterPercent: 100,
              levelProgressNewPercent: 17,
            },
          }),
        }),
      );
      if (mode.startsWith('wysoki')) {
        await page.route('**/*raport-pion*.svg', (route) =>
          route.fulfill({
            status: 200,
            contentType: 'image/svg+xml',
            body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 1900" width="900" height="1900"><rect width="900" height="1900" fill="#F6F6F4"/><rect x="40" y="40" width="820" height="1820" fill="none" stroke="#2B2440" stroke-width="6"/></svg>',
          }),
        );
      }
      const label = `${viewport.name} / zamknięcie: ${{ wysoki: 'ceremonia (wysoki raport, D-152)', 'wysoki-bez-ruchu': 'reduced-motion (wysoki raport, D-152)' }[mode] ?? mode}`;
      if (ceremony) {
        await page.goto(`${WEB}/dev/player-harness?block=rozwiazanie-sprawy`);
        // Harness ma jeden blok (bez dowodów w notatniku) - SummaryBlock pokazuje wtedy "Zakończ szkolenie" zamiast "Zakończ moduł".
        await page.getByRole('button', { name: /^Zakończ (moduł|szkolenie)$/ }).click();
        await page.locator('[data-testid="case-closed"][data-stage="sign"]').waitFor({ timeout: 15000 });
        await page.waitForTimeout(700); // wejście teczki (600 ms) - pomiar bez transformu animacji
        if (mode === 'wysoki' && (await page.getByTestId('case-closed-frame').getAttribute('data-scroll')) !== 'y') {
          fail(`${label}: (z2) raport 900x1900 bez przewijania w pionie (data-scroll="y").`);
        }
        await shot(page, `${viewport.name}-zamkniecie-1-podpis${mode === 'wysoki' ? '-wysoki' : ''}`);
        if (pageErrors.length > 0) fail(`${label}: (z7) błąd strony: ${pageErrors.join(' | ')}`);
        await checkCaseClosed(page, `${label} (podpis)`, portrait);
        step(`${label} (etap podpisu): (z1-z7) OK`, true);
        await page.getByRole('button', { name: 'Podpisz raport' }).click();
        // (z9, D-090) konfetti przy pieczęci: pojawia się, max 30 cząstek, strona i obszar bloku się nie przewijają (konfetti w warstwie przycinanej do raportu).
        const confetti = page.getByTestId('closing-confetti');
        // "attached", nie "visible": warstwa jest aria-hidden i przezroczysta (widoczne są tylko cząstki).
        await confetti.waitFor({ state: 'attached', timeout: 3000 });
        const pieces = await confetti.locator('span').count();
        if (pieces === 0 || pieces > 30) fail(`${label}: (z9) konfetti ma ${pieces} cząstek (oczekiwane 1-30).`);
        await page.waitForTimeout(400);
        await checkNoPageScroll(page, `${label} (konfetti)`);
        await checkMainSceneFits(page, `${label} (konfetti)`);
        step(`${label}: (z9) konfetti (${pieces} cząstek) bez przewijania`, true);
      } else if (mode === 'wysoki-bez-ruchu') {
        await page.goto(`${WEB}/dev/player-harness?block=rozwiazanie-sprawy`);
        await page.getByRole('button', { name: /^Zakończ (moduł|szkolenie)$/ }).click();
      } else {
        await page.goto(`${WEB}/dev/player-harness?block=rozwiazanie-sprawy&completed=1`);
      }
      await page.locator('[data-testid="case-closed"][data-stage="done"]').waitFor({ timeout: 10000 });
      if (mode === 'wysoki-bez-ruchu') {
        // (z10) przewinięcie bez animacji: po wczytaniu grafiki ramka od razu w docelowym miejscu - dwa odczyty 80 ms od siebie bez zmiany.
        await page.waitForFunction(() => (document.querySelector('[data-testid="case-closed-frame"]')?.scrollTop ?? 0) > 0, undefined, { timeout: 5000 });
        const first = await page.getByTestId('case-closed-frame').evaluate((el) => el.scrollTop);
        await page.waitForTimeout(80);
        const second = await page.getByTestId('case-closed-frame').evaluate((el) => el.scrollTop);
        if (first !== second) fail(`${label}: (z10) przewijanie z animacją przy reduced-motion (scrollTop ${first} → ${second}).`);
        step(`${label}: (z10) od razu przewinięty (scrollTop ${Math.round(first)}), bez animacji`, true);
      }
      await page.waitForTimeout(700); // animacje pieczęci/liściku/drgnięcia dobiegają końca
      await page.waitForFunction(() => [...document.querySelectorAll('[data-testid="case-closed-scene"] img')].every((img) => img.complete));
      await shot(page, `${viewport.name}-zamkniecie-2-${{ ceremonia: 'po-ceremonii', wysoki: 'po-ceremonii-wysoki', 'wysoki-bez-ruchu': 'wysoki-bez-ruchu' }[mode] ?? 'koncowe'}`);
      if (pageErrors.length > 0) fail(`${label}: (z7) błąd strony: ${pageErrors.join(' | ')}`);
      if ((await page.getByTestId('closing-stamp').count()) !== 1 || (await page.getByTestId('closing-note').count()) !== 1) fail(`${label}: brak pieczęci albo liściku w stanie końcowym.`);
      if (portrait && (ceremony || mode === 'wysoki-bez-ruchu')) {
        // (z8) ceremonia w panoramie sama przesunęła widok (a w pionowym raporcie, D-098, wszystko i tak jest widoczne): pieczęć i liścik w
        // całości w widocznej części ramki.
        const frameBox = await boxOf(page, '[data-testid="case-closed-frame"]');
        for (const testId of ['closing-stamp', 'closing-note']) {
          const box = await page.getByTestId(testId).boundingBox();
          if (!box || !contains(frameBox, box)) fail(`${label}: (z8) ${testId} poza widokiem panoramy po ceremonii - ${JSON.stringify(box)} ramka=${JSON.stringify(frameBox)}.`);
        }
        const orientation = await page.getByTestId('case-closed-frame').getAttribute('data-orientation');
        step(`${label}: (z8) ${orientation === 'portrait' ? 'pionowy raport - pieczęć i liścik widoczne' : 'panorama przesunięta na pieczęć i liścik'}`, true);
      }
      await checkCaseClosed(page, label, portrait);
      step(`${label} (stan końcowy): (z1-z7) OK`, true);
      await context.close();
    }
  }

  // RUCH (feat/player-motion, D-090): "Zabierz" przy dowodzie (karteczka) w prawdziwej przeglądarce. Od D-162 bez Notatnika w pasku, więc
  // lot dowodu nie ma celu: (m1) żadnej etykiety lotu, strona się nie przewija; (m6) pasek postępu przesuwa się transformem na pełnej
  // szerokości toru (translateX, nie width); (m7) błędy strony.
  for (const viewport of runs('motion') ? BRIEFING_VIEWPORTS : []) {
    console.log(`\n--- viewport (RUCH): ${viewport.name} ---`);
    for (const reduce of [false, true]) {
      const context = await browser.newContext({
        viewport: { width: viewport.width, height: viewport.height },
        hasTouch: true,
        isMobile: viewport.isMobile ?? false,
        reducedMotion: reduce ? 'reduce' : 'no-preference',
      });
      const page = await context.newPage();
      const pageErrors = [];
      page.on('pageerror', (error) => pageErrors.push(error.message.split('\n')[0]));
      const label = `${viewport.name} / ruch${reduce ? ' (reduced-motion)' : ''}: Zabierz karteczkę`;
      await page.goto(`${WEB}/dev/player-harness?hotspot=karteczka`);
      await page.locator('[data-testid="scene-zoom"][data-phase="open"]').waitFor();
      // Dowód zbierany sam przy otwarciu (D-187) - zostaje odczekać lot i zamknąć.
      await page.waitForTimeout(500);
      await page.getByRole('dialog').getByRole('button', { name: 'Zamknij' }).click();
      if ((await page.getByTestId('evidence-flight').count()) !== 0) fail(`${label}: (m1) etykieta lotu dowodu w DOM - bez Notatnika nie ma celu (D-162).`);
      const pageScroll = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (pageScroll > 1) fail(`${label}: (m1) strona przewija się w poziomie o ${pageScroll}px.`);
      const bar = await page.getByTestId('progress-fill').evaluate((el) => ({ width: el.getBoundingClientRect().width, track: el.parentElement.clientWidth, transform: getComputedStyle(el).transform }));
      if (Math.abs(bar.width - 0) > 1 && !bar.transform.startsWith('matrix')) fail(`${label}: (m6) pasek postępu bez transformu: ${JSON.stringify(bar)}.`);
      const layoutWidth = await page.getByTestId('progress-fill').evaluate((el) => el.offsetWidth);
      if (Math.abs(layoutWidth - bar.track) > 1) fail(`${label}: (m6) pasek postępu zmienia szerokość układu (${layoutWidth} px zamiast toru ${bar.track} px).`);
      if (pageErrors.length > 0) fail(`${label}: (m7) błąd strony: ${pageErrors.join(' | ')}`);
      step(`${label}: (m1, m6, m7) OK`, true);
      await context.close();
    }
  }

  // STRONA GŁÓWNA - film (feat/marketing-film, D-091): (f1) strona bez poziomego przewijania; (f2) film w całości w szerokości viewportu,
  // proporcja 16:9 (±2%), plakat i plik filmu serwowane z własnego originu (200); (f3) bez reduced-motion film sam gra (wyciszony), z
  // reduced-motion stoi, a „Odtwórz film” uruchamia go z kontrolkami; (f4) CTA do rejestracji widoczne; (f5) CSP ma media-src 'self';
  // (f6) błędy strony.
  for (const viewport of runs('home') ? BRIEFING_VIEWPORTS : []) {
    console.log(`\n--- viewport (STRONA GŁÓWNA): ${viewport.name} ---`);
    for (const reduce of [false, true]) {
      const context = await browser.newContext({
        viewport: { width: viewport.width, height: viewport.height },
        hasTouch: true,
        isMobile: viewport.isMobile ?? false,
        reducedMotion: reduce ? 'reduce' : 'no-preference',
      });
      const page = await context.newPage();
      const pageErrors = [];
      page.on('pageerror', (error) => pageErrors.push(error.message.split('\n')[0]));
      const label = `${viewport.name} / strona główna, film${reduce ? ' (reduced-motion)' : ''}`;
      const response = await page.goto(`${WEB}/`);
      const csp = response?.headers()['content-security-policy'] ?? '';
      if (!/media-src 'self'/.test(csp)) fail(`${label}: (f5) CSP bez media-src 'self': ${csp.slice(0, 200)}`);
      const video = page.getByTestId('landing-film');
      await video.scrollIntoViewIfNeeded();
      const overflowX = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (overflowX > 1) fail(`${label}: (f1) strona przewija się w poziomie o ${overflowX}px.`);
      const box = await video.boundingBox();
      if (!box || box.x < -1 || box.x + box.width > viewport.width + 1) fail(`${label}: (f2) film poza szerokością viewportu - ${JSON.stringify(box)}.`);
      if (box && Math.abs(box.width / box.height - 16 / 9) > 0.04) fail(`${label}: (f2) proporcja filmu ${(box.width / box.height).toFixed(3)} zamiast 16:9.`);
      for (const attr of ['src', 'poster']) {
        const url = await video.getAttribute(attr);
        const res = await page.request.get(new URL(url, WEB).toString());
        if (!url?.startsWith('/') || res.status() !== 200) fail(`${label}: (f2) ${attr} ${url} -> ${res.status()} (oczekiwany własny origin, 200).`);
      }
      if (!reduce) {
        await page.waitForFunction(() => { const v = document.querySelector('[data-testid="landing-film"]'); return v && !v.paused && v.currentTime > 0.3; }, null, { timeout: 8000 }).catch(() => null);
        const state = await video.evaluate((v) => ({ paused: v.paused, t: v.currentTime, muted: v.muted }));
        if (state.paused || state.t <= 0.3 || !state.muted) fail(`${label}: (f3) film nie gra sam (wyciszony) - ${JSON.stringify(state)}.`);
        // WCAG 2.2.2: autostartujący film da się zatrzymać przyciskiem (cel dotyku >= 44 px, w obrębie filmu).
        const toggle = page.getByRole('button', { name: 'Wstrzymaj film' });
        const toggleBox = await toggle.boundingBox();
        if (!toggleBox || toggleBox.height < 44 || !contains(box, toggleBox)) fail(`${label}: (f3) przycisk pauzy poza filmem albo < 44 px - ${JSON.stringify(toggleBox)}.`);
        await toggle.click();
        await page.waitForFunction(() => document.querySelector('[data-testid="landing-film"]')?.paused === true, null, { timeout: 3000 });
      } else {
        await page.waitForTimeout(1200);
        const state = await video.evaluate((v) => ({ paused: v.paused, t: v.currentTime }));
        if (!state.paused || state.t > 0) fail(`${label}: (f3) reduced-motion, a film gra sam - ${JSON.stringify(state)}.`);
        await page.getByRole('button', { name: 'Odtwórz film' }).click();
        await page.waitForFunction(() => { const v = document.querySelector('[data-testid="landing-film"]'); return v && !v.paused; }, null, { timeout: 5000 });
        if (!(await video.evaluate((v) => v.controls))) fail(`${label}: (f3) po „Odtwórz film” brak kontrolek.`);
      }
      await shot(page, `${viewport.name}-strona-glowna-film${reduce ? '-rm' : ''}`);
      // CTA pod filmem (D-226: drugi „Załóż konto firmy” jest w zakończeniu strony).
      const cta = page.locator('#film').getByRole('link', { name: /Załóż konto firmy/ });
      if (!(await cta.isVisible()) || (await cta.getAttribute('href')) !== '/register') fail(`${label}: (f4) brak CTA do rejestracji.`);
      if (pageErrors.length > 0) fail(`${label}: (f6) błąd strony: ${pageErrors.join(' | ')}`);
      step(`${label}: (f1-f6) OK`, true);
      await context.close();
    }
  }

  // STRONA „W BUDOWIE” (D-157, tylko LAYOUT_CHECK_SECTION=coming-soon): (w1) strona bez przewijania w poziomie i w pionie; (w2) wideo w
  // szerokości viewportu, 16:9 (±2%), źródła i plakat z własnego originu (200), CSP media-src 'self'; (w3) bez reduced-motion wideo gra
  // samo (wyciszone, aria-hidden), plakat zastępczy ukryty; z reduced-motion wideo ukryte, widoczny sam plakat; (w4) język wg
  // Accept-Language (pl → PL, en → EN), link logowania widoczny, prowadzi do /login, cel >= 24 px wysokości; (w5) zero <script> poza
  // skryptami Next.js z nonce; (w6) błędy strony.
  for (const viewport of runs('coming-soon') ? [{ name: '390x844', width: 390, height: 844, isMobile: true }, { name: '1366x768', width: 1366, height: 768 }] : []) {
    console.log(`\n--- viewport (W BUDOWIE): ${viewport.name} ---`);
    for (const [locale, reduce] of [['pl-PL', false], ['pl-PL', true], ['en-US', false]]) {
      const context = await browser.newContext({
        viewport: { width: viewport.width, height: viewport.height },
        hasTouch: !!viewport.isMobile,
        isMobile: !!viewport.isMobile,
        locale,
        reducedMotion: reduce ? 'reduce' : 'no-preference',
      });
      const page = await context.newPage();
      const pageErrors = [];
      page.on('pageerror', (error) => pageErrors.push(error.message.split('\n')[0]));
      const label = `${viewport.name} / w budowie ${locale}${reduce ? ' (reduced-motion)' : ''}`;
      const response = await page.goto(`${WEB}/`);
      const csp = response?.headers()['content-security-policy'] ?? '';
      if (!/media-src 'self'/.test(csp)) fail(`${label}: (w2) CSP bez media-src 'self': ${csp.slice(0, 200)}`);
      const video = page.getByTestId('coming-soon-video');
      const poster = page.getByTestId('coming-soon-poster');
      await page.getByRole('heading', { level: 1 }).waitFor();
      const overflow = await page.evaluate(() => ({
        x: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        y: document.documentElement.scrollHeight - document.documentElement.clientHeight,
      }));
      if (overflow.x > 1 || overflow.y > 1) fail(`${label}: (w1) strona się przewija - ${JSON.stringify(overflow)}.`);
      const media = reduce ? poster : video;
      const box = await media.boundingBox();
      if (!box || box.x < -1 || box.x + box.width > viewport.width + 1) fail(`${label}: (w2) ${reduce ? 'plakat' : 'wideo'} poza szerokością viewportu - ${JSON.stringify(box)}.`);
      if (box && Math.abs(box.width / box.height - 16 / 9) > 0.04) fail(`${label}: (w2) proporcja ${(box.width / box.height).toFixed(3)} zamiast 16:9.`);
      const urls = await page.evaluate(() => [
        ...[...document.querySelectorAll('[data-testid="coming-soon-video"] source')].map((s) => s.getAttribute('src')),
        document.querySelector('[data-testid="coming-soon-video"]')?.getAttribute('poster'),
        document.querySelector('[data-testid="coming-soon-poster"]')?.getAttribute('src'),
      ]);
      for (const url of urls) {
        const res = await page.request.get(new URL(url, WEB).toString());
        if (!url?.startsWith('/coming-soon/') || res.status() !== 200) fail(`${label}: (w2) ${url} -> ${res.status()} (oczekiwany własny origin, 200).`);
      }
      // Pudełko ma aspect-video, więc proporcję samych plików sprawdzamy osobno (wymiary naturalne plakatu i filmu).
      await page.waitForFunction(() => document.querySelector('[data-testid="coming-soon-poster"]')?.complete === true, null, { timeout: 8000 }).catch(() => null);
      const posterRatio = await poster.evaluate((img) => img.naturalWidth / img.naturalHeight);
      if (!(Math.abs(posterRatio - 16 / 9) <= 0.02)) fail(`${label}: (w2) plakat ma proporcję ${posterRatio.toFixed(3)} zamiast 16:9.`);
      if (!reduce) {
        await page.waitForFunction(() => { const v = document.querySelector('[data-testid="coming-soon-video"]'); return v && !v.paused && v.currentTime > 0.3; }, null, { timeout: 8000 }).catch(() => null);
        const videoRatio = await video.evaluate((v) => v.videoWidth / v.videoHeight);
        if (!(Math.abs(videoRatio - 16 / 9) <= 0.02)) fail(`${label}: (w2) film ma proporcję ${videoRatio} zamiast 16:9.`);
        const state = await video.evaluate((v) => ({ paused: v.paused, t: v.currentTime, muted: v.muted, loop: v.loop, hidden: v.getAttribute('aria-hidden') }));
        if (state.paused || state.t <= 0.3 || !state.muted || !state.loop || state.hidden !== 'true') fail(`${label}: (w3) wideo nie gra samo (wyciszone, w pętli, aria-hidden) - ${JSON.stringify(state)}.`);
        if (await poster.isVisible()) fail(`${label}: (w3) bez reduced-motion widoczny plakat zastępczy.`);
      } else {
        if (await video.isVisible()) fail(`${label}: (w3) reduced-motion, a wideo widoczne.`);
        if (!(await poster.isVisible())) fail(`${label}: (w3) reduced-motion bez plakatu.`);
      }
      const pl = locale.startsWith('pl');
      const heading = (await page.getByRole('heading', { level: 1 }).textContent())?.trim();
      const expectedHeading = pl ? 'Strona w budowie. Startujemy wkrótce.' : 'Under construction. Launching soon.';
      if (heading !== expectedHeading) fail(`${label}: (w4) nagłówek „${heading}”, oczekiwany „${expectedHeading}”.`);
      const login = page.getByRole('link', { name: pl ? 'Zaloguj się' : 'Log in' });
      const loginBox = await login.boundingBox();
      if (!(await login.isVisible()) || (await login.getAttribute('href')) !== '/login' || !loginBox || loginBox.height < 24) fail(`${label}: (w4) link logowania niewidoczny, nie do /login albo < 24 px - ${JSON.stringify(loginBox)}.`);
      const foreignScripts = await page.evaluate(() => [...document.querySelectorAll('script')].filter((s) => !s.nonce && !s.src).length);
      if (foreignScripts > 0) fail(`${label}: (w5) ${foreignScripts} skrypt(ów) inline bez nonce.`);
      await shot(page, `${viewport.name}-w-budowie-${locale}${reduce ? '-rm' : ''}`);
      if (!reduce && locale === 'pl-PL') {
        await login.click();
        await page.waitForURL(/\/login$/, { timeout: 10000 }).catch(() => fail(`${label}: (w4) klik w „Zaloguj się” nie prowadzi na /login (${page.url()}).`));
      }
      if (pageErrors.length > 0) fail(`${label}: (w6) błąd strony: ${pageErrors.join(' | ')}`);
      step(`${label}: (w1-w6) OK`, true);
      await context.close();
    }
  }

  // KOŃCOWE PODSUMOWANIE NA TELEFONIE (D-099) - wszystkie bloki od rekonstrukcji do końca modułu, w kolejnych stanach, audyt
  // auditMobileView (s1-s5) + strona bez przewijania i błędy strony. Odpowiedzi API podstawione przez page.route (harness bez backendu).
  // Zbiera wszystkie stany i kończy się błędem dopiero po ostatnim (pełna lista problemów w jednym przebiegu).
  const mobileFailures = [];
  for (const viewport of runs('mobile-summary') ? MOBILE_SUMMARY_VIEWPORTS : []) {
    console.log(`\n--- viewport (PODSUMOWANIE NA TELEFONIE): ${viewport.name} ---`);
    const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });
    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message.split('\n')[0]));
    let progressBody = null;
    await page.route('**/api/courses/*/progress', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(progressBody) }));
    let attemptBody = null;
    await page.route('**/api/courses/*/blocks/*/attempt', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(attemptBody) }));
    const audit = async (name) => {
      const label = `${viewport.name} / ${name}`;
      await page.waitForTimeout(400);
      await shot(page, `${viewport.name}-podsumowanie-${name.replace(/[^a-z0-9ąćęłńóśźż]+/gi, '-').toLowerCase()}`);
      try {
        if (pageErrors.length > 0) fail(`${label}: błąd strony: ${pageErrors.join(' | ')}`);
        await checkNoPageScroll(page, label);
        // Pasek tacki tablicy (D-105) przewija się w poziomie celowo.
        await auditMobileView(page, label, { scrollX: '[data-board-tray] ul' });
        await checkSingleNext(page, label);
        step(`${label}: (s1-s5, j1, j2) OK`, true);
      } catch (error) {
        if (!error.isLayoutCheckFailure) throw error;
        step(`${label}: ${error.message.replace(`${label}: `, '')}`, false);
        mobileFailures.push(label);
      }
    };

    // Tablica śledcza: pusta, w trakcie, pełna (przed sprawdzeniem), po sprawdzeniu (4 z 6, reakcja).
    progressBody = {
      assignmentId: 'dev-harness',
      status: 'IN_PROGRESS',
      currentBlockIndex: 1,
      score: null,
      completedAt: null,
      lastResult: {
        blockIndex: 0,
        blockId: 'rekonstrukcja',
        type: 'ORDERING',
        points: 4 / 6,
        correct: false,
        detail: { correctOrder: BOARD_CORRECT_ORDER },
        reaction: { text: 'Blisko. Kluczowe: logowanie oszusta było przed telefonem. Dzwonił, bo już był w środku.' },
      },
      gamification: null,
    };
    await page.goto(`${WEB}/dev/player-harness?block=rekonstrukcja`);
    await page.locator('[data-testid="evidence-board"][data-layout="axis"]').waitFor();
    await audit('tablica pusta');
    // Tablica na osi (D-116, wcześniej zygzak D-105): stuknięcie śladu z tacki, potem pierwszego pustego pola.
    const pin = async () => {
      await page.getByRole('group', { name: 'Ślady do przypięcia' }).getByRole('button', { name: /^Ślad: / }).first().click();
      await page.getByRole('button', { name: /^Pole \d+, puste/ }).first().click();
    };
    for (let i = 0; i < 3; i += 1) await pin();
    // Wybrany przypięty ślad: w pasku tacki pojawia się „Odłóż na tackę”, puste pola podświetlone.
    await page.getByRole('button', { name: /^Pole 1: / }).click();
    await audit('tablica w trakcie (wybrany ślad)');
    await page.getByRole('button', { name: /^Pole 1: / }).click();
    for (let i = 0; i < 3; i += 1) await pin();
    await audit('tablica pełna');
    await page.getByRole('button', { name: 'Sprawdź trop' }).click();
    await page.waitForFunction(() => document.querySelector('[data-testid="evidence-board"]')?.getAttribute('data-phase') === 'settled', undefined, { timeout: 10000 });
    await audit('tablica po sprawdzeniu');

    // Ostatnie pytanie (okno przeglądarki): start, zła próba z podpowiedzią, poprawna odpowiedź (ostrzeżenie).
    await page.goto(`${WEB}/dev/player-harness?block=ostatnie-pytanie`);
    const win = page.getByTestId('browser-window');
    await win.waitFor();
    await audit('ostatnie pytanie start');
    attemptBody = { correct: false, attempt: 1, attemptsLeft: 2, done: false, hint: { text: 'Spójrz na to, co jest po @ w adresie nadawcy.' } };
    await win.getByRole('textbox').fill('bank.pl');
    await page.getByTestId('player-bottombar').getByRole('button', { name: 'Sprawdź', exact: true }).click();
    await page.getByTestId('browser-error').waitFor();
    await audit('ostatnie pytanie zła próba');
    attemptBody = { correct: true, attempt: 2, attemptsLeft: 1, done: true, points: 0.75 };
    await win.getByRole('textbox').fill('bankwektor-weryfikacja.pl');
    await page.getByTestId('player-bottombar').getByRole('button', { name: 'Sprawdź', exact: true }).click();
    await page.getByTestId('browser-deceptive-warning').waitFor();
    await audit('ostatnie pytanie ostrzeżenie');

    // Rozwiązanie sprawy (SUMMARY) i zamknięcie: świeże ukończenie (reduced-motion - od razu stan końcowy, z nagrodą) i powrót do
    // ukończonego kursu. Etap podpisu w pionie sprawdza sekcja portrait/closing.
    progressBody = {
      assignmentId: 'dev-harness',
      status: 'COMPLETED',
      currentBlockIndex: 1,
      score: 83,
      completedAt: new Date().toISOString(),
      lastResult: { blockIndex: 0, blockId: 'rozwiazanie-sprawy', type: 'SUMMARY' },
      evidence: { collected: 20, total: 22, perBlock: [] },
      gamification: {
        xpGained: 350,
        newLevel: 2,
        previousLevel: 1,
        leveledUp: true,
        unlockedBadges: [{ code: 'pierwsza-sprawa', title: 'Pierwsza zamknięta sprawa', icon: 'badge', xpReward: 50 }],
        levelProgressBeforePercent: 40,
        levelProgressAfterPercent: 100,
        levelProgressNewPercent: 17,
      },
    };
    await page.goto(`${WEB}/dev/player-harness?block=rozwiazanie-sprawy`);
    await page.getByRole('button', { name: /^Zakończ (moduł|szkolenie)$/ }).waitFor();
    await audit('rozwiązanie sprawy');
    await page.getByRole('button', { name: /^Zakończ (moduł|szkolenie)$/ }).click();
    await page.locator('[data-testid="case-closed"][data-stage="done"]').waitFor({ timeout: 15000 });
    await page.waitForFunction(() => [...document.querySelectorAll('[data-testid="case-closed-scene"] img')].every((img) => img.complete));
    await audit('zamknięcie sprawy');
    await page.goto(`${WEB}/dev/player-harness?block=rozwiazanie-sprawy&completed=1`);
    await page.locator('[data-testid="case-closed"][data-stage="done"]').waitFor({ timeout: 10000 });
    await audit('zamknięcie po powrocie');
    await context.close();
  }
  if (mobileFailures.length > 0) fail(`mobile-summary: ${mobileFailures.length} stanów z problemami - ${mobileFailures.join('; ')}`);

  // CAŁY MODUŁ NA TELEFONIE (B-121, D-103): bloki od odprawy do teczki w kolejnych stanach (końcówkę modułu - pełny audyt s1-s5 - sprawdza
  // mobile-summary) w CAŁEJ ramce odtwarzacza (treść, notatnik, górny i dolny pasek): (s2) tekst >= 15 px, (s3) nic nieucięte, (s1) bez
  // poziomego przewijania poza celowo przewijanymi (MODULE_SCROLL_X), (s5) pasek w ekranie; bez (s4). Zbiera wszystkie stany.
  // Celowo przewijane w poziomie (chipy rozmowy, panorama, zakładki teczki) i celowo skracany wielokropkiem tytuł kursu w górnym pasku
  // (pełny tytuł jest w bibliotece kursów; pasek ma jedną linijkę).
  const MODULE_SCROLL_X = '.dialogue-chips, .scene-pan-container, [role="tablist"], .player-topbar h1, [data-board-tray] ul';
  const moduleFailures = [];
  for (const viewport of runs('mobile-module') ? MOBILE_SUMMARY_VIEWPORTS : []) {
    console.log(`\n--- viewport (CAŁY MODUŁ NA TELEFONIE): ${viewport.name} ---`);
    const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });
    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message.split('\n')[0]));
    // Rozmowy i mail wysyłają odpowiedź dopiero przy „Dalej” - tu jej nie potrzeba; harness bez backendu.
    const audit = async (name) => {
      const label = `${viewport.name} / ${name}`;
      await page.waitForTimeout(400);
      await shot(page, `${viewport.name}-modul-${name.replace(/[^a-z0-9ąćęłńóśźż]+/gi, '-').toLowerCase()}`);
      try {
        if (pageErrors.length > 0) fail(`${label}: błąd strony: ${pageErrors.join(' | ')}`);
        await checkNoPageScroll(page, label);
        await auditMobileView(page, label, { frame: true, scrollX: MODULE_SCROLL_X, skipTargets: true });
        step(`${label}: (s1-s3, s5) OK - cały tekst ramki >= 15 px, nic nieucięte`, true);
      } catch (error) {
        if (!error.isLayoutCheckFailure) throw error;
        step(`${label}: ${error.message.replace(`${label}: `, '')}`, false);
        moduleFailures.push(label);
      }
    };

    // Odprawa: każdy widok (klik w przedmiot kroku prowadzi dalej).
    await page.goto(`${WEB}/dev/player-harness?block=odprawa`);
    await page.getByTestId('briefing-block').waitFor();
    for (const [index, view] of BRIEFING_SCENE_VIEWS.entries()) {
      await page.getByRole('button', { name: view.item, exact: true }).waitFor();
      await page.waitForFunction(() => [...document.querySelectorAll('[data-testid="briefing-scene"] img')].every((img) => img.complete));
      await audit(`odprawa ${index + 1} (${view.item})`);
      if (view.last) break;
      await page.getByTestId('briefing-hotspot').click();
    }

    // Sceny: sama scena i każde zbliżenie (?hotspot= - harness sam klika, także w głąb pulpitu).
    for (const [block, hotspots] of [
      ['korytarz', ['', 'tablica']],
      ['biuro-anny', ['', 'karteczka', 'kalendarz', 'drukarka', 'kubek', 'telefon', 'monitor', 'outlook', 'przegladarka', 'gra']],
    ]) {
      for (const hotspot of hotspots) {
        await page.goto(`${WEB}/dev/player-harness?block=${block}${hotspot ? `&hotspot=${hotspot}` : ''}`);
        await page.getByTestId('player-content-area').waitFor();
        if (hotspot) await page.getByTestId('scene-zoom').waitFor();
        if (hotspot === 'gra') await page.getByTestId('easter-popup').first().waitFor();
        await audit(`${block}${hotspot ? ` - ${hotspot}` : ''}`);
        // Okna na ekranie w pionie (D-104): mail i historia przeglądarki w wariancie -pion (duży, zawijany tekst).
        if (hotspot === 'outlook' || hotspot === 'przegladarka') {
          const src = await page.getByTestId('scene-zoom-graphic').locator('img').getAttribute('src');
          if (!src?.includes('-pion')) {
            step(`${viewport.name} / ${block} - ${hotspot}: okno nie w wariancie pionowym (${src})`, false);
            moduleFailures.push(`${viewport.name} / ${hotspot} bez -pion`);
          }
        }
        if (hotspot === 'telefon') {
          await page.getByTestId('scene-zoom').getByRole('button', { name: 'Transkrypcja' }).click();
          await audit(`${block} - telefon + transkrypcja`);
        }
      }
    }
    // Rozmowy: start i po wszystkich pytaniach.
    for (const block of ['rozmowa-anna', 'rozmowa-marek']) {
      await page.goto(`${WEB}/dev/player-harness?block=${block}`);
      await page.getByRole('list', { name: 'Pytania do zadania' }).waitFor();
      await audit(`${block} start`);
      await clickAllDialogueQuestions(page);
      await audit(`${block} koniec`);
    }

    // Mail: start i po zaznaczeniu fragmentu.
    await page.goto(`${WEB}/dev/player-harness?block=ten-mail`);
    await page.getByTestId('player-content-area').waitFor();
    await audit('ten-mail start');
    const fragment = page.getByTestId('player-content-area').locator('[aria-pressed]').first();
    if ((await fragment.count()) > 0) {
      await fragment.click();
      await audit('ten-mail zaznaczony fragment');
    }

    // Teczka: każdy dokument.
    await page.goto(`${WEB}/dev/player-harness?block=akta-sprawy`);
    await page.getByTestId('player-content-area').waitFor();
    for (const tab of DOSSIER_TABS) {
      await page.getByRole('tab', { name: tab }).click();
      await audit(`teczka - ${tab}`);
    }
    await context.close();
  }
  if (moduleFailures.length > 0) fail(`mobile-module: ${moduleFailures.length} stanów z problemami - ${moduleFailures.join('; ')}`);

  // JEDEN „DALEJ” (D-106) - każdy typ bloku modułu 1 na desktopie i telefonie (j1, j2 - checkSingleNext): w obszarze bloku (scena,
  // zbliżenia, pulpit, rozmowa, mail, teczka, tablica, okno przeglądarki, rozwiązanie sprawy, zamknięcie) nie ma przycisku nawigacji
  // dalej, w pasku jest dokładnie jeden. Dodatkowo: (j3) rozstrzygnięte zadanie w oknie przeglądarki - „Dalej” w pasku aktywny;
  // (j4) rozwiązanie sprawy - przycisk w pasku to „Zakończ szkolenie/moduł”, aktywny; (j5) zamknięcie - „Wróć do biblioteki” w pasku.
  // Stany wyniku tablicy i raportu zamknięcia sprawdzają też sekcje board/closing/mobile-summary (checkSingleNext w ich kontrolach).
  for (const viewport of runs('single-next') ? [{ name: '1366x768', width: 1366, height: 768 }, { name: '390x844', width: 390, height: 844, isMobile: true }] : []) {
    console.log(`\n--- viewport (JEDEN „DALEJ”): ${viewport.name} ---`);
    const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height }, hasTouch: !!viewport.isMobile, isMobile: !!viewport.isMobile, reducedMotion: 'reduce' });
    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message.split('\n')[0]));
    await page.route('**/api/courses/*/blocks/*/attempt', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ correct: true, attempt: 1, attemptsLeft: 2, done: true, points: 1 }) }),
    );
    const barNext = () => page.getByTestId('player-bottombar').locator('.pbar-next');
    const states = [
      ['odprawa', null],
      ['korytarz', null],
      ['korytarz', 'tablica'],
      ['biuro-anny', null],
      ['biuro-anny', 'karteczka'],
      ['biuro-anny', 'monitor'],
      ['biuro-anny', 'outlook'],
      ['biuro-anny', 'gra'],
      ['rozmowa-anna', null],
      ['ten-mail', null],
      ['akta-sprawy', null],
      ['rozmowa-marek', null],
      ['rekonstrukcja', null],
      ['ostatnie-pytanie', null],
    ];
    for (const [block, hotspot] of states) {
      const label = `${viewport.name} / ${block}${hotspot ? ` - ${hotspot}` : ''}`;
      await page.goto(`${WEB}/dev/player-harness?block=${block}${hotspot ? `&hotspot=${hotspot}` : ''}`);
      await page.getByTestId('player-content-area').waitFor();
      if (hotspot) await page.getByTestId('scene-zoom').waitFor();
      if (hotspot === 'gra') await page.getByTestId('easter-popup').first().waitFor();
      await page.waitForTimeout(300);
      await checkSingleNext(page, label);
      step(`${label}: (j1, j2) OK - jeden „Dalej”, w pasku`, true);
    }
    // Rozmowa po wszystkich pytaniach: blok gotowy - „Dalej” w pasku aktywny, w wątku brak przycisku dalej.
    await page.goto(`${WEB}/dev/player-harness?block=rozmowa-anna`);
    await page.getByRole('list', { name: 'Pytania do zadania' }).waitFor();
    await clickAllDialogueQuestions(page);
    await checkSingleNext(page, `${viewport.name} / rozmowa-anna koniec`);
    if (await barNext().isDisabled()) fail(`${viewport.name} / rozmowa-anna koniec: (j3) „Dalej” w pasku nieaktywny po wszystkich pytaniach.`);
    step(`${viewport.name} / rozmowa-anna koniec: (j1-j3) OK - „Dalej” w pasku aktywny`, true);
    // Zadanie w oknie przeglądarki rozstrzygnięte (odpowiedź /attempt podstawiona): wynik w oknie, „Dalej” tylko w pasku, aktywny.
    await page.goto(`${WEB}/dev/player-harness?block=ostatnie-pytanie`);
    const win = page.getByTestId('browser-window');
    await win.waitFor();
    await win.getByRole('textbox').fill('bankwektor-weryfikacja.pl');
    await page.getByTestId('player-bottombar').getByRole('button', { name: 'Sprawdź', exact: true }).click();
    await page.getByTestId('text-input-result').waitFor();
    await checkSingleNext(page, `${viewport.name} / ostatnie-pytanie rozstrzygnięte`);
    if (await barNext().isDisabled()) fail(`${viewport.name} / ostatnie-pytanie rozstrzygnięte: (j3) „Dalej” w pasku nieaktywny.`);
    step(`${viewport.name} / ostatnie-pytanie rozstrzygnięte: (j1-j3) OK`, true);
    // Rozwiązanie sprawy: „Zakończ …” to etykieta przycisku w pasku.
    await page.goto(`${WEB}/dev/player-harness?block=rozwiazanie-sprawy`);
    await page.getByTestId('player-content-area').waitFor();
    // SUMMARY zgłasza gotowość w efekcie po zamontowaniu - chwila na aktywację przycisku w pasku.
    await barNext().and(page.locator(':enabled')).waitFor({ timeout: 5000 }).catch(() => {});
    const summaryNext = await checkSingleNext(page, `${viewport.name} / rozwiazanie-sprawy`);
    if (!/^Zakończ (moduł|szkolenie)$/.test(summaryNext ?? '') || (await barNext().isDisabled())) fail(`${viewport.name} / rozwiazanie-sprawy: (j4) przycisk w pasku „${summaryNext}” (oczekiwany aktywny „Zakończ moduł/szkolenie”).`);
    step(`${viewport.name} / rozwiazanie-sprawy: (j1, j2, j4) OK - „${summaryNext}” w pasku`, true);
    // Zamknięcie sprawy (stan końcowy): „Wróć do biblioteki” wyłącznie w pasku.
    await page.goto(`${WEB}/dev/player-harness?block=rozwiazanie-sprawy&completed=1`);
    await page.getByTestId('case-closed').waitFor();
    const closedNext = await checkSingleNext(page, `${viewport.name} / zamknięcie sprawy`);
    if (closedNext !== 'Wróć do biblioteki') fail(`${viewport.name} / zamknięcie sprawy: (j5) przycisk w pasku „${closedNext}”.`);
    step(`${viewport.name} / zamknięcie sprawy: (j1, j2, j5) OK - „Wróć do biblioteki” w pasku`, true);
    if (pageErrors.length > 0) fail(`${viewport.name} / jeden „Dalej”: błąd strony: ${pageErrors.join(' | ')}`);
    await context.close();
  }

  // EASTER EGG (D-100): (e1) wszystkie okienka w całości w ekranie i w nakładce zbliżenia; (e2) krzyżyk górnego okienka >= 44x44, w ekranie,
  // nieprzykryty (elementFromPoint), z fokusem; (e3) tekst okienek >= 15 px; (e4) Esc zamyka górne okienko, klik w tło niczego nie
  // zamyka; (e5, mysz) przycisk „dodge” ucieka dokładnie 2 razy, klik w przycisk - okienko drga i zostaje; (e6) po ostatnim krzyżyku:
  // outro z wyróżnieniem, „Wróć do pulpitu” >= 44 px, w ekranie; ikona gry na pulpicie obejrzana, wyróżnienie w notatniku; (e7) strona
  // się nie przewija, błędy strony; (e8) reduced-motion (390x844): okienka od razu (telefon: jedno), bez animacji wejścia i mrugnięcia.
  // Telefon (D-117, EASTER_SINGLE_VIEWPORTS): okienka po jednym - (e1-e3) dla KAŻDEGO z trzech, licznik „n/3” (e9), tło nie zamyka,
  // pierwsze zamyka Esc, drugie - klik w przycisk go nie zamyka, potem krzyżyk; trzecie krzyżykiem; dalej outro jak na desktopie.
  for (const viewport of runs('easter') ? EASTER_VIEWPORTS : []) {
    console.log(`\n--- viewport (EASTER EGG): ${viewport.name} ---`);
    for (const reduced of viewport.name === '390x844' ? [false, true] : [false]) {
      const context = await browser.newContext({
        viewport: { width: viewport.width, height: viewport.height },
        hasTouch: !viewport.mouse,
        isMobile: viewport.isMobile ?? false,
        reducedMotion: reduced ? 'reduce' : 'no-preference',
      });
      const page = await context.newPage();
      const pageErrors = [];
      page.on('pageerror', (error) => pageErrors.push(error.message.split('\n')[0]));
      const label = `${viewport.name} / easter egg${reduced ? ' (reduced-motion)' : ''}`;
      await page.goto(`${WEB}/dev/player-harness?block=biuro-anny&hotspot=gra`);
      const popups = page.getByTestId('easter-popup');
      const single = EASTER_SINGLE_VIEWPORTS.has(viewport.name);
      const expectedAtStart = single ? 1 : 3;
      if (reduced) {
        await popups.first().waitFor({ timeout: 15000 });
        const count = await popups.count();
        const animated = await page.evaluate(() => document.querySelectorAll('.popup-in, .popup-blink').length);
        if (count !== expectedAtStart || animated > 0) fail(`${label}: (e8) reduced-motion - okienek ${count} (oczekiwane ${expectedAtStart} od razu), animacji ${animated}.`);
      } else if (single) {
        await popups.first().waitFor({ timeout: 15000 });
        await page.waitForTimeout(500); // wejście okienka (260 ms)
      } else {
        await page.waitForFunction(() => document.querySelectorAll('[data-testid="easter-popup"]').length === 3, undefined, { timeout: 15000 });
        await page.waitForTimeout(500); // wejście ostatniego okienka (260 ms)
      }
      await shot(page, `${viewport.name}-easter-1-okienka${reduced ? '-rm' : ''}`);
      const check = async (step) => {
        const info = await page.evaluate(() => {
          const rect = (el) => {
            const r = el.getBoundingClientRect();
            return { x: r.left, y: r.top, width: r.width, height: r.height };
          };
          const cards = [...document.querySelectorAll('[data-testid="easter-popup-card"]')].map(rect);
          const closes = [...document.querySelectorAll('[data-popup-close]')];
          const top = closes[closes.length - 1];
          const topRect = top ? top.getBoundingClientRect() : null;
          const hit = topRect ? document.elementFromPoint(topRect.left + topRect.width / 2, topRect.top + topRect.height / 2) : null;
          const fonts = [...document.querySelectorAll('[data-testid="easter-popup"] :is(h2, p, button)')]
            .filter((el) => el.textContent.trim() && !el.closest('.sr-only'))
            // Rozmiar po skali dopasowania okienka (--fit, D-116): computed style jej nie uwzględnia.
            .map((el) => parseFloat(getComputedStyle(el).fontSize) * (parseFloat(el.closest('[data-testid="easter-popup"]').style.getPropertyValue('--fit')) || 1));
          const monitor = document.querySelector('[data-testid="nested-screen"]');
          const counter = document.querySelector('[data-testid="easter-popup-counter"] [aria-hidden="true"]');
          return {
            cards,
            counter: counter ? counter.textContent.trim() : null,
            single: document.querySelector('[data-testid="easter-popups"]')?.hasAttribute('data-single') ?? false,
            // D-116: okienka wyłącznie na ekranie monitora (prostokąt slot-ekran z grafiki pulpitu).
            monitor: monitor ? rect(monitor) : null,
            zoom: rect(document.querySelector('[data-testid="scene-zoom"]')),
            // Pole trafienia krzyżyka: niewidoczny [data-hit] (min. 44 px także po zmniejszeniu okienka na ekranie, D-116).
            top: top ? rect(top.querySelector('[data-hit]') ?? top) : null,
            topHit: !!hit && top.contains(hit),
            topFocused: !!top && document.activeElement === top,
            minFont: fonts.length ? Math.min(...fonts) : null,
          };
        });
        const screen = { x: 0, y: 0, width: viewport.width, height: viewport.height };
        if (!info.monitor) fail(`${label}: (e1) ${step}: okienka nie na ekranie monitora (brak prostokąta ekranu, D-116).`);
        info.cards.forEach((card, i) => {
          if (!contains(screen, card) || !contains(info.zoom, card) || !contains(info.monitor, card)) {
            fail(`${label}: (e1) ${step}: okienko ${i + 1} poza ekranem monitora - ${JSON.stringify({ card, monitor: info.monitor })}.`);
          }
        });
        if (info.top) {
          if (info.top.width < 44 || info.top.height < 44 || !contains(screen, info.top)) fail(`${label}: (e2) ${step}: krzyżyk ${JSON.stringify(info.top)}.`);
          if (!info.topHit) fail(`${label}: (e2) ${step}: krzyżyk górnego okienka przykryty.`);
          if (!info.topFocused) fail(`${label}: (e2) ${step}: fokus nie na krzyżyku górnego okienka.`);
        }
        // (e3) Tekst >= 15 px wszędzie (telefon: okienka po jednym, bez zmniejszania - D-117).
        if (info.minFont !== null && info.minFont < 15) fail(`${label}: (e3) ${step}: tekst okienek ${info.minFont}px (< 15).`);
        // (e9) Telefon: tryb po jednym, dokładnie jedno okienko z licznikiem „n/3”.
        if (single && (!info.single || info.cards.length !== 1 || info.counter !== expectedCounter)) {
          fail(`${label}: (e9) ${step}: po jednym - ${JSON.stringify({ single: info.single, okienek: info.cards.length, licznik: info.counter, oczekiwany: expectedCounter })}.`);
        }
        if (!single && info.single) fail(`${label}: (e9) ${step}: desktop w trybie po jednym.`);
      };
      let expectedCounter = null;
      const zoomBox = await boxOf(page, '[data-testid="scene-zoom"]');
      const action = page.locator('[data-testid="easter-popup-action"]').first();
      // Koniec drgnięcia po kliku w przycisk: w trakcie animacji test trafienia Playwrighta chybia i ponawia przewinięcie z
      // wymuszonym wyrównaniem, które przesuwa kontenery odtwarzacza z overflow: hidden (artefakt testu, nie zachowanie strony).
      // `playState`, nie długość listy: wejście (popup-in, fill: both) zostaje na liście także po zakończeniu.
      const shakeDone = () =>
        page.waitForFunction(() => [...document.querySelectorAll('[data-testid="easter-popup-card"]')].every((card) => card.getAnimations().every((animation) => animation.playState !== 'running')));
      if (single) {
        for (let n = 1; n <= 3; n += 1) {
          expectedCounter = `${n}/3`;
          await shakeDone();
          await check(`okienko ${n}/3`);
          await shot(page, `${viewport.name}-easter-1-okienko-${n}${reduced ? '-rm' : ''}`);
          if (n === 1) {
            // (e4) Tło nie zamyka (dotyk w róg zbliżenia), Esc zamyka okienko - pojawia się następne.
            await page.touchscreen.tap(zoomBox.x + zoomBox.width - 6, zoomBox.y + zoomBox.height - 6);
            if ((await popups.count()) !== 1 || (await page.getByTestId('easter-popup-counter').textContent())?.includes('2 z 3')) fail(`${label}: (e4) dotyk w tło zamknął okienko.`);
            await page.keyboard.press('Escape');
            if (!(await page.getByTestId('easter-popup-counter').textContent())?.includes('2 z 3')) fail(`${label}: (e4) Esc nie przełączył na okienko 2/3.`);
          } else if (n === 2) {
            // Klik w przycisk okienka go nie zamyka (drgnięcie), zamyka krzyżyk.
            await action.click();
            await shakeDone();
            if ((await page.locator('[data-testid="easter-popup-counter"] [aria-hidden="true"]').textContent())?.trim() !== '2/3') fail(`${label}: (e5) klik w przycisk okienka je zamknął.`);
            await page.locator('[data-popup-close]').click();
          } else {
            // (e10) Treść przewinięta do końca (za wysokie okienko, np. z odliczaniem na 844x390): krzyżyk dalej w ekranie monitora i
            // nieprzykryty - nagłówek nie przewija się razem z treścią.
            const afterScroll = await page.evaluate(() => {
              const body = document.querySelector('[data-testid="easter-popup-body"]');
              body.scrollTop = body.scrollHeight;
              const close = document.querySelector('[data-popup-close]').getBoundingClientRect();
              const monitor = document.querySelector('[data-testid="nested-screen"]').getBoundingClientRect();
              const hit = document.elementFromPoint(close.left + close.width / 2, close.top + close.height / 2);
              // Po przewinięciu do końca także przycisk okienka widoczny w ekranie monitora i w przewijanej treści.
              const action = document.querySelector('[data-testid="easter-popup-action"]').getBoundingClientRect();
              const bodyRect = body.getBoundingClientRect();
              const within = (r, box) => r.top >= box.top - 0.5 && r.bottom <= box.bottom + 0.5 && r.left >= box.left - 0.5 && r.right <= box.right + 0.5;
              return {
                scrolls: body.scrollHeight > body.clientHeight,
                inside: within(close, monitor),
                hit: !!hit && document.querySelector('[data-popup-close]').contains(hit),
                action: within(action, monitor) && within(action, bodyRect),
              };
            });
            if (!afterScroll.inside || !afterScroll.hit || !afterScroll.action) fail(`${label}: (e10) krzyżyk po przewinięciu treści ${JSON.stringify(afterScroll)}.`);
            console.log(`INFO ${label}: (e10) okienko 3/3 ${afterScroll.scrolls ? 'przewija treść' : 'mieści się bez przewijania'}, krzyżyk i przycisk w ekranie`);
            await page.locator('[data-popup-close]').click();
          }
        }
      }
      if (!single) {
        await check('3 okienka');
        // (e4) Tło nie zamyka; Esc zamyka górne okienko.
        await page.mouse.click(zoomBox.x + zoomBox.width - 6, zoomBox.y + zoomBox.height - 6);
        if ((await popups.count()) !== 3) fail(`${label}: (e4) klik w tło zamknął okienko.`);
        await page.keyboard.press('Escape');
        if ((await popups.count()) !== 2) fail(`${label}: (e4) Esc nie zamknął górnego okienka (${await popups.count()}).`);
        await check('2 okienka');
        await page.locator('[data-popup-index="1"] [data-popup-close]').click();
        await check('1 okienko');
        if (viewport.mouse && !reduced) {
          // (e5) Uciekanie: dwa najechania przesuwają przycisk, trzecie już nie.
          const positions = [];
          for (let i = 0; i < 3; i += 1) {
            const before = await action.boundingBox();
            await page.mouse.move(5, 5);
            await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2, { steps: 3 });
            await page.waitForTimeout(250);
            const after = await action.boundingBox();
            positions.push(Math.hypot(after.x - before.x, after.y - before.y) > 5);
          }
          if (positions.join() !== 'true,true,false') fail(`${label}: (e5) uciekanie ${positions.join()} (oczekiwane: ucieka 2 razy).`);
          step(`${label}: (e5) przycisk ucieka 2 razy, potem zostaje`, true);
        }
        await action.click();
        if ((await popups.count()) !== 1) fail(`${label}: (e5) klik w przycisk okienka je zamknął.`);
        await shakeDone();
        await shot(page, `${viewport.name}-easter-2-ostatnie${reduced ? '-rm' : ''}`);
        await page.locator('[data-popup-index="0"] [data-popup-close]').click();
      }
      const outro = page.getByTestId('easter-outro');
      await outro.waitFor();
      await shot(page, `${viewport.name}-easter-3-outro${reduced ? '-rm' : ''}`);
      const back = outro.getByRole('button', { name: 'Wróć do pulpitu' });
      const outroBox = await outro.boundingBox();
      const backBox = await back.boundingBox();
      if (!contains({ x: 0, y: 0, width: viewport.width, height: viewport.height }, outroBox) || backBox.height < 44) fail(`${label}: (e6) outro ${JSON.stringify({ outroBox, backBox })}.`);
      // Outro bez zapowiedzi osiągnięcia (D-199) - odznakę pokazuje okienko z odpowiedzi /explore (podgląd jej nie zapisuje).
      if (/osiągnięcie/i.test((await outro.textContent()) ?? '')) fail(`${label}: (e6) outro zapowiada osiągnięcie - to robi okienko odznaki (D-199).`);
      await back.click();
      await page.getByTestId('easter-outro').waitFor({ state: 'detached' });
      const icon = await page.getByRole('button', { name: /^GTA6_PL\.exe/ }).getAttribute('aria-label');
      if (!icon?.includes('(obejrzane)')) fail(`${label}: (e6) ikona gry nie jest obejrzana („${icon}”).`);
      await page.keyboard.press('Escape'); // pulpit -> scena
      // Wyróżnienie w notatniku - notatnik usunięty z odtwarzacza (D-162); osiągnięcie - okienko odznaki z /explore (D-199).
      await checkNoPageScroll(page, label);
      if (pageErrors.length > 0) fail(`${label}: (e7) błąd strony: ${pageErrors.join(' | ')}`);
      step(`${label}: ${single ? '(e1-e4, e6-e10, po jednym 1/3-3/3)' : '(e1-e4, e6-e8)'} OK`, true);
      await context.close();
    }
  }

  // POWRÓT FOKUSU PO ZBLIŻENIU (D-101, code review): punkty pod zbliżeniem są schowane przez CSS (data-zoom-open) - w prawdziwej
  // przeglądarce (jsdom nie ładuje globals.css) fokus po „Odłóż” ma wrócić na przedmiot, na obu poziomach: (o1) scena główna - kalendarz,
  // (o2) pulpit - Poczta; z animacją i przy reduced-motion (zamknięcie synchroniczne).
  for (const viewport of runs('zoom-focus') ? [EASTER_VIEWPORTS[1], EASTER_VIEWPORTS[3]] : []) {
    console.log(`\n--- viewport (FOKUS PO ZBLIŻENIU): ${viewport.name} ---`);
    for (const reduced of [false, true]) {
      const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height }, hasTouch: !viewport.mouse, isMobile: viewport.isMobile ?? false, reducedMotion: reduced ? 'reduce' : 'no-preference' });
      const page = await context.newPage();
      const label = `${viewport.name} / fokus po zbliżeniu${reduced ? ' (reduced-motion)' : ''}`;
      const zoom = page.getByTestId('scene-zoom');
      const phase = (value) => page.waitForFunction((v) => document.querySelector('[data-testid="scene-zoom"]')?.getAttribute('data-phase') === v, value, { timeout: 10000 });
      const focused = () => page.evaluate(() => ({ testid: document.activeElement?.getAttribute('data-testid'), label: document.activeElement?.getAttribute('aria-label') }));
      await page.goto(`${WEB}/dev/player-harness?block=biuro-anny`);
      await page.getByTestId('hotspot-overlay-kalendarz').click();
      await phase('open');
      await zoom.getByRole('button', { name: 'Zamknij' }).click();
      await zoom.waitFor({ state: 'detached' });
      const outer = await focused();
      if (outer.testid !== 'hotspot-overlay-kalendarz') fail(`${label}: (o1) po Odłóż fokus na ${JSON.stringify(outer)}, oczekiwany przedmiot „kalendarz”.`);
      await page.getByTestId('hotspot-overlay-monitor').click();
      await phase('open');
      await zoom.getByRole('button', { name: /^Poczta/ }).click();
      await phase('inner-open');
      await zoom.getByRole('button', { name: 'Zamknij' }).click();
      await phase('open');
      await page.waitForTimeout(100);
      const inner = await focused();
      if (!inner.label?.startsWith('Poczta')) fail(`${label}: (o2) po Odłóż w pulpicie fokus na ${JSON.stringify(inner)}, oczekiwana ikona „Poczta”.`);
      step(`${label}: (o1-o2) fokus wraca na przedmiot na obu poziomach`, true);
      await context.close();
    }
  }

  // OKNO PRZEGLĄDARKI (feat/browser-evidence) - `?block=ostatnie-pytanie` (TEXT_INPUT_GUIDED, frame: browser), odpowiedzi /attempt
  // podstawione przez page.route (harness nie ma backendu): (p1) strona i obszar bloku bez poziomego przewijania, okno w szerokości
  // obszaru; (p2) pole adresu i „Sprawdź” w pasku adresu okna, cel dotyku >= 40 px; (p3) zła próba - komunikat w obrębie okna;
  // (p4) poprawna - ostrzeżenie „Ta strona podszywa się pod bank” w obrębie okna, żadnych pól (input/textarea/select) na stronie bloku;
  // (p5) błędy strony.
  for (const viewport of runs('browser') ? BRIEFING_VIEWPORTS : []) {
    console.log(`\n--- viewport (OKNO PRZEGLĄDARKI): ${viewport.name} ---`);
    const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height }, hasTouch: true, isMobile: viewport.isMobile ?? false });
    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message.split('\n')[0]));
    let nextCorrect = false;
    await page.route('**/api/courses/*/blocks/*/attempt', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(
          nextCorrect
            ? { correct: true, attempt: 2, attemptsLeft: 1, done: true, points: 0.75 }
            : { correct: false, attempt: 1, attemptsLeft: 2, done: false, hint: { text: 'Spójrz na to, co jest po @ w adresie nadawcy.' } },
        ),
      }),
    );
    const label = `${viewport.name} / okno przeglądarki`;
    await page.goto(`${WEB}/dev/player-harness?block=ostatnie-pytanie`);
    const win = page.getByTestId('browser-window');
    await win.waitFor();
    const noOverflow = async (step) => {
      const over = await page.evaluate(() => {
        const area = document.querySelector('[data-testid="player-content-area"]');
        return { page: document.documentElement.scrollWidth - document.documentElement.clientWidth, area: area ? area.scrollWidth - area.clientWidth : 0 };
      });
      if (over.page > 1 || over.area > 1) fail(`${label}: (p1) poziome przewijanie ${step} - ${JSON.stringify(over)}.`);
    };
    await noOverflow('na starcie');
    const areaBox = await boxOf(page, '[data-testid="player-content-area"]');
    const winBox = await win.boundingBox();
    if (!winBox || winBox.x < areaBox.x - 1 || winBox.x + winBox.width > areaBox.x + areaBox.width + 1) fail(`${label}: (p1) okno poza obszarem bloku - ${JSON.stringify({ winBox, areaBox })}.`);
    const input = win.getByRole('textbox');
    const go = page.getByTestId('player-bottombar').getByRole('button', { name: 'Sprawdź', exact: true });
    // „Sprawdź” jest w dolnym pasku (D-187) - w oknie zostaje samo pole adresu.
    for (const [name, loc] of [['pole adresu', input]]) {
      const box = await loc.boundingBox();
      if (!box || box.height < 40 || !contains(winBox, box)) fail(`${label}: (p2) ${name} poza oknem albo < 40 px - ${JSON.stringify(box)}.`);
    }
    await shot(page, `${viewport.name}-przegladarka-1-start`);
    await input.fill('bank.pl');
    await go.click();
    const error = page.getByTestId('browser-error');
    await error.waitFor();
    if (!contains(await win.boundingBox(), await error.boundingBox())) fail(`${label}: (p3) komunikat złej próby poza oknem.`);
    await noOverflow('po złej próbie');
    await shot(page, `${viewport.name}-przegladarka-2-zla-proba`);
    nextCorrect = true;
    await input.fill('bankwektor-weryfikacja.pl');
    await go.click();
    const warning = page.getByTestId('browser-deceptive-warning');
    await warning.waitFor();
    const warnBox = await warning.boundingBox();
    if (!contains(await win.boundingBox(), warnBox)) fail(`${label}: (p4) ostrzeżenie poza oknem - ${JSON.stringify(warnBox)}.`);
    if (!(await warning.textContent())?.includes('Ta strona podszywa się pod bank')) fail(`${label}: (p4) brak nagłówka ostrzeżenia.`);
    const fields = await page.getByTestId('player-content-area').locator('input, textarea, select').count();
    if (fields > 0) fail(`${label}: (p4) po odpowiedzi w bloku są pola formularza (${fields}) - nie może być żadnych.`);
    await noOverflow('po poprawnej odpowiedzi');
    await shot(page, `${viewport.name}-przegladarka-3-ostrzezenie`);
    if (pageErrors.length > 0) fail(`${label}: (p5) błąd strony: ${pageErrors.join(' | ')}`);
    step(`${label}: (p1-p5) OK`, true);
    await context.close();
  }

  // DOLNY PASEK (fix/mobile-player-bar): (n1) strona bez poziomego przewijania; (n2) elementy paska (przyciski, linki, linijka napisów)
  // widoczne, w granicach paska i ekranu, BEZ nakładania się parami; (n3) scena < 640 px: Odtwórz/CC/głośnik/Wstecz = 44x44,
  // „Dalej” 44 px wysokości i >= 120 px szerokości, jedyny widoczny tekst w rzędzie przycisków, bez ucięcia; rząd przycisków 60 px;
  // napisy (jeśli są) jedną linijką NAD przyciskami; przy narracji CC i głośnik (D-162); (n6) okienko głośności; (n4) rozmowa na
  // scenie < 640 px: chipy w jednym rzędzie (wspólna górna krawędź, poziome przewijanie), „Wymagane pytania: x/y” jedną linijką nad nimi;
  // (n5) błędy strony.
  for (const viewport of runs('bar') ? BAR_VIEWPORTS : []) {
    console.log(`\n--- viewport (DOLNY PASEK): ${viewport.name} ---`);
    const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height }, hasTouch: true, isMobile: viewport.isMobile ?? false, reducedMotion: 'reduce' });
    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message.split('\n')[0]));
    // Nagranie narracji w harnessie (?narration=1) nie istnieje lokalnie - podstawiamy krótki dźwięk z apps/web/public/sfx, żeby
    // pojawiły się przycisk odtwarzania i linijka napisów. Działa, gdy harness bierze zasoby z /dev/module-assets (bez
    // CONTENT_BASE_URL - tak uruchamia go ten skrypt), a skrypt startuje z katalogu repo (jak next dev wyżej).
    // Zasoby harnessu pod `/dev/module-assets/<slug>/…` (B-128).
    await page.route('**/dev/module-assets/*/audio/**', (route) => route.fulfill({ status: 200, contentType: 'audio/mpeg', path: join(process.cwd(), 'apps', 'web', 'public', 'sfx', 'msg-receive.mp3') }));
    const variants = [...BAR_BLOCKS.map((blockId) => ({ blockId, narration: false })), { blockId: 'ostatnie-pytanie', narration: true }, { blockId: 'rozmowa-anna', narration: true }];
    for (const { blockId, narration } of variants) {
      const label = `${viewport.name} / dolny pasek: ${blockId}${narration ? ' (lektor, napisy)' : ''}`;
      await page.goto(`${WEB}/dev/player-harness?block=${blockId}${narration ? '&narration=1' : ''}`);
      const bar = page.getByTestId('player-bottombar');
      await bar.waitFor();
      await page.waitForTimeout(300);
      if (narration) {
        // Odtwórz, poczekaj na linijkę napisów i zatrzymaj - napisy zostają (aktywna linijka z bieżącego czasu nagrania).
        await page.getByRole('button', { name: 'Odtwórz nagranie' }).click();
        await page.waitForFunction(() => (document.querySelector('[data-testid="narration-caption"]')?.textContent ?? '').trim().length > 0, null, { timeout: 5000 });
        const pause = page.getByRole('button', { name: 'Wstrzymaj nagranie' });
        if (await pause.count()) await pause.click();
        await page.waitForTimeout(200);
      }
      const m = await page.evaluate(() => {
        const box = (el) => {
          const r = el.getBoundingClientRect();
          return { x: r.x, y: r.y, w: r.width, h: r.height };
        };
        const barEl = document.querySelector('[data-testid="player-bottombar"]');
        const visible = (el) => {
          const r = el.getBoundingClientRect();
          const s = getComputedStyle(el);
          return r.width > 1 && r.height > 1 && s.visibility !== 'hidden' && s.display !== 'none';
        };
        const controls = [...barEl.querySelectorAll('button, a')].filter((el) => visible(el) && !el.closest('[data-testid="transcript-panel"], [role="region"]'));
        const caption = barEl.querySelector('[data-testid="narration-caption"]');
        const next = [...barEl.querySelectorAll('.pbar-next')].find(visible);
        const labels = [...barEl.querySelectorAll('.pbar-label')].filter((el) => el.getBoundingClientRect().width > 1).map((el) => el.textContent);
        return {
          overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          bar: box(barEl),
          controls: controls.map((el) => ({ name: el.getAttribute('aria-label') || el.textContent.trim(), cls: el.className, ...box(el) })),
          caption: caption && visible(caption) ? box(caption) : null,
          // Tekst narracji bez nagrania (D-162) - celowo do 2 linijek (przewijany w środku), nie jedna linijka napisów.
          fallbackText: !!caption?.querySelector('[data-testid="narration-text"]'),
          next: next ? { ...box(next), clipped: next.scrollWidth > next.clientWidth + 1, text: next.textContent.trim() } : null,
          labels,
          compact: barEl.closest('.player-bottombar-host').getBoundingClientRect().width < 640,
          // D-271: cała ramka ciemna - dokument, obszar bloku i pasek w ciemnym schemacie kolorów (natywne pola i przewijanie ciemne);
          // jasne wyspy w blokach (D-270) mają własny jasny schemat.
          schemes: {
            html: getComputedStyle(document.documentElement).colorScheme,
            content: getComputedStyle(document.querySelector('[data-testid="player-content-area"]')).colorScheme,
            bar: getComputedStyle(barEl).colorScheme,
          },
          // Każda jasna wyspa obecna w bloku (ekran monitora, telefonu, okno przeglądarki...) ma jasny schemat - wyspa, która przestała
          // działać, inaczej przeszłaby niezauważona (review D-271).
          islands: [...document.querySelectorAll('[data-testid="player-content-area"] [data-theme="light"]')]
            .filter((el) => el.getBoundingClientRect().width > 1)
            .map((el) => ({ id: el.getAttribute('data-testid') || el.tagName.toLowerCase(), scheme: getComputedStyle(el).colorScheme })),
        };
      });
      if (m.overflowX > 1) fail(`${label}: (n1) strona przewija się w poziomie o ${m.overflowX}px.`);
      if (!/dark/.test(m.schemes.html) || !/dark/.test(m.schemes.content) || !/dark/.test(m.schemes.bar)) {
        fail(`${label}: (n0) schemat kolorów: dokument, obszar bloku i pasek mają być ciemne (D-271) - ${JSON.stringify(m.schemes)}.`);
      }
      const darkIslands = m.islands.filter((island) => !/light/.test(island.scheme));
      if (darkIslands.length) fail(`${label}: (n0) jasna wyspa nie jest jasna (D-271) - ${JSON.stringify(darkIslands)}.`);
      const items = [...m.controls, ...(m.caption ? [{ name: 'napisy', ...m.caption }] : [])];
      for (const item of items) {
        if (item.x < -0.5 || item.x + item.w > viewport.width + 0.5) fail(`${label}: (n2) „${item.name}” poza ekranem - ${JSON.stringify(item)}.`);
        if (!contains({ x: m.bar.x, y: m.bar.y, width: m.bar.w, height: m.bar.h }, { x: item.x, y: item.y, width: item.w, height: item.h })) fail(`${label}: (n2) „${item.name}” wystaje poza pasek - ${JSON.stringify({ item, bar: m.bar })}.`);
      }
      for (let i = 0; i < items.length; i += 1) {
        for (let j = i + 1; j < items.length; j += 1) {
          const a = items[i];
          const b = items[j];
          const overlap = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.5 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0.5;
          if (overlap) fail(`${label}: (n2) nakładają się „${a.name}” i „${b.name}” - ${JSON.stringify({ a, b })}.`);
        }
      }
      // Każdy blok ma „Dalej” w pasku (D-106 - także scena z „drzwiami”); `m.next` może brakować tylko przy błędzie układu (n2).
      if (m.next?.clipped) fail(`${label}: (n3) tekst „${m.next.text}” ucięty.`);
      if (m.compact) {
        for (const c of m.controls.filter((c) => !/pbar-next|pbar-text/.test(c.cls))) {
          if (Math.abs(c.w - 44) > 1 || Math.abs(c.h - 44) > 1) fail(`${label}: (n3) przycisk-ikona „${c.name}” nie 44x44 - ${JSON.stringify(c)}.`);
        }
        if (m.next && (Math.abs(m.next.h - 44) > 1 || m.next.w < 119.5)) fail(`${label}: (n3) „Dalej” ${m.next.w}x${m.next.h} (min. 120x44).`);
        if (m.labels.length > 0) fail(`${label}: (n3) widoczne etykiety tekstowe w wąskim pasku: ${m.labels.join(', ')}.`);
        const rowTop = Math.min(...m.controls.map((c) => c.y));
        // Bez napisów pasek to sam rząd przycisków: 60 px razem z górną krawędzią (margines bezpieczeństwa w emulatorze = 0).
        if (!m.caption && Math.abs(m.bar.h - 60) > 0.5) fail(`${label}: (n3) pasek ${m.bar.h.toFixed(1)} px zamiast 60.`);
        if (Math.abs(m.bar.y + m.bar.h - rowTop - 52) > 0.5) fail(`${label}: (n3) rząd przycisków nie 44 + 8 px od dołu paska.`);
        // Jedna linijka napisów 15 px (D-103: line-height 20 + odstępy 6) - dwie linijki miałyby >= 46 px.
        if (m.caption && (m.caption.y + m.caption.h > rowTop + 0.5 || m.caption.h > (m.fallbackText ? 48 : 28))) {
          fail(`${label}: (n3) napisy nie ${m.fallbackText ? 'w 2 linijkach' : 'jedną linijką'} nad przyciskami - ${JSON.stringify(m.caption)}.`);
        }
      }
      // D-162: przy narracji - CC i głośnik zamiast „Transkrypcja”/„Lektor”; żadnego z dawnych przycisków.
      if (narration && (!m.caption || !m.controls.some((c) => /nagranie/.test(c.name)))) fail(`${label}: (n3) brak przycisku odtwarzania albo linijki napisów.`);
      if (narration && (!m.controls.some((c) => c.name === 'Napisy') || !m.controls.some((c) => /^(Głośność lektora|Lektor wyciszony)/.test(c.name)))) {
        fail(`${label}: (n3) brak przycisku CC („Napisy”) albo głośnika - ${m.controls.map((c) => c.name).join(', ')}.`);
      }
      if (m.controls.some((c) => c.name === 'Transkrypcja' || c.name === 'Lektor')) fail(`${label}: (n3) w pasku jest dawny przycisk „Transkrypcja”/„Lektor”.`);
      if (blockId === 'rozmowa-anna' && m.compact) {
        const chips = await page.evaluate(() => {
          const ul = document.querySelector('.dialogue-chips');
          const progress = document.querySelector('.dialogue-progress');
          if (!ul || !progress) return null;
          const tops = [...ul.children].map((li) => Math.round(li.getBoundingClientRect().top));
          const u = ul.getBoundingClientRect();
          const p = progress.getBoundingClientRect();
          return { tops, ulTop: u.top, ulH: u.height, pBottom: p.bottom, pH: p.height, scrolls: ul.scrollWidth > ul.clientWidth };
        });
        if (!chips) fail(`${label}: (n4) brak chipów albo licznika pytań.`);
        if (new Set(chips.tops).size !== 1) fail(`${label}: (n4) chipy nie w jednym rzędzie - górne krawędzie ${chips.tops.join(', ')}.`);
        if (chips.ulH > 60) fail(`${label}: (n4) rząd chipów ${chips.ulH}px wysokości.`);
        if (chips.pBottom > chips.ulTop + 0.5 || chips.pH > 20) fail(`${label}: (n4) licznik pytań nie jedną linijką nad chipami - ${JSON.stringify(chips)}.`);
        step(`${label}: (n4) chipy w jednym rzędzie${chips.scrolls ? ' (przewijane w poziomie)' : ''}, licznik nad nimi`, true);
      }
      await shot(page, `${viewport.name}-pasek-${blockId}${narration ? '-lektor' : ''}`);
      if (narration) {
        // (n6) Okienko głośności (D-162): po kliknięciu głośnika w całości w ramce i w ekranie, nad paskiem, nieprzykryte (elementFromPoint);
        // suwak i „Wycisz lektora” ≥ 44 px; Escape zamyka.
        await page.getByRole('button', { name: /^(Głośność lektora|Lektor wyciszony)/ }).click();
        const panel = page.getByTestId('volume-panel');
        await panel.waitFor({ timeout: 5000 });
        const vol = await page.evaluate(() => {
          const p = document.querySelector('[data-testid="volume-panel"]').getBoundingClientRect();
          const frame = document.querySelector('main.player-frame').getBoundingClientRect();
          const bar = document.querySelector('[data-testid="player-bottombar"]').getBoundingClientRect();
          const top = document.elementFromPoint(p.x + p.width / 2, p.y + 12);
          const sizes = [...document.querySelectorAll('[data-testid="volume-panel"] input, [data-testid="volume-panel"] button')].map((el) => el.getBoundingClientRect().height);
          return { p: { x: p.x, y: p.y, right: p.right, bottom: p.bottom }, frame: { x: frame.x, y: frame.y, right: frame.right, bottom: frame.bottom }, barTop: bar.top, onTop: !!top?.closest('[data-testid="volume-panel"]'), sizes, vw: innerWidth, vh: innerHeight };
        });
        if (vol.p.x < vol.frame.x - 1 || vol.p.right > vol.frame.right + 1 || vol.p.y < vol.frame.y - 1 || vol.p.right > vol.vw + 1 || vol.p.y < 0) fail(`${label}: (n6) okienko głośności poza ramką/ekranem - ${JSON.stringify(vol)}.`);
        if (vol.p.bottom > vol.barTop + 1) fail(`${label}: (n6) okienko głośności nie nad paskiem - ${JSON.stringify(vol)}.`);
        if (!vol.onTop) fail(`${label}: (n6) okienko głośności przykryte innym elementem.`);
        if (vol.sizes.some((h) => h < 43.5)) fail(`${label}: (n6) kontrolka okienka głośności niższa niż 44 px - ${vol.sizes.join(', ')}.`);
        await shot(page, `${viewport.name}-pasek-${blockId}-glosnosc`);
        await page.keyboard.press('Escape');
        await panel.waitFor({ state: 'detached', timeout: 3000 });
        step(`${label}: (n6) okienko głośności w ramce, nad paskiem, kontrolki ≥ 44 px, Escape zamyka`, true);
      }
      if (pageErrors.length > 0) fail(`${label}: (n5) błąd strony: ${pageErrors.join(' | ')}`);
      step(`${label}: (n1-n3, n5) OK - ${m.compact ? 'wąski' : 'szeroki'}, elementy: ${m.controls.map((c) => c.name).join(', ')}${m.caption ? ' + napisy' : ''}`, true);
    }
    await context.close();
  }

  console.log(`\nWSZYSTKIE SPRAWDZENIA OK (${results.length})`);
} catch (error) {
  const label = results.length > 0 ? results[results.length - 1].label : '(przed pierwszym sprawdzeniem)';
  console.error(`\nBŁĄD po: ${label}`);
  console.error(error.message);
  if (!error.isLayoutCheckFailure) {
    console.error('--- ostatnie logi next dev ---\n' + webLog.split('\n').slice(-60).join('\n'));
  }
  process.exitCode = 1;
} finally {
  await browser?.close();
  for (const child of children) killTree(child);
}
