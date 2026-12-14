'use client';

import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode, type RefObject } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, X } from '@/components/icons';
import { usePrefersReducedMotion } from '@/lib/use-prefers-reduced-motion';
import { OverlayStackProvider, useBlockingOverlayOpen, useBlockModalOpen, useCloseTopOverlay } from './overlay-stack';
import { FOCUS_RING } from '@/components/ui/Button';
import Hint from './Hint';

// Ramka odtwarzacza kursu (feat/player-stage) - zastępuje PlayerShell.tsx. Trasa /courses/[courseId] NIE ma już
// Topbara (usunięty focusMode z Topbar.tsx) - ta ramka jest CAŁYM chromem strony (dlatego to <main>, nie
// role="region" - jedyny landmark "treść główna" na tej trasie, kod review PR #44). Trzy tryby dopasowania do
// ekranu, przełączane WYŁĄCZNIE media queries w globals.css (.player-frame itd., formuła rozmiaru w ZWYKŁEJ klasie
// CSS, nie stylu inline - dzięki temu @media wygrywają zwykłą specyficznością, bez !important), nie JS/matchMedia -
// unika migotania przy starcie i przy obrocie ekranu:
//  - desktop/tablet/telefon w poziomie: karta 16:9, wyśrodkowana, szerokość min(100vw-32px, (100dvh-32px)*16/9,
//    1280px; skala 125% z D-185 wycofana - D-189), aspect-ratio robi resztę - bez JS.
//  - telefon w poziomie, niska wysokość (max-height:500px, orientation:landscape, pointer:coarse - to ostatnie, żeby
//    nie łapać wąskiego okna na desktopie): pełny ekran bez marginesów i zaokrągleń, paski ściśnięte.
//  - telefon w pionie (max-width:767px, orientation:portrait, pointer:coarse): pełny ekran (100dvh) bez 16:9, te
//    same 3 strefy. Scena SCENE_HOTSPOTS w tym
//    trybie panuje w poziomie (ScenePanContainer.tsx), karta hotspotu jest bottom sheetem (feat/player-portrait).
//
// Strona NIGDY się nie przewija: <html>/<body> owija page.tsx w overflow-hidden h-dvh, ramka ma fixed grid rows
// (auto 1fr auto) i TYLKO obszar treści (środkowy wiersz) przewija się w środku, gdy blok się nie mieści.

/** „Dalej” jako przycisk główny „fiolet” (D-267): fiolet z poświatą, pigułka; wymiary jak dotąd (44 px, globals.css .pbar-*). */
/** Komputer (D-273, makieta modul-5-przebieg): Wstecz/Dalej to kolumna - kółko 64 px, pod nim etykieta (zawija się w wąskiej kolumnie
    bocznej). Tło, obrys i poświata przechodzą z przycisku na kółko; cały przycisk (kółko + etykieta) jest celem kliknięcia. */
const SIDE_BUTTON =
  'stage:pointer-events-auto stage:min-h-0 stage:max-w-[calc(var(--stage-side)-16px)] stage:flex-col stage:justify-self-center stage:gap-2 stage:rounded-btn stage:border-0 stage:bg-transparent stage:px-0 stage:py-0 stage:text-center stage:leading-tight stage:shadow-none stage:hover:bg-transparent';
const NEXT_CLASSES = `inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-pill bg-accent-solid px-3 py-2 text-sm font-bold text-white shadow-glow hover:bg-accent-hover sm:px-5 ${SIDE_BUTTON} ${FOCUS_RING}`;
/** Kółko z ikoną - na telefonie bez pudełka (display: contents), ikona zostaje elementem przycisku jak dotąd. */
const CIRCLE = 'pbar-circle contents stage:order-first stage:flex stage:h-16 stage:w-16 stage:shrink-0 stage:items-center stage:justify-center stage:rounded-full';
/** Nieaktywny „Dalej”: kółko bez poświaty i bez zmiany koloru pod myszą (przycisk przygasza `disabled:opacity-40`). */
const NEXT_CIRCLE = 'stage:bg-accent-solid stage:shadow-glow stage:group-hover:bg-accent-hover stage:group-disabled:bg-accent-solid stage:group-disabled:shadow-none';
/** Quiz przed odpowiedzią (D-277, makieta): puste kółko z obrysem, jak „Wstecz”, z przygaszoną strzałką. */
const QUIZ_IDLE_CIRCLE = 'stage:border stage:border-border stage:bg-surface/60 stage:text-muted';

/** Domyślna etykieta „Wstecz” - w wąskim pasku tylko ona zwija się do samej ikony (D-097). */
const DEFAULT_BACK_LABEL = 'Wstecz';

// Skrót klawiatury „Dalej” (D-106): Enter i → uruchamiają „Dalej” z dolnego paska, gdy jest aktywny - ale nie, gdy klawisz ma już
// własne znaczenie tam, gdzie jest fokus: pole tekstowe (Enter wysyła formularz, → przesuwa kursor), przycisk/link (Enter go
// uruchamia), kontrolki ze strzałkami (zakładki, grupy opcji, suwak, chipy rozmowy, panorama sceny, odtwarzacz).
const TYPING =
  'input, textarea, select, [contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"], [role="textbox"], [role="combobox"]';
const ENTER_OWNERS =
  'button, a[href], summary, label, audio, video, [role="button"], [role="link"], [role="menuitem"], [role="option"], [role="tab"], [role="checkbox"], [role="radio"], [role="switch"]';
