import UiProgressBar from '@/components/ui/ProgressBar';

/** Podpis „x / y bloków” - osobno, bo karta modułu (D-260) pokazuje go w wierszu z czasem i statusem, nad paskiem. */
export const blocksCaption = (currentBlockIndex: number, totalBlocks: number) => `${currentBlockIndex} / ${totalBlocks} bloków`;

// Postęp kursu liczony w blokach (nie w procentach) - pasek to wspólny
// components/ui/ProgressBar, tu tylko przeliczenie i podpis "x / y bloków".
// `label` - dostępna nazwa paska (B-190: bez niej czytnik słyszał tylko „pasek postępu”).
// `caption={false}` - sam pasek (podpis pokazuje wołający); `thick` - pasek 8 px.
export default function ProgressBar({
  currentBlockIndex,
  totalBlocks,
  label = 'Postęp kursu',
  caption = true,
  thick = false,
}: {
  currentBlockIndex: number;
  totalBlocks: number;
  label?: string;
  caption?: boolean;
  thick?: boolean;
}) {
  if (totalBlocks <= 0) {
    return null;
  }

  const percent = Math.min(100, Math.max(0, Math.round((currentBlockIndex / totalBlocks) * 100)));

  return (
    <div>
      <UiProgressBar value={percent} label={label} thick={thick} />
      {caption && <p className="mt-1.5 text-xs font-semibold text-muted">{blocksCaption(currentBlockIndex, totalBlocks)}</p>}
    </div>
  );
}
