import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import CoursesError from './error';

const refreshMock = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: refreshMock, push: vi.fn() }) }));

describe('CoursesError (D-225)', () => {
  it('komunikat w stylu aplikacji bez szczegółów błędu; „Spróbuj ponownie” odświeża dane i resetuje segment; link do szkoleń', () => {
    const reset = vi.fn();
    render(<CoursesError error={new Error('ECONNREFUSED 10.0.0.5:3001')} reset={reset} />);

    expect(screen.getByRole('alert')).toHaveTextContent('Coś poszło nie tak');
    expect(screen.queryByText(/ECONNREFUSED/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Spróbuj ponownie' }));
    expect(refreshMock).toHaveBeenCalled();
    expect(reset).toHaveBeenCalled();
    expect(screen.getByRole('link', { name: 'Wróć do szkoleń' })).toHaveAttribute('href', '/courses');
  });
});
