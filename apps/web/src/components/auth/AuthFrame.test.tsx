import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import AuthFrame from './AuthFrame';

describe('AuthFrame', () => {
  it('renderuje ciemny motyw, logo nad kartą, treść w karcie i stopkę pod kartą', () => {
    const { container } = render(
      <AuthFrame footer={<span>Stopka</span>}>
        <h1>Zaloguj się</h1>
      </AuthFrame>,
    );
    expect(container.firstElementChild).toHaveAttribute('data-theme', 'dark');
    const main = screen.getByRole('main');
    const card = screen.getByTestId('auth-card');
    expect(card).toContainElement(screen.getByRole('heading', { name: 'Zaloguj się' }));
    expect(card).not.toHaveTextContent('Stopka');
    expect(main).toHaveTextContent('Stopka');
    // Logo przed kartą w kolejności dokumentu.
    const logo = main.querySelector('svg, img');
    expect(logo).not.toBeNull();
    expect(logo!.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(card.className).toContain('max-w-[440px]');
  });

  it('szersza karta dla rejestracji i brak stopki, gdy jej nie podano', () => {
    render(
      <AuthFrame wide>
        <p>Formularz</p>
      </AuthFrame>,
    );
    expect(screen.getByTestId('auth-card').className).toContain('max-w-[560px]');
    expect(screen.getByTestId('auth-card').nextElementSibling).toBeNull();
  });
});
