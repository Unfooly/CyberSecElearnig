import type { ContentBlockType } from '@/lib/courses-types';

/** Plakietka rodzaju bloku w pigułce tytułu odtwarzacza na komputerze (D-273, makieta modul-5-przebieg: „Historia”). Kilka rodzajów
    zamiast nazwy każdego typu - gracz ma wiedzieć, czy czyta, szuka, rozmawia czy odpowiada. Rekord po wszystkich typach: nowy typ bloku
    bez etykiety nie przejdzie typecheck. */
export const BLOCK_LABEL: Record<ContentBlockType, string> = {
  NARRATIVE: 'Historia',
  BRIEFING: 'Historia',
  VIDEO: 'Historia',
  DOSSIER: 'Historia',
  SCENE_HOTSPOTS: 'Śledztwo',
  OSINT_SPOT: 'Śledztwo',
  EMAIL_ANALYSIS: 'Śledztwo',
  CALL_RECORDING: 'Śledztwo',
  ANNOTATED_REPLAY: 'Śledztwo',
  TABS: 'Śledztwo',
  NOTEPAD: 'Śledztwo',
  DIALOGUE: 'Rozmowa',
  LIVE_CALL: 'Rozmowa',
  INTERROGATION: 'Rozmowa',
  QUIZ: 'Quiz',
  SWIPE_SORT: 'Quiz',
  ORDERING: 'Quiz',
  DRAG_AND_DROP: 'Quiz',
  BRANCHING_SCENARIO: 'Decyzja',
  TEXT_INPUT_GUIDED: 'Ćwiczenie',
  EMBEDDED_HTML: 'Ćwiczenie',
  SUMMARY: 'Podsumowanie',
};
