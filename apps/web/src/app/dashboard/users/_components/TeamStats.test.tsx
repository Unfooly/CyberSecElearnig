import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import TeamStats, { activeShare, departmentsPreview } from './TeamStats';

const departments = ['Zarząd', 'IT', 'Sprzedaż', 'HR', 'Obsługa', 'Księgowość', 'Logistyka'].map((name, index) => ({ id: `d${index}`, name }));

describe('TeamStats (D-329)', () => {
  it('udział aktywnych z jedną cyfrą po przecinku; pusta organizacja = brak udziału', () => {
    expect(activeShare({ total: 44, active: 41, invited: 3 })).toBe(93.2);
    expect(activeShare({ total: 3, active: 3, invited: 0 })).toBe(100);
    expect(activeShare({ total: 0, active: 0, invited: 0 })).toBeNull();
  });

  it('podgląd działów: pierwsze cztery nazwy, reszta jako „+N”', () => {
    expect(departmentsPreview(departments)).toBe('Zarząd, IT, Sprzedaż, HR +3');
    expect(departmentsPreview(departments.slice(0, 2))).toBe('Zarząd, IT');
    expect(departmentsPreview([])).toBe('');
  });

  it('cztery karty z liczbami; procent aktywnych w zielonej pigułce', () => {
    render(<TeamStats summary={{ total: 44, active: 41, invited: 3 }} departments={departments} />);
    expect(screen.getByRole('group', { name: 'Wszyscy pracownicy' })).toHaveTextContent('44');
    const active = screen.getByRole('group', { name: 'Aktywni' });
    expect(active).toHaveTextContent('41');
    expect(active).toHaveTextContent('93,2% wszystkich');
    expect(screen.getByRole('group', { name: 'Oczekujące zaproszenia' })).toHaveTextContent('3');
    expect(screen.getByRole('group', { name: 'Działy' })).toHaveTextContent('7Zarząd, IT, Sprzedaż, HR +3');
  });

  it('przed wczytaniem (albo przy błędzie): kreska zamiast liczby, bez pigułki i podglądu działów', () => {
    render(<TeamStats summary={null} departments={null} />);
    for (const name of ['Wszyscy pracownicy', 'Aktywni', 'Oczekujące zaproszenia', 'Działy']) {
      expect(screen.getByRole('group', { name })).toHaveTextContent('brak danych');
    }
    expect(screen.queryByText(/%/)).toBeNull();
  });

  it('zero oczekujących zaproszeń to „0”, nie kreska', () => {
    render(<TeamStats summary={{ total: 5, active: 5, invited: 0 }} departments={[]} />);
    expect(screen.getByRole('group', { name: 'Oczekujące zaproszenia' })).toHaveTextContent(/^Oczekujące zaproszenia0Brak niezaakceptowanych$/);
    expect(screen.getByRole('group', { name: 'Działy' })).toHaveTextContent(/^Działy0$/);
  });
});
