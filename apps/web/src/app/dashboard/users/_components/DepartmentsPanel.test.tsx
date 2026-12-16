import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import DepartmentsPanel from './DepartmentsPanel';

const departments = [
  { id: 'd1', name: 'IT', people: 3 },
  { id: 'd2', name: 'HR', people: 0 },
];

function setup(reply: { ok: boolean; body: unknown }, list: typeof departments | null = departments, failed = false) {
  const fetchMock = vi.fn((_url: string, _init?: RequestInit) => Promise.resolve({ ok: reply.ok, json: async () => reply.body }));
  vi.stubGlobal('fetch', fetchMock);
  const onChanged = vi.fn();
  const onRetry = vi.fn();
  render(<DepartmentsPanel departments={list} failed={failed} onRetry={onRetry} onChanged={onChanged} />);
  return { fetchMock, onChanged, onRetry };
}
const openMenu = (name: string) => fireEvent.click(screen.getByRole('button', { name: `Akcje: ${name}` }));

describe('DepartmentsPanel (D-351)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('lista z liczbą osób; usunąć można tylko pusty dział', () => {
    setup({ ok: true, body: [] });
    expect(screen.getByText('IT').closest('tr')).toHaveTextContent('3 osoby');
    expect(screen.getByText('HR').closest('tr')).toHaveTextContent('0 osób');
    openMenu('IT');
    expect(screen.getByRole('menuitem', { name: 'Usuń (dział ma osoby)' })).toHaveAttribute('aria-disabled', 'true');
  });

  it('nowy dział: POST z przyciętą nazwą, lista z odpowiedzi trafia do rodzica, okno się zamyka', async () => {
    const next = [...departments, { id: 'd3', name: 'Logistyka', people: 0 }];
    const { fetchMock, onChanged } = setup({ ok: true, body: next });
    fireEvent.click(screen.getByRole('button', { name: 'Dodaj dział' }));
    const dialog = screen.getByRole('dialog', { name: 'Nowy dział' });
    fireEvent.submit(dialog.querySelector('form')!);
    expect(screen.getByRole('alert')).toHaveTextContent('Podaj nazwę działu.');
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Nazwa działu'), { target: { value: ' Logistyka ' } });
    fireEvent.submit(dialog.querySelector('form')!);
    await waitFor(() => expect(onChanged).toHaveBeenCalledWith(next));
    expect(fetchMock).toHaveBeenCalledWith('/api/users/departments', expect.objectContaining({ method: 'POST', body: JSON.stringify({ name: 'Logistyka' }) }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('zmiana nazwy: zajęta nazwa zostawia okno z komunikatem API', async () => {
    const { fetchMock, onChanged } = setup({ ok: false, body: { message: 'Dział o tej nazwie już istnieje.' } });
    openMenu('HR');
    fireEvent.click(screen.getByRole('menuitem', { name: 'Zmień nazwę' }));
    fireEvent.change(screen.getByLabelText('Nazwa działu'), { target: { value: 'IT' } });
    fireEvent.click(screen.getByRole('button', { name: 'Zapisz' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Dział o tej nazwie już istnieje.');
    expect(fetchMock).toHaveBeenCalledWith('/api/users/departments/d2', expect.objectContaining({ method: 'PATCH' }));
    expect(onChanged).not.toHaveBeenCalled();
  });

  it('usunięcie wymaga potwierdzenia; po nim fokus na komunikacie', async () => {
    const { fetchMock, onChanged } = setup({ ok: true, body: [departments[0]] });
    openMenu('HR');
    fireEvent.click(screen.getByRole('menuitem', { name: 'Usuń' }));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Anuluj' })).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Anuluj' }));
    expect(screen.getByRole('button', { name: 'Akcje: HR' })).toHaveFocus();
    openMenu('HR');
    fireEvent.click(screen.getByRole('menuitem', { name: 'Usuń' }));
    fireEvent.click(screen.getByRole('button', { name: 'Usuń' }));
    const notice = await screen.findByText('Usunięto dział HR.');
    await waitFor(() => expect(notice).toHaveFocus());
    expect(fetchMock).toHaveBeenCalledWith('/api/users/departments/d2', { method: 'DELETE' });
    expect(onChanged).toHaveBeenCalledWith([departments[0]]);
  });

  it('błąd wczytania: komunikat z ponowieniem zamiast pustego stanu', () => {
    const { onRetry } = setup({ ok: true, body: [] }, null, true);
    fireEvent.click(screen.getByRole('button', { name: 'Spróbuj ponownie' }));
    expect(onRetry).toHaveBeenCalled();
    expect(screen.queryByText('Nie ma jeszcze działów')).toBeNull();
  });
});
