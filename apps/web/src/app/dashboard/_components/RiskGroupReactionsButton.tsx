'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight } from '@/components/icons';
import { CARD_LINK } from './DashCard';
import type { ReactionHistoryEntry, RiskGroupReactions } from '@/lib/risk-group-reactions';
import RiskGroupReactionsDialog from './RiskGroupReactionsDialog';

// Przycisk „Reakcje automatyczne” w karcie „Grupy ryzyka” (D-244). Po zapisie odświeża dane strony (router.refresh), żeby znaczniki „auto”
// przy grupach pokazały nowy stan. `initialData`/`initialHistory`/`defaultOpen` - tylko podgląd /dev/dashboard-harness.
export default function RiskGroupReactionsButton({
  timezone,
  initialData,
  initialHistory,
  defaultOpen = false,
}: {
  timezone?: string;
  initialData?: RiskGroupReactions;
  initialHistory?: ReactionHistoryEntry[];
  defaultOpen?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(defaultOpen);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={CARD_LINK}>
        Reakcje automatyczne
        <ArrowRight aria-hidden="true" size={15} strokeWidth={2} />
      </button>
      {open && (
        <RiskGroupReactionsDialog
          timezone={timezone}
          initialData={initialData}
          initialHistory={initialHistory}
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
