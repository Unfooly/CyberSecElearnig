'use client';

import { useState } from 'react';
import { Award, BookOpenCheck, MailWarning } from '@/components/icons';
import Card from '@/components/ui/Card';
import Button from '@/components/ui/Button';
import { contentAssetUrl } from '@/lib/content-assets';
import { formatDayHeading, zonedDayKey } from '@/lib/datetime';
import { achievementImage, activityPageOf, type ActivityItem, type ActivityPage } from '@/lib/gamification-types';

const TYPE_LABEL: Record<ActivityItem['type'], string> = {
  BADGE: 'Odznaka',
  MODULE_COMPLETED: 'Moduł ukończony',
  SIMULATION_REPORTED: 'Zgłoszona symulacja',
};

function Thumbnail({ item, contentBase }: { item: ActivityItem; contentBase: string }) {
  if (item.type === 'BADGE') {
    const image = achievementImage(item.icon);
    return (
      <span className="grid h-14 w-16 shrink-0 place-items-center" aria-hidden="true">
        {image ? (
          // eslint-disable-next-line @next/next/no-img-element -- statyczna grafika z public/achievements (D-261)
          <img src={image} alt="" className="h-11 w-11 object-contain" />
        ) : (
          <Award size={24} className="text-warning-ink" />
        )}
      </span>
    );
  }
  if (item.type === 'MODULE_COMPLETED') {
    const url = contentAssetUrl(contentBase, item.thumbnail, 'image');
    return url ? (
      // eslint-disable-next-line @next/next/no-img-element -- okładka modułu z serwera treści (jak CourseThumbnail)
      <img src={url} alt="" className="h-14 w-16 shrink-0 rounded-lg object-cover" />
    ) : (
      <span className="grid h-14 w-16 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent-ink" aria-hidden="true">
        <BookOpenCheck size={24} />
      </span>
    );
  }
  return (
    <span className="grid h-14 w-16 shrink-0 place-items-center rounded-lg bg-success-soft text-success-ink" aria-hidden="true">
      <MailWarning size={24} />
    </span>
  );
}

// Oś czasu „Działania” wg makiety „osiągnięcia” (D-307, D-308): zdarzenia z GET /gamification/activity pogrupowane po dniach („Dziś”,
// „3 grudnia”), każde z miniaturą, typem, tytułem i +XP; „Pokaż starsze” dociąga następną stronę przez BFF. „Nowy poziom” nie ma daty
// w systemie - nie występuje. `now` z renderu serwera: „Dziś” to ten sam dzień po obu stronach hydracji.
export default function ActivityTimeline({ initial, contentBase, now }: { initial: ActivityPage | null; contentBase: string; now: string }) {
  const [items, setItems] = useState<ActivityItem[]>(initial?.items ?? []);
  const [cursor, setCursor] = useState<string | null>(initial?.nextCursor ?? null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nowDate = new Date(now);

  async function loadOlder() {
    if (!cursor || loading) return;
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`/api/gamification/activity?before=${encodeURIComponent(cursor)}`);
      const page = response.ok ? activityPageOf(await response.json().catch(() => null)) : null;
      if (!page) {
        setError('Nie udało się wczytać starszych działań. Spróbuj ponownie.');
        return;
      }
      setItems((current) => [...current, ...page.items.filter((item) => !current.some((existing) => existing.key === item.key))]);
      setCursor(page.nextCursor);
    } catch {
      setError('Nie udało się połączyć z serwerem. Spróbuj ponownie później.');
    } finally {
      setLoading(false);
    }
  }

  // Grupy po kluczu dnia (Map zachowuje kolejność pierwszego wystąpienia) - jeden dzień to jedna sekcja nawet przy nieposortowanych danych.
  const byDay = new Map<string, { day: string; heading: string; items: ActivityItem[] }>();
  for (const item of items) {
    const day = zonedDayKey(item.at);
    const group = byDay.get(day);
    if (group) group.items.push(item);
    else byDay.set(day, { day, heading: formatDayHeading(item.at, nowDate), items: [item] });
  }
  const days = [...byDay.values()];

  return (
    <Card className="p-6">
      <section aria-labelledby="activity-heading">
        <h2 id="activity-heading" className="text-lg font-bold tracking-[-0.01em]">
          Działania
        </h2>
        {initial === null ? (
          <p role="alert" className="mt-4 text-sm text-muted">
            Nie udało się wczytać działań. Spróbuj odświeżyć stronę za chwilę.
          </p>
        ) : items.length === 0 ? (
          <p className="mt-4 text-sm text-muted">Tu pojawią się ukończone moduły, zdobyte odznaki i zgłoszone symulacje.</p>
        ) : (
          <div className="mt-4 space-y-5">
            {days.map((group) => (
              <section key={group.day} aria-labelledby={`activity-day-${group.day}`}>
                <h3 id={`activity-day-${group.day}`} className="mb-2.5 text-[13px] font-semibold text-muted">
                  {group.heading}
                </h3>
                <ul className="space-y-2.5">
                  {group.items.map((item) => (
                    <li key={item.key} className="flex items-center gap-4 rounded-xl bg-paper p-3 pr-4" data-testid="activity-item">
                      <Thumbnail item={item} contentBase={contentBase} />
                      <div className="min-w-0 flex-1">
                        <p className="text-[13px] font-semibold text-accent-ink">{TYPE_LABEL[item.type]}</p>
                        <p className="line-clamp-2 break-words font-bold leading-snug">{item.type === 'SIMULATION_REPORTED' ? 'Podejrzany mail zgłoszony' : item.title}</p>
                      </div>
                      {item.xp !== null && <span className="shrink-0 text-sm font-extrabold [font-variant-numeric:tabular-nums]">+{item.xp} XP</span>}
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
        {error && (
          <p role="alert" className="mt-4 rounded-btn bg-danger-soft px-3 py-2 text-sm font-semibold text-danger-ink">
            {error}
          </p>
        )}
        {cursor && (
          <Button variant="soft" className="mt-5 w-full aria-disabled:opacity-50" onClick={loadOlder} aria-disabled={loading || undefined}>
            {loading ? 'Wczytywanie…' : 'Pokaż starsze'}
          </Button>
        )}
      </section>
    </Card>
  );
}
