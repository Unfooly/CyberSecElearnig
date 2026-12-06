'use client';

import Link from 'next/link';
import { Award } from 'lucide-react';
import Card from '@/components/ui/Card';
import { achievementImage, type GamificationOverview, type PinnedAchievement } from '@/lib/gamification-types';
import AvatarDisplay from './AvatarDisplay';

const RING_RADIUS = 40;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

// Karta gracza na stronie kursów (B-190 pkt b, D-222, uproszczona D-268): poziom na pierścieniu (sam pierścień pokazuje postęp - bez
// liczby XP i „ile brakuje”, decyzja właściciela 2026-12-06), ukończone moduły i WYŁĄCZNIE odznaki przypięte przez pracownika (bez
// licznika odznak i bez „ostatnich”). Szczegóły - XP, wszystkie odznaki, przypinanie - na stronie osiągnięć.
export default function UserGamificationCard({
  overview,
  pinned = [],
  completedCourses,
  totalCourses,
}: {
  overview: GamificationOverview;
  /** Przypięte osiągnięcia (GET /gamification/badges, D-112), w kolejności przypięcia; puste - sekcji nie ma. */
  pinned?: PinnedAchievement[];
  completedCourses?: number;
  totalCourses?: number;
}) {
  const percent = Math.min(100, Math.max(0, overview.currentLevelProgressPercent));

  return (
    <Card className="flex flex-col gap-4 p-[22px]">
      <div className="flex items-center gap-4">
        <div
          className="relative h-[96px] w-[96px] shrink-0"
          role="progressbar"
          aria-label={`Postęp do poziomu ${overview.level + 1}`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(percent)}
        >
          <svg viewBox="0 0 96 96" width="96" height="96" aria-hidden="true">
            <circle cx="48" cy="48" r={RING_RADIUS} fill="none" className="stroke-border" strokeWidth="8" />
            <circle
              cx="48"
              cy="48"
              r={RING_RADIUS}
              fill="none"
              className="stroke-accent"
              strokeWidth="8"
              strokeLinecap="round"
              strokeDasharray={RING_CIRCUMFERENCE}
              strokeDashoffset={RING_CIRCUMFERENCE * (1 - percent / 100)}
              transform="rotate(-90 48 48)"
            />
          </svg>
          <div className="absolute inset-0 flex items-center justify-center">
            {/* Avatar tylko do oglądania - zmienia się go w ustawieniach konta (/account, D-066). */}
            <AvatarDisplay avatarUrl={overview.avatarUrl} size="sm" />
          </div>
        </div>
        <p className="min-w-0 text-[26px] font-extrabold leading-none tracking-[-0.02em]">Poziom {overview.level}</p>
      </div>

      {totalCourses !== undefined && completedCourses !== undefined && (
        <dl className="rounded-xl bg-paper px-3 py-2.5 text-center">
          <dt className="text-xs font-semibold text-muted">Ukończone moduły</dt>
          <dd className="text-lg font-extrabold [font-variant-numeric:tabular-nums]">
            {completedCourses} z {totalCourses}
          </dd>
        </dl>
      )}

      {pinned.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label="Przypięte odznaki">
          {pinned.map((badge) => {
            const image = achievementImage(badge.icon);
            return (
              <li
                key={badge.code}
                title={badge.title}
                className={`flex h-11 w-11 items-center justify-center ${image ? '' : 'rounded-full bg-warning-soft text-warning'}`}
              >
                {image ? (
                  // eslint-disable-next-line @next/next/no-img-element -- statyczna grafika z public/achievements; heksagon bez tła (D-261)
                  <img src={image} alt={badge.title} className="h-11 w-11 object-contain" />
                ) : (
                  <Award size={20} strokeWidth={2} aria-label={badge.title} />
                )}
              </li>
            );
          })}
        </ul>
      )}

      <Link href="/courses/achievements" className="flex min-h-11 items-center font-semibold text-accent-ink hover:underline">
        {overview.badges.length > 0 ? 'Wszystkie osiągnięcia' : 'Zobacz, co możesz zdobyć'}
      </Link>
    </Card>
  );
}