/** Karencja po aktywacji „Dalej”: szybkie Enter, Enter (np. po wyniku) nie przeskakuje od razu kolejnego bloku gotowego od wejścia. */
const SHORTCUT_GRACE_MS = 400;
const ARROW_OWNERS =
  '[role="tablist"], [role="radiogroup"], [role="slider"], [role="listbox"], [role="menu"], [role="menubar"], [role="tree"], [role="grid"], [role="toolbar"], audio, video, .dialogue-chips, .scene-pan-container';

/** Czy Enter/→ na tym elemencie może znaczyć „Dalej” (element nie ma własnej obsługi tego klawisza). */
export function forwardShortcutAllowed(target: EventTarget | null, key: string): boolean {
  if (!(target instanceof Element)) return true;
  if (target.closest(TYPING)) return false;
  if (key === 'Enter') return !target.closest(ENTER_OWNERS);
  return !target.closest(ARROW_OWNERS);
}

export default function PlayerStage(props: PlayerStageProps) {
  return (
    <OverlayStackProvider>
      <PlayerStageInner {...props} />
    </OverlayStackProvider>
  );
}

export interface PlayerStageProps {
  title: string;
  /** Plakietka rodzaju bieżącego bloku obok tytułu (D-273, `BLOCK_LABEL`) - tylko na komputerze (wariant `stage:`). */
  blockLabel?: string;
  blockNumber: number;
  totalBlocks: number;
  completedBlocks: number;
  stage: ReactNode;
  /** 'scene' (SCENE_HOTSPOTS - wypełnia całą dostępną przestrzeń), 'fill' (DIALOGUE, BRIEFING i DOSSIER - to samo CSS co 'scene',
      osobna nazwa: czat/odprawa nie są "sceną", fix/dialogue-sticky-questions, D-081) albo 'slide' (domyślny - wyśrodkowany
      panel max-w-3xl) albo 'feature' (D-205: ekran z ilustracją - jak slajd, ale szeroki i wyśrodkowany w pionie na całą wysokość
      obszaru, bez pustego dołu; przewija się, gdy się nie mieści). */
  contentLayout?: 'scene' | 'slide' | 'fill' | 'feature';
  /**
   * Treść na całą kartę sceny na komputerze (D-276, makieta `kursy layout`): bez wewnętrznego marginesu - ilustracja albo film dochodzą do
   * krawędzi karty, którą przycina jej zaokrąglenie. Tylko układ 'fill'; telefon bez zmian.
   */
  bleed?: boolean;
  /**
   * Pytanie quizu modułu (D-277, makieta `kursy layout`) - tylko komputer: w pigułce „Pytanie N z M” i nazwa modułu jako miętowy znacznik
   * (bez plakietki rodzaju bloku), segmenty postępu = pytania quizu (`done` - rozstrzygnięte, także bieżące po odpowiedzi), „Wstecz” bez
   * podpisu, nieaktywny „Dalej” to puste kółko bez podpisu i podpowiedzi (zostają dla czytnika). Telefon bez zmian.
   */
  quizStep?: { number: number; total: number; done: number };
  /** Tekst podpowiedzi (D-093, zamiast maskotki): neutralny dymek - na scenie w rogu, w układzie 'slide' nad treścią. */
  hint?: string;
  /** <NarrationBar .../> (CoursePlayer woła useNarrationBar i przekazuje mu wynik - jedno źródło stanu). */
  narrationBar: ReactNode;
  onBack: () => void;
  /** Ignorowane, gdy forwardHref jest podane (patrz niżej). */
  onForward?: () => void;
  canBack: boolean;
  /** „Dalej” w pasku - jedyne przejście dalej (D-106), zawsze widoczny; nieaktywny, dopóki blok nie jest gotowy. */
  canForward: boolean;
  forwardHint?: string;
  headingRef: RefObject<HTMLHeadingElement>;
  /** Ogłoszenie aria-live wyniku ukończenia kursu (XP), jedno zdanie (fix/course-finish-flow, D-076 poprawka po code
      review) - region PUSTY od zamontowania ramki (przez CAŁY kurs, nie tylko ekran podsumowania) i wypełniany
      dopiero przy ukończeniu, bez setTimeout: skoro sam region istnieje w DOM od dawna, wypełnienie go treścią przy
      zmianie propa to zwykła aktualizacja aria-live, nie "wstawienie już wypełnionego" - ten problem (czytnik często
      nie ogłasza regionu wstawionego do DOM już z treścią) dotyczyłby regionu montowanego od zera RAZ, w chwili
      ukończenia (pierwsza wersja tej poprawki, w samym SummaryScreen.tsx, właśnie to robiła i wymagała hacka z
      setTimeout). Puste (undefined/'') poza tym momentem. */
  resultAnnouncement?: string;
  /** Etykiety Wstecz/Dalej - domyślne "Wstecz"/"Dalej", na SUMMARY podmienione na "Rozpocznij od nowa"/"Wróć do biblioteki". */
  backLabel?: string;
  forwardLabel?: string;
  /** Gdy podane, "Dalej" renderuje się jako <Link href={forwardHref}> zamiast <button onClick={onForward}> - SUMMARY
      ("Wróć do biblioteki" to prawdziwa nawigacja, kod review PR #44: button+router.push tracił otwieranie w nowej
      karcie/semantykę linku). onForward/canForward są wtedy ignorowane. */
  forwardHref?: string;
  /** Puls „Dalej” i ogłoszenie gotowości tylko przy gotowości bloku i wyniku - nie w podglądzie „Wstecz” (tam „Dalej” też jest aktywny,
      ale to nawigacja po historii, nie nowy stan; B-126). Domyślnie true. */
  announceForward?: boolean;
  /** Skrót Enter/→ (D-106). false, gdy w miejscu „Dalej” jest akcja bloku (D-187: „Sprawdź…”) - odpowiedzi nie da się cofnąć, więc wysyła
      ją wyłącznie świadomy klik albo Enter na samym przycisku. Domyślnie true. */
  forwardShortcut?: boolean;
  /** Tryb prosty (D-132): klasa .simple-mode na ramce - cały tekst modułu min. 16 px (globals.css). */
  simpleMode?: boolean;
  /** Język treści kursu (D-133) - atrybut `lang` obszaru treści i tytułu (czytnik ekranu czyta treść właściwą wymową; paski - polski interfejs). */
  lang?: string;
  /** Kliknięcie X (fix/resume-po-wyjsciu): CoursePlayer wstrzymuje wyjście (preventDefault), dopóki trwa zapis postępu albo stanu
      sceny, i sam przechodzi do listy; bez zapisów w toku X działa jak zwykły link. Nie czeka na /attempt ani /challenge - te nie
      zmieniają bieżącego bloku, więc nie wpływają na wznowienie. */
  onExitClick?: (event: MouseEvent<HTMLAnchorElement>) => void;
  /** Wyjście czeka na zapis (D-142): aria-busy i przygaszony X. */
  exitPending?: boolean;
  /** Tło modułu za ramką (D-178, `cover.backdrop`): gotowy adres grafiki; widoczne wokół ramki na komputerze (telefon - ramka na cały ekran,
      bez tła); bez - tło strony jak dotąd. */
  backdropUrl?: string | null;
  /** Tło zastępcze z okładki startu (D-205): rozmyte i przyciemnione (okładka jest ilustracją z postaciami, nie tłem). */
  backdropSoft?: boolean;
}

