'use client';

import { Download, Printer } from 'lucide-react';
import Button, { ButtonLink } from '@/components/ui/Button';

// Przyciski raportu dla zarządu. CSV to zwykły link do BFF-proxy (cookie httpOnly jedzie z przeglądarką); „Raport dla zarządu” = systemowy
// druk strony („Zapisz jako PDF”) - style @media print w globals.css chowają nawigację i przyciski i wymuszają jasny motyw (D-237).
export default function ReportActions() {
  return (
    <>
      <ButtonLink href="/api/dashboard/export" download variant="secondary" size="sm" icon={<Download size={16} strokeWidth={2.2} aria-hidden="true" />}>
        CSV
      </ButtonLink>
      <Button size="sm" onClick={() => window.print()} icon={<Printer size={16} strokeWidth={2.2} aria-hidden="true" />}>
        Raport dla zarządu
      </Button>
    </>
  );
}
