'use client';

import { Printer } from '@/components/icons';
import Button from '@/components/ui/Button';

// Systemowy druk strony („Zapisz jako PDF”) - style @media print w globals.css chowają nawigację i przyciski i wymuszają jasny motyw (D-237).
export default function PrintButton({ label = 'Drukuj / zapisz PDF' }: { label?: string }) {
  return (
    <Button size="sm" onClick={() => window.print()} icon={<Printer size={16} strokeWidth={2.2} aria-hidden="true" />}>
      {label}
    </Button>
  );
}
