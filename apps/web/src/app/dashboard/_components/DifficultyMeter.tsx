import { DIFFICULTY_LABEL, difficultyLevel, SIMULATION_DIFFICULTIES, type SimulationDifficulty } from '@/lib/simulation-difficulty';

// Miernik trudności symulacji (D-242): 4 segmenty, wypełnione = poziom (Łagodna 1 … Bardzo trudna 4). Poziom różni się kształtem
// (segment wypełniony vs sam obrys), nie tylko kolorem, i zawsze stoi obok niego tekst (WCAG 1.4.1). Segmenty są ukryte przed czytnikiem -
// czytnik dostaje „Trudność symulacji: Trudna”.
export default function DifficultyMeter({ difficulty }: { difficulty: SimulationDifficulty }) {
  const level = difficultyLevel(difficulty);
  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap">
      <span className="flex items-center gap-[3px]" aria-hidden="true" data-testid="difficulty-meter">
        {SIMULATION_DIFFICULTIES.map((_, index) => (
          <span
            key={index}
            data-filled={index < level ? 'true' : 'false'}
            className={`block h-3.5 w-[6px] rounded-[2px] ${index < level ? 'bg-warning' : 'border border-border-strong'}`}
          />
        ))}
      </span>
      <span>
        <span className="sr-only">Trudność symulacji: </span>
        {DIFFICULTY_LABEL[difficulty]}
      </span>
    </span>
  );
}
