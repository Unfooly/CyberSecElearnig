'use client';

import { useState } from 'react';
import Button from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';

// Okno z formularzem do podglądu motywu (admin-theme-harness, D-237) - tylko zrzuty.
export default function HarnessModal() {
  const [open, setOpen] = useState(true);
  if (!open) return null;
  return (
    <Modal labelledBy="harness-modal-title" onClose={() => setOpen(false)} panelClassName="sm:max-w-md">
      <h2 id="harness-modal-title" className="mb-1 text-lg font-bold">
        Zaproś osobę
      </h2>
      <p className="mb-4 text-sm text-muted">Wyślemy zaproszenie na służbowy adres.</p>
      <label className="mb-1 block text-sm font-semibold" htmlFor="harness-email">
        E-mail
      </label>
      <input id="harness-email" className="mb-4 h-10 w-full rounded-btn border border-border-strong bg-surface px-3 text-ink" defaultValue="jan.nowak@firma-demo.test" />
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={() => setOpen(false)}>
          Anuluj
        </Button>
        <Button>Wyślij zaproszenie</Button>
      </div>
    </Modal>
  );
}
