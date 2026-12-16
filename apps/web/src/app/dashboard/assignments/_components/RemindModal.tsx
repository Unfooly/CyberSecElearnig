'use client';

import { useState } from 'react';
import Button from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';
import { plural } from '@/lib/plural';
import type { CourseAssignmentOverview, ManualReminderResult } from '@/lib/assignment-types';

/** Podsumowanie zlecenia wysyłki (komunikat nad listą). */
export function reminderSummary({ recipients, alreadyToday, unreachable }: ManualReminderResult): string {
  const people = (count: number) => `${count} ${plural(count, 'osoba', 'osoby', 'osób')}`;
  const parts = [
    recipients > 0 ? `Wysyłamy przypomnienie do ${recipients} ${plural(recipients, 'osoby', 'osób', 'osób')}.` : 'Nie ma do kogo wysłać przypomnienia.',
  ];
  if (alreadyToday > 0) parts.push(`${people(alreadyToday)} ${plural(alreadyToday, 'dostała', 'dostały', 'dostało')} je już dziś.`);
  if (unreachable > 0) parts.push(`${people(unreachable)} nie ${plural(unreachable, 'może', 'mogą', 'może')} dostać maila (konto nieaktywne albo niepotwierdzony e-mail).`);
  return parts.join(' ');
}

/** Potwierdzenie przypomnienia o zaległych szkoleniach (D-352): wysyłka maili do ludzi nie może iść po jednym przypadkowym kliknięciu. */
export default function RemindModal({
  courses,
  onClose,
  onSent,
}: {
  /** Kursy, których dotyczy przypomnienie; null = wszystkie. */
  courses: readonly CourseAssignmentOverview[] | null;
  onClose: () => void;
  onSent: (result: ManualReminderResult) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  async function send() {
    setSending(true);
    setError(null);
    try {
      const response = await fetch('/api/course-assignments/reminders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(courses ? { courseIds: courses.map((course) => course.courseId) } : {}),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        setError(typeof data?.message === 'string' ? data.message : 'Nie udało się wysłać przypomnień.');
        return;
      }
      onSent(data as ManualReminderResult);
    } catch {
      setError('Nie udało się połączyć z serwerem. Spróbuj ponownie.');
    } finally {
      setSending(false);
    }
  }

  return (
    <Modal labelledBy="remind-title" onClose={onClose}>
      <h2 id="remind-title" className="text-lg font-bold tracking-[-0.01em]">
        Wyślij przypomnienie
      </h2>
      <p className="mt-2 text-sm">
        {courses === null
          ? 'Mail dostaną wszystkie osoby, które mają szkolenie po terminie.'
          : courses.length === 1
            ? `Mail dostaną osoby po terminie z kursem „${courses[0].title}”.`
            : `Mail dostaną osoby po terminie z co najmniej jednym z ${courses.length} zaznaczonych kursów.`}
      </p>
      <p className="mt-2 text-sm text-muted">
        Każda osoba dostaje jeden mail z listą wszystkich swoich zaległych szkoleń, najwyżej raz dziennie.
      </p>
      {error && (
        <p role="alert" className="mt-4 rounded-btn bg-danger-soft px-3 py-2 text-sm text-danger-ink">
          {error}
        </p>
      )}
      <div className="mt-5 flex flex-wrap gap-2 sm:justify-end [&>*]:flex-1 sm:[&>*]:flex-none">
        <Button variant="ghost" onClick={onClose}>
          Anuluj
        </Button>
        <Button disabled={sending} onClick={() => void send()}>
          {sending ? 'Wysyłanie…' : 'Wyślij'}
        </Button>
      </div>
    </Modal>
  );
}
