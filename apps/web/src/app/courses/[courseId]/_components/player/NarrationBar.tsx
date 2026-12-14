'use client';

import { useEffect, useRef } from 'react';
import { AudioLines, Pause, Play } from '@/components/icons';
import { FOCUS_RING } from '@/components/ui/Button';
import type { Narration } from '@cyberszkolo/content';
import type { NarrationBarState } from './useNarrationBar';
import NarrationControls from './NarrationControls';
import { spokenLength } from '@/lib/narration-captions';

// Wariant `stage:` (tailwind.config, use-phone-layout.test.ts) - zmieniaj razem.
const STAGE_QUERY = '(min-width: 1024px) and (min-height: 600px)';
// Przyciski chowane w pytaniu quizu na komputerze (D-277): „Odtwórz”/„Wstrzymaj” i CC.
const HIDDEN_IN_QUIZ = '[aria-label="Napisy"], [aria-label="Odtwórz nagranie"], [aria-label="Wstrzymaj nagranie"]';

// Pasek narracji, jeden komponent dla WSZYSTKICH breakpointów (D-078: bez osobnego pliku na telefon w pionie) - jeden rząd w kolejności
// z makiety szablonu (D-162): [Odtwórz] [CC] [głośnik] [napisy]. CC włącza i wyłącza linijkę napisów; głośnik otwiera okienko z suwakiem
// głośności i „Wycisz lektora” (decyzja właściciela: zamiast panelu „Transkrypcja” i przełącznika „Lektor”). Wstecz/Dalej dokłada
// PlayerStage. Pasek węższy niż 640 px (fix/mobile-player-bar, container query `pbar` w globals.css - szerokość sceny, nie viewportu):
// korzeń i grupa napisów mają `display: contents` (klasa pbar-contents), więc przyciski stają się elementami rzędu paska PlayerStage:
// [Odtwórz] [CC] [głośnik] ... [Wstecz] [Dalej]; linijka napisów (pbar-caption) przechodzi na osobny wiersz NAD przyciskami.
// CC i głośnik z okienkiem - NarrationControls (te same przyciski na ekranie startu modułu, D-163).

