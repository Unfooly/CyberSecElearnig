import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import KpiCard from './KpiCard';

describe('KpiCard', () => {
  it('renderuje etykietę, wartość i jednostkę', () => {
    render(<KpiCard label="Aktywni użytkownicy" value="3" unit="/ 4" />);

    expect(screen.getByText('Aktywni użytkownicy')).toBeInTheDocument();
    expect(screen.getByText('/ 4')).toBeInTheDocument();
    expect(screen.getByText('3', { exact: false })).toBeInTheDocument();
  });

  it('pokazuje pasek postępu, gdy podano progress', () => {
    render(<KpiCard label="Ukończenie" value="78" unit="%" progress={{ value: 78 }} />);

    expect(screen.getByRole('progressbar', { name: 'Ukończenie' })).toHaveAttribute('aria-valuenow', '78');
  });

  it('placeholder ma przerywany border, pill "Moduł wkrótce" i nie ma paska', () => {
    const { container } = render(<KpiCard label="Klikalność phishingowa" value="Pojawi się po pierwszej kampanii" placeholder />);

    expect(screen.getByText('Moduł wkrótce')).toBeInTheDocument();
    expect(screen.getByText('Pojawi się po pierwszej kampanii')).toBeInTheDocument();
    expect(container.firstChild).toHaveClass('border-dashed');
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  });

  it('podpis: ostrzeżenie w ciemnym bursztynie, a opis bez oceny neutralny (nie zielony, D-223)', () => {
    const { rerender } = render(<KpiCard label="Zaległe szkolenia" value="9" hint="w 4 działach" hintTone="warn" />);
    expect(screen.getByText('w 4 działach')).toHaveClass('text-warning-ink');

    rerender(<KpiCard label="Zgłaszalność" value="40" hint="Zgłosiło wiadomość (90 dni)" />);
    expect(screen.getByText('Zgłosiło wiadomość (90 dni)')).toHaveClass('text-muted');
  });

  it('z href cała karta jest linkiem do listy, z której pochodzi liczba; valueTone=warn barwi wartość (D-223)', () => {
    render(<KpiCard label="Zaległe szkolenia" value="7" valueTone="warn" href="#status-pracownikow" />);

    const link = screen.getByRole('link', { name: /Zaległe szkolenia/ });
    expect(link).toHaveAttribute('href', '#status-pracownikow');
    expect(screen.getByText('7')).toHaveClass('text-warning-ink');
  });
});
