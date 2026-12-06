'use client';

import Link from 'next/link';
import { Award } from 'lucide-react';
import Card from '@/components/ui/Card';
import { achievementImage, type GamificationOverview } from '@/lib/gamification-types';
import AvatarDisplay from './AvatarDisplay';

const RING_RADIUS = 40;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
const SHOWN_BADGES = 5;

// Karta gracza (B-190 pkt b, D-222): poziom na pierścieniu, ile XP brakuje do następnego poziomu (cel zamiast surowego „x / y”),
// zamknięte sprawy i ostatnie odznaki. Bez drugiego paska z tym samym procentem i bez nieaktywnego „Wystaw certyfikat” (funkcji jeszcze
// nie ma - martwy przycisk na stronie głównej tylko rozczarowywał).
export default function UserGamificationCard({
  overview,
  completedCourses,
  totalCourses,
}: {
  overview: GamificationOverview;
  completedCourses?: number;
  totalCourses?: number;
}) {
  const percent = Math.min(100, Math.max(0, overview.currentLevelProgressPercent));
  const missingXp = Math.max(0, overview.nextLevelXp - overview.xp);
  // Najnowsze odznaki pierwsze - to one są „świeżą nagrodą” do pokazania.
  const recent = [...overview.badges].sort((a, b) => b.unlockedAt.localeCompare(a.unlockedAt));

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
        <div className="min-w-0">
          <p className="text-[26px] font-extrabold leading-none tracking-[-0.02em]">Poziom {overview.level}</p>
          <p className="mt-1.5 text-sm font-semibold text-muted [font-variant-numeric:tabular-nums]">{overview.xp} XP</p>
          <p className="mt-0.5 text-sm font-semibold text-accent-ink [text-wrap:balance]">
            {missingXp > 0 ? `Jeszcze ${missingXp} XP do poziomu ${overview.level + 1}` : `Poziom ${overview.level + 1} tuż-tuż`}
          </p>
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-2 text-center">
        {totalCourses !== undefined && completedCourses !== undefined && (
          <div className="rounded-xl bg-paper px-3 py-2.5">
            <dt className="text-xs font-semibold text-muted">Ukończone moduły</dt>
            <dd className="text-lg font-extrabold [font-variant-numeric:tabular-nums]">
              {completedCourses} z {totalCourses}
            </dd>
          </div>
        )}
        <div className={`rounded-xl bg-paper px-3 py-2.5 ${totalCourses === undefined ? 'col-span-2' : ''}`}>
          <dt className="text-xs font-semibold text-muted">Odznaki</dt>
          <dd className="text-lg font-extrabold [font-variant-numeric:tabular-nums]">{overview.badges.length}</dd>
        </div>
      </dl>

      {recent.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label="Ostatnie odznaki">
          {recent.slice(0, SHOWN_BADGES).map((badge) => {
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
          {recent.length > SHOWN_BADGES && (
            <li className="flex h-11 w-11 items-center justify-center rounded-full border border-border bg-paper text-xs font-bold text-muted">
              +{recent.length - SHOWN_BADGES}
            </li>
          )}
        </ul>
      )}

      <Link href="/courses/achievements" className="flex min-h-11 items-center font-semibold text-accent-ink hover:underline">
        {recent.length > 0 ? `Wszystkie osiągnięcia (${recent.length})` : 'Zobacz, co możesz zdobyć'}
      </Link>
    </Card>
  );
}
