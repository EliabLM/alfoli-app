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
  it('lists the four steps of the meeting, each leading to its part, and starts at the count', () => {
    render(<ReconciliationSteps />);

    expect(
      steps()
        .getAllByRole('link')
        .map((link) => [link.textContent, link.getAttribute('href')]),
    ).toEqual([
      ['1 Conteo', '#conteo'],
      ['2 Plata real', '#plata-real'],
      ['3 Reparto', '#reparto'],
      ['4 Cerrar', '#cerrar'],
    ]);
    expect(current().map((link) => link.textContent)).toEqual(['1 Conteo']);
  });

  it('marks the step chosen, and asks the count to show the real money on a phone', () => {
    const shown = vi.fn();
    window.addEventListener('reconciliation-step', shown);
    render(<ReconciliationSteps />);

    fireEvent.click(steps().getByRole('link', { name: '3 Reparto' }));
    expect(current().map((link) => link.textContent)).toEqual(['3 Reparto']);

    fireEvent.click(steps().getByRole('link', { name: '2 Plata real' }));
    expect(current().map((link) => link.textContent)).toEqual(['2 Plata real']);
    expect(shown.mock.calls.map(([event]) => (event as CustomEvent<string>).detail)).toEqual(['reparto', 'plata-real']);
    window.removeEventListener('reconciliation-step', shown);
  });
});
