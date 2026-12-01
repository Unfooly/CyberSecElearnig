import { describe, it, expect, afterEach } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import MyLearningPaths from './MyLearningPaths';
import type { MyLearningPath } from '@/lib/assignment-types';

const path = (overrides: Partial<MyLearningPath> = {}): MyLearningPath => ({
  enrollmentId: 'e1',
  pathName: 'Onboarding',
  completed: 1,
  total: 2,
  courses: [
    { title: 'Łańcuszek', durationMinutes: 12, completed: true },
    { title: 'Na skróty', durationMinutes: 8, completed: false },
  ],
  certificateReady: false,
  ...overrides,
});

describe('MyLearningPaths (D-236)', () => {
  afterEach(cleanup);

  it('ścieżka w toku: postęp, stan kursów dla czytnika, bez przycisku certyfikatu', () => {
    render(<MyLearningPaths paths={[path()]} />);
    expect(screen.getByRole('heading', { name: 'Twoje ścieżki szkoleń' })).toBeInTheDocument();
    expect(screen.getByText('Ukończone 1 z 2')).toBeInTheDocument();
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Łańcuszek - ukończony', 'Na skróty - do zrobienia']);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.getByText('Certyfikat będzie dostępny po ukończeniu wszystkich kursów ścieżki.')).toBeInTheDocument();
  });

  it('komplet - przycisk certyfikatu ścieżki', () => {
    render(<MyLearningPaths paths={[path({ completed: 2, certificateReady: true })]} />);
    expect(screen.getByRole('button', { name: 'Pobierz certyfikat: Onboarding' })).toBeInTheDocument();
  });

  it('bez ścieżek - bez sekcji', () => {
    const { container } = render(<MyLearningPaths paths={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
