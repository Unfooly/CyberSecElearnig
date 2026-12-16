import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import Button from './Button';
import Tabs from './Tabs';
import { Table, TableFooter, Tr, Td } from './Table';
import { RowList } from './RowList';
import { Pagination } from './ListControls';
import SegmentFilter from './SegmentFilter';

// Styl globalny D-314 („Linear/Vercel”): fiolet tylko na głównym CTA, aktywnej zakładce, fokusie pól i paskach postępu.
// Fioletowe tło, tekst albo ramka (obrys fokusu `focus-visible:outline-accent` jest dozwolony).
const PURPLE = /(?:^|\s)(?:hover:)?(?:bg|text|border)-accent/;
describe('D-314: hierarchia koloru przycisków', () => {
  it.each(['secondary', 'soft'] as const)('wariant %s jest neutralny: grafit z ramką 1 px, bez fioletu', (variant) => {
    render(<Button variant={variant}>Edytuj</Button>);
    const button = screen.getByRole('button', { name: 'Edytuj' });
    expect(button).toHaveClass('border-border', 'bg-surface', 'text-ink', 'hover:bg-hover');
    expect(button.className).not.toMatch(PURPLE);
  });

  it.each(['outline', 'subtle'] as const)('wariant %s (karty modułów, D-317) jest neutralny, bez fioletu', (variant) => {
    render(<Button variant={variant}>Zacznij</Button>);
    expect(screen.getByRole('button', { name: 'Zacznij' }).className).not.toMatch(PURPLE);
  });

  it('ghost bez fioletowego tekstu', () => {
    render(<Button variant="ghost">Anuluj</Button>);
    expect(screen.getByRole('button', { name: 'Anuluj' }).className).not.toMatch(PURPLE);
  });
});

