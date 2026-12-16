'use client';

import { useState } from 'react';
import Button from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';
import type { Campaign } from '@/lib/phishing-types';
import { untrustedText } from '@/lib/untrusted-text';

/** Potwierdzenie anulowania kampanii z menu wiersza listy (D-353) - ta sama akcja co w szczegółach kampanii, nieodwracalna. */
export default function CancelCampaignModal({ campaign, onClose, onCancelled }: { campaign: Campaign; onClose: () => void; onCancelled: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function cancel() {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/phishing/campaigns/${campaign.id}/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        setError(typeof data?.message === 'string' ? data.message : 'Nie udało się anulować kampanii.');
        return;
      }
      onCancelled();
    } catch {
      setError('Nie udało się połączyć z serwerem. Spróbuj ponownie później.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal labelledBy="cancel-campaign-title" onClose={onClose}>
      <h2 id="cancel-campaign-title" className="text-lg font-bold tracking-[-0.01em]">
        Anulować kampanię?
      </h2>
      <p className="mt-2 text-sm [overflow-wrap:anywhere]">
        <bdi>{untrustedText(campaign.name)}</bdi>
      </p>
      <p className="mt-2 text-sm text-muted">Niewysłane wiadomości nie zostaną wysłane. Tego nie da się cofnąć.</p>
      {error && (
        <p role="alert" className="mt-4 rounded-btn bg-danger-soft px-3 py-2 text-sm text-danger-ink">
          {error}
        </p>
      )}
      <div className="mt-5 flex flex-wrap gap-2 sm:justify-end [&>*]:flex-1 sm:[&>*]:flex-none">
        <Button variant="secondary" onClick={onClose} disabled={busy}>
          Nie, zostaw
        </Button>
        <Button variant="danger" onClick={() => void cancel()} disabled={busy}>
          {busy ? 'Anulowanie…' : 'Tak, anuluj kampanię'}
        </Button>
      </div>
    </Modal>
  );
}
