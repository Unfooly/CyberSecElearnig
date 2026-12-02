import type { HTMLAttributes, ReactNode } from 'react';

// `card-surface` (globals.css, D-243): w ciemnym panelu tło i obrys z delikatnym gradientem akcentu; w jasnym motywie i na wydruku - bez zmian.
// Uwaga: w ciemnym panelu tła, obrysu ani hover karty nie nadpiszesz klasą w `className` (reguła 0,2,0 po utilities) - użyj własnego kontenera.
export default function Card({ className = '', ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={`card-surface rounded-card border border-border bg-surface shadow-card ${className}`} {...rest} />;
}

// Nagłówek karty z separatorem: tytuł po lewej, opcjonalna akcja po prawej.
export function CardHeader({ title, action, id }: { title: ReactNode; action?: ReactNode; id?: string }) {
  return (
    <div className="flex items-center justify-between border-b border-border px-5 py-[18px]">
      <h2 id={id} className="text-lg font-bold tracking-[-0.01em]">
        {title}
      </h2>
      {action}
    </div>
  );
}
