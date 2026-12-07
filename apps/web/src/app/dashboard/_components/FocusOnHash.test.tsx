import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import FocusOnHash from './FocusOnHash';

function Target() {
  return (
    <>
      <button type="button">Wcześniej</button>
      <div id="status-pracownikow" tabIndex={-1} data-testid="cel">
        <FocusOnHash id="status-pracownikow" />
      </div>
    </>
  );
}

// jsdom nie ma scrollIntoView - podstawiamy na czas testów i przywracamy oryginał (zwykle undefined).
const originalScrollIntoView = Element.prototype.scrollIntoView;

describe('FocusOnHash (D-280)', () => {
  afterEach(() => {
    window.history.replaceState(null, '', '/');
    Element.prototype.scrollIntoView = originalScrollIntoView;
  });

  it('hash pasuje - fokus na elemencie', () => {
    window.history.replaceState(null, '', '/dashboard?widok=dzialy#status-pracownikow');
    Element.prototype.scrollIntoView = vi.fn();
    render(<Target />);
    expect(document.activeElement).toBe(screen.getByTestId('cel'));
  });

  it('inny hash albo brak - fokus bez zmian', () => {
    Element.prototype.scrollIntoView = vi.fn();
    window.history.replaceState(null, '', '/dashboard?widok=dzialy#inne');
    const { unmount } = render(<Target />);
    expect(document.activeElement).toBe(document.body);
    unmount();
    window.history.replaceState(null, '', '/dashboard?widok=dzialy');
    render(<Target />);
    expect(document.activeElement).toBe(document.body);
  });
});
