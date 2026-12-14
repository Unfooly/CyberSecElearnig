'use client';

import { useState } from 'react';
import { MAX_PINNED, PIN_LIMIT_MESSAGE, pinnedFromBadges, type ActivityPage, type Badge } from '@/lib/gamification-types';
import type { PinMessage } from './BadgeCollection';
import type { CourseAssignmentSummary } from '@/lib/courses-types';
import Link from 'next/link';
import { isStarted, nextCourse } from '../../_components/NextCaseHero';
import ActivityTimeline from './ActivityTimeline';
import BadgeCollection from './BadgeCollection';
import ExperienceCard, { topCategory } from './ExperienceCard';
import LevelCard, { type LevelOverview } from './LevelCard';

const REVERTED = 'Przywróciliśmy poprzednie przypięte odznaki.';

// Strona osiągnięć (D-308, układ D-341 wg nowej makiety): ścieżka i tytuł, ciemny baner z poziomem, przyciskiem do następnego modułu
// i kafelkami (odznaki, najmocniejsza kategoria, miejsce w firmie), pod nim „Działania” 7/12 | „Doświadczenie” i „Odznaki” 5/12 od xl.
// Przypinanie (D-112) z panelu odznaki: cała lista naraz przez BFF (/api/gamification/pinned), serwer sprawdza, czy
// odznaki są zdobyte; zmiana od razu w UI, przy błędzie wraca poprzedni stan i komunikat. Stary rząd „Przypięte” ze strzałkami i karty
// z obrotem usunięte (specyfikacja 5.2).
export default function AchievementsProfile({
  badges,
  overview = null,
  courses = null,
  activity = null,
  contentBase,
  now,
  rank = null,
}: {
  badges: Badge[];
  /** Poziom, XP i avatar (GET /users/me/gamification); bez danych - baner bez części o poziomie. */
  overview?: LevelOverview | null;
  /** Przypisane moduły (GET /courses/my) - „Doświadczenie”, przycisk do następnego modułu, kafelek kategorii; null - bez nich. */
  courses?: CourseAssignmentSummary[] | null;
  /** Pierwsza strona osi czasu (GET /gamification/activity); null - błąd API (komunikat w karcie). */
  activity?: ActivityPage | null;
  contentBase: string;
  /** Chwila renderu serwera (ISO) - „Dziś” na osi czasu liczone tak samo po obu stronach hydracji. */
  now: string;
  /** Własne miejsce w rankingu firmy (GET /gamification/leaderboard); null - ranking wyłączony albo niedostępny, bez kafelka. */
  rank?: number | null;
}) {
  const [pinned, setPinned] = useState<string[]>(() => pinnedFromBadges(badges).map((badge) => badge.code));
  // Komunikat z odznaką, której dotyczy (`code`; null = limit, tylko w otwartym panelu). Błąd zapisu kończy się często już po zamknięciu
  // panelu albo przy otwartym panelu INNEJ odznaki - wtedy idzie do karty odznak, nie do cudzego panelu.
  const [message, setMessage] = useState<PinMessage | null>(null);
  const [saving, setSaving] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const byCode = new Map(badges.map((badge) => [badge.code, badge]));
  const next = courses ? nextCourse(courses) : undefined;

  async function save(nextPinned: string[], announce: string, code: string) {
    const previous = pinned;
    setPinned(nextPinned);
    setMessage(null);
    setSaving(true);
    const fail = (text: string) => {
      setPinned(previous);
      setAnnouncement('');
      setMessage({ code, text: `${text} ${REVERTED}` });
    };
    try {
      const response = await fetch('/api/gamification/pinned', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ codes: nextPinned }),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        const text = Array.isArray(data?.message) ? data.message.join(' ') : data?.message;
        // Komunikaty walidacji (4xx) są po polsku i kończą się kropką; surowe 5xx/429 („Internal server error”) - własny tekst.
        fail(response.status < 500 && response.status !== 429 && typeof text === 'string' && /\.$/.test(text) ? text : 'Nie udało się zapisać przypiętych odznak.');
        return;
      }
      setAnnouncement(announce);
    } catch {
      fail('Nie udało się połączyć z serwerem. Spróbuj ponownie później.');
    } finally {
      setSaving(false);
    }
  }

  function togglePin(code: string) {
    const badge = byCode.get(code);
    if (saving || !badge?.isUnlocked) return;
    const title = badge.title ?? '';
    if (pinned.includes(code)) {
      void save(
        pinned.filter((pinnedCode) => pinnedCode !== code),
        `${title}: odpięta.`,
        code,
      );
      return;
    }
    if (pinned.length >= MAX_PINNED) {
      setMessage({ code: null, text: PIN_LIMIT_MESSAGE });
      return;
    }
    void save([...pinned, code], `${title}: przypięta, pozycja ${pinned.length + 1} z ${pinned.length + 1}.`, code);
  }

  function move(from: number, to: number) {
    if (saving || to < 0 || to >= pinned.length || from === to) return;
    const nextPinned = [...pinned];
    const [code] = nextPinned.splice(from, 1);
    nextPinned.splice(to, 0, code);
    void save(nextPinned, `${byCode.get(code)?.title ?? ''}: pozycja ${to + 1} z ${nextPinned.length}.`, code);
  }

  /** Otwarcie/zamknięcie panelu czyści tylko komunikaty tego panelu (limit, błąd tej odznaki) - błąd innej odznaki zostaje w karcie. */
  function clearPanelMessage(openCode: string | null) {
    setMessage((current) => (current && (current.code === null || current.code === openCode) ? null : current));
  }

  const top = courses ? topCategory(courses) : null;

  return (
    <>
      <header className="mb-6">
        <nav aria-label="Ścieżka nawigacji">
          <ol className="flex flex-wrap items-center gap-1 text-xs text-muted">
            <li>
              <Link href="/courses" className="rounded hover:text-ink hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
                Szkolenia
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li aria-current="page">Osiągnięcia</li>
          </ol>
        </nav>
        <h1 className="mt-1 text-3xl font-bold tracking-[-0.02em]">Osiągnięcia</h1>
      </header>
      <LevelCard
        overview={overview}
        next={next ? { courseId: next.courseId, title: next.title, started: isStarted(next) } : null}
        stats={{
          badges: { unlocked: badges.filter((badge) => badge.isUnlocked).length, total: badges.length },
          topCategory: top,
          rank,
        }}
      />
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-12">
        <div className="min-w-0 xl:col-span-7">
          <ActivityTimeline initial={activity} contentBase={contentBase} now={now} />
        </div>
        <div className="min-w-0 space-y-6 xl:col-span-5">
          {courses && <ExperienceCard courses={courses} />}
          <BadgeCollection
            badges={badges}
            pinned={pinned}
            saving={saving}
            message={message}
            onTogglePin={togglePin}
            onMove={move}
            onClearPanelMessage={clearPanelMessage}
            onDismissMessage={() => setMessage(null)}
          />
        </div>
      </div>
      <p role="status" className="sr-only" data-testid="pin-announcement">
        {announcement}
      </p>
    </>
  );
}
