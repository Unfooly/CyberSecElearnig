'use client';

import { useEffect, useId, useState, type RefObject } from 'react';
import Link from 'next/link';
import { Award, ChevronRight, Trophy, X } from '@/components/icons';
import { contentAssetUrl } from '@/lib/content-assets';
import type { CourseCompletionReward, ModuleInfo, QuizResultView } from '@/lib/courses-types';
import { RANK_LABELS, achievementImage } from '@/lib/gamification-types';
import { FOCUS_RING } from '@/components/ui/Button';
import { caseMinutes } from './CaseClosedScreen';
import { SimpleInline } from './simple-markdown';
import RewardDialog from './RewardDialog';

// Okienko nagrody po „wbiciu” pieczątki (animacja badge-pop ok. 0,6 s) i chwili na przeczytanie nagłówka.
export const REWARD_DIALOG_DELAY_MS = 1200;

// Ekran końca modułu (szablon modułu Unfooly, D-165; wygląd z makiety `modul-4-koniec`, D-272) - zastępuje raport w teczce
// (CaseClosedScreen) w odpowiedziach z danymi modułu. Ciemny motyw (`data-theme="dark"`, D-257) z fioletową poświatą w lewym górnym rogu.
// Komputer (≥ 640 px): okładka „po sprawie” (`cover.end`) w prawej części (od 45%), wtopiona gradientem w tło; treść w lewych 60%:
// pieczątka MODUŁ UKOŃCZONY i tytuł modułu, nagłówek (tytuł bloku SUMMARY), trzy kafelki (wynik, czas, punkty), nowe osiągnięcie i poziom
// z paskiem (tylko przy świeżym ukończeniu - wtedy znamy nagrodę), zasady na wynos i przyciski: „Następny moduł”, „Wróć do biblioteki”,
// link „Zagraj jeszcze raz”. Telefon: okładka u góry (`endPortrait`, bez niej wykadrowana pozioma), karta pod nią. Brak okładki - samo
// ciemne tło. Bez paska postępu i dolnego paska (makieta) - to nie jest blok kursu.

export interface ModuleEndScreenProps {
  moduleTitle: string;
  /** Nagłówek - tytuł bloku SUMMARY (np. „Drzwi zamknięte”); bez niego „Moduł ukończony”. */
  headline?: string;
  info: ModuleInfo;
  contentBase: string;
  /** Język treści (D-133) - `lang` nagłówka i zasad. */
  lang: string;
  score: number | null;
  scoreUnavailable?: boolean;
  /** Wynik ostatniego podejścia do quizu modułu (D-207) - podpis pod wynikiem (B-211); moduł bez quizu - bez podpisu. */
  quiz?: QuizResultView | null;
  /** Obecne WYŁĄCZNIE przy świeżym ukończeniu w tej sesji (odpowiedź /progress); bez niego - bez karty poziomu i „—” w punktach. */
  reward?: CourseCompletionReward | null;
  startedAt?: string | null;
  completedAt?: string | null;
  rules: string[];
  nextCourse?: { courseId: string; title: string } | null;
  onRestart: () => void;
  restarting?: boolean;
  restartError?: boolean;
  headingRef?: RefObject<HTMLHeadingElement>;
  /** Ukończenie w tej sesji - pieczątka „wbija się” (bez reduced-motion). */
  fresh?: boolean;
}

