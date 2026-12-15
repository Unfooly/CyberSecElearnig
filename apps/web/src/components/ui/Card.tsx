import type { HTMLAttributes, ReactNode } from 'react';

// `card-surface` (globals.css, D-257): w ciemnym panelu płaskie tło z rozjaśnieniem w lewym górnym rogu; w jasnym motywie i na wydruku -
// bez zmian. Uwaga: w ciemnym panelu tła karty nie nadpiszesz klasą `bg-*` w `className` (reguła 0,2,0 po utilities) - użyj własnego
// kontenera. Obrys i cień można nadpisać klasą.
// `highlight` - karta wyróżniona (D-257): obrys liliowy 35% i poświata; jedna z trzech rzeczy, które w panelu świecą.
// Promień wyłącznie z tokenu `rounded-card` (D-343: w panelu 8 px, jeden promień kart na całym ekranie; wariant 16 px z D-342 usunięty).
export default function Card({ className = '', highlight = false, ...rest }: HTMLAttributes<HTMLDivElement> & { highlight?: boolean }) {
  const tone = highlight ? 'border-lilac/35 shadow-glow-card' : 'border-border shadow-card';
  return <div className={`card-surface rounded-card border bg-surface ${tone} ${className}`} {...rest} />;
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
