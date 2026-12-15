'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import Pill from '@/components/ui/Pill';
import type { CourseCatalogItem } from '@/lib/courses-types';
import { LOCAL_CONTENT_BASE, contentAssetUrl } from '@/lib/content-assets';
import CourseCategoryIcon from './CourseCategoryIcon';
import CourseThumbnail from './CourseThumbnail';

// Katalog: kursy globalne, na które NIE mamy jeszcze przypisania (D-065) - „Zacznij moduł” tworzy WŁASNE, zawsze
// nieobowiązkowe przypisanie (POST /courses/:id/self-assign), potem wchodzi prosto do odtwarzacza (który i tak woła
// /start - patrz courses/[courseId]/page.tsx). Puste (wszystko już przypisane) = sekcja się nie renderuje.
export default function CourseCatalog({ courses, contentBase = LOCAL_CONTENT_BASE }: { courses: CourseCatalogItem[]; contentBase?: string }) {
  const router = useRouter();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [errorId, setErrorId] = useState<string | null>(null);

  if (courses.length === 0) return null;

  async function start(courseId: string) {
    setPendingId(courseId);
    setErrorId(null);
    try {
      const response = await fetch(`/api/courses/${courseId}/self-assign`, { method: 'POST' });
      if (!response.ok) {
        setErrorId(courseId);
        setPendingId(null);
        return;
      }
      router.push(`/courses/${courseId}`);
    } catch {
      setErrorId(courseId);
      setPendingId(null);
    }
  }

  return (
    // Karta katalogu (D-306): okładka na całą szerokość, tytuł, czas, jeden przycisk - karty „Twoje moduły” są od D-317 kompaktowe, bez
    // okładek; katalog zostaje z okładką, bo pokazuje kursy, których pracownik jeszcze nie zna. Bez zdania pod
    // nagłówkiem i bez opisu kursu (D-313) - „Opcjonalny” (to samo słowo co na karcie modułu, D-344) przy czasie mówi to samo krócej.
    <div>
      <h2 className="mb-4 text-[22px] font-bold tracking-[-0.015em]">Katalog</h2>

      <ul className="grid grid-cols-1 gap-[26px] sm:grid-cols-2 xl:grid-cols-3">
        {courses.map((course) => (
          <li key={course.courseId}>
            <Card className="flex h-full flex-col overflow-hidden">
              {contentAssetUrl(contentBase, course.thumbnail, 'image') ? (
                <div className="h-[150px] overflow-hidden bg-raised [&_img]:aspect-auto [&_img]:h-full [&_img]:rounded-none [&_img]:border-0">
                  <CourseThumbnail contentBase={contentBase} thumbnail={course.thumbnail} title={course.title} />
                </div>
              ) : (
                <div className="[&>div]:h-[150px] [&>div]:rounded-none">
                  <CourseCategoryIcon category={course.category} />
                </div>
              )}
              <div className="flex flex-1 flex-col gap-3 p-5">
                <h3 className="line-clamp-2 text-lg font-bold leading-snug tracking-[-0.01em]">{course.title}</h3>
                <div className="flex flex-wrap items-center gap-2.5 text-sm text-muted">
                  <span>{course.durationMinutes} min</span>
                  <Pill tone="off">Opcjonalny</Pill>
                </div>
                {errorId === course.courseId && (
                  <p role="alert" className="text-xs font-semibold text-danger">
                    Nie udało się rozpocząć modułu. Spróbuj ponownie.
                  </p>
                )}
                {/* Neutralny (D-339): jedyny pełny fiolet na stronie to „Kontynuuj/Zacznij moduł” na karcie „Aktualny moduł”. */}
                <Button
                  variant="outline"
                  className="mt-auto w-full"
                  disabled={pendingId === course.courseId}
                  aria-label={pendingId === course.courseId ? undefined : `Zacznij moduł: ${course.title}`}
                  onClick={() => start(course.courseId)}
                >
                  {pendingId === course.courseId ? 'Rozpoczynanie…' : 'Zacznij moduł'}
                </Button>
              </div>
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}
