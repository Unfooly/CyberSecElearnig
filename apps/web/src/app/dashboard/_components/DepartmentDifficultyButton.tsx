'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, RotateCw } from '@/components/icons';
import { CARD_LINK } from './DashCard';
import type { DepartmentWithDifficulty } from '@/lib/simulation-difficulty';
import DepartmentDifficultyDialog from './DepartmentDifficultyDialog';

// Przycisk „Ustaw trudność symulacji” w karcie „Działy” (D-242). Po zapisie odświeża dane strony (router.refresh), żeby kolumna
// „Trudność symulacji” pokazała nowe wartości. `initialDepartments`/`defaultOpen` - tylko podgląd /dev/dashboard-harness.
export default function DepartmentDifficultyButton({
  initialDepartments,
  defaultOpen = false,
}: {
  initialDepartments?: DepartmentWithDifficulty[];
  defaultOpen?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(defaultOpen);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={CARD_LINK}>
        <RotateCw aria-hidden="true" size={15} strokeWidth={2} />
        Ustaw trudność symulacji
        <ArrowRight aria-hidden="true" size={15} strokeWidth={2} />
      </button>
      {open && (
        <DepartmentDifficultyDialog
          initialDepartments={initialDepartments}
          onClose={() => setOpen(false)}
          onSaved={() => {
            setOpen(false);
            router.refresh();
          }}
        />
      )}
    </>
  );
}
