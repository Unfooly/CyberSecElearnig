'use client';

import { useId, useState } from 'react';
import type { ContentBlock } from '@/lib/courses-types';
import { useBarAction, useHasBarAction } from '../player/bar-action';

// Wspólna logika dla QuizBlock i BranchingScenarioBlock - identyczny
// mechanizm UI (prompt + jednokrotny wybór), różni się tylko copy
// (nagłówek, tekst przycisku), więc nie duplikujemy całego komponentu.
export default function SingleChoiceBlock({
  block,
  onSubmit,
  disabled,
  heading,
  submitLabel,
  groupName,
}: {
  block: ContentBlock;
  onSubmit: (answer: number) => void;
  disabled: boolean;
  heading: string;
  submitLabel: string;
  groupName: string;
}) {
  const [selected, setSelected] = useState<number | null>(null);
  const promptId = useId();
  const options = block.options ?? [];
  // Przycisk wyboru w miejscu „Dalej” (D-187); własny tylko bez paska odtwarzacza.
  const inBar = useHasBarAction();
  useBarAction({ label: submitLabel, enabled: selected !== null && !disabled, run: () => selected !== null && onSubmit(selected) });

  return (
    <div>
      <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted">{heading}</p>
      <p id={promptId} className="mb-4 text-lg text-ink">
        {block.prompt}
      </p>

      {/* aria-labelledby zamiast duplikującego treść <legend> - prompt jest
          już widoczny powyżej, nie trzeba go powtarzać dla czytników ekranu. */}
      <fieldset className="space-y-2" disabled={disabled} aria-labelledby={promptId}>
        {options.map((option, index) => (
          <label
            key={index}
            className="flex cursor-pointer items-center gap-3 rounded border border-border px-3 py-2 text-ink hover:bg-hover"
          >
            <input
              type="radio"
              name={groupName}
              checked={selected === index}
              onChange={() => setSelected(index)}
            />
            <span>{option.text}</span>
          </label>
        ))}
      </fieldset>

      {!inBar && (
        <button
          type="button"
          disabled={selected === null || disabled}
          onClick={() => selected !== null && onSubmit(selected)}
          className="mt-4 rounded bg-ink px-4 py-2 text-sm font-medium text-paper hover:bg-ink-2 disabled:opacity-50"
        >
          {submitLabel}
        </button>
      )}
    </div>
  );
}