/** 14870 → „14 870” (twarda spacja, makieta) - bez Intl: ten sam tekst w SSR i po hydracji. */
export function groupThousands(value: number): string {
  return String(Math.trunc(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

const PRIMARY = `inline-flex h-[50px] items-center justify-center gap-2 rounded-btn bg-accent-solid px-[22px] text-base font-bold text-white shadow-glow hover:bg-accent-hover ${FOCUS_RING}`;

export default function ModuleEndScreen({
  moduleTitle,
  headline,
  info,
  contentBase,
  lang,
  score,
  scoreUnavailable = false,
  quiz = null,
  reward = null,
  startedAt,
  completedAt,
  rules,
  nextCourse = null,
  onRestart,
  restarting = false,
  restartError = false,
  headingRef,
  fresh = false,
}: ModuleEndScreenProps) {
  const landscape = contentAssetUrl(contentBase, info.cover?.end, 'image');
  const portrait = contentAssetUrl(contentBase, info.cover?.endPortrait ?? undefined, 'image');
  const minutes = caseMinutes(startedAt, completedAt);
  // Ponowne ukończenie po restarcie nie dolicza XP (0) - „—” zamiast „+0”.
  const xp = reward?.xpGained ? reward.xpGained : null;
  const badges = reward?.unlockedBadges ?? [];
  // Okienko nagrody (D-199): przy świeżym ukończeniu, gdy są nowe osiągnięcia albo awans - po „wbiciu” pieczątki (reduced-motion - od
  // razu). Powrót do ukończonego kursu (bez `reward`) i ponowne ukończenie bez nowych osiągnięć i awansu - bez okienka.
  const rewardWorthDialog = fresh && !!reward && (badges.length > 0 || reward.leveledUp);
  const [rewardOpen, setRewardOpen] = useState(false);
  useEffect(() => {
    if (!rewardWorthDialog) return undefined;
    const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const timer = window.setTimeout(() => setRewardOpen(true), reduced ? 0 : REWARD_DIALOG_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [rewardWorthDialog]);

  // Podpisy pod wartościami (makieta, B-211). Wynik modułu liczy WSZYSTKIE oceniane bloki (decyzje, ćwiczenia), a dobre odpowiedzi to
  // sam quiz - stąd „quiz:” (krótko: kafelek przy 1024 px ma ok. 110 px na tekst); moduł bez quizu - bez podpisu. Suma XP tylko przy
  // świeżym ukończeniu (z odpowiedzi /progress) i razem z „+N” (ponowne ukończenie bez XP - „—” i bez sumy).
  const tiles: { label: string; value: string; note?: string }[] = [
    {
      label: 'Wynik',
      value: scoreUnavailable || score === null ? '—' : `${score}%`,
      note: !scoreUnavailable && quiz && quiz.total > 0 ? `quiz: ${quiz.correct} z ${quiz.total} dobrze` : undefined,
    },
    { label: 'Czas', value: minutes !== null ? `${minutes} min` : '—', note: info.durationMinutes > 0 ? `szacowany ${info.durationMinutes} min` : undefined },
    {
      label: 'Punkty',
      value: xp !== null ? `+${xp}` : '—',
      note: xp !== null && typeof reward?.totalXp === 'number' ? `razem ${groupThousands(reward.totalXp)} XP` : undefined,
    },
  ];

  return (
    // Wynik dla czytnika ogłasza region persystentny w CoursePlayer (żyje przez cały kurs, D-076) - nie tutaj.
    // Tło i kolor tekstu daje reguła ciemnego motywu (`--paper`), nie klasa.
    <div data-testid="module-end" data-theme="dark" className="relative flex h-dvh flex-col overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(55%_45%_at_0%_0%,var(--glow-top),transparent_72%)]"
      />
      {landscape && (
        <picture>
          {portrait && <source media="(max-width: 639px)" srcSet={portrait} />}
          {/* eslint-disable-next-line @next/next/no-img-element -- zasób modułu z CONTENT_BASE_URL, SVG tylko przez <img> (D-051) */}
          <img
            src={landscape}
            alt=""
            data-testid="module-end-cover"
            referrerPolicy="no-referrer"
            // Szeroko: okładka w prawej części (od 45%, jawna szerokość 55% - <img> nie rozciąga się między left i right; treść ma 60%),
            // `cover` kadrowany tak, żeby postacie i czytnik zostały w kadrze.
            className="absolute inset-x-0 top-0 h-[34%] w-full object-cover object-[75%_50%] sm:inset-y-0 sm:left-[45%] sm:h-full sm:w-[55%] sm:object-[18%_50%]"
          />
        </picture>
      )}
      {/* Okładka wtapia się w tło (makieta): gradient od lewej krawędzi okładki; telefon - od dołu okładki w kartę. */}
      {landscape && (
        <>
          <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-[45%] hidden w-[24%] bg-gradient-to-r from-paper to-transparent sm:block" />
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-[22%] h-[12%] bg-gradient-to-t from-paper to-transparent sm:hidden" />
        </>
      )}

      <header className="relative z-10 flex h-14 shrink-0 items-center px-2 sm:h-16 sm:px-4">
        <Link
          href="/courses"
          aria-label="Zakończ i wróć do listy kursów"
          className={`flex h-11 w-11 items-center justify-center rounded-btn bg-console/50 text-white hover:bg-console/70 sm:border sm:border-border sm:bg-surface/60 sm:text-ink sm:hover:bg-hover ${FOCUS_RING}`}
        >
          <X aria-hidden="true" className="h-5 w-5" />
        </Link>
      </header>

      <div className="relative flex min-h-0 flex-1 flex-col justify-end sm:w-[60%] sm:justify-center">
        <main
          aria-labelledby="module-end-title"
          className="module-end-card flex max-h-[80%] min-h-0 flex-col gap-3 overflow-y-auto rounded-t-3xl bg-paper px-4 pb-5 pt-[22px] sm:max-h-full sm:gap-4 sm:rounded-none sm:[@media(max-height:820px)]:gap-3 sm:bg-transparent sm:py-6 sm:[@media(max-height:820px)]:py-3 sm:pl-[clamp(24px,7.5vw,96px)] sm:pr-[clamp(24px,5vw,72px)]"
        >
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            {/* Obrót na elemencie zewnętrznym, „wbicie się” (badge-pop: transform scale) na wewnętrznym - animacja transformu na tym samym
                elemencie zjadłaby obrót. Mięta (`success` ciemnego motywu) na ciemnym tle - jak na makiecie. */}
            <p data-testid="module-end-stamp" className="-rotate-[4deg]">
              <span
                className={`block rounded-lg border-2 border-success px-2.5 py-1 text-[13px] font-extrabold uppercase tracking-[0.07em] text-success sm:px-3 sm:py-1.5 sm:text-[15px] ${
                  fresh ? 'motion-safe:animate-badge-pop' : ''
                }`}
              >
                Moduł ukończony
              </span>
            </p>
            <p lang={lang} className="hidden text-sm text-muted sm:block">
              {moduleTitle}
            </p>
          </div>
          <h1
            id="module-end-title"
            ref={headingRef}
            tabIndex={-1}
            lang={lang}
            className="text-[28px] font-extrabold leading-[1.1] tracking-[-0.03em] text-ink outline-none sm:text-[clamp(30px,3.6vw,52px)] sm:leading-[1.05]"
          >
            {headline ?? 'Moduł ukończony'}
          </h1>

          <dl className="grid grid-cols-3 gap-2 sm:gap-3">
            {tiles.map(({ label, value, note }) => (
              <div key={label} className="min-w-0 rounded-card border border-border bg-surface px-3 py-2.5 sm:px-5 sm:py-4 sm:[@media(max-height:820px)]:py-3">
                <dt className="text-xs text-muted sm:text-[13px]">{label}</dt>
                <dd
                  data-testid={`module-end-${label.toLowerCase()}`}
                  className="truncate text-xl font-extrabold tracking-[-0.02em] text-ink sm:text-[clamp(24px,2.6vw,36px)] sm:leading-tight"
                >
                  {value}
                </dd>
                {note && (
                  <dd data-testid={`module-end-${label.toLowerCase()}-note`} className="hidden text-xs text-muted sm:block sm:[@media(max-height:820px)]:hidden">
                    {note}
                  </dd>
                )}
              </div>
            ))}
          </dl>
          {scoreUnavailable && <p className="text-sm font-medium text-danger-ink">Nie udało się pobrać wyniku. Spróbuj odświeżyć stronę.</p>}

          {reward && <RewardCard reward={reward} badges={badges} animate={fresh} />}

          {rules.length > 0 && (
            <section
              aria-labelledby="module-end-rules"
              className="flex flex-col gap-2 rounded-card border border-border bg-surface px-4 py-3 sm:gap-2.5 sm:px-5 sm:py-4"
            >
              <h2 id="module-end-rules" className="text-[15px] font-bold text-ink sm:text-base">
                {rules.length === 3 ? 'Trzy zasady na wynos' : 'Zasady na wynos'}
              </h2>
              <ol lang={lang} className="flex list-none flex-col gap-2 text-[15px] leading-snug text-ink-2 sm:text-base">
                {rules.map((rule, index) => (
                  <li key={index} className="flex items-start gap-3">
                    <span
                      aria-hidden="true"
                      className="mt-[-1px] flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-border text-[13px] font-semibold text-ink sm:h-7 sm:w-7"
                    >
                      {index + 1}
                    </span>
                    <span className="min-w-0">
                      <span className="sr-only">{index + 1}. </span>
                      <SimpleInline text={rule} />
                    </span>
                  </li>
                ))}
              </ol>
            </section>
          )}

          {restartError && <p className="text-sm font-medium text-danger-ink">Nie udało się rozpocząć kursu od nowa. Spróbuj ponownie.</p>}

          {/* Telefon: przyciski przyklejone do dołu karty (makieta - zawsze widoczne), treść nad nimi przewija się w karcie. */}
          <div className="sticky bottom-0 -mx-4 -mb-5 mt-auto flex flex-col gap-2 bg-paper px-4 pb-5 pt-2 shadow-[0_-10px_14px_-10px_rgba(0,0,0,0.6)] sm:static sm:mx-0 sm:mb-0 sm:mt-1 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3 sm:bg-transparent sm:p-0 sm:shadow-none">
            {/* Następny nieukończony przypisany kurs (D-130); bez niego „Zobacz osiągnięcia” (D-225). */}
            {nextCourse ? (
              <Link
                href={`/courses/${encodeURIComponent(nextCourse.courseId)}`}
                data-testid="closing-next-case"
                aria-label={`Następny moduł: ${nextCourse.title}`}
                className={PRIMARY}
              >
                Następny moduł
                <ChevronRight aria-hidden="true" className="h-[18px] w-[18px]" />
              </Link>
            ) : (
              // Wszystko ukończone: główny przycisk prowadzi do osiągnięć zamiast zablokowanej „Następna sprawa · wkrótce” - koniec
              // ostatniej sprawy nie kończy się martwym przyciskiem (B-190).
              <Link href="/courses/achievements" data-testid="closing-achievements" className={PRIMARY}>
                <Trophy aria-hidden="true" className="h-[18px] w-[18px]" />
                Zobacz osiągnięcia
              </Link>
            )}
            <Link
              href="/courses"
              className={`inline-flex h-[46px] items-center justify-center rounded-btn border border-border bg-surface/40 px-[22px] text-[15px] font-bold text-ink hover:bg-hover sm:h-[50px] sm:text-base ${FOCUS_RING}`}
            >
              Wróć do biblioteki
            </Link>
            <button
              type="button"
              onClick={onRestart}
              disabled={restarting}
              className={`min-h-[44px] self-center px-1 text-[15px] font-semibold text-accent-ink underline underline-offset-4 hover:text-ink disabled:opacity-60 sm:ml-2 ${FOCUS_RING}`}
            >
              {restarting ? 'Uruchamianie od nowa…' : 'Zagraj jeszcze raz'}
            </button>
          </div>
        </main>
      </div>
      {rewardOpen && reward && (
        <RewardDialog badges={badges} level={reward.leveledUp ? reward.newLevel : null} onClose={() => setRewardOpen(false)} />
      )}
    </div>
  );
}

/**
 * Nagroda przy świeżym ukończeniu: karta nowego osiągnięcia (makieta: grafika odznaki, „Nowe osiągnięcie”, nazwa, ranga) i poziom z paskiem
 * (D-090, B-153) - pasek przesuwa się od stanu sprzed nagrody do stanu po (600 ms; reduced-motion - od razu). Po awansie - nowy poziom od 0
 * do postępu w nim (`levelProgressNewPercent`); starsze API bez tego pola - w skali starego poziomu.
 */
function RewardCard({ reward, badges, animate }: { reward: CourseCompletionReward; badges: CourseCompletionReward['unlockedBadges']; animate: boolean }) {
  const [grown, setGrown] = useState(!animate);
  useEffect(() => {
    if (!animate) return undefined;
    const timer = window.setTimeout(() => setGrown(true), 300);
    return () => window.clearTimeout(timer);
  }, [animate]);
  const clamp = (value: number) => Math.max(0, Math.min(100, value));
  const newPercent = reward.levelProgressNewPercent;
  const inNewLevel = reward.leveledUp && typeof newPercent === 'number';
  const level = inNewLevel ? reward.newLevel : reward.previousLevel;
  const from = inNewLevel ? 0 : reward.levelProgressBeforePercent;
  const to = inNewLevel ? newPercent : reward.levelProgressAfterPercent;
  const percent = clamp(!animate || grown ? to : from);
  const labelId = useId();
  const first = badges[0];
  // Kilka odznak naraz (np. trzeci moduł, D-202): wspólna ikona zamiast grafiki pierwszej - nazwy wszystkich w tytule.
  const image = first && badges.length === 1 ? achievementImage(first.icon) : null;
  const rank = badges.length === 1 && first?.rank ? RANK_LABELS[first.rank] : null;
  // Jedna karta (miejsce na 1366×768): z osiągnięciem - wyróżniona (fiolet, makieta), poziom z paskiem pod nazwą; bez osiągnięcia - sam
  // poziom w zwykłej karcie.
  return (
    <div
      data-testid="module-end-level"
      className={`flex items-center gap-3.5 rounded-card border px-4 py-3 sm:gap-5 sm:px-5 ${
        first ? 'border-accent/60 bg-accent-soft shadow-glow-card' : 'border-border bg-surface'
      }`}
    >
      {first ? (
        <span aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center sm:h-14 sm:w-14">
          {image ? (
            // eslint-disable-next-line @next/next/no-img-element -- grafika z public/achievements, bez optymalizatora (jak profil)
            <img src={image} alt="" className="h-full w-full object-contain" />
          ) : (
            <Award className="h-9 w-9 text-accent-ink" />
          )}
        </span>
      ) : (
        <Trophy aria-hidden="true" className="hidden h-5 w-5 shrink-0 text-accent-ink sm:block" />
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        {first && (
          <div data-testid="module-end-badge">
            <p className="text-[13px] font-semibold text-accent-ink">{badges.length === 1 ? 'Nowe osiągnięcie' : 'Nowe osiągnięcia'}</p>
            <p className="text-base font-bold leading-tight text-ink sm:text-lg">
              {badges.map((badge) => badge.title).join(', ')}
              {rank && <span className="ml-2 text-[13px] font-normal text-muted">{rank}</span>}
            </p>
          </div>
        )}
        <div className="flex min-w-0 flex-col gap-1.5">
          <div className="flex justify-between gap-2 text-sm">
            <b id={labelId} className="text-ink">
              Poziom {level}
            </b>
            {reward.leveledUp && <span className="font-semibold text-accent-ink">Awans!</span>}
          </div>
          <div
            role="progressbar"
            aria-labelledby={labelId}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={clamp(to)}
            className="h-1.5 overflow-hidden rounded-full bg-border"
          >
            <div
              data-testid="level-progress-fill"
              className="h-full w-full rounded-full bg-accent motion-safe:transition-transform motion-safe:duration-[600ms] motion-safe:ease-out-soft"
              style={{ transform: `translateX(${percent - 100}%)` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
