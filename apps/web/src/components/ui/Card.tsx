import type { HTMLAttributes, ReactNode } from 'react';

// `card-surface` (globals.css, D-257): w ciemnym panelu płaskie tło z rozjaśnieniem w lewym górnym rogu; w jasnym motywie i na wydruku -
// bez zmian. Uwaga: w ciemnym panelu tła karty nie nadpiszesz klasą `bg-*` w `className` (reguła 0,2,0 po utilities) - użyj własnego
// kontenera. Obrys i cień można nadpisać klasą.
// `highlight` - karta wyróżniona (D-257): obrys liliowy 35% i poświata; jedna z trzech rzeczy, które w panelu świecą.
// `radius="2xl"` - promień 16 px widoków w nowej skali (Dashboard D-342), zamiast tokenu `rounded-card` (w panelu saas 12 px). Osobny
// wariant, bo klasy `rounded-*` w `className` nie wygrywają z `rounded-card` (stoi w CSS później).
export default function Card({
  className = '',
  highlight = false,
  radius = 'card',
  ...rest
}: HTMLAttributes<HTMLDivElement> & { highlight?: boolean; radius?: 'card' | '2xl' }) {
  const tone = highlight ? 'border-lilac/35 shadow-glow-card' : 'border-border shadow-card';
  return <div className={`card-surface ${radius === '2xl' ? 'rounded-2xl' : 'rounded-card'} border bg-surface ${tone} ${className}`} {...rest} />;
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
