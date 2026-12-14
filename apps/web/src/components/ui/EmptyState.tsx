import type { IconComponent } from '@/components/icons';
import type { ReactNode } from 'react';

// Ikona 28 px (UIcons Bold Rounded, D-327) w kółku accent-soft, jeden nagłówek, jedno zdanie,
// opcjonalny jeden przycisk primary (przekazywany jako `action`).
export default function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  headingLevel = 3,
}: {
  icon: IconComponent;
  title: string;
  description: string;
  action?: ReactNode;
  /** 2, gdy pusty stan stoi wprost pod tytułem strony (h1) - bez przeskoku poziomów nagłówków. */
  headingLevel?: 2 | 3;
}) {
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-full bg-accent-soft text-accent-ink">
        <Icon size={28} strokeWidth={2} aria-hidden="true" />
      </span>
      <Heading className="text-base font-bold">{title}</Heading>
      <p className="max-w-sm leading-relaxed text-muted">{description}</p>
      {action}
    </div>
  );
}
