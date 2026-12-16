import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ReconciliationSteps } from './reconciliation-steps';

afterEach(cleanup);

const steps = () => within(screen.getByRole('navigation', { name: 'Pasos' }));
const current = () =>
  steps()
    .getAllByRole('link')
    .filter((link) => link.getAttribute('aria-current') === 'step');

describe('the steps of the open reconciliation (Design of spec 156)', () => {
  it('lists the five steps of the meeting, each leading to its part, and starts at the book (issue 335)', () => {
    render(<ReconciliationSteps />);

    expect(
      steps()
        .getAllByRole('link')
        .map((link) => [link.textContent, link.getAttribute('href')]),
    ).toEqual([
      ['1 Libro', '#libro'],
      ['2 Efectivo contado', '#efectivo-contado'],
      ['3 Plata real', '#plata-real'],
      ['4 Reparto', '#reparto'],
      ['5 Cerrar', '#cerrar'],
    ]);
    expect(current().map((link) => link.textContent)).toEqual(['1 Libro']);
  });

  it('marks the step chosen, and says which one, so that a phone shows its part', () => {
    const shown = vi.fn();
    window.addEventListener('reconciliation-step', shown);
    render(<ReconciliationSteps />);

    fireEvent.click(steps().getByRole('link', { name: '4 Reparto' }));
    expect(current().map((link) => link.textContent)).toEqual(['4 Reparto']);

    fireEvent.click(steps().getByRole('link', { name: '3 Plata real' }));
    expect(current().map((link) => link.textContent)).toEqual(['3 Plata real']);
    expect(shown.mock.calls.map(([event]) => (event as CustomEvent<string>).detail)).toEqual(['reparto', 'plata-real']);
    window.removeEventListener('reconciliation-step', shown);
  });
});
