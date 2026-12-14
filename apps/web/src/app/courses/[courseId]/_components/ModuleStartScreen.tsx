'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { AlertTriangle, ShieldCheck, X } from '@/components/icons';
import Button, { FOCUS_RING } from '@/components/ui/Button';
import { contentAssetUrl } from '@/lib/content-assets';
import { categoryLabel } from '@/lib/course-categories';
import type { ModuleInfo } from '@/lib/courses-types';
import { OverlayStackProvider, useCloseTopOverlay } from './player/overlay-stack';
import NarrationControls from './player/NarrationControls';
import type { NarrationBarState } from './player/useNarrationBar';

// Ekran startu modułu (szablon modułu Unfooly, D-163; wygląd „fiolet” D-266): przed pierwszym blokiem nierozpoczętego kursu. Komputer
// (≥ 640 px): ciemne tło z poświatą, okładka w prawej części zanikająca maską, z lewej plakietki „Moduł N / ok. X min”, tytuł, jedno
// zdanie, Start i CC/głośnik; kategoria w prawym górnym rogu. Telefon: okładka u góry (pionowa, jeśli jest), karta wysuwająca się od dołu. Brak okładki - samo tło strony (#0B0810).
// Bez paska postępu i dolnego paska (makieta) - to nie jest blok kursu; „Start” jest gestem, po którym lektor pierwszego bloku może grać.

export interface ModuleStartScreenProps {
  title: string;
  info: ModuleInfo;
  contentBase: string;
  /** Język treści (D-133) - `lang` tytułu i opisu. */
  lang: string;
  onStart: () => void;
  narration: Pick<NarrationBarState, 'captionsOn' | 'toggleCaptions' | 'volume' | 'setVolume'>;
  narrationEnabled: boolean;
  onToggleNarration: () => void;
  togglePending?: boolean;
  toggleError?: string | null;
}

export default function ModuleStartScreen(props: ModuleStartScreenProps) {
  return (
    <OverlayStackProvider>
      <StartScreenInner {...props} />
    </OverlayStackProvider>
  );
}

