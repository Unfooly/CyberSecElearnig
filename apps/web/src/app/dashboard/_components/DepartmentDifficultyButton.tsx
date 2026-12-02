'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Gauge } from 'lucide-react';
import Button from '@/components/ui/Button';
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
      <Button variant="secondary" size="sm" icon={<Gauge size={15} aria-hidden="true" />} onClick={() => setOpen(true)}>
        Ustaw trudność symulacji
      </Button>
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
