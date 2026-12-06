import { ContentLocale, Localized, localizeContent } from '@cyberszkolo/content';
import { ACHIEVEMENT_CODES } from './gamification.constants';

/**
 * Nazwy, opisy i warunki osiągnięć w języku szkoleń gracza (poprawki m3, pkt c; bez migracji - decyzja właściciela 2026-10-19).
 * Tabela `badges` trzyma jedną wersję tekstu (nazwa EN, opis i warunek PL, D-111) - tu jest komplet per język; kod spoza mapy
 * (np. wycofane odznaki) dostaje teksty z bazy. Ten sam język co treść kursu (D-133: konto > przeglądarka > EN), także dla grafiki
 * odznaki (`localizedIcon`: katalog języka w public/achievements/<język>/; od D-261 ten sam plik SVG w obu językach). Tytuły modułów w warunkach zostają po polsku - moduły
 * są dziś tylko po polsku. Nazwy PL zaakceptowane przez właściciela (D-146); teksty EN opisów i warunków - robocze, do przeglądu przy wersji EN.
 */
interface AchievementTexts {
  title: Localized<string>;
  description: Localized<string>;
  conditionText: Localized<string>;
}

export const ACHIEVEMENT_TEXTS: Record<string, AchievementTexts> = {
  [ACHIEVEMENT_CODES.FIRST_CASE_CLOSED]: {
    title: { pl: 'Pierwszy moduł ukończony', en: 'First Case Closed' },
    description: { pl: 'Twój pierwszy ukończony moduł.', en: 'Your first closed case.' },
    conditionText: { pl: 'Ukończ dowolne szkolenie.', en: 'Complete any training.' },
  },
  [ACHIEVEMENT_CODES.FLAWLESS_CASE]: {
    title: { pl: 'Moduł bez skazy', en: 'Flawless Case' },
    description: { pl: 'Ukończyłeś moduł bez jednego przeoczonego śladu.', en: 'You closed the case without missing a single clue.' },
    conditionText: {
      pl: 'Zdobądź 100% za zadania w jednym podejściu do modułu „Zabawa w phishing”.',
      en: 'Score 100% on the tasks in a single attempt at the case „Zabawa w phishing”.',
    },
  },
  [ACHIEVEMENT_CODES.CURIOUS_DETECTIVE]: {
    title: { pl: 'Ciekawski detektyw', en: 'Curious Detective' },
    description: {
      pl: 'Otworzyłeś podejrzaną grę na służbowym pulpicie. Na szczęście tylko w ćwiczeniu.',
      en: 'You opened the suspicious game on a work desktop. Luckily, only in a training exercise.',
    },
    conditionText: {
      pl: 'Otwórz podejrzaną grę na służbowym pulpicie w module „Zabawa w phishing”.',
      en: 'Open the suspicious game on a work desktop in the case „Zabawa w phishing”.',
    },
  },
  [ACHIEVEMENT_CODES.DEAD_AIR]: {
    title: { pl: 'Cisza na linii', en: 'Dead Air' },
    description: { pl: 'Rozłączyłeś się, zanim oszust zdążył cokolwiek wyciągnąć.', en: 'You hung up before the scammer could get anything out of you.' },
    conditionText: {
      pl: 'W rozmowie na żywo w module „Vishing” zakończ rozmowę dobrze w najwyżej trzech odpowiedziach, nie podając niczego.',
      en: 'In the live call in the case „Vishing”, end the call well within three replies at most, without giving anything away.',
    },
  },
  [ACHIEVEMENT_CODES.PERFECT_PITCH]: {
    title: { pl: 'Słuch absolutny', en: 'Perfect Pitch' },
    description: { pl: 'Wyłapałeś każdą manipulację. Bez jednego fałszywego alarmu.', en: 'You caught every manipulation. Not a single false alarm.' },
    conditionText: {
      pl: 'W odsłuchu nagrania w module „Vishing” zaznacz wszystkie czerwone flagi bez żadnego fałszywego alarmu.',
      en: 'While listening to the recording in the case „Vishing”, flag every red flag without a single false alarm.',
    },
  },
  [ACHIEVEMENT_CODES.FULL_TRANSCRIPT]: {
    title: { pl: 'Pełny zapis', en: 'Full Transcript' },
    description: { pl: 'Cała rozmowa rozpisana co do słowa. Moduł bez luk.', en: 'The whole conversation transcribed word for word. A case with no gaps.' },
    conditionText: {
      pl: 'Zdobądź 100% za zadania w jednym podejściu do modułu „Vishing”.',
      en: 'Score 100% on the tasks in a single attempt at the case „Vishing”.',
    },
  },
  [ACHIEVEMENT_CODES.OFF_THE_RECORD]: {
    title: { pl: 'Poza protokołem', en: 'Off the Record' },
    description: {
      pl: 'Wysłuchałeś webinaru do końca i usłyszałeś to, czego nie powinno tam być.',
      en: 'You listened to the webinar to the end and heard what shouldn’t have been there.',
    },
    conditionText: {
      pl: 'Wysłuchaj do końca webinaru na stronie firmy w module „Vishing”.',
      en: 'Listen to the webinar on the company website to the end in the case „Vishing”.',
    },
  },
  // D-202: moduł 4 na 100% i postęp w całym kursie.
  [ACHIEVEMENT_CODES.ASK_IT_FIRST]: {
    title: { pl: 'Najpierw pytam IT', en: 'Ask IT First' },
    description: {
      pl: 'Każde narzędzie do pracy najpierw przez IT. Ani jednej drogi na skróty.',
      en: 'Every work tool goes through IT first. Not a single shortcut.',
    },
    conditionText: {
      pl: 'Odpowiedz dobrze za pierwszym razem na wszystkie pytania w jednym podejściu do modułu „Shadow IT”.',
      en: 'Answer every question correctly on the first try in a single attempt at the case „Shadow IT”.',
    },
  },
  [ACHIEVEMENT_CODES.THREE_CASES]: {
    title: { pl: 'Trzy moduły', en: 'Three Cases' },
    description: { pl: 'Trzy ukończone moduły. Wiesz już, jak działają przestępcy.', en: 'Three closed cases. You know how attackers work.' },
    conditionText: { pl: 'Ukończ trzy różne szkolenia.', en: 'Complete three different trainings.' },
  },
  [ACHIEVEMENT_CODES.ALL_CASES]: {
    title: { pl: 'Komplet', en: 'Full Set' },
    description: { pl: 'Wszystkie moduły ukończone. Żadna sztuczka Cię już nie zaskoczy.', en: 'Every case closed. No trick will catch you off guard.' },
    conditionText: { pl: 'Ukończ wszystkie szkolenia z katalogu.', en: 'Complete every training in the catalog.' },
  },
};

