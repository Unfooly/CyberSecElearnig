'use client';

import { useEffect } from 'react';
import type { ContentBlock } from '@/lib/courses-types';
import { useCompleteHint } from '../player/hints';
import { SimpleMarkdown } from '../simple-markdown';

// Blok narracyjny (schemaVersion 4): sam tekst, bez interakcji poza "Dalej" - w przeciwieństwie do SUMMARY może wystąpić wielokrotnie,
// w dowolnym miejscu modułu (np. wprowadzenie do sceny). Reakcja (podpowiedź) na ukończenie (reactions.complete) odpala się od razu po
// zamontowaniu: blok nie ma nic do "pokrycia" (patrz player/hints.tsx, useCompleteHint). "Dalej" jest wyłącznie w pasku powłoki
// (bez osobnego przycisku tutaj), gotowe od razu po zamontowaniu - patrz ExploreFooter.
export default function NarrativeBlock({
  block,
  onSubmit,
  onReady,
  review = false,
}: {
  block: ContentBlock;
  onSubmit: () => void;
  /** Zgłasza gotowość do "Dalej" w pasku powłoki - CoursePlayer woła zwróconą funkcję zamiast osobnego "Kontynuuj". */
  onReady: (submit: (() => void) | null) => void;
  review?: boolean;
}) {
  useCompleteHint(block.reactions?.complete, true, review);

  useEffect(() => {
    if (review) return;
    onReady(() => onSubmit());
    // onReady/onSubmit celowo poza deps - patrz wyjaśnienie w SceneHotspotsBlock.tsx (remount przez `key` na zmianę bloku, nie "stabilność").
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [review]);

  // Ekran z ilustracją (D-205, jak w nagraniach): duży tytuł w kolorze marki i większy tekst obok dużej ilustracji. Także w podglądzie
  // „Wstecz” (D-215, uwaga właściciela 2026-11-28) - ten sam wygląd co przy pierwszym obejrzeniu.
  const featured = Boolean(block.illustration);
  // Ilustracja na cały obszar (D-210): tekst na grafitowym panelu - jasny tytuł (fiolet marki rozjaśniony) i biały tekst.
  const onPhoto = featured && block.illustrationLayout === 'cover';
  return (
    <div>
      {block.title && (
        <p
          className={
            onPhoto
              ? 'mb-3 text-xl font-extrabold leading-tight tracking-[-0.01em] text-[#C9C2FF] sm:text-[1.75rem]'
              : featured
                ? 'mb-4 text-2xl font-extrabold leading-tight tracking-[-0.01em] text-accent-ink sm:text-[2rem]'
                : 'mb-3 text-lg font-medium text-slate-900'
          }
        >
          {block.title}
        </p>
      )}
      {block.text && (
        <div
          className={
            onPhoto
              ? 'space-y-3 text-base leading-relaxed text-white sm:text-lg'
              : featured
                ? 'space-y-3 text-base leading-relaxed text-slate-800 sm:text-lg'
                : 'space-y-2 text-slate-800'
          }
        >
          <SimpleMarkdown text={block.text} />
        </div>
      )}
    </div>
  );
}