export default function NarrationBar({
  narration,
  state,
  enabled,
  onToggleEnabled,
  togglePending = false,
  toggleError = null,
  textOnScreen = false,
  stageCornerOnly = false,
}: {
  /**
   * Pytanie quizu (D-277, makieta `kursy layout`; decyzja właściciela 2026-12-07: „bez napisów, bez CC”): na komputerze tylko głośnik w
   * rogu - bez „Odtwórz”, CC i pigułki napisów (pytanie i odpowiedzi, które czyta lektor, są na ekranie), chyba że jest komunikat (wtedy
   * wszystkie wracają). Nagranie gra jak dotąd; telefon bez zmian.
   */
  stageCornerOnly?: boolean;
  narration?: Narration;
  state: NarrationBarState;
  enabled: boolean;
  onToggleEnabled: () => void;
  togglePending?: boolean;
  toggleError?: string | null;
  /** Tekst narracji jest już dosłownie na ekranie (krok odprawy) - bez tekstu zastępczego w pasku. */
  textOnScreen?: boolean;
}) {
  const { audioRef, audioUrl, playing, hasAudio, loadFailed, autoplayBlocked, showCaption, active, captionsOn, togglePlay, onPlay, onPause, onEnded, onTimeUpdate, onError } = state;
  // Pytanie quizu na komputerze (D-277): „Odtwórz”, CC i pigułka schowane tylko bez komunikatu - błąd przełącznika, zablokowane
  // autoodtwarzanie i błąd ładowania nagrania zostają widoczne (code review D-277). Warunek nie zależy od `captionsOn` (code review CC,
  // 2026-12-07): inaczej klik CC przy błędzie ładowania wyłączałby komunikat i chował sam przycisk razem z fokusem i włączonym tekstem.
  const cornerOnly = stageCornerOnly && !(Boolean(toggleError) || autoplayBlocked || (enabled && loadFailed));
  const rootRef = useRef<HTMLDivElement>(null);
  // Gdy komunikat znika (np. „Odtwórz” po zablokowanym autoodtwarzaniu), „Odtwórz” i CC chowają się - jeśli miały fokus, przenosimy go
  // na głośnik, który zostaje w rogu (WCAG 2.4.3). Tylko na komputerze (na telefonie nic się nie chowa) i tylko przy zniknięciu komunikatu
  // w tym samym bloku - wejście w pytanie quizu zostawia fokus CoursePlayerowi (przywracanie na „Dalej”).
  const previous = useRef({ cornerOnly, narration });
  useEffect(() => {
    const before = previous.current;
    previous.current = { cornerOnly, narration };
    if (!cornerOnly || before.cornerOnly || before.narration !== narration) return;
    if (!window.matchMedia?.(STAGE_QUERY).matches) return;
    const root = rootRef.current;
    const focused = document.activeElement;
    const lost = focused === document.body || (focused instanceof HTMLElement && root?.contains(focused) && focused.matches(HIDDEN_IN_QUIZ));
    if (lost) root?.querySelector<HTMLButtonElement>('.pbar-volume > button')?.focus();
  }, [cornerOnly, narration]);

  if (!narration) return null;

  // Napisy „karaoke” (D-276, makieta `kursy layout`): przeczytana część aktywnego napisu jasna, reszta przygaszona.
  const spoken = active ? spokenLength(state.captions, state.activeIndex, state.positionMs, state.durationMs) : 0;

  // Bez nagrania (lektor wyciszony, błąd ładowania, blok bez pliku) przy włączonych napisach - cały tekst narracji w miejscu napisów
  // (D-162, decyzja właściciela: tekstowa alternatywa nagrania, WCAG 1.2.1). Zawija się do 2 linijek (więcej zabierałoby wysokość scenie
  // na telefonie), dłuższy przewija się w środku - bez wielokropka (na telefonie `title` jest nieosiągalny, a ucięty tekst nie byłby
  // alternatywą).
  const fallbackText = !hasAudio && captionsOn && !textOnScreen ? narration.text : null;
  const hasMessage = Boolean(toggleError) || autoplayBlocked || (enabled && loadFailed && !fallbackText);

  return (
    // Komputer (D-274, makieta modul-5-przebieg): [Odtwórz] jako duże białe kółko, napisy w pigułce obok; CC i głośnik w lewym górnym rogu
    // obok X (warstwa absolute względem ramki - pasek i jego host nie są tam blokiem zawierającym, D-273).
    <div ref={rootRef} className="pbar-contents pbar-narration flex min-w-0 flex-1 items-center gap-2 stage:gap-3">
      {hasAudio && (
        <>
          <audio
            ref={audioRef}
            src={audioUrl ?? undefined}
            preload="metadata"
            onPlay={onPlay}
            onPause={onPause}
            onEnded={onEnded}
            onTimeUpdate={(event) => onTimeUpdate(event.currentTarget.currentTime)}
            onError={onError}
          />
          <button
            type="button"
            onClick={togglePlay}
            aria-label={playing ? 'Wstrzymaj nagranie' : 'Odtwórz nagranie'}
            title={playing ? 'Wstrzymaj nagranie' : 'Odtwórz nagranie'}
            // Pasek w ciemnym motywie (D-267): biały okrągły przycisk z ciemną ikoną, jak na makiecie modul-5.
            className={`pbar-icon inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-ink text-paper hover:bg-ink-2 stage:h-14 stage:w-14 ${FOCUS_RING}${cornerOnly ? ' stage:hidden' : ''}`}
          >
            {playing ? <Pause aria-hidden="true" className="h-5 w-5" /> : <Play aria-hidden="true" className="h-5 w-5" />}
          </button>
        </>
      )}

      {/* Na telefonie i w wąskim oknie bez pudełka (display: contents) - CC i głośnik są elementami paska jak dotąd. Komputer: róg obok X
          (X: 28 px od lewej, 44 px szerokości, odstęp 12 px; góra jak X w wierszu pigułki - wymiary X w PlayerStage.tsx `stage:ml-7`/`stage:h-11`,
          `stage:py-5`, pigułka `min-h-[56px]`; wcięcie pigułki `--stage-pill-indent` w globals.css - zmieniaj razem). Okienko głośności
          `up-stage-down`: w dolnym pasku w górę, w rogu w dół. */}
      <div
        data-testid="narration-corner"
        className="pbar-contents contents stage:absolute stage:left-[84px] stage:top-[26px] stage:z-10 stage:flex stage:gap-3"
      >
        <NarrationControls
          state={state}
          enabled={enabled}
          onToggleEnabled={onToggleEnabled}
          togglePending={togglePending}
          resetKey={narration}
          placement="up-stage-down"
          hideCaptionsButtonOnStage={cornerOnly}
        />
      </div>

      <div
        data-testid="narration-pill"
        className={`pbar-contents flex min-w-0 flex-1 items-center stage:min-h-[56px] stage:gap-3 stage:rounded-card stage:border stage:border-border stage:bg-surface/80 stage:px-5${cornerOnly ? ' stage:hidden' : ''}`}
      >
        <AudioLines aria-hidden="true" className="hidden h-5 w-5 shrink-0 text-accent-ink stage:block" />
        <div data-testid="narration-caption" className="pbar-caption min-w-0 flex-1 px-1">
          {toggleError && (
            <p role="alert" className="truncate text-xs text-danger-ink">
              {toggleError}
            </p>
          )}
          {!toggleError && autoplayBlocked && <p className="truncate text-xs text-muted">Przeglądarka zablokowała autoodtwarzanie.</p>}
          {!toggleError && !autoplayBlocked && enabled && loadFailed && !fallbackText && (
            <p className="truncate text-xs text-warning-ink">Nie udało się załadować nagrania.</p>
          )}
          {!hasMessage && fallbackText && (
            <p
              data-testid="narration-text"
              tabIndex={0}
              className="pbar-caption-text pbar-narration-text max-h-[2.5rem] overflow-y-auto whitespace-normal text-[15px] leading-5 text-ink [scrollbar-width:thin]"
            >
              {fallbackText}
            </p>
          )}
          {!hasMessage && showCaption && (
            // Przygaszenie nieprzeczytanej części tylko na komputerze (D-276) - telefon bez zmian (cały napis jasny).
            <p className="pbar-caption-text truncate text-[15px] text-ink stage:text-muted" title={active?.text}>
              <span data-testid="narration-spoken" className="text-ink">
                {active?.text.slice(0, spoken)}
              </span>
              {active?.text.slice(spoken)}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