/** Etykieta tajnego osiągnięcia w rankingu (przypięte, niezdobyte przez oglądającego). */
export const SECRET_ACHIEVEMENT_LABEL: Localized<string> = { pl: 'Tajne osiągnięcie', en: 'Secret achievement' };

/** Teksty odznaki w języku gracza; kod spoza mapy - teksty z bazy (bez zmian). */
export function localizedBadgeTexts(
  badge: { code: string; title: string; description: string; conditionText: string | null },
  locale: ContentLocale,
): { title: string; description: string; conditionText: string | null } {
  const texts = ACHIEVEMENT_TEXTS[badge.code];
  if (!texts) return { title: badge.title, description: badge.description, conditionText: badge.conditionText };
  return {
    title: localizeContent(texts.title, locale),
    description: localizeContent(texts.description, locale),
    conditionText: localizeContent(texts.conditionText, locale),
  };
}

/**
 * Tajne trofea są w public/achievements pod nazwą z hashem treści (B-155, bez migracji: baza trzyma nazwę bez hasha) - pierwsze 8 znaków
 * sha256 treści pliku SVG z końcami linii LF (D-261: heksagonalne odznaki „fiolet”, bez tekstu, ten sam plik w obu językach; wcześniej WebP, D-174). Zmiana grafiki
 * = nowy hash tutaj, pilnuje achievement-texts.spec.ts.
 */
export const SECRET_ICON_FILES: Record<string, Record<ContentLocale, string>> = {
  'osiagniecie-ciekawski-detektyw': { pl: 'osiagniecie-ciekawski-detektyw-4409e316', en: 'osiagniecie-ciekawski-detektyw-4409e316' },
  'osiagniecie-off-the-record': { pl: 'osiagniecie-off-the-record-a7e5f8de', en: 'osiagniecie-off-the-record-a7e5f8de' },
};

/**
 * Grafika odznaki w języku gracza: nazwa pliku z bazy z katalogiem języka („pl/osiagniecie-pierwsza-sprawa”) - web składa z niej
 * /achievements/<język>/<nazwa>.svg (achievementImage). Nazwa spoza wzorca - bez zmian (web i tak jej nie pokaże).
 */
export function localizedIcon(icon: string | null, locale: ContentLocale): string | null {
  if (!icon || !/^[a-z0-9-]{1,80}$/.test(icon)) return icon;
  return `${locale}/${SECRET_ICON_FILES[icon]?.[locale] ?? icon}`;
}
