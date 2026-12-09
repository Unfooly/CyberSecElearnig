import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import Switch from './Switch';

describe('Switch (D-263)', () => {
  it('natywne pole role="switch" z etykietą: klik przełącza, stan w checked, przekazuje aria-* i disabled', () => {
    const onChange = vi.fn();
    render(
      <label>
        Pokazuj ranking
        <Switch checked={false} onChange={onChange} aria-describedby="opis" />
      </label>,
    );
    const input = screen.getByRole('switch', { name: 'Pokazuj ranking' });
    expect(input).toHaveAttribute('type', 'checkbox');
    expect(input).not.toBeChecked();
    expect(input).toHaveAttribute('aria-describedby', 'opis');
    fireEvent.click(input);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('wyłączony: disabled na polu, tor i gałka wyszarzone; focus-visible rysuje obrys na torze (pole jest przezroczyste)', () => {
    render(<Switch checked disabled onChange={() => {}} aria-label="Przełącznik" />);
    const input = screen.getByRole('switch', { name: 'Przełącznik' });
    expect(input).toBeDisabled();
    expect(input).toBeChecked();
    const [track, knob] = Array.from(input.parentElement!.querySelectorAll('span[aria-hidden="true"]'));
    expect(track.className).toContain('peer-focus-visible:outline-accent');
    expect(track.className).toContain('peer-checked:bg-accent-solid');
    expect(knob.className).toContain('peer-checked:translate-x-5');
    expect(input.className).toContain('opacity-0');
  });
});