describe('D-314: Tabs', () => {
  it('przyciski: aktywna z aria-pressed i fioletową kreską, klik zmienia zakładkę, licznik w nawiasie', () => {
    const onChange = vi.fn();
    render(
      <Tabs
        label="Widok przypisań"
        value="courses"
        onChange={onChange}
        items={[
          { key: 'paths', label: 'Ścieżki', count: 10 },
          { key: 'courses', label: 'Kursy', count: 70 },
        ]}
      />,
    );
    const active = screen.getByRole('button', { name: /Kursy/ });
    expect(active).toHaveAttribute('aria-pressed', 'true');
    expect(active).toHaveClass('after:bg-accent', 'text-ink');
    // Bez ujemnego marginesu - nawigacja z overflow-x-auto ucinałaby kreskę (review D-314).
    expect(active).not.toHaveClass('-mb-px');
    expect(active).toHaveTextContent('Kursy(70)');
    const other = screen.getByRole('button', { name: /Ścieżki/ });
    expect(other).toHaveAttribute('aria-pressed', 'false');
    expect(other).toHaveClass('text-muted');
    expect(other.className).not.toMatch(/after:bg-accent/);
    fireEvent.click(other);
    expect(onChange).toHaveBeenCalledWith('paths');
  });

  it('linki: aktywna z aria-current="page"', () => {
    render(
      <Tabs
        label="Ustawienia"
        value="org"
        items={[
          { key: 'org', label: 'Organizacja', href: '/dashboard/settings' },
          { key: 'notify', label: 'Powiadomienia', href: '/dashboard/settings/notifications' },
        ]}
      />,
    );
    expect(screen.getByRole('link', { name: 'Organizacja' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Powiadomienia' })).not.toHaveAttribute('aria-current');
  });
});

describe('D-314: tabele w jednej ramce', () => {
  it('Table: ramka 1 px z zaokrągleniem, stopka z licznikiem i stronicowaniem w tej samej ramce', () => {
    const { container } = render(
      <Table footer={<TableFooter summary="Wyświetlono 1-1 z 1" pagination={<Pagination page={1} pages={3} onPage={() => {}} label="Strony" />} />}>
        <tbody>
          <Tr>
            <Td>Wiersz</Td>
          </Tr>
        </tbody>
      </Table>,
    );
    const frame = container.firstElementChild!;
    expect(frame).toHaveClass('rounded-card', 'border', 'border-border');
    expect(frame).toContainElement(screen.getByText('Wyświetlono 1-1 z 1'));
    expect(frame).toContainElement(screen.getByRole('navigation', { name: 'Strony' }));
  });

  it('RowList: wiersze w jednej ramce z linią pod spodem (bez osobnych kart), stopka w ramce', () => {
    const { container } = render(
      <RowList
        label="Lista"
        rows={[{ id: 'a' }, { id: 'b' }]}
        rowKey={(row) => row.id}
        columns={[{ key: 'id', header: 'Id', cell: (row) => row.id }]}
        footer={<TableFooter summary="2 pozycje" />}
      />,
    );
    const frame = container.firstElementChild!;
    expect(frame).toHaveClass('rounded-card', 'border');
    const table = screen.getByRole('table');
    expect(table).not.toHaveClass('border-separate');
    const cell = screen.getByRole('cell', { name: 'a' });
    expect(cell).toHaveClass('border-b', 'border-border');
    expect(cell).not.toHaveClass('first:rounded-l-[10px]');
    expect(frame).toContainElement(screen.getByText('2 pozycje'));
  });

  it('RowList framed={false} (D-332): bez własnej ramki i bez zaokrąglonych nagłówków - lista w ramce strony', () => {
    const { container } = render(
      <RowList label="Lista" framed={false} rows={[{ id: 'a' }]} rowKey={(row) => row.id} columns={[{ key: 'id', header: 'Id', cell: (row) => row.id }]} />,
    );
    const wrapper = container.firstElementChild!;
    expect(wrapper).not.toHaveClass('rounded-card');
    expect(wrapper).not.toHaveClass('border');
    const header = screen.getByRole('columnheader', { name: 'Id' });
    expect(header).toHaveClass('bg-raised');
    expect(header.className).not.toMatch(/rounded/);
  });
});

describe('D-332: Tabs inline', () => {
  it('w pasku nad listą: bez własnej linii i odstępu; domyślnie z linią', () => {
    const items = [{ key: 'a', label: 'A' }, { key: 'b', label: 'B' }] as const;
    const { rerender } = render(<Tabs label="Zakładki" value="a" onChange={() => {}} items={items} inline />);
    const nav = screen.getByRole('navigation', { name: 'Zakładki' });
    expect(nav).not.toHaveClass('border-b');
    expect(nav).not.toHaveClass('mb-6');
    rerender(<Tabs label="Zakładki" value="a" onChange={() => {}} items={items} />);
    expect(screen.getByRole('navigation', { name: 'Zakładki' })).toHaveClass('border-b', 'mb-6');
  });
});

describe('D-342: Tabs accentActive', () => {
  it('aktywna zakładka z tekstem w fiolecie; domyślnie w kolorze treści', () => {
    const items = [{ key: 'a', label: 'A' }, { key: 'b', label: 'B' }] as const;
    const { rerender } = render(<Tabs label="Zakładki" value="a" onChange={() => {}} items={items} accentActive />);
    expect(screen.getByRole('button', { name: 'A' })).toHaveClass('text-accent-ink', 'after:bg-accent');
    expect(screen.getByRole('button', { name: 'B' })).toHaveClass('text-muted');
    rerender(<Tabs label="Zakładki" value="a" onChange={() => {}} items={items} />);
    expect(screen.getByRole('button', { name: 'A' })).toHaveClass('text-ink');
    expect(screen.getByRole('button', { name: 'A' })).not.toHaveClass('text-accent-ink');
  });
});

describe('D-314: stronicowanie i filtr bez fioletu', () => {
  it('Pagination (D-351): same strzałki z nazwą dla czytnika, bieżąca strona neutralna na szarym tle', () => {
    render(<Pagination page={2} pages={5} onPage={() => {}} label="Strony" />);
    expect(screen.getByRole('button', { name: 'Poprzednia strona' })).toHaveTextContent(/^$/);
    expect(screen.getByRole('button', { name: 'Następna strona' })).toHaveTextContent(/^$/);
    const current = screen.getByRole('button', { name: 'Strona 2' });
    expect(current).toHaveAttribute('aria-current', 'page');
    expect(current).toHaveClass('bg-hover', 'text-ink');
    expect(current.className).not.toMatch(PURPLE);
  });

  it('SegmentFilter: aktywny segment neutralny', () => {
    render(<SegmentFilter label="Status" value={null} onChange={() => {}} segments={[{ key: null, label: 'Wszystkie', count: 3 }]} />);
    const active = screen.getByRole('button', { name: /Wszystkie/ });
    expect(active).toHaveAttribute('aria-pressed', 'true');
    expect(active.className).not.toMatch(/accent-soft|accent-ink/);
  });
});
