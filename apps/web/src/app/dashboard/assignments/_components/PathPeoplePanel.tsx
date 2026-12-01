'use client';

import { useEffect, useState } from 'react';
import CertificateDownload from '@/components/CertificateDownload';
import Pill from '@/components/ui/Pill';
import type { LearningPathPerson } from '@/lib/assignment-types';

/** Osoby ze ścieżką (D-236): postęp „ukończone / wszystkie” i certyfikat ścieżki do pobrania, gdy komplet. */
export default function PathPeoplePanel({ pathId, pathName }: { pathId: string; pathName: string }) {
  const [people, setPeople] = useState<LearningPathPerson[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const response = await fetch(`/api/learning-paths/${encodeURIComponent(pathId)}/people`);
        const data = await response.json().catch(() => null);
        if (!active) return;
        if (!response.ok || !Array.isArray(data)) {
          setError(typeof data?.message === 'string' ? data.message : 'Nie udało się pobrać listy osób.');
          return;
        }
        setPeople(data as LearningPathPerson[]);
      } catch {
        if (active) setError('Nie udało się połączyć z serwerem.');
      }
    })();
    return () => {
      active = false;
    };
  }, [pathId]);

  if (error) {
    return (
      <p role="alert" className="text-sm text-danger">
        {error}
      </p>
    );
  }
  if (!people) {
    return (
      <p role="status" className="text-sm text-muted">
        Ładowanie…
      </p>
    );
  }
  if (people.length === 0) {
    // Ścieżki przypisane przed D-236 nie mają zapisów osób - ponowne przypisanie je tworzy (postęp kursów zostaje).
    return (
      <p className="text-sm text-muted">
        Nikt nie ma jeszcze tej ścieżki. Jeśli przypisano ją przed włączeniem certyfikatów ścieżek, przypisz ją ponownie, żeby śledzić postęp i
        certyfikaty - ukończone kursy się nie stracą.
      </p>
    );
  }

  return (
    <ul aria-label={`Osoby ze ścieżką: ${pathName}`} className="divide-y divide-border text-sm">
      {people.map((person) => {
        const label = person.name || person.email;
        return (
          <li key={person.enrollmentId} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <span className="min-w-0">
              <span className="block truncate font-semibold">{label}</span>
              {person.name && <span className="block truncate text-xs text-muted">{person.email}</span>}
            </span>
            {person.certificateReady ? (
              <CertificateDownload enrollmentId={person.enrollmentId} label="Certyfikat" accessibleName={`Pobierz certyfikat: ${label}`} />
            ) : (
              <Pill tone="off">
                Ukończone {person.completed} z {person.total}
              </Pill>
            )}
          </li>
        );
      })}
    </ul>
  );
}