function StartScreenInner({ title, info, contentBase, lang, onStart, narration, narrationEnabled, onToggleNarration, togglePending, toggleError }: ModuleStartScreenProps) {
  const closeTop = useCloseTopOverlay();
  // Escape zamyka okienko głośności (jak w ramce odtwarzacza - jeden nasłuch, overlay-stack).
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') closeTop();
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [closeTop]);

  const landscape = contentAssetUrl(contentBase, info.cover?.start, 'image');
  // Telefon: pionowa okładka, bez niej - pozioma wykadrowana do prawej połowy (tam są ważne elementy).
  const portrait = contentAssetUrl(contentBase, info.cover?.startPortrait ?? undefined, 'image');
  const chips = [
    ...(info.caseNumber !== null ? [{ label: `Moduł ${info.caseNumber}`, accent: true }] : []),
    { label: `ok. ${info.durationMinutes} min`, accent: false },
  ];
  const controls = (
    <div className="flex gap-2">
      <NarrationControls state={narration} enabled={narrationEnabled} onToggleEnabled={onToggleNarration} togglePending={togglePending} placement="auto" />
    </div>
  );

  return (
    // Ciemny motyw „fiolet” (makieta modul-1, D-266): tło strony z poświatą, okładka w prawej części zanikająca w tło (maska), treść z lewej.
    <div data-testid="module-start" data-theme="dark" className="page-glow relative flex h-dvh flex-col overflow-hidden bg-paper text-ink">
      {landscape && (
        <picture>
          {portrait && <source media="(max-width: 639px)" srcSet={portrait} />}
          <img
            src={landscape}
            alt=""
            data-testid="module-start-cover"
            // Szeroko (uwaga właściciela 2026-11-17: „przytnij i dopasuj”): okładka tylko w prawej części ekranu (od 40%, JAWNA szerokość 60% -
            // <img> z position:absolute nie rozciąga się między left i right), `cover` kadrowany od lewej strony obrazu, gdzie są postacie. Lewa
            // krawędź zanika w tło (maska, makieta) zamiast dawnego jasnego panelu z łukiem. Telefon: u dołu zanika w kartę.
            className="module-start-cover absolute inset-x-0 top-0 h-[58%] w-full object-cover object-[75%_50%] [mask-image:linear-gradient(180deg,#000_70%,transparent)] sm:inset-y-0 sm:left-[40%] sm:h-full sm:w-[60%] sm:object-[30%_50%] sm:[mask-image:linear-gradient(90deg,transparent,#000_38%)]"
          />
        </picture>
      )}

      {/* Lewa część ekranu (komputer) na treść - dziś bez tła (okładka zanika maską), element zostaje jako miara szerokości kolumny treści
          (globals.css: szerszy na niskim ekranie; layout-check `start` s4). */}
      <div aria-hidden="true" className="module-start-panel absolute inset-y-0 left-0 hidden w-1/2 sm:block" />

      <header className="relative z-10 flex h-14 shrink-0 items-center px-2 sm:h-16 sm:px-4">
        <Link
          href="/courses"
          aria-label="Zakończ i wróć do listy kursów"
          className={`flex h-11 w-11 items-center justify-center rounded-[14px] border border-white/10 bg-paper/60 text-ink hover:bg-white/10 ${FOCUS_RING}`}
        >
          <X aria-hidden="true" className="h-5 w-5" />
        </Link>
        <p
          data-testid="module-start-category"
          className="ml-auto flex min-w-0 items-center gap-2 rounded-pill border border-white/10 bg-paper/70 px-3 py-[7px] text-xs font-bold text-ink sm:px-3.5 sm:py-2 sm:text-[13px]"
        >
          <ShieldCheck aria-hidden="true" className="hidden h-4 w-4 shrink-0 text-accent-ink sm:block" />
          <span className="truncate">{categoryLabel(info.category)}</span>
        </p>
      </header>

      {/* Telefon: miejsce na okładkę nad kartą; komputer: panel w lewej połowie, treść wyśrodkowana w pionie. Na komputerze karta bez
          własnego przewijania (overflow visible - okienko głośności wystaje poza nią), więc treść musi zmieścić się w wysokości: tytuł ≤ 200
          i podtytuł ≤ 300 znaków ze schematu (uwaga startu ≤ 200, D-171), layout-check `start` (s1, s2, s9) pilnuje tego dla 844x390 i
          pseudo-lokalizacji. */}
      <div className="module-start-panel relative flex min-h-0 flex-1 flex-col justify-end sm:w-1/2 sm:justify-center">
        <main
          aria-labelledby="module-start-title"
          className="module-start-card flex max-h-[78%] min-h-[min(470px,56%)] flex-col gap-3.5 overflow-y-auto rounded-t-3xl border-t border-white/10 bg-surface px-5 pb-6 pt-7 sm:max-h-full sm:min-h-0 sm:overflow-visible sm:gap-5 sm:rounded-none sm:border-0 sm:bg-transparent sm:py-6 sm:pl-[clamp(24px,7.5vw,110px)] sm:pr-[clamp(24px,6vw,96px)]"
        >
          <div className="module-start-head flex flex-col gap-2 sm:gap-5">
            {/* Plakietki zamiast dawnego wiersza „MODUŁ 4 · OK. 7 MIN” (makieta): numer modułu w kolorze akcentu, czas - neutralnie. */}
            <ul aria-label="O module" className="flex flex-wrap gap-2.5">
              {chips.map((chip) => (
                <li
                  key={chip.label}
                  className={`inline-flex h-[26px] items-center rounded-pill border px-[11px] text-[13px] font-bold sm:h-[30px] sm:px-[13px] ${
                    chip.accent ? 'border-accent-ink/40 bg-white/5 text-accent-ink' : 'border-white/10 bg-white/5 text-ink'
                  }`}
                >
                  {chip.label}
                </li>
              ))}
            </ul>
            <h1
              id="module-start-title"
              lang={lang}
              // Rozmiar od szerokości ekranu (makieta: 84 px przy 1600) z zapasem na długie słowa przekładu; słowo dłuższe niż kolumna łamie
              // się (overflow-wrap) zamiast wychodzić poza nią (layout-check s3, pseudo-lokalizacja).
              className="text-[36px] font-extrabold leading-[1.05] tracking-[-0.03em] text-ink [overflow-wrap:break-word] sm:text-[clamp(36px,4.3vw,84px)] sm:leading-none sm:tracking-[-0.04em]"
            >
              {title}
            </h1>
          </div>
          {info.subtitle && (
            <p lang={lang} className="module-start-subtitle max-w-[30em] text-base leading-normal text-muted sm:text-xl">
              {info.subtitle}
            </p>
          )}
          {/* Uwaga przed startem w czerwonej ramce (D-171, np. wymagany wcześniejszy moduł) - tylko informacja, Start działa zawsze. */}
          {info.notice && (
            <p
              role="note"
              data-testid="module-start-notice"
              lang={lang}
              // Ramka zostaje czerwona #D9483B (D-171, layout-check s9); tło i ikona z tokenów ciemnego motywu (jasne #FDF0EE z białym tekstem byłoby nieczytelne).
              className="module-start-warning flex items-start gap-2.5 rounded-xl border-2 border-[#D9483B] bg-danger-soft px-3.5 py-2.5 text-base font-medium leading-snug text-ink"
            >
              <AlertTriangle aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-danger" />
              <span>{info.notice}</span>
            </p>
          )}
          {/* Komputer: [Start] [CC] [głośnik] w jednym rzędzie. Telefon: rząd znika (display: contents) - CC/głośnik pod opisem, Start na
              dole karty na całą szerokość (order), jak na makiecie; jeden przycisk Start w DOM. */}
          <div className="module-start-actions contents sm:mt-4 sm:flex sm:items-center sm:gap-3.5">
            {/* Przycisk główny „fiolet” (fiolet z poświatą, D-257) - rozmiar xl jak na makiecie; telefon: na całą szerokość na dole karty. */}
            <Button type="button" size="xl" onClick={onStart} className="module-start-go order-1 mt-auto w-full shrink-0 sm:order-none sm:mt-0 sm:w-auto sm:px-11 sm:text-lg">
              Start
            </Button>
            {controls}
          </div>
          {/* Telefon: pod Start (ta sama wartość order, kolejność DOM) - zgodnie z kolejnością czytania. */}
          {toggleError && (
            <p role="alert" className="order-1 text-sm text-danger-ink sm:order-none">
              {toggleError}
            </p>
          )}
          <p className="module-start-note order-2 text-center text-[13px] text-muted sm:order-none sm:text-left sm:text-sm">
            Postęp zapisuje się sam<span className="hidden sm:inline"> – możesz przerwać w każdej chwili</span>.
          </p>
        </main>
      </div>
    </div>
  );
}
