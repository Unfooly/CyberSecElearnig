import { describe, it, expect, vi } from 'vitest';
import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import Modal from './Modal';

function Harness({ onClose = vi.fn(), closeOnBackdrop = false }: { onClose?: () => void; closeOnBackdrop?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Otwórz
      </button>
      {open && (
        <Modal
          labelledBy="t"
          closeOnBackdrop={closeOnBackdrop}
          onClose={() => {
            onClose();
            setOpen(false);
          }}
        >
          <h2 id="t">Tytuł</h2>
          <input aria-label="Pierwsze" />
          <button type="button">Ostatni</button>
        </Modal>
      )}
    </>
  );
}

describe('Modal (D-223)', () => {
  it('po otwarciu fokus na pierwszym polu, okno nazwane nagłówkiem, strona pod spodem się nie przewija', () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: 'Otwórz' }));

    expect(screen.getByRole('dialog', { name: 'Tytuł' })).toHaveAttribute('aria-modal', 'true');
    expect(screen.getByLabelText('Pierwsze')).toHaveFocus();
    expect(document.body.style.overflow).toBe('hidden');
  });

  it('Tab z ostatniego elementu wraca na pierwszy, Shift+Tab z pierwszego idzie na ostatni', () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: 'Otwórz' }));

    screen.getByRole('button', { name: 'Ostatni' }).focus();
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(screen.getByLabelText('Pierwsze')).toHaveFocus();

    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
    expect(screen.getByRole('button', { name: 'Ostatni' })).toHaveFocus();
  });

  it('Escape zamyka, fokus wraca na przycisk, który otworzył okno, przewijanie strony wraca', () => {
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />);
    const opener = screen.getByRole('button', { name: 'Otwórz' });
    opener.focus();
    fireEvent.click(opener);

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
    expect(document.body.style.overflow).toBe('');
  });

  it('domyślnie klik w tło NIE zamyka (formularz nie traci danych); z closeOnBackdrop zamyka tylko tło, nie panel', () => {
    const onClose = vi.fn();
    const { unmount } = render(<Harness onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: 'Otwórz' }));
    fireEvent.mouseDown(screen.getByRole('dialog').parentElement as HTMLElement);
    expect(onClose).not.toHaveBeenCalled();
    unmount();

    render(<Harness onClose={onClose} closeOnBackdrop />);
    fireEvent.click(screen.getByRole('button', { name: 'Otwórz' }));
    fireEvent.mouseDown(screen.getByRole('dialog'));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.mouseDown(screen.getByRole('dialog').parentElement as HTMLElement);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('Escape obsłużony już wewnątrz okna (preventDefault) nie zamyka całego okna', () => {
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: 'Otwórz' }));

    const input = screen.getByLabelText('Pierwsze');
    input.addEventListener('keydown', (event) => event.preventDefault());
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
  });
});