function PlayerStageInner({
  title,
  blockLabel,
  blockNumber,
  totalBlocks,
  completedBlocks,
  stage,
  contentLayout = 'slide',
  bleed = false,
  quizStep,
  hint,
  narrationBar,
  onBack,
  onForward,
  canBack,
  canForward,
  forwardHint,
  headingRef,
  resultAnnouncement,
  backLabel = DEFAULT_BACK_LABEL,
  forwardLabel = 'Dalej',
  forwardHref,
  announceForward = true,
  forwardShortcut = true,
  simpleMode = false,
  lang,
  onExitClick,
  exitPending = false,
  backdropUrl = null,
  backdropSoft = false,
}: PlayerStageProps) {
  const percent = totalBlocks > 0 ? Math.round((completedBlocks / totalBlocks) * 100) : 0;
  const hintId = 'forward-hint';
  // Quiz na komputerze (D-277): nieaktywny „Dalej” jako puste kółko bez podpisu.
  const quizIdle = quizStep !== undefined && !canForward && !forwardHref;
  const segments = quizStep
    ? Array.from({ length: quizStep.total }, (_, index) =>
        index < quizStep.done ? 'done' : index === quizStep.number - 1 ? 'current' : 'todo',
      )
    : Array.from({ length: totalBlocks }, (_, index) =>
        index === blockNumber - 1 ? 'current' : index < completedBlocks ? 'done' : 'todo',
      );
  const titleId = 'player-stage-title';
  const frameRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const bottomBarRef = useRef<HTMLDivElement>(null);
  const backIsDefault = backLabel === DEFAULT_BACK_LABEL;
  const closeTop = useCloseTopOverlay();

  // Okno modalne bloku (B-136: nagranie OSINT, wybór dowodu i konsola w przesłuchaniu - aria-modal): oba paski ramki inert, żeby „Dalej”
  // nie działał z myszy pod oknem. Okno leży w obszarze bloku, więc obszaru treści nie wyłączamy.
  const blockModalOpen = useBlockModalOpen();
  const topBarRef = useRef<HTMLDivElement>(null);
  // Kontener dolnego paska (z okienkiem głośności - otwarte wcześniej nie może zostać interaktywne nad oknem).
  const bottomHostRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (topBarRef.current) topBarRef.current.inert = blockModalOpen;
    if (bottomHostRef.current) bottomHostRef.current.inert = blockModalOpen;
  }, [blockModalOpen]);

  // Jedyny nasłuch Escape w całej ramce: zamyka WYŁĄCZNIE najpóźniej otwartą, wciąż otwartą warstwę (LIFO wg
  // overlay-stack.tsx - karta hotspotu rejestruje się sama z bloku SCENE_HOTSPOTS; okienko głośności - z NarrationBar).
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') closeTop();
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [closeTop]);

  // Jeden „Dalej” (D-106): jedyne przejście dalej to przycisk w dolnym pasku. Enter i → uruchamiają go, gdy jest aktywny, żadna
  // nakładka zasłaniająca treść (zbliżenie, okienko głośności) nie jest otwarta, a klawisz nie ma
  // własnego znaczenia tam, gdzie jest fokus (forwardShortcutAllowed). Bez skrótu, gdy „Dalej” jest wyjściem z modułu (forwardHref -
  // „Wróć do biblioteki” na ekranie zamknięcia: Enter po „Zakończ sprawę” nie może pominąć ceremonii i wyrzucić do biblioteki) i przez
  // SHORTCUT_GRACE_MS po aktywacji. "Wstecz" nie ma skrótu (← w scenie/rozmowie ma własne znaczenie).
  const shortcutActive = forwardHref === undefined && canForward && forwardShortcut;
  const blockingOverlayOpen = useBlockingOverlayOpen();
  useEffect(() => {
    if (!shortcutActive || blockingOverlayOpen) return undefined;
    const armedAt = Date.now() + SHORTCUT_GRACE_MS;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Enter' && event.key !== 'ArrowRight') return;
      if (event.defaultPrevented || event.repeat || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (Date.now() < armedAt) return;
      if (!forwardShortcutAllowed(event.target, event.key)) return;
      const next = bottomBarRef.current?.querySelector<HTMLElement>('.pbar-next');
      if (!next || (next instanceof HTMLButtonElement && next.disabled)) return;
      event.preventDefault();
      next.click();
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [shortcutActive, blockingOverlayOpen]);

  // Puls „Dalej”, gdy przycisk się aktywuje (blok gotowy, wynik pokazany) - krótko, bez ruchu przy reduced-motion; bez pulsu na linku
  // wyjścia z modułu (ekran zamknięcia - tam trwa ceremonia raportu). Ta sama chwila jest ogłaszana czytnikom (region aria-live).
  const reducedMotion = usePrefersReducedMotion();
  const [pulsing, setPulsing] = useState(false);
  const [readyAnnouncement, setReadyAnnouncement] = useState('');
  const wasActive = useRef(shortcutActive);
  useEffect(() => {
    const active = shortcutActive && announceForward;
    if (active && !wasActive.current) {
      if (!reducedMotion) setPulsing(true);
      // Bez „na dole”: na komputerze „Dalej” stoi z prawej strony sceny (D-273).
      setReadyAnnouncement(`Możesz przejść dalej: przycisk „${forwardLabel}”.`);
    }
    if (!active) {
      setPulsing(false);
      setReadyAnnouncement('');
    }
    wasActive.current = active;
  }, [shortcutActive, announceForward, reducedMotion, forwardLabel]);

  // Dolny pasek jest zawsze widoczny (nie sticky jak w dawnym PlayerShell - ramka ma stałą wysokość, grid ją
  // pilnuje), ale mierzymy go i tak: okienko głośności pozycjonuje się względem niego (bottom-full), a obszar treści
  // (środkowy wiersz grid, NIE document.documentElement jak w dawnym PlayerShell - ramka jest teraz jedynym
  // przewijanym obszarem, nie cała strona) ma własny scroll-padding-bottom na wypadek elementu z fokusem tuż nad
  // paskiem. (Dawne --player-bottombar-height dla bottom sheeta karty hotspotu usunięte razem z kartą - D-086: zbliżenie
  // przedmiotu leży wewnątrz sceny, nie przy krawędzi viewportu.)
  useEffect(() => {
    const bar = bottomBarRef.current;
    const content = contentRef.current;
    if (!bar || !content) return undefined;
    const apply = () => {
      const height = Math.ceil(bar.getBoundingClientRect().height);
      content.style.setProperty('scroll-padding-bottom', `${height + 8}px`);
    };
    apply();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(apply);
    observer?.observe(bar);
    return () => {
      observer?.disconnect();
      content.style.removeProperty('scroll-padding-bottom');
    };
  }, []);

  // Przeglądarka nie przewija elementu z fokusem, gdy mieści się w oknie (tu: w obszarze treści), choć leży POD
  // dolnym paskiem (Chromium na telefonie: scroll-padding nie działa dla focus()). Robimy to sami: element z
  // fokusem spoza paska, którego dół zachodzi na pasek, przewijamy nad pasek - WEWNĄTRZ obszaru treści
  // (content.scrollBy), nie window.scrollBy jak w dawnym PlayerShell (strona już się nie przewija).
  function keepFocusAboveBar(event: React.FocusEvent<HTMLDivElement>) {
    const bar = bottomBarRef.current;
    const content = contentRef.current;
    const target = event.target as HTMLElement;
    if (!bar || !content || bar.contains(target)) return;
    const overlap = target.getBoundingClientRect().bottom - bar.getBoundingClientRect().top;
    if (overlap > 0) content.scrollBy({ top: overlap + 8 });
  }

  // Zdarzenie scroll nie bąbelkuje - handler na <main> widzi wyłącznie przewinięcie samej ramki (nie obszaru treści ani list w blokach).
  function resetFrameScroll(event: React.UIEvent<HTMLElement>) {
    const frame = event.currentTarget;
    if (frame.scrollLeft !== 0) frame.scrollLeft = 0;
    if (frame.scrollTop !== 0) frame.scrollTop = 0;
  }

  return (
    // relative isolate tylko z tłem (D-178) - bez tła ramka bez nowego kontekstu nakładania, jak dotąd.
    // Tło wokół ramki: ciemne tło strony „fiolet” z poświatą (globals.css .player-outer, D-267) - bez data-theme (motyw ma sama ramka).
    <div className={`player-outer flex h-full w-full items-center justify-center p-4${backdropUrl ? ` relative isolate${backdropSoft ? ' overflow-clip' : ''}` : ''}`}>
      {/* Tło modułu (D-178): dekoracyjne, za ramką - widać je wokół niej na komputerze. Telefon (< 768 px): ramka na cały ekran, więc
          tła nie ładujemy wcale (media w <source> bez obrazka: przeglądarka nie pobiera pliku). */}
      {backdropUrl && (
        <picture>
          <source media="(max-width: 767px)" srcSet="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" />
          {/* eslint-disable-next-line @next/next/no-img-element -- zasób z CONTENT_BASE_URL */}
          <img
            src={backdropUrl}
            alt=""
            aria-hidden="true"
            data-testid="player-backdrop"
            referrerPolicy="no-referrer"
            data-soft={backdropSoft || undefined}
            className={`pointer-events-none absolute inset-0 -z-10 hidden h-full w-full object-cover md:block${
              backdropSoft ? ' scale-110 blur-xl brightness-[0.45]' : ''
            }`}
          />
        </picture>
      )}
      {/* Tło zastępcze (D-205): ciemny spód pod rozmytymi krawędziami okładki (rozmycie przycina `overflow-clip` warstwy zewnętrznej). */}
      {backdropUrl && backdropSoft && <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-20 hidden bg-ink md:block" />}
      {/* .mobile-readable (globals.css, D-103): na telefonie cały tekst modułu min. 15 px - treść bloku, notatnik, paski; desktop bez zmian. */}
      {/* Ramka nigdy się nie przewija (overflow: clip w globals.css .player-frame). onScroll to rezerwa dla przeglądarek bez `clip`:
          przewinięcie ramki (np. fokus albo scrollIntoView elementu wystającego poza ramkę) cofamy od razu. */}
      <main
        ref={frameRef}
        aria-labelledby={titleId}
        onScroll={resetFrameScroll}
        // Wygląd „fiolet” (D-267, D-271): cała ramka w ciemnym motywie - paski i obszar bloku. Tło (#0B0810) i kolor tekstu daje reguła
        // [data-theme='dark'] z globals.css - stoi po utilities, więc klasa bg-* na tym elemencie NIE zadziała. Przedmioty udające
        // prawdziwe programy i dokumenty oraz konsole zaprojektowane na jasnych tokenach są jasnymi wyspami (data-theme="light", D-270).
        data-theme="dark"
        className={`player-frame mobile-readable relative isolate flex w-full flex-col rounded-card${simpleMode ? ' simple-mode' : ''}`}
      >
        {/* h-full: jedyne dziecko flex kolumny ramki - samo wypełnia jej wysokość.
            Komputer (D-273, wariant `stage:` = min. 1024×600, makieta modul-5-przebieg): siatka trzech kolumn (--stage-cols, globals.css) -
            po bokach okrągłe Wstecz/Dalej, w środku kolejno pigułka tytułu, scena (zaokrąglona karta) i pasek narracji; X w lewym górnym rogu.
            Ten sam DOM co na telefonie (bez drugiej kopii przycisków) - zmienia się wyłącznie układ, więc kolejność Tab i role zostają. */}
        <div className="player-stage flex h-full flex-col stage:grid stage:grid-cols-[var(--stage-cols)] stage:grid-rows-[auto_minmax(0,1fr)_auto_auto] stage:gap-y-3 stage:py-5">
          {/* Pasek górny (~48px, ściśnięty do 40px w telefonie w poziomie - globals.css): WYŁĄCZNIE X (wyjście; zapis postępu
              jest serwerowy po każdej odpowiedzi, a zapis w toku X dociska przez onExitClick - D-142) oraz tytuł + cienki pasek postępu
              (D-162, decyzja właściciela: bez pełnego ekranu, licznika dowodów, Notatnika, języka i „Pomiń odprawę”).
              Komputer: podsiatka na całą szerokość - X w lewej kolumnie (róg), tytuł z plakietką i postępem jako pigułka nad sceną. */}
          <div
            ref={topBarRef}
            className="player-topbar flex min-h-[48px] shrink-0 items-center gap-3 border-b border-border px-3 stage:col-span-full stage:row-start-1 stage:grid stage:min-h-0 stage:grid-cols-subgrid stage:gap-0 stage:border-b-0 stage:px-0"
          >
            <Link
              href="/courses"
              onClick={onExitClick}
              aria-label="Zakończ i wróć do listy kursów"
              aria-busy={exitPending || undefined}
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-btn border border-white/10 text-ink hover:bg-white/10 stage:col-start-1 stage:ml-7 stage:h-11 stage:w-11 stage:justify-self-start stage:bg-surface/60 ${FOCUS_RING}${exitPending ? ' opacity-60 motion-safe:animate-pulse' : ''}`}
            >
              <X aria-hidden="true" className="h-5 w-5" />
            </Link>
            <div className="ml-auto flex min-w-0 items-center gap-3 stage:col-start-2 stage:ml-[var(--stage-pill-indent)] stage:min-h-[56px] stage:rounded-card stage:border stage:border-border stage:bg-surface/80 stage:px-6">
              <div className="min-w-0 text-right stage:flex stage:flex-1 stage:items-center stage:justify-between stage:gap-6 stage:text-left">
                <div className="flex min-w-0 items-center justify-end gap-3 stage:justify-start">
                  {quizStep && (
                    <p data-testid="player-quiz-step" className="hidden shrink-0 text-base stage:block">
                      <span className="font-bold text-ink">Pytanie {quizStep.number}</span>{' '}
                      <span className="text-muted">z {quizStep.total}</span>
                    </p>
                  )}
                  <h1
                    id={titleId}
                    lang={lang}
                    className={
                      quizStep
                        ? // Nazwa modułu jako miętowy znacznik obok numeru pytania (D-277, makieta). Rozmiar `text-sm` bez wariantu `stage:` -
                          // tryb prosty podnosi go do 16 px (.simple-mode :is(.text-xs, .text-sm), D-132); `stage:text-xs` ma inną klasę niż
                          // `.text-xs`, więc reguła trybu prostego by go nie objęła i zostałby 12 px.
                          'truncate text-sm font-semibold text-ink stage:rounded-pill stage:border stage:border-success/50 stage:bg-success/10 stage:px-2.5 stage:py-0.5 stage:text-success-ink'
                        : 'truncate text-sm font-semibold text-ink stage:text-base stage:font-bold'
                    }
                  >
                    {title}
                  </h1>
                  {blockLabel && !quizStep && (
                    <span
                      data-testid="player-block-label"
                      // Neutralna etykieta (makieta `kursy layout`, D-276): szary obrys, jasny tekst.
                      className="hidden shrink-0 rounded-pill border border-white/20 bg-white/5 px-2.5 py-0.5 text-xs font-semibold text-ink-2 stage:inline-flex"
                    >
                      {blockLabel}
                    </span>
                  )}
                </div>
                <div
                  role="progressbar"
                  aria-label="Postęp szkolenia"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={percent}
                  aria-valuetext={`Ukończono ${completedBlocks} z ${totalBlocks} bloków`}
                  // Komputer (D-274): pasek postępu widać jako segmenty pod sceną - tu zostaje tylko dla czytnika (rola i wartości).
                  className="mt-1 h-1.5 w-[140px] overflow-hidden rounded-full bg-white/10 sm:w-[220px] stage:sr-only"
                >
                  {/* Ruch (D-090): pełnej szerokości wypełnienie wysuwa się zza lewej krawędzi toru (translateX, overflow-hidden) - transform
                      bez przeliczania układu i bez spłaszczania zaokrąglonego końca (scaleX skalowałby też promień); 600 ms ease-out-soft. */}
                  <div
                    data-testid="progress-fill"
                    className="h-full w-full rounded-full bg-accent motion-safe:transition-transform motion-safe:duration-[600ms] motion-safe:ease-out-soft"
                    style={{ transform: `translateX(${percent - 100}%)` }}
                  />
                </div>
              </div>
            </div>
          </div>

          <p className="sr-only" aria-live="polite">
            Blok {blockNumber} z {totalBlocks}
          </p>
          <p className="sr-only" aria-live="polite">
            {resultAnnouncement}
          </p>
          <p className="sr-only" aria-live="polite" data-testid="forward-ready">
            {readyAnnouncement}
          </p>

          {/* Obszar bloku (wiersz 1fr). Nagłówek dla czytników/fokusu (sr-only) - bez duplikowania treści widocznej
              w scenie. Trzy układy ('scene' i 'fill' dzielą DOKŁADNIE ten sam CSS - patrz warunki niżej - osobna
              nazwa dla DIALOGUE, fix/dialogue-sticky-questions, bo czat nie jest "sceną", tylko potrzebuje tego
              samego traktowania: brak przewijania panelu, blok wypełnia dostępną wysokość, sam sobie zarządza
              wewnętrznym scrollem wątku):
              'scene' (SCENE_HOTSPOTS, hotfix fix/player-scene-fit/B-100): scena ma się ZAWSZE zmieścić w całości,
              bez przewijania obszaru bloku - overflow-clip, NIE overflow-hidden (druga runda code review tego
              hotfixu): `hidden` ucina WIDOK, ale zostaje scroll containerem - `content.scrollBy` z efektu
              keepFocusAboveBar niżej (odziedziczony po layoucie 'slide', gdzie faktycznie przewija) mógłby wtedy
              przesunąć scrollport sceny programowo, bez żadnego widocznego paska, którym dałoby się to cofnąć.
              `clip` blokuje też przewijanie programowe - scena naprawdę NIGDY się nie przesuwa. Bez ResizeObservera/
              max-h-full, które nie radziły sobie z przypadkami z produkcji - pasek przewijania w obszarze bloku, bo
              scena była wyższa niż dostępne miejsce. [container-type:size] NIE tutaj (ta sama runda) - nic w tym
              poddrzewie nie czyta cqw/cqh względem TEJ komórki (najbliższy kontener zapytań dla kwadratu
              aspect-ratio to WŁASNY, zagnieżdżony [container-type:size] SceneHotspotsBlock.tsx, PO odjęciu
              wysokości jego nagłówka przez flexbox), a "size containment" ma cichy koszt na przyszłość: robi z tej
              komórki containing block dla potomków position:fixed. Kontener sceny sam liczy swój rozmiar formułą
              "contain" (min(100cqw, 100cqh*proporcja)); treść karty hotspotu (nakładka NA scenie) nadal przewija
              się WEWNĄTRZ siebie, niezależnie od tego.
              'slide' (reszta bloków - wyśrodkowany panel max-w-3xl, jak slajd): przewijanie zostaje, ale cienkie i
              bez przeskoku treści przy pojawieniu się paska (scrollbar-gutter: stable). */}
          <div
            ref={contentRef}
            onFocusCapture={keepFocusAboveBar}
            data-testid="player-content-area"
            // Język treści (D-133) tylko na treści bloku i tytule - paski ramki to polski interfejs aplikacji (WCAG 3.1.2).
            lang={lang}
            // Komputer (D-273): scena jako zaokrąglona karta w środkowej kolumnie.
            className={`relative min-h-0 flex-1 bg-surface stage:col-start-2 stage:row-start-2 stage:rounded-card stage:border stage:border-border ${
              contentLayout === 'scene' || contentLayout === 'fill'
                ? 'overflow-clip'
                : 'overflow-y-auto [scrollbar-width:thin] [scrollbar-gutter:stable]'
            }`}
          >
            {/* Polski interfejs („Blok X z Y”) w obszarze z `lang` języka treści (D-133). */}
            <h2 ref={headingRef} tabIndex={-1} lang="pl" className="sr-only">
              Blok {blockNumber} z {totalBlocks}
            </h2>
            {/* JEDEN <div> ze WSPÓLNĄ, stałą tablicą dzieci (className tylko przełącza się warunkowo) - NIE
                ternary między DWOMA różnymi elementami <div> (kod review, realna regresja): gdy `stage` jest
                jedynym dzieckiem w jednej gałęzi, a `{hint && <Hint variant="bar"/>}{stage}` (dwa sloty) w drugiej,
                przejście 'scene'<->'slide' (np. "Wstecz" na blok INNEGO typu niż żywy - `contentLayout` liczy się z
                `currentBlock` PODGLĄDANEGO bloku, nie żywego) przesuwa `stage` z indeksu 0 na indeks 1 w tablicy
                dzieci - React reconciluje sloty WEDŁUG POZYCJI, więc widzi w slocie 0 zupełnie inny typ (Fragment
                `stage` vs `false`/`null` z warunku podpowiedzi) i ODMONTOWUJE CAŁY poddrzewo `stage` (żywy,
                ukryty SceneHotspotsBlock WŁĄCZNIE, mimo jego własnego `key`) tylko po to, żeby zamontować je na
                nowo w slocie 1 - stan bloku (odwiedzone hotspoty, otwarta karta) gubił się przy każdym Wstecz/Dalej
                między blokami różnych typów. Trzymając JEDEN <div> i DWA STAŁE sloty (banner zawsze pierwszy,
                `stage` zawsze drugi, niezależnie od contentLayout) `stage` zostaje w TYM SAMYM miejscu tablicy
                zawsze - reconciliacja aktualizuje tylko className i widoczność bannera, nie odmontowuje `stage`. */}
            <div
              className={
                contentLayout === 'scene' || contentLayout === 'fill'
                  ? `flex h-full min-h-full flex-col items-center justify-center p-3${bleed && contentLayout === 'fill' ? ' stage:p-0' : ''}`
                  : contentLayout === 'feature'
                    ? 'mx-auto flex min-h-full w-full max-w-6xl flex-col justify-center p-4 sm:p-8'
                    : 'mx-auto w-full max-w-3xl p-4 sm:p-6'
              }
            >
              {hint && contentLayout !== 'scene' && contentLayout !== 'fill' && <Hint variant="bar" text={hint} />}
              {stage}
            </div>
            {hint && contentLayout === 'scene' && <Hint variant="overlay" text={hint} />}
          </div>

          {/* Pasek dolny (~56px, ściśnięty do 48px w telefonie w poziomie): narracja (lewo+środek, NarrationBar samo
              zwraca null bez narracji bloku), Wstecz/Dalej (prawo). Okienko głośności (NarrationBar) leży nad paskiem (bottom-full).
              fix/mobile-player-bar (D-097): `player-bottombar-cq` jest kontenerem zapytań `pbar` - poniżej 640 px szerokości SCENY
              (nie viewportu) pasek przechodzi w jeden rząd ikon 44x44 + „Dalej” (globals.css). Kontener na osobnym opakowaniu,
              nie na ramce: container-type daje zawieranie układu, które zmieniłoby blok zawierający dla elementów position:fixed
              w scenie (np. przeciągany klon karty tablicy, OrderingBlock). */}
          {/* Komputer (D-273): pasek pod sceną w środkowej kolumnie (sama narracja - bez krawędzi, zwija się do zera bez narracji); host,
              kontener zapytań (globals.css) i pasek przestają być blokiem zawierającym, żeby nawigacja (absolute) rozciągnęła się na całą
              ramkę i postawiła Wstecz/Dalej w bocznych kolumnach. */}
          <div ref={bottomHostRef} className="player-bottombar-host relative shrink-0 stage:static stage:col-start-2 stage:row-start-3">
          <div className="player-bottombar-cq">
          <div
            ref={bottomBarRef}
            data-testid="player-bottombar"
            className="player-bottombar relative flex min-h-[56px] shrink-0 items-center gap-3 border-t border-border px-3 stage:static stage:min-h-0 stage:border-t-0 stage:px-0"
          >
            {narrationBar}
            <nav
              aria-label="Nawigacja po blokach"
              className="pbar-nav ml-auto flex shrink-0 items-center gap-2 stage:pointer-events-none stage:absolute stage:inset-0 stage:ml-0 stage:grid stage:grid-cols-[var(--stage-cols)] stage:items-center stage:gap-0"
            >
              <button
                type="button"
                onClick={onBack}
                disabled={!canBack}
                aria-label={backLabel}
                title={backLabel}
                // Wąski pasek: domyślne „Wstecz” to sam chevron; inna etykieta (SUMMARY: „Rozpocznij od nowa” - jedyny przycisk, bez
                // „Dalej”) zostaje z tekstem - sam chevron sugerowałby cofnięcie, nie restart (kod review D-097).
                // Komputer (D-273): okrągły przycisk w lewej kolumnie, etykieta pod kółkiem.
                className={`${backIsDefault ? 'pbar-icon' : 'pbar-text'} group inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-pill border border-border bg-white/5 px-3 py-2 text-sm font-semibold text-ink hover:border-border-strong hover:bg-white/10 disabled:opacity-40 sm:px-4 ${SIDE_BUTTON} stage:col-start-1 stage:font-medium stage:text-muted stage:hover:text-ink stage:disabled:hover:text-muted ${FOCUS_RING}`}
              >
                {/* Nieaktywny „Wstecz” (przygaszony) nie podświetla się pod kursorem - jak „Dalej” (NEXT_CIRCLE). */}
                <span
                  className={`${CIRCLE} stage:border stage:border-border stage:bg-surface/60 stage:group-hover:border-border-strong stage:group-hover:bg-hover stage:group-disabled:border-border stage:group-disabled:bg-surface/60`}
                >
                  <ChevronLeft aria-hidden="true" className="h-4 w-4 stage:h-6 stage:w-6" />
                </span>
                <span className={backIsDefault ? `pbar-label${quizStep ? ' stage:sr-only' : ''}` : undefined}>{backLabel}</span>
              </button>
              {/* Na telefonie bez pudełka (display: contents) - podpowiedź i „Dalej” są elementami paska jak dotąd; na komputerze kolumna:
                  kółko „Dalej”, jego etykieta, pod nią podpowiedź. */}
              <div className="pbar-forward contents stage:pointer-events-auto stage:col-start-3 stage:flex stage:flex-col stage:items-center stage:gap-2 stage:justify-self-center">
                {!canForward && forwardHint && (
                  // Podpowiedź zawija się (najwyżej 2 wiersze, D-130; na komputerze w wąskiej kolumnie do 4) zamiast ucinać - pełny tekst także
                  // w `title` i dla czytnika (aria-describedby).
                  <span
                    id={hintId}
                    className={`pbar-hint hidden max-w-[260px] text-right text-xs leading-tight text-muted sm:block stage:order-last stage:max-w-[calc(var(--stage-side)-16px)] stage:text-center${quizStep ? ' stage:sr-only' : ''}`}
                    title={forwardHint}
                  >
                    <span className="line-clamp-2 stage:line-clamp-4">{forwardHint}</span>
                  </span>
                )}
                {forwardHref ? (
                  <Link href={forwardHref} className={`pbar-next group ${NEXT_CLASSES}`}>
                    {forwardLabel}
                    <span className={`${CIRCLE} ${NEXT_CIRCLE}`}>
                      <ChevronRight aria-hidden="true" className="h-4 w-4 stage:h-6 stage:w-6" />
                    </span>
                  </Link>
                ) : (
                  <button
                    type="button"
                    onClick={(event) => {
                      // Drugi klik dwukliku (`detail` > 1) to nie kolejne „Dalej” (code review D-277): akcja bloku („Dalej” sprawdzające
                      // odpowiedź) i przejście dalej mają to samo miejsce i nazwę - nawykowy dwuklik pomijałby wynik. Jak karencja skrótu.
                      if (event.detail > 1) return;
                      onForward?.();
                    }}
                    disabled={!canForward}
                    aria-describedby={!canForward && forwardHint ? hintId : undefined}
                    // Skrót Enter/→ (D-106) - opisany dla czytników i w podpowiedzi przeglądarki; bez niego (akcja bloku, D-187) - bez opisu.
                    aria-keyshortcuts={forwardShortcut ? 'Enter ArrowRight' : undefined}
                    title={!canForward ? forwardHint : forwardShortcut ? `${forwardLabel} (Enter lub →)` : forwardLabel}
                    data-pulse={pulsing ? 'true' : undefined}
                    onAnimationEnd={() => setPulsing(false)}
                    className={`pbar-next group ${NEXT_CLASSES} disabled:opacity-40 disabled:shadow-none disabled:hover:bg-accent-solid stage:disabled:hover:bg-transparent ${quizIdle ? 'stage:disabled:opacity-100' : ''} ${pulsing ? 'pbar-pulse' : ''}`}
                  >
                    <span data-testid="forward-label" className={quizIdle ? 'stage:sr-only' : undefined}>
                      {forwardLabel}
                    </span>
                    <span className={`${CIRCLE} ${quizIdle ? QUIZ_IDLE_CIRCLE : NEXT_CIRCLE}`}>
                      <ChevronRight aria-hidden="true" className="h-4 w-4 stage:h-6 stage:w-6" />
                    </span>
                  </button>
                )}
              </div>
            </nav>
          </div>
          </div>
          </div>
          {/* Komputer (D-274, makieta): postęp jako segmenty pod napisami - jeden na blok; ukończone białe, oglądany fioletowy (także przy
              podglądzie „Wstecz”). Dekoracja - wartość dla czytnika ma pasek z rolą progressbar w pigułce. */}
          <div aria-hidden="true" data-testid="progress-segments" className="hidden stage:col-start-2 stage:row-start-4 stage:flex stage:gap-1.5">
            {/* Quiz (D-277): segment na pytanie quizu, bieżące po odpowiedzi już białe. */}
            {segments.map((state, index) => (
              <span
                key={index}
                data-state={state}
                className={`h-1 min-w-0 flex-1 rounded-full motion-safe:transition-colors motion-safe:duration-300 ${
                  state === 'current' ? 'bg-accent' : state === 'done' ? 'bg-ink' : 'bg-white/10'
                }`}
              />
            ))}
          </div>
        </div>
      </main>
    </div>
  );
}
