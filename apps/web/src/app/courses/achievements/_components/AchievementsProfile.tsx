'use client';

import { useState } from 'react';
import { MAX_PINNED, PIN_LIMIT_MESSAGE, pinnedFromBadges, type ActivityPage, type Badge } from '@/lib/gamification-types';
import type { CourseAssignmentSummary } from '@/lib/courses-types';
import { PAGE_TITLE } from '@/components/ui/PageHeader';
import { isStarted, nextCourse } from '../../_components/NextCaseHero';
import ActivityTimeline from './ActivityTimeline';
import BadgeCollection from './BadgeCollection';
import ExperienceCard from './ExperienceCard';
import LevelCard, { type LevelOverview } from './LevelCard';

// Strona osiągnięć wg makiety „osiągnięcia” (redesign saas, D-308): trzy kolumny - poziom i doświadczenie, oś czasu „Działania”,
// odznaki w grupach. Przypinanie (D-112) z panelu odznaki: cała lista naraz przez BFF (/api/gamification/pinned), serwer sprawdza, czy
// odznaki są zdobyte; zmiana od razu w UI, przy błędzie wraca poprzedni stan i komunikat. Stary rząd „Przypięte” ze strzałkami i karty
// z obrotem usunięte (specyfikacja 5.2).
export default function AchievementsProfile({
  badges,
  overview = null,
  courses = null,
  activity = null,
  contentBase,
  now,
}: {
  badges: Badge[];
  /** Poziom i XP (GET /users/me/gamification); bez danych - bez karty poziomu. */
  overview?: LevelOverview | null;
  /** Przypisane moduły (GET /courses) - „Doświadczenie” i przycisk do następnego modułu; null - bez nich. */
  courses?: CourseAssignmentSummary[] | null;
  /** Pierwsza strona osi czasu (GET /gamification/activity); null - błąd API (komunikat w karcie). */
  activity?: ActivityPage | null;
  contentBase: string;
  /** Chwila renderu serwera (ISO) - „Dziś” na osi czasu liczone tak samo po obu stronach hydracji. */
  now: string;
}) {
  const [pinned, setPinned] = useState<string[]>(() => pinnedFromBadges(badges).map((badge) => badge.code));
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const byCode = new Map(badges.map((badge) => [badge.code, badge]));
  const next = courses ? nextCourse(courses) : undefined;

  async function save(nextPinned: string[], announce: string) {
    const previous = pinned;
    setPinned(nextPinned);
    setMessage(null);
    setSaving(true);
    try {
      const response = await fetch('/api/gamification/pinned', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ codes: nextPinned }),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        const text = Array.isArray(data?.message) ? data.message.join(' ') : data?.message;
        setPinned(previous);
        setAnnouncement('');
        setMessage(typeof text === 'string' && text.length > 0 ? text : 'Nie udało się zapisać przypiętych odznak.');
        return;
      }
      setAnnouncement(announce);
    } catch {
      setPinned(previous);
      setAnnouncement('');
      setMessage('Nie udało się połączyć z serwerem. Spróbuj ponownie później.');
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
      );
      return;
    }
    if (pinned.length >= MAX_PINNED) {
      setMessage(PIN_LIMIT_MESSAGE);
      return;
    }
    void save([...pinned, code], `${title}: przypięta, pozycja ${pinned.length + 1} z ${pinned.length + 1}.`);
  }

  function move(from: number, to: number) {
    if (saving || to < 0 || to >= pinned.length || from === to) return;
    const nextPinned = [...pinned];
    const [code] = nextPinned.splice(from, 1);
    nextPinned.splice(to, 0, code);
    void save(nextPinned, `${byCode.get(code)?.title ?? ''}: pozycja ${to + 1} z ${nextPinned.length}.`);
  }

  return (
    <>
      <h1 className={`mb-6 ${PAGE_TITLE}`}>Osiągnięcia</h1>
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,330px)_minmax(0,1fr)] xl:grid-cols-[minmax(0,330px)_minmax(0,1fr)_minmax(0,372px)]">
        <div className="flex flex-col gap-6">
          {overview && <LevelCard overview={overview} next={next ? { courseId: next.courseId, title: next.title, started: isStarted(next) } : null} />}
          {courses && <ExperienceCard courses={courses} />}
        </div>
        <ActivityTimeline initial={activity} contentBase={contentBase} now={now} />
        <div className="lg:col-span-2 xl:col-span-1">
          <BadgeCollection
            badges={badges}
            pinned={pinned}
            saving={saving}
            message={message}
            onTogglePin={togglePin}
            onMove={move}
            onClearMessage={() => setMessage(null)}
          />
        </div>
      </div>
      <p role="status" className="sr-only" data-testid="pin-announcement">
        {announcement}
      </p>
    </>
  );
}
